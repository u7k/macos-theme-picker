import type { ThemeDefinition } from "../types/theme";

const THEME_KEYS = ["themeMode", "customThemeSeedsDark", "customThemeSeedsLight"] as const;
type ThemeKey = (typeof THEME_KEYS)[number];
type JsonObject = Record<string, unknown>;

export interface AntigravityThemeSnapshot {
  userSettingsExisted: boolean;
  values: Partial<Record<ThemeKey, unknown>>;
}

function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseConfig(content: string): JsonObject {
  let config: unknown;
  try {
    config = JSON.parse(content);
  } catch {
    throw new Error(
      "Antigravity config is not valid JSON. Fix ~/.gemini/config/config.json before applying a theme.",
    );
  }
  if (!isObject(config) || (Object.hasOwn(config, "userSettings") && !isObject(config.userSettings))) {
    throw new Error("Antigravity config and userSettings must be JSON objects. The file was not changed.");
  }
  return config;
}

export function captureAntigravityThemeState(content: string): AntigravityThemeSnapshot {
  const config = parseConfig(content);
  const settings = (config.userSettings ?? {}) as JsonObject;
  return {
    userSettingsExisted: Object.hasOwn(config, "userSettings"),
    values: Object.fromEntries(
      THEME_KEYS.filter((key) => Object.hasOwn(settings, key)).map((key) => [key, settings[key]]),
    ),
  };
}

export function updateAntigravityThemeConfig(content: string, theme: ThemeDefinition): string {
  const config = parseConfig(content);
  const settings = (config.userSettings ?? {}) as JsonObject;
  const key = theme.mode === "dark" ? "customThemeSeedsDark" : "customThemeSeedsLight";
  const seeds = settings[key];
  if (seeds !== undefined && !isObject(seeds)) {
    throw new Error(`Antigravity ${key} must be a JSON object. The file was not changed.`);
  }
  config.userSettings = {
    ...settings,
    themeMode: theme.mode === "dark" ? "THEME_MODE_DARK" : "THEME_MODE_LIGHT",
    [key]: {
      ...((seeds ?? {}) as JsonObject),
      background: theme.palette.background,
      primary: theme.palette.accent,
      foregroundOverride: theme.palette.foreground,
      codeForegroundOverride: theme.palette.foreground,
      preset: "",
    },
  };
  return `${JSON.stringify(config, null, 2)}\n`;
}

export function restoreAntigravityThemeConfig(content: string, snapshot: AntigravityThemeSnapshot): string {
  const config = parseConfig(content);
  if (
    !isObject(snapshot) ||
    typeof snapshot.userSettingsExisted !== "boolean" ||
    !isObject(snapshot.values)
  ) {
    throw new Error("The original Antigravity theme snapshot is invalid. The file was not changed.");
  }
  const settings = { ...((config.userSettings ?? {}) as JsonObject) };
  for (const key of THEME_KEYS) {
    if (Object.hasOwn(snapshot.values, key)) settings[key] = snapshot.values[key];
    else delete settings[key];
  }
  if (!snapshot.userSettingsExisted && Object.keys(settings).length === 0) delete config.userSettings;
  else config.userSettings = settings;
  return `${JSON.stringify(config, null, 2)}\n`;
}
