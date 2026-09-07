import { readFile, readdir } from "node:fs/promises";
import { parse } from "smol-toml";
import { expect, it } from "vitest";
import { renderVicinaeTheme, vicinaeThemePath } from "../src/lib/vicinae-theme";
import { validatePalette } from "../src/lib/palette";

it("stores themes in Vicinae's data directory, not its settings directory", () => {
  expect(vicinaeThemePath("/Users/example", "")).toBe(
    "/Users/example/.local/share/vicinae/themes/theme-picker.toml",
  );
  expect(vicinaeThemePath("/Users/example", "/custom/data")).toBe(
    "/custom/data/vicinae/themes/theme-picker.toml",
  );
});

it("renders every built-in palette as a valid Vicinae TOML theme", async () => {
  for (const id of await readdir("assets/themes")) {
    const raw = parse(await readFile(`assets/themes/${id}/colors.toml`, "utf8"));
    const palette = validatePalette(raw);
    const rendered = parse(
      renderVicinaeTheme({
        id,
        name: id,
        source: "builtin",
        mode: raw.mode === "light" ? "light" : "dark",
        palette,
        directory: "",
        previewPath: "",
      }),
    );
    expect(rendered).toMatchObject({
      colors: {
        core: { background: palette.background, foreground: palette.foreground, accent: palette.accent },
        list: { item: { selection: { background: palette.selection } } },
      },
    });
  }
});
