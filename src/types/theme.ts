export type ThemeMode = "dark" | "light";
export type ThemeSource = "builtin" | "custom";

export const PALETTE_KEYS = [
  "accent",
  "selection",
  "muted",
  "background",
  "dark_background",
  "darker_background",
  "lighter_background",
  "foreground",
  "dark_foreground",
  "light_foreground",
  "bright_foreground",
  "red",
  "yellow",
  "orange",
  "green",
  "cyan",
  "blue",
  "magenta",
  "brown",
  "bright_red",
  "bright_yellow",
  "bright_green",
  "bright_cyan",
  "bright_blue",
  "bright_magenta",
] as const;

export type PaletteKey = (typeof PALETTE_KEYS)[number];
export type ThemePalette = Record<PaletteKey, string> & Record<string, string>;

export interface ThemeDefinition {
  id: string;
  name: string;
  mode: ThemeMode;
  source: ThemeSource;
  palette: ThemePalette;
  previewPath: string;
  directory: string;
  wallpaper?: {
    filename: string;
    url: string;
  };
  author?: string;
  updatedAt?: string;
}

export interface CustomThemeManifest {
  schemaVersion: 1;
  id: string;
  name: string;
  mode: ThemeMode;
  author?: string;
  palette: ThemePalette;
  preview?: string;
  wallpaper?: string;
  createdAt: string;
  updatedAt: string;
}
