import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Form,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { copyFile, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { useCallback, useEffect, useState } from "react";
import { parse as parseToml } from "smol-toml";
import { derivedPalette } from "./lib/colors";
import { defaultExportName, exportAllCustomThemes } from "./lib/custom-theme-export";
import { atomicWrite, ensureDirectory, pathExists } from "./lib/fs";
import { customThemeRoot, loadCustomThemes, slugify } from "./lib/theme-catalog";
import { validateMode, validatePalette } from "./lib/palette";
import {
  PALETTE_KEYS,
  type CustomThemeManifest,
  type ThemeDefinition,
  type ThemeMode,
  type ThemePalette,
} from "./types/theme";

const DEFAULTS = {
  background: "#1a1b26",
  foreground: "#a9b1d6",
  accent: "#7aa2f7",
  red: "#f7768e",
  yellow: "#e0af68",
  green: "#9ece6a",
  cyan: "#449dab",
  blue: "#7aa2f7",
  magenta: "#ad8ee6",
};

export default function ManageCustomThemes() {
  const [themes, setThemes] = useState<ThemeDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    setLoading(true);
    setThemes(await loadCustomThemes());
    setLoading(false);
  }, []);
  useEffect(() => void reload(), [reload]);

  return (
    <List isLoading={loading} navigationTitle="Custom Themes" searchBarPlaceholder="Search custom themes…">
      <List.EmptyView
        title="No Custom Themes"
        description="Create a palette or import a compatible colors.toml."
        icon={Icon.PlusCircle}
      />
      {themes.map((theme) => (
        <List.Item
          key={theme.id}
          icon={{ source: theme.previewPath }}
          title={theme.name}
          subtitle={`${theme.mode === "dark" ? "Dark" : "Light"}${theme.author ? ` · ${theme.author}` : ""}`}
          accessories={[{ tag: "Custom" }]}
          actions={<ThemeActions theme={theme} onChanged={reload} />}
        />
      ))}
      <List.Section title="Actions">
        <List.Item
          icon={Icon.PlusCircle}
          title="Create Custom Theme"
          subtitle="Build a palette with a guided editor"
          actions={
            <ActionPanel>
              <Action.Push title="Create Custom Theme" target={<ThemeEditor onSaved={reload} />} />
            </ActionPanel>
          }
        />
        <List.Item
          icon={Icon.Download}
          title="Import Custom Theme"
          subtitle="Choose a folder or colors.toml file"
          actions={
            <ActionPanel>
              <Action.Push title="Import Theme" target={<ImportThemeForm onSaved={reload} />} />
            </ActionPanel>
          }
        />
        <List.Item
          icon={Icon.Upload}
          title="Export All Custom Themes"
          subtitle="Save every custom theme in one ZIP archive"
          actions={
            <ActionPanel>
              <Action.Push
                title="Export All Custom Themes"
                target={<ExportAllThemesForm themeCount={themes.length} />}
              />
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}

function ThemeActions({ theme, onChanged }: { theme: ThemeDefinition; onChanged: () => Promise<void> }) {
  return (
    <ActionPanel>
      <Action.Push
        title="Edit Theme"
        icon={Icon.Pencil}
        target={<ThemeEditor theme={theme} onSaved={onChanged} />}
      />
      <Action.ShowInFinder title="Show Theme Files" path={theme.directory} />
      <Action
        title="Delete Theme"
        icon={Icon.Trash}
        style={Action.Style.Destructive}
        onAction={async () => {
          const confirmed = await confirmAlert({
            title: `Delete ${theme.name}?`,
            message: "This removes the custom theme. It does not change apps that currently use it.",
            primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
          });
          if (!confirmed) return;
          await rm(theme.directory, { recursive: true, force: true });
          await onChanged();
          await showToast({ style: Toast.Style.Success, title: "Custom theme deleted" });
        }}
      />
    </ActionPanel>
  );
}

function ThemeEditor({ theme, onSaved }: { theme?: ThemeDefinition; onSaved: () => Promise<void> }) {
  const { pop } = useNavigation();
  const palette = theme?.palette ?? derivedPalette(DEFAULTS);
  async function submit(values: Record<string, unknown>) {
    try {
      const name = String(values.name ?? "").trim();
      if (!name) throw new Error("Theme name is required");
      const id = theme?.id ?? (await uniqueId(slugify(name) || "custom-theme"));
      const nextPalette = validatePalette(
        Object.fromEntries(PALETTE_KEYS.map((key) => [key, String(values[key] ?? "")])),
      );
      await saveTheme({
        id,
        name,
        author: String(values.author ?? "").trim() || undefined,
        mode: validateMode(values.mode),
        palette: nextPalette,
        existing: theme,
        previewPath: firstPath(values.preview),
        wallpaperPath: firstPath(values.wallpaper),
      });
      await onSaved();
      await showToast({
        style: Toast.Style.Success,
        title: theme ? "Theme updated" : "Theme created",
        message: name,
      });
      pop();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not save theme",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return (
    <Form
      navigationTitle={theme ? `Edit ${theme.name}` : "Create Custom Theme"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Theme" icon={Icon.Check} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField id="name" title="Theme Name" defaultValue={theme?.name} placeholder="My Theme" />
      <Form.TextField id="author" title="Author" defaultValue={theme?.author} placeholder="Optional" />
      <Form.Dropdown id="mode" title="Appearance" defaultValue={theme?.mode ?? "dark"}>
        <Form.Dropdown.Item value="dark" title="Dark" />
        <Form.Dropdown.Item value="light" title="Light" />
      </Form.Dropdown>
      <Form.FilePicker
        id="preview"
        title="Preview Image"
        allowMultipleSelection={false}
        canChooseDirectories={false}
      />
      <Form.FilePicker
        id="wallpaper"
        title="Wallpaper"
        allowMultipleSelection={false}
        canChooseDirectories={false}
      />
      <Form.Separator />
      {PALETTE_KEYS.map((key) => (
        <Form.TextField
          key={key}
          id={key}
          title={labelForKey(key)}
          defaultValue={palette[key]}
          placeholder="#RRGGBB"
        />
      ))}
      <Form.Description title="Color format" text="Use six-digit hexadecimal colors, for example #7aa2f7." />
    </Form>
  );
}

function ImportThemeForm({ onSaved }: { onSaved: () => Promise<void> }) {
  const { pop } = useNavigation();
  async function submit(values: { source: string[]; name?: string; author?: string }) {
    try {
      const chosen = values.source?.[0];
      if (!chosen) throw new Error("Choose a theme folder or colors.toml");
      const chosenStats = await stat(chosen);
      const directory = chosenStats.isDirectory() ? chosen : path.dirname(chosen);
      const colorsPath = chosenStats.isDirectory() ? path.join(chosen, "colors.toml") : chosen;
      if (path.basename(colorsPath) !== "colors.toml")
        throw new Error("The selected file must be named colors.toml");
      const raw = parseToml(await readFile(colorsPath, "utf8")) as Record<string, unknown>;
      const palette = validatePalette(raw);
      const name = values.name?.trim() || titleFromFolder(path.basename(directory));
      const id = await uniqueId(slugify(name) || "imported-theme");
      await saveTheme({
        id,
        name,
        author: values.author?.trim() || undefined,
        mode: validateMode(raw.mode),
        palette,
        previewPath: (await pathExists(path.join(directory, "preview.png")))
          ? path.join(directory, "preview.png")
          : undefined,
        wallpaperPath: await firstWallpaper(directory),
      });
      await onSaved();
      await showToast({ style: Toast.Style.Success, title: "Theme imported", message: name });
      pop();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Import failed",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return (
    <Form
      navigationTitle="Import Custom Theme"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Import Theme" icon={Icon.Download} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="source"
        title="Theme Source"
        allowMultipleSelection={false}
        canChooseDirectories
        canChooseFiles
      />
      <Form.TextField id="name" title="Theme Name" placeholder="Defaults to the folder name" />
      <Form.TextField id="author" title="Author" placeholder="Optional" />
      <Form.Description
        title="Expected format"
        text="A compatible folder containing colors.toml, with optional preview.png and background images."
      />
    </Form>
  );
}

function ExportAllThemesForm({ themeCount }: { themeCount: number }) {
  const { pop } = useNavigation();

  async function submit(values: { destination: string[]; filename?: string }) {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Exporting custom themes" });
    try {
      const destination = values.destination?.[0];
      if (!destination) throw new Error("Choose an export folder");
      const result = await exportAllCustomThemes(
        customThemeRoot(),
        destination,
        values.filename?.trim() || defaultExportName(),
      );
      toast.style = Toast.Style.Success;
      toast.title = `${result.themeCount} custom theme${result.themeCount === 1 ? "" : "s"} exported`;
      toast.message = result.output;
      pop();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Export failed";
      toast.message = error instanceof Error ? error.message : String(error);
    }
  }

  return (
    <Form
      navigationTitle="Export All Custom Themes"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Export ZIP" icon={Icon.Upload} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description
        title="Themes"
        text={`${themeCount} custom theme${themeCount === 1 ? "" : "s"} will be included with palettes, previews, and wallpapers.`}
      />
      <Form.FilePicker
        id="destination"
        title="Export Folder"
        allowMultipleSelection={false}
        canChooseDirectories
        canChooseFiles={false}
      />
      <Form.TextField id="filename" title="Archive Name" defaultValue={defaultExportName()} />
      <Form.Description
        title="Archive format"
        text="A ZIP containing the complete custom-themes folder. Existing archives are never overwritten; a numeric suffix is added automatically."
      />
    </Form>
  );
}

async function saveTheme(input: {
  id: string;
  name: string;
  mode: ThemeMode;
  palette: ThemePalette;
  author?: string;
  existing?: ThemeDefinition;
  previewPath?: string;
  wallpaperPath?: string;
}) {
  const directory = path.join(customThemeRoot(), input.id);
  await ensureDirectory(directory);
  let preview =
    input.existing?.previewPath && path.dirname(input.existing.previewPath) === directory
      ? path.basename(input.existing.previewPath)
      : undefined;
  if (input.previewPath) {
    preview = `preview${path.extname(input.previewPath).toLowerCase() || ".png"}`;
    await copyFile(input.previewPath, path.join(directory, preview));
  }
  if (!preview) {
    preview = "preview.svg";
    await atomicWrite(path.join(directory, preview), renderPreview(input.name, input.palette));
  }
  let wallpaper = input.existing?.wallpaper?.url.startsWith("file://")
    ? input.existing.wallpaper.filename
    : undefined;
  if (input.wallpaperPath) {
    wallpaper = `wallpaper${path.extname(input.wallpaperPath).toLowerCase() || ".png"}`;
    await copyFile(input.wallpaperPath, path.join(directory, wallpaper));
  }
  const now = new Date().toISOString();
  const manifest: CustomThemeManifest = {
    schemaVersion: 1,
    id: input.id,
    name: input.name,
    mode: input.mode,
    author: input.author,
    palette: input.palette,
    preview,
    wallpaper,
    createdAt: input.existing?.updatedAt ?? now,
    updatedAt: now,
  };
  await atomicWrite(path.join(directory, "theme.json"), `${JSON.stringify(manifest, null, 2)}\n`);
}

async function uniqueId(base: string): Promise<string> {
  let candidate = base;
  let suffix = 2;
  while (await pathExists(path.join(customThemeRoot(), candidate))) candidate = `${base}-${suffix++}`;
  return candidate;
}

async function firstWallpaper(directory: string): Promise<string | undefined> {
  const backgrounds = path.join(directory, "backgrounds");
  if (!(await pathExists(backgrounds))) return undefined;
  const { readdir } = await import("node:fs/promises");
  const files = (await readdir(backgrounds)).filter((file) => /\.(png|jpe?g|heic|webp)$/i.test(file)).sort();
  return files[0] ? path.join(backgrounds, files[0]) : undefined;
}

function firstPath(value: unknown): string | undefined {
  return Array.isArray(value) && typeof value[0] === "string" ? value[0] : undefined;
}

function titleFromFolder(folder: string): string {
  return folder.replace(/[-_]+/g, " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

function labelForKey(key: string): string {
  return key.replaceAll("_", " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

function renderPreview(name: string, palette: ThemePalette): string {
  const swatches = [
    palette.red,
    palette.orange,
    palette.yellow,
    palette.green,
    palette.cyan,
    palette.blue,
    palette.magenta,
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="1012" viewBox="0 0 1800 1012"><rect width="1800" height="1012" fill="${palette.background}"/><rect x="120" y="130" width="1560" height="752" rx="40" fill="${palette.dark_background}"/><text x="190" y="260" fill="${palette.foreground}" font-family="-apple-system, sans-serif" font-size="78" font-weight="700">${escapeXml(name)}</text><text x="190" y="350" fill="${palette.dark_foreground}" font-family="ui-monospace, monospace" font-size="38">Theme Picker custom theme</text>${swatches.map((color, index) => `<rect x="${190 + index * 190}" y="510" width="150" height="150" rx="28" fill="${color}"/>`).join("")}<rect x="190" y="740" width="540" height="20" rx="10" fill="${palette.accent}"/><rect x="190" y="790" width="920" height="16" rx="8" fill="${palette.muted}"/></svg>`;
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
