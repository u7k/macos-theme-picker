import { parse as parseToml } from "smol-toml";
import type { ThemeDefinition } from "../types/theme";

const CODE_THEME_IDS = new Set([
  "catppuccin",
  "everforest",
  "gruvbox",
  "matrix",
  "nord",
  "rose-pine",
  "solarized",
  "tokyo-night",
]);

export interface CodexThemeTextSnapshot {
  desktopSectionExisted: boolean;
  appearanceThemeLine: string | null;
  lightCodeThemeLine: string | null;
  darkCodeThemeLine: string | null;
  lightThemeSections: string | null;
  darkThemeSections: string | null;
}

export function updateCodexThemeConfig(content: string, theme: ThemeDefinition): string {
  if (content.trim()) parseToml(content);

  const variant = theme.mode === "dark" ? "Dark" : "Light";
  const namespace = `desktop.appearance${variant}ChromeTheme`;
  let next = upsertSectionKey(content, "desktop", "appearanceTheme", tomlString(theme.mode));
  const codeTheme = codexCodeThemeId(theme.id);
  if (codeTheme) {
    next = upsertSectionKey(next, "desktop", `appearance${variant}CodeThemeId`, tomlString(codeTheme));
  }
  next = replaceNamespace(next, namespace, renderCodexThemeSections(theme));
  parseToml(next);
  return ensureFinalNewline(next);
}

export function captureCodexThemeState(content: string): CodexThemeTextSnapshot {
  if (content.trim()) parseToml(content);
  return {
    desktopSectionExisted: sectionRange(content.split("\n"), "desktop") != null,
    appearanceThemeLine: findSectionKeyLine(content, "desktop", "appearanceTheme"),
    lightCodeThemeLine: findSectionKeyLine(content, "desktop", "appearanceLightCodeThemeId"),
    darkCodeThemeLine: findSectionKeyLine(content, "desktop", "appearanceDarkCodeThemeId"),
    lightThemeSections: captureNamespace(content, "desktop.appearanceLightChromeTheme"),
    darkThemeSections: captureNamespace(content, "desktop.appearanceDarkChromeTheme"),
  };
}

export function restoreCodexThemeConfig(content: string, snapshot: CodexThemeTextSnapshot): string {
  if (content.trim()) parseToml(content);
  let next = restoreSectionKey(content, "desktop", "appearanceTheme", snapshot.appearanceThemeLine);
  next = restoreSectionKey(next, "desktop", "appearanceLightCodeThemeId", snapshot.lightCodeThemeLine);
  next = restoreSectionKey(next, "desktop", "appearanceDarkCodeThemeId", snapshot.darkCodeThemeLine);
  next = replaceNamespace(next, "desktop.appearanceLightChromeTheme", snapshot.lightThemeSections ?? "");
  next = replaceNamespace(next, "desktop.appearanceDarkChromeTheme", snapshot.darkThemeSections ?? "");
  if (!snapshot.desktopSectionExisted) next = removeEmptySection(next, "desktop");
  parseToml(next);
  return ensureFinalNewline(next);
}

export function codexCodeThemeId(themeId: string): string | null {
  const normalized = themeId.toLowerCase().replaceAll("_", "-");
  if (normalized === "catppuccin-latte") return "catppuccin";
  return CODE_THEME_IDS.has(normalized) ? normalized : null;
}

function renderCodexThemeSections(theme: ThemeDefinition): string {
  const variant = theme.mode === "dark" ? "Dark" : "Light";
  const namespace = `desktop.appearance${variant}ChromeTheme`;
  const p = theme.palette;
  return `[${namespace}]
accent = ${tomlString(p.accent)}
accentSource = "custom"
contrast = ${theme.mode === "dark" ? 60 : 45}
ink = ${tomlString(p.foreground)}
opaqueWindows = ${theme.mode === "dark"}
surface = ${tomlString(p.background)}

[${namespace}.fonts]

[${namespace}.semanticColors]
diffAdded = ${tomlString(p.green)}
diffRemoved = ${tomlString(p.red)}
skill = ${tomlString(p.accent)}
`;
}

function upsertSectionKey(content: string, section: string, key: string, value: string): string {
  const lines = content.split("\n");
  const range = sectionRange(lines, section);
  const replacement = `${key} = ${value}`;
  if (!range) {
    const base = content.trimEnd();
    return `${base}${base ? "\n\n" : ""}[${section}]\n${replacement}\n`;
  }
  for (let index = range.start + 1; index < range.end; index += 1) {
    if (keyPattern(key).test(lines[index])) {
      lines[index] = replacement;
      return lines.join("\n");
    }
  }
  lines.splice(range.end, 0, replacement);
  return lines.join("\n");
}

function restoreSectionKey(
  content: string,
  section: string,
  key: string,
  originalLine: string | null,
): string {
  const lines = content.split("\n");
  const range = sectionRange(lines, section);
  if (!range)
    return originalLine
      ? upsertSectionKey(content, section, key, originalLine.split("=")[1].trim())
      : content;
  for (let index = range.start + 1; index < range.end; index += 1) {
    if (!keyPattern(key).test(lines[index])) continue;
    if (originalLine) lines[index] = originalLine;
    else lines.splice(index, 1);
    return lines.join("\n");
  }
  if (originalLine) lines.splice(range.end, 0, originalLine);
  return lines.join("\n");
}

function findSectionKeyLine(content: string, section: string, key: string): string | null {
  const lines = content.split("\n");
  const range = sectionRange(lines, section);
  if (!range) return null;
  return lines.slice(range.start + 1, range.end).find((line) => keyPattern(key).test(line)) ?? null;
}

function captureNamespace(content: string, namespace: string): string | null {
  const lines = content.split("\n");
  const kept: string[] = [];
  let collecting = false;
  for (const line of lines) {
    const header = parseHeader(line);
    if (header) collecting = header === namespace || header.startsWith(`${namespace}.`);
    if (collecting) kept.push(line);
  }
  const captured = kept.join("\n").trim();
  return captured ? `${captured}\n` : null;
}

function replaceNamespace(content: string, namespace: string, replacement: string): string {
  const lines = content.split("\n");
  const kept: string[] = [];
  let skipping = false;
  for (const line of lines) {
    const header = parseHeader(line);
    if (header) skipping = header === namespace || header.startsWith(`${namespace}.`);
    if (!skipping) kept.push(line);
  }
  const base = kept.join("\n").trimEnd();
  const block = replacement.trim();
  return `${base}${base && block ? "\n\n" : ""}${block}${block ? "\n" : ""}`;
}

function sectionRange(lines: string[], section: string): { start: number; end: number } | null {
  const start = lines.findIndex((line) => parseHeader(line) === section);
  if (start < 0) return null;
  const next = lines.slice(start + 1).findIndex((line) => parseHeader(line) != null);
  return { start, end: next < 0 ? lines.length : start + 1 + next };
}

function removeEmptySection(content: string, section: string): string {
  const lines = content.split("\n");
  const range = sectionRange(lines, section);
  if (!range) return content;
  if (lines.slice(range.start + 1, range.end).some((line) => line.trim())) return content;
  lines.splice(range.start, range.end - range.start);
  return lines.join("\n").replace(/^\n+|\n+$/g, "");
}

function parseHeader(line: string): string | null {
  const match = line.trim().match(/^\[([^\]]+)]$/);
  return match?.[1] ?? null;
}

function keyPattern(key: string): RegExp {
  return new RegExp(`^\\s*${escapeRegExp(key)}\\s*=`);
}

function tomlString(value: string): string {
  return JSON.stringify(value);
}

function ensureFinalNewline(value: string): string {
  return `${value.trimEnd()}\n`;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
