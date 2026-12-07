# Theme Picker

> **Bring your Omarchy themes to macOS.**

Theme Picker is a Raycast extension that brings the [built-in Omarchy themes](https://github.com/basecamp/omarchy/tree/quattro/themes) to macOS and applies them across your installed terminals, editors, desktop appearance, wallpaper, and terminal tools.

![Theme Picker theme gallery in Raycast](docs/theme-picker.png)

## Highlights

- Browse built-in and custom themes in a visual Raycast gallery.
- Detect supported apps automatically and select installed targets by default.
- Apply a theme only to the apps you choose.
- Keep unavailable integrations visible without presenting them as installed.
- Restore the original files, preferences, and Terminal colors captured before the first change.
- Create, import, edit, and export custom themes locally.
- Ask Codex to investigate and safely theme an app without a built-in integration.

## Supported integrations

| Group          | Applications and settings                                                    |
| -------------- | ---------------------------------------------------------------------------- |
| macOS          | Light/dark appearance, system accent color, desktop wallpaper, iStat Menus 7 |
| Browsers       | Google Chrome                                                                |
| Terminals      | Terminal, Warp, Ghostty, iTerm2, Alacritty, Kitty, WezTerm                   |
| Developer apps | Antigravity, Codex, Visual Studio Code, Cursor, Xcode                                     |
| Terminal tools | Neovim, Starship, Yazi, btop                                                 |

Terminal, Warp, Ghostty, iTerm2, Alacritty, Kitty, WezTerm, VS Code, and Cursor receive the same canonical ANSI 0–15 role mapping as the bundled palettes. Terminal preserves its ANSI table because macOS does not expose it through Terminal's scripting interface, while its background, foreground, bold, and cursor colors are applied to the default profile and every open tab.

Some applications may need to be restarted before a new theme appears. Theme Picker reports restart requirements per integration and never force-quits an app.

Starship keeps the existing prompt layout and module configuration while switching its active palette to generated theme colors. Yazi receives a generated `theme-picker.yazi` flavor with matching interface, status, file, and text colors; restart an open Yazi session to load it.

### Google Chrome

Theme Picker generates a permissionless Manifest V3 theme named **Theme Picker — Chrome**. Chrome requires one manual setup step:

1. Apply a theme with Google Chrome selected.
2. Theme Picker reveals the generated `chrome-theme` folder in Finder, then opens `chrome://extensions`.
3. Enable **Developer mode**, select **Load unpacked**, and choose the revealed folder rather than its `manifest.json` file.

After later theme changes, click **Reload** on the Theme Picker — Chrome card. Theme Picker updates only its generated manifest; it does not read or edit Chrome profiles, preferences, browsing data, extensions, or enterprise policies. Repeat the one-time Load unpacked step in every Chrome profile where the theme should be available.

To restore Chrome, open **Manage Theme Integrations → Google Chrome → Restore Original**, then remove Theme Picker — Chrome. Chrome returns to its default theme. If you previously used a Chrome Web Store theme, select or reinstall it afterward. The generated folder is intentionally kept in place until you remove the unpacked theme.

### Antigravity

The Antigravity desktop app is detected once it has created `~/.gemini/config/config.json`. Theme Picker updates the selected light or dark theme's background, text, code, and accent colors in `userSettings` and switches to that appearance mode. The running app reloads these settings automatically; no restart or manual action is needed. This integration targets the desktop app, not the older Antigravity IDE.

Only the theme settings are captured for **Restore Original**. Permissions, plugins, and other preferences, including changes made after applying a theme, are preserved. Invalid configuration files are left unchanged and reported as an error.

### Codex

When the ChatGPT or Codex desktop app is installed, Theme Picker updates its native custom UI theme with the selected surface, text, accent, and semantic colors. For a built-in theme that Codex also provides, the matching code theme is selected; custom themes and unmatched built-in themes leave the current code theme unchanged. Restart the desktop app to load the change.

Theme Picker edits only theme-related keys in the Codex configuration and preserves unrelated settings. **Restore Original** restores the captured theme fields without reverting unrelated changes made afterward. Codex desktop theme support follows the app's [official appearance and custom theme settings](https://learn.chatgpt.com/docs/changelog).

### iStat Menus

For iStat Menus 7, Theme Picker maps the selected accent to the nearest native iStat menu color: red, orange, yellow, green, blue, purple, pink, or graphite. It changes only the light and dark global menu theme preferences; monitoring, layout, sensor, notification, and license settings remain untouched. Restart iStat Menus to load the change. **Restore Original** returns both menu theme preferences to their captured values.

### Vicinae

Vicinae is automatically detected and listed under System. Theme Picker generates a TOML palette at `$XDG_DATA_HOME/vicinae/themes/theme-picker.toml` (default: `~/.local/share/vicinae/themes/theme-picker.toml`) and activates it automatically using `vicinae theme set theme-picker`. No manual action is needed on success. This follows the [Vicinae theming documentation](https://docs.vicinae.com/theming/getting-started). If activation fails, the results provide the error, generated file, and recovery instructions. Vicinae controls which system appearance slot the theme is assigned to.

**Restore Original** restores the theme file and `settings.json` snapshot from before the first application; later Vicinae settings edits will also be reverted. Restart Vicinae after restoring.

## Run locally

Theme Picker is designed to work as a local Raycast extension and does not need to be submitted to the Raycast Store.

### Requirements

- macOS
- [Raycast](https://www.raycast.com/)
- Node.js 20 or newer
- npm
- ChatGPT or Codex desktop app only for the optional Codex handoff

### Install

```bash
git clone <repository-url>
cd macos-theme-picker
npm install
npm run dev
```

Keep `npm run dev` running while developing. Raycast reloads extension changes automatically. Search Raycast for:

- `Theme Picker`
- `Manage Custom Themes`
- `Manage Theme Integrations`

Use `npm run build` when you want a local production build.

### Vicinae on macOS

Run `npm run install:vicinae`, then restart Vicinae and search for **Theme Picker**.
This installs the same three commands using Vicinae's Raycast compatibility layer.
Run the command again after updating the source. Previous installations are kept as
timestamped backups under the Vicinae data directory. `XDG_DATA_HOME` is respected.
Raycast and Vicinae keep separate selections, custom themes, and restore history;
avoid alternating hosts when managing the same app's original configuration.

## Using Theme Picker

1. Open **Theme Picker** in Raycast.
2. Choose a theme from the visual gallery.
3. Review the detected application groups.
4. Uncheck any app or system setting that should remain unchanged.
5. Select **Apply to Targets**.
6. Review the result for each integration and restart an app only when requested.

Bundled themes follow the order shown in the Omarchy theme gallery. Themes that are present in the pinned source but not listed in that gallery appear afterward, followed by custom themes.

## Custom themes

Open **Manage Custom Themes** to:

- create or edit a complete `#RRGGBB` palette;
- attach a preview image and wallpaper;
- import a compatible folder or `colors.toml` file;
- export all custom themes, previews, and wallpapers in one ZIP archive;
- generate a preview card when no preview is supplied;
- remove a custom theme without silently changing apps already using it.

Imported folders may include `preview.png` and a `backgrounds` directory. Custom themes remain in Raycast's local extension support directory.

## Customize another app with Codex

Enable **Customize with Codex** at the bottom of the application selection screen and enter an application name. Theme Picker creates a local handoff package, copies an English prompt, and opens ChatGPT or Codex for review.

The handoff asks Codex to:

1. verify that the exact installed app supports visual customization;
2. present the proposed config files, CLI commands, permissions, and reload behavior;
3. wait for approval before changing anything;
4. prefer config files or a CLI and use Computer Use only when necessary;
5. back up, apply, verify, and roll back on failure;
6. optionally create a reusable declarative integration candidate.

The extension never injects the prompt through private UI automation. Paste the copied prompt into the opened task, review it, and send it yourself.

## Safety and restore

- Unchecked targets are never modified.
- The original version of every managed file or preference is snapshotted before the first change.
- Files are written using a temporary file and atomic rename.
- A failed integration does not stop the remaining selected integrations.
- Theme Picker never asks for, receives, or stores your password and does not use `sudo`.
- Native macOS permission or authentication prompts remain under your control.
- Permission failures link to the relevant Privacy & Security settings; other errors can be copied for diagnosis.
- **Manage Theme Integrations → Restore Original** restores integrations with an available snapshot. Chrome uses a guided removal flow because Chrome does not provide a safe API for reactivating the previous theme.

## Development

```bash
npm run typecheck
npm test
npm run lint
npm run build
```

Refresh the pinned built-in catalog with:

```bash
THEME_SOURCE_REF=quattro npm run sync:themes
```

The sync command copies palettes and previews and regenerates the on-demand wallpaper index. Review upstream changes and licensing before updating the pin.

## Attribution and license

Theme Picker is an independent, unofficial project and is not affiliated with, endorsed by, or sponsored by any company, organization, or project referenced in this repository.

The extension source is available under the [MIT License](LICENSE). Bundled palettes, preview images, and related upstream assets retain their original attribution and license; see [NOTICE.md](NOTICE.md) and [assets/OMARCHY-LICENSE](assets/OMARCHY-LICENSE).
