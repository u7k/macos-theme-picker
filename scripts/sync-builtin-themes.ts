import { execFile } from "node:child_process";
import { copyFile, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { format, resolveConfig } from "prettier";

const run = promisify(execFile);
const ref = process.env.THEME_SOURCE_REF || "quattro";
const repository = "https://github.com/basecamp/omarchy.git";
const projectRoot = path.resolve(import.meta.dirname, "..");
const temporary = await mkdtemp(path.join(os.tmpdir(), "theme-picker-sync-"));

try {
  await run("git", ["clone", "--depth", "1", "--branch", ref, repository, temporary]);
  const resolvedRef = (await run("git", ["-C", temporary, "rev-parse", "HEAD"])).stdout.trim();
  const sourceRoot = path.join(temporary, "themes");
  const destinationRoot = path.join(projectRoot, "assets", "themes");
  const entries = (await readdir(sourceRoot, { withFileTypes: true })).filter((entry) => entry.isDirectory());
  await rm(destinationRoot, { recursive: true, force: true });
  const { mkdir } = await import("node:fs/promises");
  await mkdir(destinationRoot, { recursive: true });
  const wallpapers: Record<string, string> = {};
  for (const entry of entries) {
    const source = path.join(sourceRoot, entry.name);
    const destination = path.join(destinationRoot, entry.name);
    await mkdir(destination, { recursive: true });
    await copyFile(path.join(source, "colors.toml"), path.join(destination, "colors.toml"));
    await copyFile(path.join(source, "preview.png"), path.join(destination, "preview.png"));
    const backgrounds = path.join(source, "backgrounds");
    const files = (await readdir(backgrounds)).filter((file) => !/^omarchy\./.test(file)).sort();
    if (files[0]) wallpapers[entry.name] = files[0];
  }
  await copyFile(path.join(temporary, "LICENSE"), path.join(projectRoot, "assets", "OMARCHY-LICENSE"));
  const dataPath = path.join(projectRoot, "src", "data", "wallpapers.ts");
  const existing = await readFile(dataPath, "utf8");
  const replacement = `export const DEFAULT_WALLPAPERS: Record<string, string> = ${JSON.stringify(wallpapers, null, 2)};`;
  const nextData = existing
    .replace(
      /export const DEFAULT_WALLPAPERS[\s\S]*?;\n\nexport function/,
      `${replacement}\n\nexport function`,
    )
    .replace(
      /export const BUILTIN_THEME_SOURCE_REF = "[^"]+";/,
      `export const BUILTIN_THEME_SOURCE_REF = ${JSON.stringify(resolvedRef)};`,
    );
  const prettierConfig = (await resolveConfig(dataPath)) ?? {};
  await writeFile(dataPath, await format(nextData, { ...prettierConfig, filepath: dataPath }));
  console.log(`Synced ${entries.length} built-in themes from ${ref} (${resolvedRef}).`);
} finally {
  await rm(temporary, { recursive: true, force: true });
}
