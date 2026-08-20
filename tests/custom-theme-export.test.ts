import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { defaultExportName, exportAllCustomThemes } from "../src/lib/custom-theme-export";
import { runFile } from "../src/lib/process";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe("custom theme export", () => {
  it("creates a portable ZIP and never overwrites an existing archive", async () => {
    const temporary = await mkdtemp(path.join(os.tmpdir(), "theme-picker-export-test-"));
    temporaryDirectories.push(temporary);
    const source = path.join(temporary, "custom-themes");
    const destination = path.join(temporary, "exports");
    await mkdir(path.join(source, "sample"), { recursive: true });
    await mkdir(destination, { recursive: true });
    await writeFile(path.join(source, "sample", "theme.json"), '{"name":"Sample"}\n');

    const first = await exportAllCustomThemes(source, destination, "themes.zip");
    const second = await exportAllCustomThemes(source, destination, "themes.zip");

    expect(first.output).toBe(path.join(destination, "themes.zip"));
    expect(second.output).toBe(path.join(destination, "themes-2.zip"));
    expect(first.themeCount).toBe(1);
    expect((await readFile(first.output)).byteLength).toBeGreaterThan(100);
    const listing = await runFile("/usr/bin/unzip", ["-l", first.output]);
    expect(listing.stdout).toContain("custom-themes/sample/theme.json");
  });

  it("uses a stable date-based archive name", () => {
    expect(defaultExportName(new Date("2026-08-20T12:00:00Z"))).toBe(
      "theme-picker-custom-themes-2026-08-20.zip",
    );
  });
});
