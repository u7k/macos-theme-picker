import { readFile } from "node:fs/promises";
import path from "node:path";
import { parse as parseToml } from "smol-toml";
import YAML from "yaml";
import { describe, expect, it } from "vitest";
import { validatePalette } from "../src/lib/palette";
import {
  renderAlacrittyTheme,
  renderITermDynamicProfile,
  renderKittyTheme,
  renderTerminalAppleScript,
  renderTerminalRestoreAppleScript,
  normalizeTerminalAppleColor,
  renderWarpTheme,
  renderWezTermModule,
  terminalAnsiColors,
  updateAlacrittyImport,
  updateWezTermConfig,
} from "../src/lib/terminal-theme";
import type { ThemeDefinition } from "../src/types/theme";

async function bundledTheme(id: string): Promise<ThemeDefinition> {
  const directory = path.resolve("assets", "themes", id);
  const source = parseToml(await readFile(path.join(directory, "colors.toml"), "utf8")) as Record<
    string,
    unknown
  >;
  return {
    id,
    name: id === "tokyo-night" ? "Tokyo Night" : id,
    mode: source.mode === "light" ? "light" : "dark",
    source: "builtin",
    palette: validatePalette(source),
    previewPath: path.join(directory, "preview.png"),
    directory,
  };
}

describe("terminal theme generation", () => {
  it("maps ANSI 0-15 to the canonical terminal palette", async () => {
    const { palette } = await bundledTheme("tokyo-night");
    expect(terminalAnsiColors(palette)).toEqual([
      "#1a1b26",
      "#f7768e",
      "#9ece6a",
      "#e0af68",
      "#7aa2f7",
      "#ad8ee6",
      "#449dab",
      "#a9b1d6",
      "#414868",
      "#ff7a93",
      "#b9f27c",
      "#ff9e64",
      "#7da6ff",
      "#bb9af7",
      "#0db9d7",
      "#c0caf5",
    ]);
  });

  it("renders Warp with the same normal, bright, cursor, and mode roles", async () => {
    const theme = await bundledTheme("tokyo-night");
    const output = YAML.parse(renderWarpTheme(theme));

    expect(output).toMatchObject({
      name: "Theme Picker — Tokyo Night",
      accent: "#7aa2f7",
      cursor: "#c0caf5",
      background: "#1a1b26",
      foreground: "#a9b1d6",
      details: "darker",
      terminal_colors: {
        normal: {
          black: "#1a1b26",
          red: "#f7768e",
          green: "#9ece6a",
          yellow: "#e0af68",
          blue: "#7aa2f7",
          magenta: "#ad8ee6",
          cyan: "#449dab",
          white: "#a9b1d6",
        },
        bright: {
          black: "#414868",
          red: "#ff7a93",
          green: "#b9f27c",
          yellow: "#ff9e64",
          blue: "#7da6ff",
          magenta: "#bb9af7",
          cyan: "#0db9d7",
          white: "#c0caf5",
        },
      },
    });
  });

  it("themes the active macOS Terminal profile and every open tab without duplicating a profile", async () => {
    const script = renderTerminalAppleScript(await bundledTheme("tokyo-night"));
    expect(script).toContain("set themeSettings to default settings");
    expect(script).not.toContain("duplicate");
    expect(script).toContain("repeat with terminalTab in tabs of terminalWindow");
    expect(script).toContain("set current settings of terminalTab to themeSettings");
  });

  it("validates Terminal color snapshots and renders a reversible restore script", () => {
    expect(normalizeTerminalAppleColor("0, 12089, 65535\n")).toBe("0, 12089, 65535");
    expect(() => normalizeTerminalAppleColor("0, nope, 65535")).toThrow("invalid color value");
    expect(() => normalizeTerminalAppleColor("0, 0, 70000")).toThrow("invalid color value");

    const script = renderTerminalRestoreAppleScript({
      defaultProfile: 'User "Default"',
      startupProfile: "Basic",
      background: "0, 0, 0",
      foreground: "12089, 65535, 4651",
      bold: "0, 65535, 0",
      cursor: "14422, 65535, 7829",
    });
    expect(script).toContain('settings set "User \\"Default\\""');
    expect(script).toContain("set background color of restoredSettings to {0, 0, 0}");
    expect(script).toContain('set startup settings to settings set "Basic"');
    expect(script).toContain("set current settings of terminalTab to restoredSettings");
  });

  it("renders the canonical palette for Alacritty, Kitty, WezTerm, and iTerm2", async () => {
    const theme = await bundledTheme("tokyo-night");
    const alacritty = renderAlacrittyTheme(theme);
    const kitty = renderKittyTheme(theme);
    const wezterm = renderWezTermModule(theme);
    const iterm = JSON.parse(renderITermDynamicProfile(theme, "TEST-GUID"));

    expect(alacritty).toContain('[colors.normal]\nblack = "#1a1b26"');
    expect(alacritty).toContain('[colors.bright]\nblack = "#414868"');
    expect(kitty).toContain("color0 #1a1b26");
    expect(kitty).toContain("color15 #c0caf5");
    expect(wezterm).toContain('background = "#1a1b26"');
    expect(wezterm).toContain('brights = { "#414868"');
    expect(iterm.Profiles[0]).toMatchObject({
      Name: "Theme Picker — Tokyo Night",
      Guid: "TEST-GUID",
    });
    expect(iterm.Profiles[0]["Ansi 0 Color"]["Red Component"]).toBeCloseTo(26 / 255);
  });

  it("preserves existing terminal configuration while installing managed hooks", () => {
    const alacritty = updateAlacrittyImport(
      '[general]\nimport = ["base.toml"]\nlive_config_reload = true\n\n[window]\nopacity = 0.9\n',
      "/tmp/theme-picker.toml",
    );
    expect(alacritty).toContain('import = ["base.toml","/tmp/theme-picker.toml"]');
    expect(alacritty).toContain("live_config_reload = true");
    expect(alacritty).toContain("[window]\nopacity = 0.9");

    const wezterm = updateWezTermConfig(
      "local wezterm = require 'wezterm'\nlocal config = wezterm.config_builder()\nconfig.font_size = 14\nreturn config\n",
    );
    expect(wezterm).toContain("config.font_size = 14");
    expect(wezterm.indexOf("apply_to_config(config)")).toBeLessThan(wezterm.indexOf("return config"));
    expect(updateWezTermConfig(wezterm).match(/BEGIN THEME PICKER/g)).toHaveLength(1);
  });
});
