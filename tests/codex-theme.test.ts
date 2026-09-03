import { readFile } from "node:fs/promises";
import path from "node:path";
import { parse as parseToml } from "smol-toml";
import { describe, expect, it } from "vitest";
import {
  captureCodexThemeState,
  codexCodeThemeId,
  restoreCodexThemeConfig,
  updateCodexThemeConfig,
} from "../src/lib/codex-theme";
import { validatePalette } from "../src/lib/palette";
import type { ThemeDefinition } from "../src/types/theme";

interface ParsedCodexConfig {
  desktop: {
    appearanceTheme: string;
    appearanceDarkCodeThemeId: string;
    appearanceDarkChromeTheme: Record<string, unknown>;
    unrelated: boolean;
  };
  shell_environment_policy: {
    set: { EXAMPLE: string };
  };
}

async function bundledTheme(id: string): Promise<ThemeDefinition> {
  const directory = path.resolve("assets", "themes", id);
  const source = parseToml(await readFile(path.join(directory, "colors.toml"), "utf8")) as Record<
    string,
    unknown
  >;
  return {
    id,
    name: id,
    mode: source.mode === "light" ? "light" : "dark",
    source: "builtin",
    palette: validatePalette(source),
    previewPath: path.join(directory, "preview.png"),
    directory,
  };
}

const existing = `[features]
memories = true

[desktop]
appearanceTheme = "system"
appearanceDarkCodeThemeId = "codex"
unrelated = true

[desktop.appearanceDarkChromeTheme]
accent = "#0169cc"
accentSource = "chatgpt"
contrast = 60
ink = "#fcfcfc"
opaqueWindows = true
surface = "#111111"

[desktop.appearanceDarkChromeTheme.fonts]
code = '"SFMono-Medium"'

[desktop.appearanceDarkChromeTheme.semanticColors]
diffAdded = "#00a240"
diffRemoved = "#e02e2a"
skill = "#b06dff"

[shell_environment_policy.set]
EXAMPLE = "preserved"
`;

describe("Codex app theme config", () => {
  it("writes a validated custom UI palette and matching built-in code theme", async () => {
    const theme = await bundledTheme("tokyo-night");
    const updated = updateCodexThemeConfig(existing, theme);
    const parsed = parseToml(updated) as unknown as ParsedCodexConfig;

    expect(parsed.desktop.appearanceTheme).toBe("dark");
    expect(parsed.desktop.appearanceDarkCodeThemeId).toBe("tokyo-night");
    expect(parsed.desktop.unrelated).toBe(true);
    expect(parsed.desktop.appearanceDarkChromeTheme).toMatchObject({
      accent: theme.palette.accent,
      accentSource: "custom",
      contrast: 60,
      ink: theme.palette.foreground,
      opaqueWindows: true,
      surface: theme.palette.background,
      semanticColors: {
        diffAdded: theme.palette.green,
        diffRemoved: theme.palette.red,
        skill: theme.palette.accent,
      },
    });
    expect(parsed.shell_environment_policy.set.EXAMPLE).toBe("preserved");
  });

  it("restores the original theme fields without reverting unrelated later edits", async () => {
    const snapshot = captureCodexThemeState(existing);
    const themed = updateCodexThemeConfig(existing, await bundledTheme("everforest"));
    const later = themed.replace("unrelated = true", "unrelated = false");
    const restored = parseToml(restoreCodexThemeConfig(later, snapshot)) as unknown as ParsedCodexConfig;
    const original = parseToml(existing) as unknown as ParsedCodexConfig;

    expect(restored.desktop.appearanceTheme).toBe(original.desktop.appearanceTheme);
    expect(restored.desktop.appearanceDarkCodeThemeId).toBe(original.desktop.appearanceDarkCodeThemeId);
    expect(restored.desktop.appearanceDarkChromeTheme).toEqual(original.desktop.appearanceDarkChromeTheme);
    expect(restored.desktop.unrelated).toBe(false);
    expect(restored.shell_environment_policy).toEqual(original.shell_environment_policy);
  });

  it("only changes code themes that Codex actually provides", () => {
    expect(codexCodeThemeId("catppuccin-latte")).toBe("catppuccin");
    expect(codexCodeThemeId("gruvbox")).toBe("gruvbox");
    expect(codexCodeThemeId("custom-sunset")).toBeNull();
  });

  it("round-trips an initially empty config without leaving an empty desktop section", async () => {
    const snapshot = captureCodexThemeState("");
    const themed = updateCodexThemeConfig("", await bundledTheme("catppuccin-latte"));
    expect(restoreCodexThemeConfig(themed, snapshot)).toBe("\n");
  });
});
