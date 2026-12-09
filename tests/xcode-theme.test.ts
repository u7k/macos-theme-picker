import { expect, it } from "vitest";
import { derivedPalette } from "../src/lib/colors";
import { xcodeRecipeId, xcodeWorkspaceTheme } from "../src/lib/xcode-theme";

it("selects the same Osaka Jade recipe identifier as Xcode's native import", () => {
  expect(xcodeRecipeId("Theme Picker — Osaka Jade")).toBe("72BFCC6B-36AD-5596-9C3D-81268DC7F15B");
});

it.each(["dark", "light"] as const)("encodes a %s workspace recipe using Xcode's color roles", (mode) => {
  const palette = derivedPalette({
    background: "#000000",
    foreground: "#ffffff",
    accent: "#ff0000",
    blue: "#0000ff",
    red: "#ff0000",
    green: "#00ff00",
    yellow: "#ffff00",
    cyan: "#00ffff",
    magenta: "#ff00ff",
  });
  const theme = xcodeWorkspaceTheme({
    id: "test",
    name: "Test",
    mode,
    palette,
    source: "custom",
    previewPath: "",
    directory: "",
  });
  expect(theme.recipe.colorScheme).toBe(mode);
  expect(theme.recipe.background.customColor.lightness.exact).toBe(0);
  expect(theme.recipe.palette.primary.custom.lightness.exact).toBeCloseTo(0.627955, 5);
  expect(theme.recipe.palette.primary.custom.chroma.exact).toBeCloseTo(0.257683, 5);
  expect(theme.recipe.palette.colorOverrides).toMatchObject({
    plainText: { color: { lightness: { exact: expect.closeTo(1, 5) } } },
    selectedTextBackgroundColor: { colorWithOpacity: { opacity: 1 } },
  });
});
