import { readFile, readdir } from "node:fs/promises";
import { parse as parseToml } from "smol-toml";
import { describe, expect, it } from "vitest";
import {
  captureAntigravityThemeState,
  restoreAntigravityThemeConfig,
  updateAntigravityThemeConfig,
} from "../src/lib/antigravity-theme";
import { validatePalette } from "../src/lib/palette";
import type { ThemeDefinition } from "../src/types/theme";

async function bundledTheme(id: string): Promise<ThemeDefinition> {
  const source = parseToml(await readFile(`assets/themes/${id}/colors.toml`, "utf8"));
  return {
    id,
    name: id,
    mode: source.mode === "light" ? "light" : "dark",
    source: "builtin",
    palette: validatePalette(source),
    previewPath: "",
    directory: "",
  };
}

const original = {
  plugins: { example: { enabled: true } },
  userSettings: {
    permissionPreset: "preserved",
    themeMode: "THEME_MODE_INHERIT",
    customThemeSeedsDark: {
      background: "#070708",
      preset: "Default Dark",
      codeForegroundOverride: "#abcdef",
    },
    customThemeSeedsLight: { background: "#ffffff", preset: "Default Light" },
  },
};

describe("Antigravity desktop theme config", () => {
  it("maps every built-in palette and preserves unrelated settings and the opposite variant", async () => {
    for (const id of await readdir("assets/themes")) {
      const theme = await bundledTheme(id);
      const updated = updateAntigravityThemeConfig(JSON.stringify(original), theme);
      const config = JSON.parse(updated);
      const key = theme.mode === "dark" ? "customThemeSeedsDark" : "customThemeSeedsLight";
      const opposite = theme.mode === "dark" ? "customThemeSeedsLight" : "customThemeSeedsDark";
      expect(config.plugins).toEqual(original.plugins);
      expect(config.userSettings.permissionPreset).toBe("preserved");
      expect(config.userSettings.themeMode).toBe(`THEME_MODE_${theme.mode.toUpperCase()}`);
      expect(config.userSettings[key]).toMatchObject({
        background: theme.palette.background,
        primary: theme.palette.accent,
        foregroundOverride: theme.palette.foreground,
        codeForegroundOverride: theme.palette.foreground,
        preset: "",
      });
      expect(config.userSettings[opposite]).toEqual(original.userSettings[opposite]);
      expect(updateAntigravityThemeConfig(updated, theme)).toBe(updated);
    }
  });

  it.each(["dark", "light"] as const)(
    "accepts custom %s palettes without a built-in preset",
    async (mode) => {
      const theme = {
        ...(await bundledTheme("osaka-jade")),
        mode,
        source: "custom" as const,
        id: "my-theme",
      };
      const config = JSON.parse(updateAntigravityThemeConfig("{}", theme));
      expect(config.userSettings[mode === "dark" ? "customThemeSeedsDark" : "customThemeSeedsLight"]).toEqual(
        {
          background: theme.palette.background,
          primary: theme.palette.accent,
          foregroundOverride: theme.palette.foreground,
          codeForegroundOverride: theme.palette.foreground,
          preset: "",
        },
      );
    },
  );

  it("restores only original theme fields after both variants have been applied", async () => {
    const before = JSON.stringify(original);
    const snapshot = captureAntigravityThemeState(before);
    expect(Object.keys(snapshot.values).sort()).toEqual([
      "customThemeSeedsDark",
      "customThemeSeedsLight",
      "themeMode",
    ]);
    const dark = await bundledTheme("osaka-jade");
    const themed = updateAntigravityThemeConfig(updateAntigravityThemeConfig(before, dark), {
      ...dark,
      mode: "light",
    });
    const edited = JSON.parse(themed);
    edited.userSettings.permissionPreset = "changed later";
    edited.userSettings.newPreference = true;
    edited.plugins.example.enabled = false;
    const restored = JSON.parse(restoreAntigravityThemeConfig(JSON.stringify(edited), snapshot));
    expect(restored).toEqual({
      ...original,
      plugins: { example: { enabled: false } },
      userSettings: { ...original.userSettings, permissionPreset: "changed later", newPreference: true },
    });
  });

  it("restores absent theme keys and preserves a subsequently created preference", async () => {
    const snapshot = captureAntigravityThemeState("{}");
    const themed = updateAntigravityThemeConfig("{}", await bundledTheme("osaka-jade"));
    expect(JSON.parse(restoreAntigravityThemeConfig(themed, snapshot))).toEqual({});
    const edited = JSON.parse(themed);
    edited.userSettings.newPreference = "keep";
    expect(JSON.parse(restoreAntigravityThemeConfig(JSON.stringify(edited), snapshot))).toEqual({
      userSettings: { newPreference: "keep" },
    });
    const emptySettings = captureAntigravityThemeState('{"userSettings":{}}');
    expect(JSON.parse(restoreAntigravityThemeConfig(themed, emptySettings))).toEqual({ userSettings: {} });
  });

  it.each(["", "{broken", "[]", "null", "true", '{"userSettings":[]}', '{"userSettings":null}'])(
    "refuses invalid config %s on apply and restore",
    async (content) => {
      const theme = await bundledTheme("osaka-jade");
      expect(() => captureAntigravityThemeState(content)).toThrow();
      expect(() => updateAntigravityThemeConfig(content, theme)).toThrow();
      expect(() => restoreAntigravityThemeConfig(content, captureAntigravityThemeState("{}"))).toThrow();
    },
  );

  it("refuses a malformed selected theme instead of overwriting it", async () => {
    const theme = await bundledTheme("osaka-jade");
    for (const value of [null, [], "invalid", 42]) {
      expect(() =>
        updateAntigravityThemeConfig(
          JSON.stringify({ userSettings: { customThemeSeedsDark: value } }),
          theme,
        ),
      ).toThrow("customThemeSeedsDark must be a JSON object");
    }
  });
});
