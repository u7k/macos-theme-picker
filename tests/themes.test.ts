import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "smol-toml";
import { HEX_COLOR } from "../src/lib/colors";
import { validatePalette } from "../src/lib/palette";
import { PALETTE_KEYS } from "../src/types/theme";
import { BUILTIN_THEME_SOURCE_REF, DEFAULT_WALLPAPERS } from "../src/data/wallpapers";
import { compareBuiltInThemeIds, DOCUMENTED_BUILTIN_THEME_ORDER } from "../src/data/theme-order";

describe("bundled themes", () => {
  it("contains the pinned quattro catalog and valid palettes", async () => {
    const root = path.resolve("assets/themes");
    const themes = (await readdir(root, { withFileTypes: true })).filter((entry) => entry.isDirectory());
    expect(themes).toHaveLength(22);
    expect(BUILTIN_THEME_SOURCE_REF).toMatch(/^[0-9a-f]{40}$/);
    expect(Object.keys(DEFAULT_WALLPAPERS)).toHaveLength(22);
    for (const theme of themes) {
      const directory = path.join(root, theme.name);
      const palette = parse(await readFile(path.join(directory, "colors.toml"), "utf8")) as Record<
        string,
        unknown
      >;
      expect(["dark", "light"]).toContain(palette.mode);
      const normalized = validatePalette(palette);
      for (const key of PALETTE_KEYS) expect(normalized[key], `${theme.name}.${key}`).toMatch(HEX_COLOR);
      expect((await readFile(path.join(directory, "preview.png"))).byteLength).toBeGreaterThan(1_000);
    }
  });

  it("uses the documented gallery order and appends newer bundled themes alphabetically", async () => {
    expect(DOCUMENTED_BUILTIN_THEME_ORDER).toEqual([
      "tokyo-night",
      "catppuccin",
      "lumon",
      "ethereal",
      "everforest",
      "gruvbox",
      "miasma",
      "hackerman",
      "osaka-jade",
      "kanagawa",
      "nord",
      "matte-black",
      "vantablack",
      "ristretto",
      "retro-82",
      "flexoki-light",
      "rose-pine",
      "catppuccin-latte",
      "white",
    ]);

    const root = path.resolve("assets/themes");
    const themeIds = (await readdir(root, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort(compareBuiltInThemeIds);
    expect(themeIds).toEqual([...DOCUMENTED_BUILTIN_THEME_ORDER, "last-horizon", "lupine", "solitude"]);
  });
});
