import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import type { ThemeDefinition } from "../types/theme";
import { rgb } from "./colors";
import { runFile } from "./process";

export const xcodePreferences = {
  currentTheme: "XCFontAndColorCurrentTheme",
  currentDarkTheme: "XCFontAndColorCurrentDarkTheme",
};

export async function renderXcodeTheme(theme: ThemeDefinition, templatePath: string): Promise<string> {
  const { stdout } = await runFile("/usr/bin/plutil", ["-convert", "json", "-o", "-", templatePath]);
  const template = JSON.parse(stdout);
  const syntax = template.DVTSourceTextSyntaxColors;
  if (!syntax?.["xcode.syntax.plain"] || !template.DVTSourceTextSyntaxFonts?.["xcode.syntax.plain"]) {
    throw new Error("Xcode's default theme is missing its editor colors or fonts.");
  }
  const p = theme.palette;
  const rgba = (hex: string) =>
    rgb(hex)
      .map((channel) => (channel / 255).toFixed(6))
      .join(" ") + " 1";
  Object.assign(template, {
    DVTSourceTextBackground: rgba(p.background),
    DVTSourceTextSelectionColor: rgba(p.selection),
    DVTSourceTextInsertionPointColor: rgba(p.accent),
    DVTSourceTextCurrentLineHighlightColor: rgba(p.lighter_background),
    DVTSourceTextInvisiblesColor: rgba(p.muted),
    DVTConsoleTextBackgroundColor: rgba(p.background),
    DVTConsoleTextSelectionColor: rgba(p.selection),
    DVTConsoleExectuableOutputTextColor: rgba(p.foreground),
  });
  const roles: Record<string, string> = {
    plain: p.foreground,
    comment: p.dark_foreground,
    keyword: p.magenta,
    string: p.green,
    character: p.green,
    number: p.orange,
    attribute: p.yellow,
    preprocessor: p.yellow,
    url: p.bright_blue,
    "declaration.type": p.cyan,
    "declaration.other": p.blue,
    "identifier.class": p.cyan,
    "identifier.type": p.cyan,
    "identifier.function": p.blue,
    "identifier.constant": p.orange,
    "identifier.macro": p.yellow,
    "identifier.variable": p.foreground,
    mark: p.accent,
    markup: p.dark_foreground,
  };
  for (const key of Object.keys(syntax)) {
    let role = key.replace(/^xcode\.syntax\./, "");
    while (!(role in roles) && role.includes(".")) role = role.slice(0, role.lastIndexOf("."));
    if (Object.hasOwn(roles, role)) syntax[key] = rgba(roles[role]);
  }
  const dir = await mkdtemp(path.join(os.tmpdir(), "theme-picker-xcode-"));
  try {
    const json = path.join(dir, "theme.json");
    await writeFile(json, JSON.stringify(template));
    return (await runFile("/usr/bin/plutil", ["-convert", "xml1", "-o", "-", json])).stdout;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// Xcode 27 identifies a saved recipe by the UUIDv5 of its filename without the extension.
export function xcodeRecipeId(name: string): string {
  const namespace = Buffer.from("B1FE9A0C7E4D4D5E9C5F1D7B2A0E63A1", "hex");
  const bytes = createHash("sha1").update(namespace).update(name.normalize("NFC")).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  return [
    bytes.subarray(0, 4),
    bytes.subarray(4, 6),
    bytes.subarray(6, 8),
    bytes.subarray(8, 10),
    bytes.subarray(10),
  ]
    .map((part) => part.toString("hex"))
    .join("-")
    .toUpperCase();
}

function workspaceColor(hex: string) {
  // Xcode's recipe stores OKLCH with hue in radians. Convert from the palette's sRGB.
  const [r, g, b] = rgb(hex).map((byte) => {
    const c = byte / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const radians = (Math.atan2(y, a) + 2 * Math.PI) % (2 * Math.PI);
  return {
    lightness: { exact: lightness },
    chroma: { exact: Math.hypot(a, y) },
    hue: { radians },
    gamut: "P3",
    opacity: 1,
  };
}

export function xcodeWorkspaceTheme(theme: ThemeDefinition) {
  const p = theme.palette;
  const colors: Record<string, string> = {
    plainText: p.foreground,
    comment: p.dark_foreground,
    commentEmphasized: p.dark_foreground,
    debugger: p.foreground,
    keyword: p.magenta,
    "keyword.attribute": p.yellow,
    link: p.bright_blue,
    markdown: p.dark_foreground,
    memberDeclaration: p.blue,
    typeDeclaration: p.cyan,
    number: p.orange,
    "number.character": p.green,
    string: p.green,
    "string.regex": p.green,
    preprocessor: p.yellow,
    "preprocessor.macro": p.yellow,
    "preprocessor.macroSystem": p.yellow,
    invisibles: p.muted,
    insertionPointColor: p.accent,
  };
  for (const origin of ["other", "project"]) {
    for (const suffix of ["Type", "Type.class", "Type.type"]) colors[origin + suffix] = p.cyan;
    colors[origin + "Member"] = p.foreground;
    colors[origin + "Member.variable"] = p.foreground;
    colors[origin + "Member.constant"] = p.orange;
    colors[origin + "Member.function"] = p.blue;
  }
  return {
    fileVersion: 1,
    showsInAllColorSchemes: true,
    recipe: {
      colorScheme: theme.mode,
      background: { customColor: workspaceColor(p.background) },
      palette: {
        primary: { custom: workspaceColor(p.accent) },
        secondary: { custom: workspaceColor(p.lighter_background) },
        colorOverrides: {
          ...Object.fromEntries(
            Object.entries(colors).map(([key, hex]) => [key, { color: workspaceColor(hex) }]),
          ),
          currentLineHighlight: { colorWithOpacity: workspaceColor(p.lighter_background) },
          selectedTextBackgroundColor: { colorWithOpacity: workspaceColor(p.selection) },
        },
      },
    },
  };
}
