import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { pathExists } from "./fs";
import { runFile } from "./process";

export interface CustomThemeExportResult {
  output: string;
  themeCount: number;
}

export async function exportAllCustomThemes(
  sourceDirectory: string,
  destinationDirectory: string,
  requestedFilename: string,
): Promise<CustomThemeExportResult> {
  if (!(await stat(destinationDirectory)).isDirectory())
    throw new Error("The export destination must be a folder");
  const themes = (await readdir(sourceDirectory, { withFileTypes: true })).filter((entry) =>
    entry.isDirectory(),
  );
  if (themes.length === 0) throw new Error("There are no custom themes to export");

  const safeName = path.basename(requestedFilename.trim() || defaultExportName());
  const archiveName = safeName.toLowerCase().endsWith(".zip") ? safeName : `${safeName}.zip`;
  const output = await uniqueExportPath(path.join(destinationDirectory, archiveName));
  await runFile(
    "/usr/bin/ditto",
    ["-c", "-k", "--sequesterRsrc", "--keepParent", sourceDirectory, output],
    120_000,
  );
  return { output, themeCount: themes.length };
}

export async function uniqueExportPath(requested: string): Promise<string> {
  const extension = path.extname(requested) || ".zip";
  const base = requested.slice(0, -extension.length);
  let candidate = requested;
  let suffix = 2;
  while (await pathExists(candidate)) candidate = `${base}-${suffix++}${extension}`;
  return candidate;
}

export function defaultExportName(date = new Date()): string {
  return `theme-picker-custom-themes-${date.toISOString().slice(0, 10)}.zip`;
}
