import { readFile } from "node:fs/promises";
import path from "node:path";
import { parse } from "smol-toml";
import { beforeAll, describe, expect, it } from "vitest";
import { validatePalette } from "../src/lib/palette";
import {
  renderNeovimTheme,
  renderYaziFlavor,
  renderYaziTmTheme,
  updateStarshipConfig,
  updateYaziThemeConfig,
} from "../src/lib/tui-theme";
import type { ThemeDefinition } from "../src/types/theme";

let theme: ThemeDefinition;

beforeAll(async () => {
  const directory = path.resolve("assets/themes/everforest");
  const source = parse(await readFile(path.join(directory, "colors.toml"), "utf8")) as Record<
    string,
    unknown
  >;
  theme = {
    id: "everforest",
    name: "Everforest",
    mode: "dark",
    source: "builtin",
    directory,
    previewPath: path.join(directory, "preview.png"),
    palette: validatePalette(source),
  };
});

describe("terminal tool themes", () => {
  it("reapplies the Neovim palette after a colorscheme or LazyVim startup overrides it", () => {
    const rendered = renderNeovimTheme(theme);

    expect(rendered).toContain('vim.g.colors_name = "theme-picker"');
    expect(rendered).toContain('vim.api.nvim_create_autocmd("ColorScheme"');
    expect(rendered).toContain('pattern = "VeryLazy"');
    expect(rendered).toContain(
      `{ fg = ${JSON.stringify(theme.palette.foreground)}, bg = ${JSON.stringify(theme.palette.background)} }`,
    );
  });

  it("activates a generated Starship palette while preserving prompt layout", () => {
    const existing = `format = """\\
[](fg:blue)\\
$directory\\
[](fg:blue bg:surface)\\
$git_branch\\
$character"""
palette = "tokyo_night"

[palettes.tokyo_night]
background = "#1a1b26"
surface = "#414868"
blue = "#7aa2f7"
purple = "#bb9af7"

[git_branch]
style = "bold bg:surface fg:purple"
`;
    const updated = updateStarshipConfig(existing, theme);
    const parsed = parse(updated) as Record<string, unknown>;
    const palettes = parsed.palettes as Record<string, Record<string, string>>;

    expect(parsed.palette).toBe("theme_picker");
    expect(parsed.format).toContain("[](fg:blue)");
    expect(updated.match(/^palette\s*=/gm)).toHaveLength(1);
    expect(palettes.tokyo_night.blue).toBe("#7aa2f7");
    expect(palettes.theme_picker.blue).toBe(theme.palette.blue);
    expect(palettes.theme_picker.purple).toBe(theme.palette.magenta);
    expect(palettes.theme_picker.surface).toBe(theme.palette.lighter_background);
    expect(updateStarshipConfig(updated, theme)).toBe(updated);
  });

  it("repairs the palette line injected into a multiline format by older builds", () => {
    const broken = `format = """\\
palette = "theme_picker"

[](fg:blue)\\
$directory"""

palette = "tokyo_night"

[palettes.tokyo_night]
blue = "#7aa2f7"

[palettes.theme_picker]
blue = "#509475"
`;
    const updated = updateStarshipConfig(broken, theme);
    const parsed = parse(updated) as Record<string, unknown>;

    expect(parsed.palette).toBe("theme_picker");
    expect(parsed.format).not.toContain('palette = "theme_picker"');
    expect(parsed.format).toBe("[](fg:blue)$directory");
    expect(updated.match(/^palette\s*=/gm)).toHaveLength(1);
  });

  it("creates a valid Yazi flavor with theme-colored text and selects it", () => {
    const flavor = renderYaziFlavor(theme);
    const parsedFlavor = parse(flavor) as Record<string, Record<string, unknown>>;
    const updated = updateYaziThemeConfig(
      `#:schema https://yazi-rs.github.io/schemas/theme.json\n\n[flavor]\ndark = "tokyo-night"\nlight = "tokyo-night"\n`,
    );
    const parsedTheme = parse(updated) as Record<string, Record<string, string>>;

    expect((parsedFlavor.app.overall as Record<string, string>).bg).toBe(theme.palette.background);
    expect((parsedFlavor.mgr.cwd as Record<string, string>).fg).toBe(theme.palette.cyan);
    expect((parsedFlavor.help.action as Record<string, string>).fg).toBe(theme.palette.foreground);
    expect(parsedTheme.flavor).toEqual({ dark: "theme-picker", light: "theme-picker" });
    expect(renderYaziTmTheme(theme)).toContain(
      `<key>foreground</key><string>${theme.palette.foreground}</string>`,
    );
    expect(updateYaziThemeConfig(updated)).toBe(updated);
  });
});
