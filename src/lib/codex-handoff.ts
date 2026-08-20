import { Clipboard, environment, open, showToast, Toast } from "@raycast/api";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { ThemeDefinition } from "../types/theme";
import { atomicWrite, ensureDirectory } from "./fs";

export interface CodexHandoff {
  directory: string;
  promptPath: string;
}

export async function createCodexHandoff(
  theme: ThemeDefinition,
  applicationName: string,
): Promise<CodexHandoff> {
  const id = randomUUID();
  const directory = path.join(environment.supportPath, "codex-handoffs", id);
  await ensureDirectory(directory);
  const candidatePath = path.join(directory, "integration-candidate.json");
  const prompt = buildPrompt(theme, applicationName.trim(), candidatePath);
  const promptPath = path.join(directory, "REQUEST.md");
  await atomicWrite(
    path.join(directory, "theme.json"),
    `${JSON.stringify({ name: theme.name, mode: theme.mode, source: theme.source, palette: theme.palette, wallpaper: theme.wallpaper }, null, 2)}\n`,
  );
  await atomicWrite(promptPath, `${prompt}\n`);
  await Clipboard.copy(prompt);
  try {
    await open("codex://");
    await showToast({
      style: Toast.Style.Success,
      title: "Codex prompt copied",
      message: "Start a new Codex chat, paste, review, and send.",
    });
  } catch {
    await open("https://chatgpt.com/");
    await showToast({
      style: Toast.Style.Animated,
      title: "Prompt copied",
      message: "Install the ChatGPT desktop app for local Computer Use.",
    });
  }
  return { directory, promptPath };
}

function buildPrompt(theme: ThemeDefinition, applicationName: string, candidatePath: string): string {
  return `# Customize ${applicationName} with the selected macOS theme

You are working on this Mac. The user selected the theme **${theme.name}** (${theme.mode}, source: ${theme.source}) in the Theme Picker Raycast extension.

## Required workflow

1. Locate the exact installed application named **${applicationName}** and identify its bundle ID, version, configuration files, supported CLI, and official theming/customization mechanism. Do not change anything yet.
2. Decide whether its visual theme can be customized safely. Show a short feasibility result and the exact files, commands, permissions, and reload behavior you propose. If theming is unsupported, stop without mutating the system and explain why.
3. Wait for the user's approval. After approval, prefer an official config file, CLI, API, or plugin mechanism. Use Computer Use only when there is no reliable config or CLI path and ask for macOS Screen Recording/Accessibility access when needed.
4. Before changing anything, back up every touched user file or setting. Preserve unrelated settings, use atomic file changes, do not force-quit applications, never ask the user to type a password into chat, and wait for native macOS permission/authentication prompts.
5. Apply the palette below, reload safely when supported, verify the visible or configured result, and roll back only this application's changes if verification fails.
6. Report what changed, verification evidence, whether restart is required, and exact restore steps.

## Reusable integration

If the successful method can be repeated without Computer Use or administrator access, write a declarative candidate to:

${candidatePath}

Use schemaVersion 1 with: id, name, appName, detection (bundleIds and/or executables), files (path, mode "replace" or "managed-block", optional blockId, contentTemplate), applyCommands, verifyCommands, reloadCommands, and notes. Commands must be executable-plus-argv arrays, never shell strings. Templates may use {{theme.name}}, {{theme.id}}, {{theme.mode}}, and {{palette.<key>}}. Do not install or trust the candidate yourself; the Raycast extension will validate it and require explicit user review.

## Selected theme palette

\`\`\`json
${JSON.stringify(theme.palette, null, 2)}
\`\`\`
`;
}
