import { environment } from "@raycast/api";
import { readFile, readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import type { ThemeAdapter } from "../types/integration";
import type { CustomIntegrationManifest, IntegrationCommand } from "../types/custom-integration";
import type { ThemeDefinition } from "../types/theme";
import { atomicWrite, ensureDirectory, pathExists } from "./fs";
import { commandExists, runFile } from "./process";
import { restoreSnapshotFiles, snapshotFile } from "./snapshots";

const home = os.homedir();
const installedRoot = path.join(environment.supportPath, "custom-integrations");
const commandSchema = z.object({ executable: z.string().min(1), args: z.array(z.string()) });
const manifestSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
  name: z.string().min(1).max(100),
  appName: z.string().min(1).max(100),
  detection: z.object({
    bundleIds: z.array(z.string()).optional(),
    executables: z.array(z.string()).optional(),
  }),
  files: z.array(
    z.object({
      path: z.string().min(1),
      mode: z.enum(["replace", "managed-block"]),
      blockId: z.string().optional(),
      contentTemplate: z.string(),
    }),
  ),
  applyCommands: z.array(commandSchema).optional(),
  verifyCommands: z.array(commandSchema).optional(),
  reloadCommands: z.array(commandSchema).optional(),
  notes: z.string().optional(),
});

const SHELLS = new Set(["sh", "bash", "zsh", "fish", "dash", "osascript", "env", "sudo"]);

export function validateCustomIntegration(value: unknown): CustomIntegrationManifest {
  const manifest = manifestSchema.parse(value) as CustomIntegrationManifest;
  for (const file of manifest.files) resolveSafeUserPath(file.path);
  for (const command of [
    ...(manifest.applyCommands ?? []),
    ...(manifest.verifyCommands ?? []),
    ...(manifest.reloadCommands ?? []),
  ]) {
    const base = path.basename(command.executable);
    if (SHELLS.has(base))
      throw new Error(`Shell-style executable is not allowed in saved integrations: ${base}`);
    if (command.args.some((argument) => /[|;&`]|\$\(|\n/.test(argument)))
      throw new Error("Shell operators are not allowed in command arguments");
  }
  if (!(manifest.detection.bundleIds?.length || manifest.detection.executables?.length))
    throw new Error("At least one detection rule is required");
  return manifest;
}

export async function loadCustomIntegrationAdapters(): Promise<ThemeAdapter[]> {
  const manifests = await loadInstalledIntegrations();
  return Promise.all(manifests.map(buildCustomAdapter));
}

export async function loadInstalledIntegrations(): Promise<CustomIntegrationManifest[]> {
  await ensureDirectory(installedRoot);
  const files = (await readdir(installedRoot)).filter((file) => file.endsWith(".json"));
  const manifests: CustomIntegrationManifest[] = [];
  for (const file of files) {
    try {
      manifests.push(
        validateCustomIntegration(JSON.parse(await readFile(path.join(installedRoot, file), "utf8"))),
      );
    } catch {
      // Invalid integrations remain on disk for manual inspection but are never executed.
    }
  }
  return manifests;
}

export async function findCandidateIntegrations(): Promise<
  Array<{ path: string; manifest?: CustomIntegrationManifest; error?: string }>
> {
  const handoffs = path.join(environment.supportPath, "codex-handoffs");
  if (!(await pathExists(handoffs))) return [];
  const directories = (await readdir(handoffs, { withFileTypes: true })).filter((entry) =>
    entry.isDirectory(),
  );
  const candidates = [];
  for (const directory of directories) {
    const candidatePath = path.join(handoffs, directory.name, "integration-candidate.json");
    if (!(await pathExists(candidatePath))) continue;
    try {
      candidates.push({
        path: candidatePath,
        manifest: validateCustomIntegration(JSON.parse(await readFile(candidatePath, "utf8"))),
      });
    } catch (error) {
      candidates.push({ path: candidatePath, error: error instanceof Error ? error.message : String(error) });
    }
  }
  return candidates;
}

export async function installCandidate(manifest: CustomIntegrationManifest): Promise<void> {
  const validated = validateCustomIntegration(manifest);
  await ensureDirectory(installedRoot);
  await atomicWrite(
    path.join(installedRoot, `${validated.id}.json`),
    `${JSON.stringify(validated, null, 2)}\n`,
  );
}

export function installedIntegrationPath(id: string): string {
  return path.join(installedRoot, `${id}.json`);
}

async function buildCustomAdapter(manifest: CustomIntegrationManifest): Promise<ThemeAdapter> {
  const detected = await detectManifest(manifest);
  const target = {
    id: `custom-${manifest.id}`,
    name: manifest.name,
    kind: "custom" as const,
    detected,
    detail: `Codex integration · ${manifest.appName}`,
  };
  return {
    target,
    apply: async (theme) => {
      try {
        await applyManifest(manifest, theme);
        return {
          targetId: target.id,
          targetName: target.name,
          status: "applied",
          message: "Applied using reviewed Codex integration",
        };
      } catch (error) {
        return {
          targetId: target.id,
          targetName: target.name,
          status: "failed",
          message: error instanceof Error ? error.message : String(error),
        };
      }
    },
    restore: async () => {
      try {
        const count = await restoreSnapshotFiles(target.id);
        return {
          targetId: target.id,
          targetName: target.name,
          status: "applied",
          message: `Restored ${count} file${count === 1 ? "" : "s"}`,
        };
      } catch (error) {
        return {
          targetId: target.id,
          targetName: target.name,
          status: "failed",
          message: error instanceof Error ? error.message : String(error),
        };
      }
    },
  };
}

async function detectManifest(manifest: CustomIntegrationManifest): Promise<boolean> {
  for (const executable of manifest.detection.executables ?? [])
    if (await commandExists(executable)) return true;
  for (const bundleId of manifest.detection.bundleIds ?? []) {
    try {
      const result = await runFile("/usr/bin/mdfind", [
        `kMDItemCFBundleIdentifier == '${bundleId.replaceAll("'", "")}'`,
      ]);
      if (result.stdout.trim()) return true;
    } catch {
      // Continue with remaining detection rules.
    }
  }
  return false;
}

async function applyManifest(manifest: CustomIntegrationManifest, theme: ThemeDefinition): Promise<void> {
  const targetId = `custom-${manifest.id}`;
  for (const file of manifest.files) {
    const target = resolveSafeUserPath(render(file.path, theme));
    await snapshotFile(targetId, target);
    const content = render(file.contentTemplate, theme);
    if (file.mode === "replace") await atomicWrite(target, content.endsWith("\n") ? content : `${content}\n`);
    else {
      const existing = (await pathExists(target)) ? await readFile(target, "utf8") : "";
      const blockId = file.blockId || manifest.id;
      await atomicWrite(target, replaceBlock(existing, blockId, content));
    }
  }
  for (const command of manifest.applyCommands ?? []) await runIntegrationCommand(command, theme);
  for (const command of manifest.verifyCommands ?? []) await runIntegrationCommand(command, theme);
  for (const command of manifest.reloadCommands ?? []) await runIntegrationCommand(command, theme);
}

async function runIntegrationCommand(command: IntegrationCommand, theme: ThemeDefinition): Promise<void> {
  const executable = render(command.executable, theme);
  await runFile(
    executable,
    command.args.map((argument) => render(argument, theme)),
    60_000,
  );
}

function render(template: string, theme: ThemeDefinition): string {
  return template.replace(/\{\{(theme\.(?:name|id|mode)|palette\.[a-zA-Z0-9_]+)\}\}/g, (_, token: string) => {
    if (token === "theme.name") return theme.name;
    if (token === "theme.id") return theme.id;
    if (token === "theme.mode") return theme.mode;
    const key = token.slice("palette.".length);
    if (!theme.palette[key]) throw new Error(`Unknown palette token: ${token}`);
    return theme.palette[key];
  });
}

function resolveSafeUserPath(value: string): string {
  const expanded = value.startsWith("~/") ? path.join(home, value.slice(2)) : value;
  const resolved = path.resolve(expanded);
  const relative = path.relative(home, resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative))
    throw new Error(`Saved integration path must stay inside the user home: ${value}`);
  return resolved;
}

function replaceBlock(content: string, id: string, body: string): string {
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, "-");
  const begin = `# BEGIN THEME PICKER INTEGRATION: ${safeId}`;
  const end = `# END THEME PICKER INTEGRATION: ${safeId}`;
  const block = `${begin}\n${body.trimEnd()}\n${end}`;
  const pattern = new RegExp(`${escapeRegExp(begin)}[\\s\\S]*?${escapeRegExp(end)}`, "m");
  if (pattern.test(content)) return content.replace(pattern, block);
  const separator = content && !content.endsWith("\n") ? "\n\n" : content ? "\n" : "";
  return `${content}${separator}${block}\n`;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
