import { createHash } from "node:crypto";
import { copyFile, readFile, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { environment } from "@raycast/api";
import { atomicWrite, ensureDirectory, pathExists } from "./fs";

interface FileSnapshot {
  path: string;
  existed: boolean;
  backup?: string;
}

interface SnapshotManifest {
  schemaVersion: 1;
  targetId: string;
  createdAt: string;
  files: FileSnapshot[];
  values: Record<string, string | null>;
}

function snapshotDirectory(targetId: string): string {
  return path.join(environment.supportPath, "snapshots", targetId);
}

function manifestPath(targetId: string): string {
  return path.join(snapshotDirectory(targetId), "manifest.json");
}

async function readManifest(targetId: string): Promise<SnapshotManifest> {
  const location = manifestPath(targetId);
  if (await pathExists(location)) return JSON.parse(await readFile(location, "utf8")) as SnapshotManifest;
  return { schemaVersion: 1, targetId, createdAt: new Date().toISOString(), files: [], values: {} };
}

async function saveManifest(manifest: SnapshotManifest): Promise<void> {
  await atomicWrite(manifestPath(manifest.targetId), `${JSON.stringify(manifest, null, 2)}\n`);
}

export async function snapshotFile(targetId: string, targetPath: string): Promise<void> {
  const manifest = await readManifest(targetId);
  if (manifest.files.some((file) => file.path === targetPath)) return;
  const existed = await pathExists(targetPath);
  const snapshot: FileSnapshot = { path: targetPath, existed };
  if (existed) {
    const name = createHash("sha256").update(targetPath).digest("hex");
    const backup = path.join(snapshotDirectory(targetId), `${name}.backup`);
    await ensureDirectory(path.dirname(backup));
    await copyFile(targetPath, backup);
    snapshot.backup = backup;
  }
  manifest.files.push(snapshot);
  await saveManifest(manifest);
}

export async function snapshotValue(targetId: string, key: string, value: string | null): Promise<void> {
  const manifest = await readManifest(targetId);
  if (Object.hasOwn(manifest.values, key)) return;
  manifest.values[key] = value;
  await saveManifest(manifest);
}

export async function getSnapshotValue(targetId: string, key: string): Promise<string | null | undefined> {
  const manifest = await readManifest(targetId);
  return manifest.values[key];
}

export async function restoreSnapshotFiles(targetId: string): Promise<number> {
  const manifest = await readManifest(targetId);
  for (const file of manifest.files) {
    if (file.existed && file.backup) {
      await ensureDirectory(path.dirname(file.path));
      await copyFile(file.backup, file.path);
    } else if (await pathExists(file.path)) {
      await rm(file.path, { force: true });
    }
  }
  return manifest.files.length;
}

export async function hasSnapshot(targetId: string): Promise<boolean> {
  return pathExists(manifestPath(targetId));
}

export async function listSnapshotTargetIds(): Promise<string[]> {
  const root = path.join(environment.supportPath, "snapshots");
  if (!(await pathExists(root))) return [];
  return (await readdir(root, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}
