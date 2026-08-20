import { PALETTE_KEYS, type ThemeMode, type ThemePalette } from "../types/theme";
import { HEX_COLOR, mixHex, normalizeHex } from "./colors";

export function validatePalette(input: Record<string, unknown>): ThemePalette {
  const output: Record<string, string> = {};
  for (const key of PALETTE_KEYS) {
    const value =
      input[key] ??
      (key === "orange" && typeof input.red === "string" && typeof input.yellow === "string"
        ? mixHex(input.red, input.yellow, 0.5)
        : key === "brown" && typeof input.red === "string" && typeof input.background === "string"
          ? mixHex(input.red, input.background, 0.55)
          : undefined);
    if (typeof value !== "string" || !HEX_COLOR.test(value.trim()))
      throw new Error(`Missing or invalid ${key}`);
    output[key] = normalizeHex(value);
  }
  for (const [key, value] of Object.entries(input)) {
    if (typeof value === "string" && HEX_COLOR.test(value.trim())) output[key] = normalizeHex(value);
  }
  return output as ThemePalette;
}

export function validateMode(value: unknown): ThemeMode {
  if (value !== "dark" && value !== "light") throw new Error("Theme mode must be dark or light");
  return value;
}
