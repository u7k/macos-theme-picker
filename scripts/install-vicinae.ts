import { cp, mkdir, readFile, rename, mkdtemp } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

// Vicinae runs these bundles through its Raycast compatibility layer.
const source = path.join(homedir(), ".config/raycast/extensions/theme-picker");
const root = path.join(
  process.env.XDG_DATA_HOME || path.join(homedir(), ".local/share"),
  "vicinae/extensions",
);
const destination = path.join(root, "local.theme-picker");
const manifest = JSON.parse(await readFile(path.join(source, "package.json"), "utf8"));
if (manifest.name !== "theme-picker") throw new Error("Unexpected build manifest");
await mkdir(root, { recursive: true });
const staging = await mkdtemp(path.join(root, ".theme-picker-"));
await cp(path.join(source, "assets"), path.join(staging, "assets"), { recursive: true });
for (const command of manifest.commands) {
  await cp(path.join(source, `${command.name}.js`), path.join(staging, `${command.name}.js`));
}
await cp(path.join(source, "package.json"), path.join(staging, "package.json"));
// Preserve the previous installation as a recoverable sibling outside the scan directory.
try {
  await rename(destination, path.join(root, "..", `theme-picker-backup-${Date.now()}`));
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}
await rename(staging, destination);
console.log(`Installed Theme Picker in ${destination}. Restart Vicinae to load it.`);
