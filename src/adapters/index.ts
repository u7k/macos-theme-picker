import { environment } from "@raycast/api";
import { readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applyEdits, modify, parse as parseJsonc } from "jsonc-parser/lib/esm/main.js";
import { parse as parseToml } from "smol-toml";
import type { ThemeAdapter, ThemeTarget } from "../types/integration";
import type { ThemeDefinition, ThemePalette } from "../types/theme";
import { renderXcodeTheme, xcodePreferences, xcodeWorkspaceTheme, xcodeRecipeId } from "../lib/xcode-theme";
import { nearestMacAccent } from "../lib/colors";
import { atomicWrite, ensureDirectory, pathExists } from "../lib/fs";
import { commandExists, runFile } from "../lib/process";
import { getSnapshotValue, restoreSnapshotFiles, snapshotFile, snapshotValue } from "../lib/snapshots";
import { loadCustomIntegrationAdapters } from "../lib/custom-integrations";
import {
  CHROME_EXTENSIONS_URL,
  CHROME_THEME_SETUP_INSTRUCTIONS,
  chromeThemeDirectory,
  renderChromeTheme,
} from "../lib/chrome-theme";
import {
  captureCodexThemeState,
  restoreCodexThemeConfig,
  updateCodexThemeConfig,
  type CodexThemeTextSnapshot,
} from "../lib/codex-theme";
import {
  captureAntigravityThemeState,
  restoreAntigravityThemeConfig,
  updateAntigravityThemeConfig,
  type AntigravityThemeSnapshot,
} from "../lib/antigravity-theme";
import { nearestIStatTheme, renderIStatThemeDictionary } from "../lib/istat-theme";
import { renderVicinaeTheme, vicinaeThemePath } from "../lib/vicinae-theme";
import {
  renderNeovimTheme,
  renderYaziFlavor,
  renderYaziTmTheme,
  updateStarshipConfig,
  updateYaziThemeConfig,
} from "../lib/tui-theme";
import {
  renderAlacrittyTheme,
  renderITermDynamicProfile,
  renderKittyTheme,
  renderTerminalAppleScript,
  renderTerminalRestoreAppleScript,
  renderWarpTheme,
  renderWezTermModule,
  normalizeTerminalAppleColor,
  terminalAnsiColors,
  updateAlacrittyImport,
  updateWezTermConfig,
} from "../lib/terminal-theme";

const home = os.homedir();
const ITERM_PROFILE_GUID = "8A679D77-6F2B-4BCB-A823-4E93237A93C5";

const TARGETS: Array<Omit<ThemeTarget, "detected"> & { detect: () => Promise<boolean> }> = [
  {
    id: "vicinae",
    name: "Vicinae",
    kind: "gui",
    group: "system",
    detail: "Custom launcher palette",
    detect: async () => (await appExists("Vicinae.app")) || (await commandExists("vicinae")),
  },
  {
    id: "appearance",
    name: "macOS Appearance",
    kind: "system",
    group: "system",
    detail: "Light or dark mode",
    icon: "Finder",
    detect: async () => true,
  },
  {
    id: "accent",
    name: "macOS Accent Color",
    kind: "system",
    group: "system",
    detail: "Nearest system accent color",
    icon: "System Settings",
    detect: async () => true,
  },
  {
    id: "wallpaper",
    name: "Desktop Wallpaper",
    kind: "system",
    group: "system",
    detail: "Theme wallpaper",
    icon: "Finder",
    detect: async () => true,
  },
  {
    id: "istat-menus",
    name: "iStat Menus",
    kind: "gui",
    group: "system",
    detail: "Nearest native menu color (version 7)",
    icon: "iStat Menus",
    restartRequired: true,
    detect: detectIStatMenus7,
  },
  {
    id: "chrome",
    name: "Google Chrome",
    kind: "gui",
    group: "browser",
    detail: "Load unpacked once, then Reload after changes",
    icon: "Google Chrome",
    detect: () => appExists("Google Chrome.app"),
  },
  {
    id: "terminal",
    name: "Terminal",
    kind: "gui",
    group: "terminal",
    detail: "System profile and open tabs",
    icon: "Terminal",
    detect: () => appExists("Terminal.app", true),
  },
  {
    id: "warp",
    name: "Warp",
    kind: "gui",
    group: "terminal",
    detail: "Custom YAML theme",
    icon: "Warp",
    detect: () => appExists("Warp.app"),
  },
  {
    id: "ghostty",
    name: "Ghostty",
    kind: "gui",
    group: "terminal",
    detail: "Custom theme and managed include",
    icon: "Ghostty",
    detect: () => appExists("Ghostty.app"),
  },
  {
    id: "iterm2",
    name: "iTerm2",
    kind: "gui",
    group: "terminal",
    detail: "Dynamic color profile",
    restartRequired: true,
    detect: () => appExistsAny(["iTerm.app", "iTerm2.app"]),
  },
  {
    id: "alacritty",
    name: "Alacritty",
    kind: "gui",
    group: "terminal",
    detail: "Imported TOML color scheme",
    detect: () =>
      appExists("Alacritty.app").then(async (found) => found || (await commandExists("alacritty"))),
  },
  {
    id: "kitty",
    name: "Kitty",
    kind: "gui",
    group: "terminal",
    detail: "Included color configuration",
    detect: () =>
      appExistsAny(["kitty.app", "Kitty.app"]).then(async (found) => found || (await commandExists("kitty"))),
  },
  {
    id: "wezterm",
    name: "WezTerm",
    kind: "gui",
    group: "terminal",
    detail: "Managed Lua color module",
    detect: () => appExists("WezTerm.app").then(async (found) => found || (await commandExists("wezterm"))),
  },
  {
    id: "vscode",
    name: "Visual Studio Code",
    kind: "gui",
    group: "developer",
    detail: "Local color theme extension",
    icon: "Visual Studio Code",
    restartRequired: true,
    detect: () => appExists("Visual Studio Code.app"),
  },
  {
    id: "cursor",
    name: "Cursor",
    kind: "gui",
    group: "developer",
    detail: "Local color theme extension",
    icon: "Cursor",
    restartRequired: true,
    detect: () => appExists("Cursor.app"),
  },
  {
    id: "xcode",
    name: "Xcode",
    kind: "gui",
    group: "developer",
    detail: "Font and color theme",
    icon: "Xcode",
    restartRequired: true,
    detect: () => appExists("Xcode.app"),
  },
  {
    id: "antigravity",
    name: "Antigravity",
    kind: "gui",
    group: "developer",
    detail: "Desktop app background, text, and accent colors",
    icon: "Antigravity",
    detect: detectAntigravity,
  },
  {
    id: "codex-app",
    name: "Codex",
    kind: "gui",
    group: "developer",
    detail: "Custom UI palette and matching code theme",
    icon: "ChatGPT",
    restartRequired: true,
    detect: () => appExistsAny(["ChatGPT.app", "Codex.app"]),
  },
  {
    id: "nvim",
    name: "Neovim",
    kind: "tui",
    group: "tui",
    detail: "Managed Lua highlight file",
    restartRequired: true,
    detect: () => commandExists("nvim"),
  },
  {
    id: "starship",
    name: "Starship",
    kind: "tui",
    group: "tui",
    detail: "Active prompt palette",
    detect: () => commandExists("starship"),
  },
  {
    id: "yazi",
    name: "Yazi",
    kind: "tui",
    group: "tui",
    detail: "Generated flavor and text colors",
    restartRequired: true,
    detect: () => commandExists("yazi"),
  },
  {
    id: "btop",
    name: "btop",
    kind: "tui",
    group: "tui",
    detail: "Generated btop theme",
    detect: () => commandExists("btop"),
  },
];

export async function detectTargets(): Promise<ThemeTarget[]> {
  return Promise.all(TARGETS.map(async ({ detect, ...target }) => ({ ...target, detected: await detect() })));
}

export async function buildAdapters(): Promise<ThemeAdapter[]> {
  const targets = await detectTargets();
  const builtIn: ThemeAdapter[] = targets.map((target) => ({
    target,
    apply: (theme) => applyTarget(target, theme),
    restore: () => restoreTarget(target),
  }));
  return [...builtIn, ...(await loadCustomIntegrationAdapters())];
}

async function applyTarget(target: ThemeTarget, theme: ThemeDefinition) {
  if (!target.detected) return result(target, "skipped", "Not installed");
  try {
    switch (target.id) {
      case "vicinae":
        return await applyVicinae(target, theme);
      case "appearance":
        await applyAppearance(theme);
        break;
      case "accent":
        await applyAccent(theme);
        break;
      case "wallpaper":
        await applyWallpaper(theme);
        break;
      case "istat-menus":
        await applyIStatMenus(theme);
        break;
      case "chrome":
        return await applyChrome(target, theme);
      case "terminal":
        await applyTerminal(theme);
        break;
      case "warp":
        await applyWarp(theme);
        break;
      case "ghostty":
        await applyGhostty(theme);
        break;
      case "iterm2":
        await applyITerm2(theme);
        break;
      case "alacritty":
        await applyAlacritty(theme);
        break;
      case "kitty":
        await applyKitty(theme);
        break;
      case "wezterm":
        await applyWezTerm(theme);
        break;
      case "vscode":
        await applyCodeTheme(theme, "vscode");
        break;
      case "cursor":
        await applyCodeTheme(theme, "cursor");
        break;
      case "xcode":
        await applyXcode(theme);
        break;
      case "antigravity":
        await applyAntigravity(theme);
        break;
      case "codex-app":
        await applyCodexApp(theme);
        break;
      case "nvim":
        await applyNeovim(theme);
        break;
      case "starship":
        await applyStarship(theme);
        break;
      case "yazi":
        await applyYazi(theme);
        break;
      case "btop":
        await applyBtop(theme);
        break;
      default:
        throw new Error(`Unsupported target: ${target.id}`);
    }
    return result(
      target,
      "applied",
      target.restartRequired ? "Applied; restart the app to finish" : "Applied",
      target.restartRequired,
    );
  } catch (error) {
    return result(target, "failed", error instanceof Error ? error.message : String(error));
  }
}

async function restoreTarget(target: ThemeTarget) {
  try {
    if (target.id === "appearance") await restoreAppearance();
    else if (target.id === "accent") await restoreAccent();
    else if (target.id === "wallpaper") await restoreWallpaper();
    else if (target.id === "chrome") return await restoreChrome(target);
    else if (target.id === "istat-menus") await restoreIStatMenus();
    else if (target.id === "terminal") await restoreTerminal();
    else if (target.id === "iterm2") {
      await restoreITerm2();
      return result(target, "applied", "Restored original iTerm2 profile");
    } else if (target.id === "xcode") {
      await restoreSnapshotFiles("xcode");
      for (const [key, preference] of Object.entries(xcodePreferences)) {
        const original = await getSnapshotValue("xcode", key);
        if (original === undefined) continue;
        if (original !== null)
          await runFile("/usr/bin/defaults", [
            "write",
            "com.apple.dt.Xcode",
            preference,
            "-string",
            original,
          ]);
        else if ((await defaultsRead("com.apple.dt.Xcode", preference)) !== null)
          await runFile("/usr/bin/defaults", ["delete", "com.apple.dt.Xcode", preference]);
      }
      const workspace = await getSnapshotValue("xcode", "workspaceThemeSettings");
      if (workspace === null && (await defaultsRead("com.apple.dt.Xcode", xcodeWorkspaceKey)) !== null)
        await runFile("/usr/bin/defaults", ["delete", "com.apple.dt.Xcode", xcodeWorkspaceKey]);
      else if (typeof workspace === "string")
        await writeXcodeWorkspaceSettings(Buffer.from(workspace, "base64"));
      return result(target, "applied", "Restored original Xcode theme; reopen Xcode to finish", true);
    } else if (target.id === "antigravity") {
      await restoreAntigravity();
      return result(target, "applied", "Restored original Antigravity theme");
    } else if (target.id === "codex-app") {
      await restoreCodexApp();
      return result(target, "applied", "Restored original Codex theme", true);
    } else {
      const count = await restoreSnapshotFiles(target.id);
      if (target.id === "vicinae")
        return result(target, "applied", "Restored original Vicinae files; restart Vicinae to finish", true);
      if (target.id === "btop") await reloadBtop();
      if (target.id === "kitty") await reloadKitty();
      return result(
        target,
        "applied",
        count ? `Restored ${count} file${count === 1 ? "" : "s"}` : "Nothing to restore",
      );
    }
    return result(target, "applied", "Restored original setting");
  } catch (error) {
    return result(target, "failed", error instanceof Error ? error.message : String(error));
  }
}

async function appExists(appName: string, systemUtilities = false): Promise<boolean> {
  const candidates = [path.join("/Applications", appName), path.join(home, "Applications", appName)];
  if (systemUtilities) candidates.push(path.join("/System/Applications/Utilities", appName));
  return (await Promise.all(candidates.map(pathExists))).some(Boolean);
}

async function applyVicinae(target: ThemeTarget, theme: ThemeDefinition) {
  const directory = path.join(process.env.XDG_CONFIG_HOME ?? path.join(home, ".config"), "vicinae");
  const themePath = vicinaeThemePath(home);
  await snapshotFile("vicinae", themePath);
  await snapshotFile("vicinae", path.join(directory, "settings.json"));
  await atomicWrite(themePath, renderVicinaeTheme(theme));
  const candidates = [
    path.join("/Applications", "Vicinae.app", "Contents", "MacOS", "vicinae-cli"),
    path.join(home, "Applications", "Vicinae.app", "Contents", "MacOS", "vicinae-cli"),
    "/opt/homebrew/bin/vicinae",
    "/usr/local/bin/vicinae",
    ...(process.env.PATH ?? "")
      .split(path.delimiter)
      .filter(Boolean)
      .map((entry) => path.join(entry, "vicinae")),
  ];
  try {
    const executable = await firstExistingPath(candidates);
    await runFile(executable, ["theme", "set", "theme-picker"]);
    return result(target, "applied", "Applied Vicinae palette");
  } catch (error) {
    return {
      ...result(target, "applied", "Theme saved; open Vicinae and select Theme Picker in its theme picker"),
      actionRequired: true,
      followUp: {
        revealPath: themePath,
        copyPath: path.dirname(themePath),
        instructions: `Automatic activation failed: ${error instanceof Error ? error.message : String(error)}\nStart Vicinae, then run: vicinae theme set theme-picker\nIf the theme is not listed, restart Vicinae and try again.`,
      },
    };
  }
}

async function appExistsAny(appNames: string[]): Promise<boolean> {
  return (await Promise.all(appNames.map((appName) => appExists(appName)))).some(Boolean);
}

async function detectIStatMenus7(): Promise<boolean> {
  const candidates = [
    path.join("/Applications", "iStat Menus.app"),
    path.join(home, "Applications", "iStat Menus.app"),
  ];
  for (const applicationPath of candidates) {
    if (!(await pathExists(applicationPath))) continue;
    try {
      const version = (
        await runFile("/usr/libexec/PlistBuddy", [
          "-c",
          "Print :CFBundleShortVersionString",
          path.join(applicationPath, "Contents", "Info.plist"),
        ])
      ).stdout.trim();
      return /^7(?:\.|$)/.test(version);
    } catch {
      return false;
    }
  }
  return false;
}

async function applyChrome(target: ThemeTarget, theme: ThemeDefinition) {
  const directory = chromeThemeDirectory(environment.supportPath);
  const manifestPath = path.join(directory, "manifest.json");
  const firstSetup = !(await pathExists(manifestPath));
  await ensureDirectory(directory);
  await atomicWrite(manifestPath, renderChromeTheme(theme));

  try {
    await runFile("/usr/bin/open", ["-R", manifestPath]);
    await wait(900);
  } catch {
    // The result screen still exposes the generated file and setup instructions.
  }

  let opened = true;
  try {
    await openChromeExtensions();
  } catch {
    opened = false;
  }

  return {
    targetId: target.id,
    targetName: target.name,
    status: "applied" as const,
    message: firstSetup
      ? "First setup: click Load unpacked and choose the revealed chrome-theme folder"
      : opened
        ? "Theme files updated; click Reload on Theme Picker — Chrome"
        : "Theme files updated; open chrome://extensions manually and click Reload",
    actionRequired: true,
    followUp: {
      openUrl: CHROME_EXTENSIONS_URL,
      application: "Google Chrome",
      revealPath: manifestPath,
      copyPath: directory,
      instructions: `${CHROME_THEME_SETUP_INSTRUCTIONS}\n\nTheme folder:\n${directory}`,
    },
  };
}

async function restoreChrome(target: ThemeTarget) {
  let opened = true;
  try {
    await openChromeExtensions();
  } catch {
    opened = false;
  }
  return {
    targetId: target.id,
    targetName: target.name,
    status: "applied" as const,
    message: opened
      ? "Remove Theme Picker — Chrome to return to Chrome's default theme"
      : "Open chrome://extensions and remove Theme Picker — Chrome",
    actionRequired: true,
    followUp: {
      openUrl: CHROME_EXTENSIONS_URL,
      application: "Google Chrome",
      revealPath: path.join(chromeThemeDirectory(environment.supportPath), "manifest.json"),
      copyPath: chromeThemeDirectory(environment.supportPath),
      instructions: CHROME_THEME_SETUP_INSTRUCTIONS,
    },
  };
}

async function openChromeExtensions(): Promise<void> {
  await runFile("/usr/bin/open", ["-a", "Google Chrome", CHROME_EXTENSIONS_URL]);
}

async function wait(milliseconds: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function result(
  target: ThemeTarget,
  status: "applied" | "skipped" | "failed",
  message: string,
  restartRequired = false,
) {
  return { targetId: target.id, targetName: target.name, status, message, restartRequired } as const;
}

async function defaultsRead(domain: string, key: string): Promise<string | null> {
  try {
    return (await runFile("/usr/bin/defaults", ["read", domain, key])).stdout.trim();
  } catch {
    return null;
  }
}

async function applyAppearance(theme: ThemeDefinition): Promise<void> {
  await snapshotValue("appearance", "AppleInterfaceStyle", await defaultsRead("-g", "AppleInterfaceStyle"));
  const dark = theme.mode === "dark" ? "true" : "false";
  await runFile(
    "/usr/bin/osascript",
    ["-e", `tell application "System Events" to tell appearance preferences to set dark mode to ${dark}`],
    60_000,
  );
}

async function restoreAppearance(): Promise<void> {
  const original = await getSnapshotValue("appearance", "AppleInterfaceStyle");
  const dark = original === "Dark" ? "true" : "false";
  await runFile(
    "/usr/bin/osascript",
    ["-e", `tell application "System Events" to tell appearance preferences to set dark mode to ${dark}`],
    60_000,
  );
}

async function applyAccent(theme: ThemeDefinition): Promise<void> {
  await snapshotValue("accent", "AppleAccentColor", await defaultsRead("-g", "AppleAccentColor"));
  await runFile("/usr/bin/defaults", [
    "write",
    "-g",
    "AppleAccentColor",
    "-int",
    String(nearestMacAccent(theme.palette.accent)),
  ]);
}

async function restoreAccent(): Promise<void> {
  const original = await getSnapshotValue("accent", "AppleAccentColor");
  if (original == null) await runFile("/usr/bin/defaults", ["delete", "-g", "AppleAccentColor"]);
  else await runFile("/usr/bin/defaults", ["write", "-g", "AppleAccentColor", "-int", original]);
}

async function applyWallpaper(theme: ThemeDefinition): Promise<void> {
  if (!theme.wallpaper) throw new Error("This theme has no wallpaper");
  const previous = await runFile("/usr/bin/osascript", [
    "-e",
    'tell application "System Events" to get picture of current desktop',
  ]);
  await snapshotValue("wallpaper", "picture", previous.stdout.trim());
  let wallpaperPath: string;
  if (theme.wallpaper.url.startsWith("file://")) {
    wallpaperPath = fileURLToPath(theme.wallpaper.url);
  } else {
    const directory = path.join(environment.supportPath, "wallpapers", theme.id);
    wallpaperPath = path.join(directory, path.basename(theme.wallpaper.filename));
    if (!(await pathExists(wallpaperPath))) {
      const response = await fetch(theme.wallpaper.url);
      if (!response.ok) throw new Error(`Wallpaper download failed (${response.status})`);
      const length = Number(response.headers.get("content-length") ?? 0);
      if (length > 50 * 1024 * 1024) throw new Error("Wallpaper is larger than 50 MB");
      await ensureDirectory(directory);
      await atomicWrite(wallpaperPath, Buffer.from(await response.arrayBuffer()));
    }
  }
  await runFile(
    "/usr/bin/osascript",
    [
      "-e",
      `tell application "System Events" to tell every desktop to set picture to POSIX file ${appleScriptString(wallpaperPath)}`,
    ],
    60_000,
  );
}

async function restoreWallpaper(): Promise<void> {
  const original = await getSnapshotValue("wallpaper", "picture");
  if (!original) throw new Error("No original wallpaper snapshot found");
  await runFile(
    "/usr/bin/osascript",
    [
      "-e",
      `tell application "System Events" to tell every desktop to set picture to POSIX file ${appleScriptString(original)}`,
    ],
    60_000,
  );
}

const ISTAT_MENUS_DOMAIN = "com.bjango.istatmenus.menubar.7";
const ISTAT_MENUS_PLIST = path.join(home, "Library", "Preferences", `${ISTAT_MENUS_DOMAIN}.plist`);

async function applyIStatMenus(theme: ThemeDefinition): Promise<void> {
  await snapshotValue(
    "istat-menus",
    "darkTheme",
    await readPlistValue(ISTAT_MENUS_PLIST, ":Menu:Theme:Dark"),
  );
  await snapshotValue(
    "istat-menus",
    "lightTheme",
    await readPlistValue(ISTAT_MENUS_PLIST, ":Menu:Theme:Light"),
  );
  const color = nearestIStatTheme(theme.palette.accent);
  await runFile("/usr/bin/defaults", [
    "write",
    ISTAT_MENUS_DOMAIN,
    "Menu",
    "-dict-add",
    "Theme",
    renderIStatThemeDictionary(color, color),
  ]);
}

async function restoreIStatMenus(): Promise<void> {
  const dark = (await getSnapshotValue("istat-menus", "darkTheme")) ?? "system";
  const light = (await getSnapshotValue("istat-menus", "lightTheme")) ?? "system";
  await runFile("/usr/bin/defaults", [
    "write",
    ISTAT_MENUS_DOMAIN,
    "Menu",
    "-dict-add",
    "Theme",
    renderIStatThemeDictionary(dark, light),
  ]);
}

async function readPlistValue(plistPath: string, keyPath: string): Promise<string | null> {
  if (!(await pathExists(plistPath))) return null;
  try {
    return (await runFile("/usr/libexec/PlistBuddy", ["-c", `Print ${keyPath}`, plistPath])).stdout.trim();
  } catch {
    return null;
  }
}

async function detectAntigravity(): Promise<boolean> {
  if (!(await pathExists(antigravityConfigPath()))) return false;
  const applicationRoots = ["/Applications", path.join(home, "Applications")];
  const installed = await Promise.all(
    applicationRoots.map((root) =>
      pathExists(path.join(root, "Antigravity.app", "Contents", "Resources", "app.asar")),
    ),
  );
  return installed.some(Boolean);
}

function antigravityConfigPath(): string {
  return path.join(home, ".gemini", "config", "config.json");
}

async function readAntigravityConfig(configPath: string): Promise<string> {
  if (!(await pathExists(configPath))) {
    throw new Error("Open the Antigravity desktop app once to create its configuration, then try again.");
  }
  return readFile(configPath, "utf8");
}

async function applyAntigravity(theme: ThemeDefinition): Promise<void> {
  const configPath = antigravityConfigPath();
  const existing = await readAntigravityConfig(configPath);
  const updated = updateAntigravityThemeConfig(existing, theme);
  await snapshotValue("antigravity", "configPath", configPath);
  await snapshotValue("antigravity", "themeState", JSON.stringify(captureAntigravityThemeState(existing)));
  await atomicWrite(configPath, updated);
}

async function restoreAntigravity(): Promise<void> {
  const configPath = (await getSnapshotValue("antigravity", "configPath")) ?? antigravityConfigPath();
  const serialized = await getSnapshotValue("antigravity", "themeState");
  if (!serialized) throw new Error("No original Antigravity theme snapshot found");
  const snapshot = JSON.parse(serialized) as AntigravityThemeSnapshot;
  const existing = await readAntigravityConfig(configPath);
  await atomicWrite(configPath, restoreAntigravityThemeConfig(existing, snapshot));
}

function codexConfigPath(): string {
  const configured = process.env.CODEX_HOME;
  const codexHome = configured ? resolveHomePath(configured) : path.join(home, ".codex");
  return path.join(codexHome, "config.toml");
}

async function applyCodexApp(theme: ThemeDefinition): Promise<void> {
  const configPath = codexConfigPath();
  const configExisted = await pathExists(configPath);
  const existing = configExisted ? await readFile(configPath, "utf8") : "";
  await snapshotValue("codex-app", "configPath", configPath);
  await snapshotValue("codex-app", "configExisted", String(configExisted));
  await snapshotValue("codex-app", "themeState", JSON.stringify(captureCodexThemeState(existing)));
  await atomicWrite(configPath, updateCodexThemeConfig(existing, theme));
}

async function restoreCodexApp(): Promise<void> {
  const configPath = (await getSnapshotValue("codex-app", "configPath")) ?? codexConfigPath();
  const serialized = await getSnapshotValue("codex-app", "themeState");
  if (!serialized) throw new Error("No original Codex theme snapshot found");
  const snapshot = JSON.parse(serialized) as CodexThemeTextSnapshot;
  const existing = (await pathExists(configPath)) ? await readFile(configPath, "utf8") : "";
  const restored = restoreCodexThemeConfig(existing, snapshot);
  const configExisted = await getSnapshotValue("codex-app", "configExisted");
  if (configExisted === "false" && !restored.trim()) await rm(configPath, { force: true });
  else await atomicWrite(configPath, restored);
}

async function applyTerminal(theme: ThemeDefinition): Promise<void> {
  const originalDefault = await runFile("/usr/bin/osascript", [
    "-e",
    'tell application "Terminal" to get name of default settings',
  ]);
  const originalStartup = await runFile("/usr/bin/osascript", [
    "-e",
    'tell application "Terminal" to get name of startup settings',
  ]);
  const originalBackground = await readTerminalColor("background color");
  const originalForeground = await readTerminalColor("normal text color");
  const originalBold = await readTerminalColor("bold text color");
  const originalCursor = await readTerminalColor("cursor color");
  await snapshotValue("terminal", "default", originalDefault.stdout.trim());
  await snapshotValue("terminal", "startup", originalStartup.stdout.trim());
  await snapshotValue("terminal", "background", originalBackground);
  await snapshotValue("terminal", "foreground", originalForeground);
  await snapshotValue("terminal", "bold", originalBold);
  await snapshotValue("terminal", "cursor", originalCursor);
  await runFile("/usr/bin/osascript", ["-e", renderTerminalAppleScript(theme)], 60_000);
}

async function restoreTerminal(): Promise<void> {
  const originalDefault = await getSnapshotValue("terminal", "default");
  const originalStartup = await getSnapshotValue("terminal", "startup");
  const originalBackground = await getSnapshotValue("terminal", "background");
  const originalForeground = await getSnapshotValue("terminal", "foreground");
  const originalBold = await getSnapshotValue("terminal", "bold");
  const originalCursor = await getSnapshotValue("terminal", "cursor");
  if (!originalDefault || !originalStartup) throw new Error("No original Terminal profile snapshot found");
  if (!originalBackground || !originalForeground || !originalBold || !originalCursor)
    throw new Error(
      "The original Terminal color snapshot is incomplete; apply a theme once before restoring",
    );
  const script = renderTerminalRestoreAppleScript({
    defaultProfile: originalDefault,
    startupProfile: originalStartup,
    background: originalBackground,
    foreground: originalForeground,
    bold: originalBold,
    cursor: originalCursor,
  });
  await runFile("/usr/bin/osascript", ["-e", script], 60_000);
}

async function readTerminalColor(property: string): Promise<string> {
  const value = await runFile("/usr/bin/osascript", [
    "-e",
    `tell application "Terminal" to get ${property} of default settings`,
  ]);
  return normalizeTerminalAppleColor(value.stdout);
}

async function applyWarp(theme: ThemeDefinition): Promise<void> {
  const themePath = path.join(home, ".warp", "themes", `theme-picker-${theme.id}.yaml`);
  const settingsPath = path.join(home, ".warp", "settings.toml");
  await snapshotFile("warp", themePath);
  await snapshotFile("warp", settingsPath);
  await atomicWrite(themePath, renderWarpTheme(theme));
  const existing = (await pathExists(settingsPath)) ? await readFile(settingsPath, "utf8") : "";
  if (existing) parseToml(existing);
  const block = `[appearance.themes]\ntheme = { custom = { name = ${tomlString(`Theme Picker — ${theme.name}`)}, path = ${tomlString(themePath)} } }\n`;
  const next = replaceTomlSection(existing, "appearance.themes", block);
  await atomicWrite(settingsPath, next);
}

async function applyGhostty(theme: ThemeDefinition): Promise<void> {
  const themeName = `theme-picker-${theme.id}`;
  const themePath = path.join(home, ".config", "ghostty", "themes", themeName);
  const configPath = path.join(home, ".config", "ghostty", "config");
  await snapshotFile("ghostty", themePath);
  await snapshotFile("ghostty", configPath);
  const p = theme.palette;
  const lines = [
    `background = ${p.background}`,
    `foreground = ${p.foreground}`,
    `cursor-color = ${p.bright_foreground}`,
    `selection-background = ${p.selection}`,
    `selection-foreground = ${p.bright_foreground}`,
    ...terminalAnsiColors(p).map((color, index) => `palette = ${index}=${color}`),
  ];
  await atomicWrite(themePath, `${lines.join("\n")}\n`);
  const existing = (await pathExists(configPath)) ? await readFile(configPath, "utf8") : "";
  const next = replaceManagedBlock(existing, "GHOSTTY", `theme = ${themeName}`);
  await atomicWrite(configPath, next);
  try {
    await runFile("/usr/bin/osascript", ["-e", 'tell application "Ghostty" to reload configuration']);
  } catch {
    // Older Ghostty versions load the generated theme on the next launch.
  }
}

async function applyITerm2(theme: ThemeDefinition): Promise<void> {
  const profilePath = path.join(
    home,
    "Library",
    "Application Support",
    "iTerm2",
    "DynamicProfiles",
    "theme-picker.json",
  );
  await snapshotFile("iterm2", profilePath);
  await snapshotValue(
    "iterm2",
    "defaultProfileGuid",
    await defaultsRead("com.googlecode.iterm2", "Default Bookmark Guid"),
  );
  await atomicWrite(profilePath, renderITermDynamicProfile(theme, ITERM_PROFILE_GUID));
  await runFile("/usr/bin/defaults", [
    "write",
    "com.googlecode.iterm2",
    "Default Bookmark Guid",
    "-string",
    ITERM_PROFILE_GUID,
  ]);
}

async function restoreITerm2(): Promise<void> {
  const original = await getSnapshotValue("iterm2", "defaultProfileGuid");
  await restoreSnapshotFiles("iterm2");
  if (original == null)
    await runFile("/usr/bin/defaults", ["delete", "com.googlecode.iterm2", "Default Bookmark Guid"]);
  else
    await runFile("/usr/bin/defaults", [
      "write",
      "com.googlecode.iterm2",
      "Default Bookmark Guid",
      "-string",
      original,
    ]);
}

async function applyAlacritty(theme: ThemeDefinition): Promise<void> {
  const directory = path.join(home, ".config", "alacritty");
  const themePath = path.join(directory, "theme-picker.toml");
  const configPath = await firstExistingPath([
    path.join(process.env.XDG_CONFIG_HOME ?? path.join(home, ".config"), "alacritty", "alacritty.toml"),
    path.join(process.env.XDG_CONFIG_HOME ?? path.join(home, ".config"), "alacritty.toml"),
    path.join(home, ".config", "alacritty", "alacritty.toml"),
    path.join(home, ".alacritty.toml"),
  ]);
  await snapshotFile("alacritty", themePath);
  await snapshotFile("alacritty", configPath);
  await atomicWrite(themePath, renderAlacrittyTheme(theme));
  const existing = (await pathExists(configPath)) ? await readFile(configPath, "utf8") : "";
  await atomicWrite(configPath, updateAlacrittyImport(existing, themePath));
}

async function applyKitty(theme: ThemeDefinition): Promise<void> {
  const directory = path.join(process.env.XDG_CONFIG_HOME ?? path.join(home, ".config"), "kitty");
  const themePath = path.join(directory, "theme-picker.conf");
  const configPath = path.join(directory, "kitty.conf");
  await snapshotFile("kitty", themePath);
  await snapshotFile("kitty", configPath);
  await atomicWrite(themePath, renderKittyTheme(theme));
  const existing = (await pathExists(configPath)) ? await readFile(configPath, "utf8") : "";
  await atomicWrite(configPath, replaceManagedBlock(existing, "KITTY", "include theme-picker.conf"));
  await reloadKitty();
}

async function reloadKitty(): Promise<void> {
  try {
    await runFile("/usr/bin/pkill", ["-USR1", "kitty"]);
  } catch {
    // No running Kitty process is a valid state.
  }
}

async function applyWezTerm(theme: ThemeDefinition): Promise<void> {
  const modulePath = path.join(home, ".config", "wezterm", "theme-picker.lua");
  const configPath = await firstExistingPath([
    process.env.WEZTERM_CONFIG_FILE ?? "",
    path.join(process.env.XDG_CONFIG_HOME ?? path.join(home, ".config"), "wezterm", "wezterm.lua"),
    path.join(home, ".config", "wezterm", "wezterm.lua"),
    path.join(home, ".wezterm.lua"),
  ]);
  await snapshotFile("wezterm", modulePath);
  await snapshotFile("wezterm", configPath);
  await atomicWrite(modulePath, renderWezTermModule(theme));
  const existing = (await pathExists(configPath)) ? await readFile(configPath, "utf8") : "";
  await atomicWrite(configPath, updateWezTermConfig(existing));
}

async function firstExistingPath(candidates: string[]): Promise<string> {
  const unique = [...new Set(candidates.filter(Boolean))];
  for (const candidate of unique) if (await pathExists(candidate)) return candidate;
  return unique[0];
}

async function applyCodeTheme(theme: ThemeDefinition, product: "vscode" | "cursor"): Promise<void> {
  const isCode = product === "vscode";
  const targetId = product;
  const userDirectory = path.join(home, "Library", "Application Support", isCode ? "Code" : "Cursor", "User");
  const settingsPath = path.join(userDirectory, "settings.json");
  const extensionDirectory = path.join(
    home,
    isCode ? ".vscode" : ".cursor",
    "extensions",
    "theme-picker.local-1.0.0",
  );
  const packagePath = path.join(extensionDirectory, "package.json");
  const themePath = path.join(extensionDirectory, "themes", `${theme.id}.json`);
  await snapshotFile(targetId, settingsPath);
  await snapshotFile(targetId, packagePath);
  await snapshotFile(targetId, themePath);
  const themeLabel = `Theme Picker — ${theme.name}`;
  const packageJson = {
    name: "theme-picker-local",
    displayName: "Theme Picker",
    publisher: "local",
    version: "1.0.0",
    engines: { vscode: "^1.85.0" },
    categories: ["Themes"],
    contributes: {
      themes: [
        {
          label: themeLabel,
          uiTheme: theme.mode === "dark" ? "vs-dark" : "vs",
          path: `./themes/${theme.id}.json`,
        },
      ],
    },
  };
  await atomicWrite(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);
  await atomicWrite(themePath, `${JSON.stringify(renderCodeTheme(theme), null, 2)}\n`);
  const existing = (await pathExists(settingsPath)) ? await readFile(settingsPath, "utf8") : "{}\n";
  const errors: Parameters<typeof parseJsonc>[1] = [];
  parseJsonc(existing, errors, { allowTrailingComma: true, disallowComments: false });
  if (errors.length)
    throw new Error(`${product === "vscode" ? "VS Code" : "Cursor"} settings.json contains invalid JSON`);
  const edits = modify(existing, ["workbench.colorTheme"], themeLabel, {
    formattingOptions: { insertSpaces: true, tabSize: 2 },
  });
  await atomicWrite(settingsPath, applyEdits(existing, edits));
}

const xcodeWorkspaceKey = "DVTWorkspaceThemeSettings";

async function writeXcodeWorkspaceSettings(data: Buffer) {
  await runFile("/usr/bin/defaults", [
    "write",
    "com.apple.dt.Xcode",
    xcodeWorkspaceKey,
    "-data",
    data.toString("hex"),
  ]);
}

async function applyXcode(theme: ThemeDefinition): Promise<void> {
  const name = `Theme Picker — ${theme.name.replaceAll("/", "-")}`.normalize("NFC");
  const directory = path.join(home, "Library/Developer/Xcode/UserData/FontAndColorThemes");
  const bundle = await firstExistingPath([
    "/Applications/Xcode.app",
    path.join(home, "Applications/Xcode.app"),
  ]);
  const version = await readPlistValue(
    path.join(bundle, "Contents/Info.plist"),
    "CFBundleShortVersionString",
  );
  const modern = Number.parseInt(version ?? "", 10) >= 27;
  if (modern) {
    const preferencePath = path.join(home, "Library/Preferences/com.apple.dt.Xcode.plist");
    const exists = (await defaultsRead("com.apple.dt.Xcode", xcodeWorkspaceKey)) !== null;
    const previous = exists
      ? (
          await runFile("/usr/bin/plutil", ["-extract", xcodeWorkspaceKey, "raw", "-o", "-", preferencePath])
        ).stdout.trim()
      : null;
    const settings = previous === null ? {} : JSON.parse(Buffer.from(previous, "base64").toString("utf8"));
    if (!settings || typeof settings !== "object" || Array.isArray(settings))
      throw new Error("Xcode workspace theme settings could not be read.");
    await snapshotValue("xcode", "workspaceThemeSettings", previous);
    const target = path.join(directory, name + ".xcworkspacecolortheme");
    await snapshotFile("xcode", target);
    await atomicWrite(target, JSON.stringify(xcodeWorkspaceTheme(theme), null, 2));
    const choice = { savedRecipe: { _0: xcodeRecipeId(name) } };
    await writeXcodeWorkspaceSettings(
      Buffer.from(JSON.stringify({ ...settings, dark: choice, light: choice })),
    );
    return;
  }
  const template = path.join(
    bundle,
    "Contents/SharedFrameworks/DVTUserInterfaceKit.framework/Resources/FontAndColorThemes",
    `Default (${theme.mode === "dark" ? "Dark" : "Light"}).xccolortheme`,
  );
  const content = await renderXcodeTheme(theme, template);
  const themeFileName = name + ".xccolortheme";
  const target = path.join(directory, themeFileName);
  await snapshotFile("xcode", target);
  for (const [key, preference] of Object.entries(xcodePreferences))
    await snapshotValue("xcode", key, await defaultsRead("com.apple.dt.Xcode", preference));
  await atomicWrite(target, content);
  for (const preference of Object.values(xcodePreferences))
    await runFile("/usr/bin/defaults", ["write", "com.apple.dt.Xcode", preference, "-string", themeFileName]);
}

async function applyNeovim(theme: ThemeDefinition): Promise<void> {
  const target = path.join(home, ".config", "nvim", "after", "plugin", "99-theme-picker.lua");
  await snapshotFile("nvim", target);
  await atomicWrite(target, renderNeovimTheme(theme));
}

async function applyStarship(theme: ThemeDefinition): Promise<void> {
  const configPath = process.env.STARSHIP_CONFIG
    ? resolveHomePath(process.env.STARSHIP_CONFIG)
    : path.join(process.env.XDG_CONFIG_HOME ?? path.join(home, ".config"), "starship.toml");
  await snapshotFile("starship", configPath);
  const existing = (await pathExists(configPath)) ? await readFile(configPath, "utf8") : "";
  await atomicWrite(configPath, updateStarshipConfig(existing, theme));
}

async function applyYazi(theme: ThemeDefinition): Promise<void> {
  const directory = path.join(process.env.XDG_CONFIG_HOME ?? path.join(home, ".config"), "yazi");
  const themePath = path.join(directory, "theme.toml");
  const flavorPath = path.join(directory, "flavors", "theme-picker.yazi", "flavor.toml");
  const syntaxPath = path.join(directory, "flavors", "theme-picker.yazi", "tmtheme.xml");
  await snapshotFile("yazi", themePath);
  await snapshotFile("yazi", flavorPath);
  await snapshotFile("yazi", syntaxPath);
  const existing = (await pathExists(themePath)) ? await readFile(themePath, "utf8") : "";
  await atomicWrite(flavorPath, renderYaziFlavor(theme));
  await atomicWrite(syntaxPath, renderYaziTmTheme(theme));
  await atomicWrite(themePath, updateYaziThemeConfig(existing));
}

function resolveHomePath(value: string): string {
  if (value === "~") return home;
  if (value.startsWith("~/")) return path.join(home, value.slice(2));
  return path.resolve(value);
}

async function applyBtop(theme: ThemeDefinition): Promise<void> {
  const themePath = path.join(home, ".config", "btop", "themes", `theme-picker-${theme.id}.theme`);
  const configPath = path.join(home, ".config", "btop", "btop.conf");
  await snapshotFile("btop", themePath);
  await snapshotFile("btop", configPath);
  await atomicWrite(themePath, renderBtopTheme(theme.palette));
  const existing = (await pathExists(configPath)) ? await readFile(configPath, "utf8") : "";
  const line = `color_theme = "${themePath.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
  const next = /^color_theme\s*=.*$/m.test(existing)
    ? existing.replace(/^color_theme\s*=.*$/m, line)
    : `${line}\n${existing}`;
  await atomicWrite(configPath, next);
  await reloadBtop();
}

async function reloadBtop(): Promise<void> {
  try {
    await runFile("/usr/bin/pkill", ["-USR2", "btop"]);
  } catch {
    // No running btop process is a valid state.
  }
}

function renderCodeTheme(theme: ThemeDefinition) {
  const p = theme.palette;
  return {
    name: `Theme Picker — ${theme.name}`,
    type: theme.mode,
    colors: {
      "editor.background": p.background,
      "editor.foreground": p.foreground,
      "editor.selectionBackground": p.selection,
      "editor.lineHighlightBackground": p.lighter_background,
      "editorCursor.foreground": p.accent,
      "editorLineNumber.foreground": p.muted,
      "editorLineNumber.activeForeground": p.accent,
      "activityBar.background": p.dark_background,
      "sideBar.background": p.dark_background,
      "sideBar.foreground": p.foreground,
      "statusBar.background": p.darker_background,
      "statusBar.foreground": p.foreground,
      "titleBar.activeBackground": p.darker_background,
      "titleBar.activeForeground": p.foreground,
      "panel.background": p.dark_background,
      "input.background": p.lighter_background,
      "input.foreground": p.foreground,
      focusBorder: p.accent,
      "terminal.background": p.background,
      "terminal.foreground": p.foreground,
      ...Object.fromEntries(
        terminalAnsiColors(p).map((color, index) => [
          `terminal.ansi${["Black", "Red", "Green", "Yellow", "Blue", "Magenta", "Cyan", "White", "BrightBlack", "BrightRed", "BrightGreen", "BrightYellow", "BrightBlue", "BrightMagenta", "BrightCyan", "BrightWhite"][index]}`,
          color,
        ]),
      ),
    },
    tokenColors: [
      {
        scope: ["comment", "punctuation.definition.comment"],
        settings: { foreground: p.dark_foreground, fontStyle: "italic" },
      },
      { scope: ["string", "constant.other.symbol"], settings: { foreground: p.green } },
      { scope: ["keyword", "storage.type"], settings: { foreground: p.magenta } },
      { scope: ["entity.name.function", "support.function"], settings: { foreground: p.blue } },
      { scope: ["entity.name.type", "support.type"], settings: { foreground: p.cyan } },
      { scope: ["constant.numeric", "constant.language"], settings: { foreground: p.orange } },
    ],
  };
}

function renderBtopTheme(p: ThemePalette): string {
  const colors: Record<string, string> = {
    main_bg: p.background,
    main_fg: p.foreground,
    title: p.accent,
    hi_fg: p.bright_foreground,
    selected_bg: p.selection,
    selected_fg: p.foreground,
    inactive_fg: p.muted,
    graph_text: p.dark_foreground,
    meter_bg: p.dark_background,
    proc_misc: p.cyan,
    cpu_box: p.blue,
    mem_box: p.green,
    net_box: p.magenta,
    proc_box: p.yellow,
    div_line: p.muted,
    temp_start: p.green,
    temp_mid: p.yellow,
    temp_end: p.red,
    cpu_start: p.green,
    cpu_mid: p.yellow,
    cpu_end: p.red,
    free_start: p.green,
    free_mid: p.cyan,
    free_end: p.blue,
    cached_start: p.blue,
    cached_mid: p.cyan,
    cached_end: p.green,
    available_start: p.green,
    available_mid: p.yellow,
    available_end: p.red,
    used_start: p.green,
    used_mid: p.yellow,
    used_end: p.red,
    download_start: p.cyan,
    download_mid: p.blue,
    download_end: p.magenta,
    upload_start: p.green,
    upload_mid: p.yellow,
    upload_end: p.red,
  };
  return `${Object.entries(colors)
    .map(([key, value]) => `theme[${key}]="${value}"`)
    .join("\n")}\n`;
}

function replaceTomlSection(content: string, section: string, replacement: string): string {
  const pattern = new RegExp(`^\\[${section.replaceAll(".", "\\.")}\\][\\s\\S]*?(?=^\\[|(?![\\s\\S]))`, "m");
  if (pattern.test(content)) return content.replace(pattern, `${replacement}\n`);
  const separator = content && !content.endsWith("\n") ? "\n\n" : content ? "\n" : "";
  return `${content}${separator}${replacement}`;
}

function replaceManagedBlock(content: string, id: string, body: string): string {
  const begin = `# BEGIN THEME PICKER: ${id}`;
  const end = `# END THEME PICKER: ${id}`;
  const block = `${begin}\n${body}\n${end}`;
  const pattern = new RegExp(`${escapeRegExp(begin)}[\\s\\S]*?${escapeRegExp(end)}`, "m");
  if (pattern.test(content)) return content.replace(pattern, block);
  const separator = content && !content.endsWith("\n") ? "\n\n" : content ? "\n" : "";
  return `${content}${separator}${block}\n`;
}

function appleScriptString(value: string): string {
  return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

function tomlString(value: string): string {
  return JSON.stringify(value);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
