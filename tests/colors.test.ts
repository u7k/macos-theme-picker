import { describe, expect, it } from "vitest";
import { derivedPalette, nearestMacAccent, normalizeHex } from "../src/lib/colors";
import { PALETTE_KEYS } from "../src/types/theme";
import { nearestIStatTheme, renderIStatThemeDictionary } from "../src/lib/istat-theme";

describe("color helpers", () => {
  it("normalizes valid hex colors", () => {
    expect(normalizeHex(" #AABBCC ")).toBe("#aabbcc");
  });

  it("rejects ambiguous color formats", () => {
    expect(() => normalizeHex("#abc")).toThrow("#RRGGBB");
  });

  it("derives every built-in palette field", () => {
    const palette = derivedPalette({
      background: "#1a1b26",
      foreground: "#a9b1d6",
      accent: "#7aa2f7",
      red: "#f7768e",
      yellow: "#e0af68",
      green: "#9ece6a",
      cyan: "#449dab",
      blue: "#7aa2f7",
      magenta: "#ad8ee6",
    });
    for (const key of PALETTE_KEYS) expect(palette[key]).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("maps an accent to the nearest macOS color", () => {
    expect(nearestMacAccent("#007aff")).toBe(4);
    expect(nearestMacAccent("#ff9500")).toBe(1);
  });

  it("maps an accent to the nearest iStat Menus palette", () => {
    expect(nearestIStatTheme("#32d74b")).toBe("green");
    expect(nearestIStatTheme("#ff453a")).toBe("red");
    expect(nearestIStatTheme("#8f8f94")).toBe("graphite");
  });

  it("renders a valid nested iStat Menus theme dictionary", () => {
    expect(renderIStatThemeDictionary("green", "orange")).toBe('{ Dark = "green"; Light = "orange"; }');
  });
});
