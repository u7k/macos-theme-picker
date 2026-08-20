import { environment } from "@raycast/api";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { parse } from "smol-toml";
import { DEFAULT_WALLPAPERS, wallpaperUrl } from "../data/wallpapers";
import { compareBuiltInThemeIds } from "../data/theme-order";
import { ensureDirectory, pathExists } from "./fs";
import { type CustomThemeManifest, type ThemeDefinition } from "../types/theme";
import { validateMode, validatePalette } from "./palette";

const CUSTOM_THEME_DIRECTORY = path.join(environment.supportPath, "custom-themes");

export async function loadThemes(): Promise<ThemeDefinition[]> {
  const [builtIn, custom] = await Promise.all([loadBuiltInThemes(), loadCustomThemes()]);
  return [...builtIn, ...custom.sort((a, b) => a.name.localeCompare(b.name))];
}

export async function loadBuiltInThemes(): Promise<ThemeDefinition[]> {
  const root = path.join(environment.assetsPath, "themes");
  const entries = await readdir(root, { withFileTypes: true });
  const themes = await Promise.all(
    entries
      .filter((entry) => entry.isDirectory())
      .map(async (entry) => {
        const directory = path.join(root, entry.name);
        const data = parse(await readFile(path.join(directory, "colors.toml"), "utf8")) as Record<
          string,
          unknown
        >;
        const palette = validatePalette(data);
        const wallpaper = DEFAULT_WALLPAPERS[entry.name];
        return {
          id: entry.name,
          name: titleForSlug(entry.name),
          mode: validateMode(data.mode),
          source: "builtin" as const,
          palette,
          directory,
          previewPath: path.join(directory, "preview.png"),
          wallpaper: wallpaper
            ? { filename: wallpaper, url: wallpaperUrl(entry.name, wallpaper) }
            : undefined,
        };
      }),
  );
  return themes.sort((left, right) => compareBuiltInThemeIds(left.id, right.id));
}

export async function loadCustomThemes(): Promise<ThemeDefinition[]> {
  await ensureDirectory(CUSTOM_THEME_DIRECTORY);
  const entries = await readdir(CUSTOM_THEME_DIRECTORY, { withFileTypes: true });
  const themes: ThemeDefinition[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const directory = path.join(CUSTOM_THEME_DIRECTORY, entry.name);
    const manifestPath = path.join(directory, "theme.json");
    if (!(await pathExists(manifestPath))) continue;
    try {
      const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as CustomThemeManifest;
      const palette = validatePalette(manifest.palette);
      themes.push({
        id: manifest.id,
        name: manifest.name,
        mode: validateMode(manifest.mode),
        source: "custom",
        palette,
        directory,
        previewPath: manifest.preview
          ? path.join(directory, manifest.preview)
          : path.join(environment.assetsPath, "extension-icon.png"),
        wallpaper: manifest.wallpaper
          ? { filename: manifest.wallpaper, url: `file://${path.join(directory, manifest.wallpaper)}` }
          : undefined,
        author: manifest.author,
        updatedAt: manifest.updatedAt,
      });
    } catch {
      // Invalid custom themes are shown by Manage Custom Themes as import errors, not in the picker.
    }
  }
  return themes;
}

export function customThemeRoot(): string {
  return CUSTOM_THEME_DIRECTORY;
}

export function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 64);
}

function titleForSlug(slug: string): string {
  const known: Record<string, string> = {
    catppuccin: "Catppuccin",
    "catppuccin-latte": "Catppuccin Latte",
    "retro-82": "Retro 82",
    "rose-pine": "Rosé Pine",
    "tokyo-night": "Tokyo Night",
  };
  return (
    known[slug] ??
    slug.replace(
      /(^|-)([a-z0-9])/g,
      (_, separator, character) => `${separator ? " " : ""}${character.toUpperCase()}`,
    )
  );
}
