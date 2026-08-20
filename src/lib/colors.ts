import type { ThemePalette } from "../types/theme";

export const HEX_COLOR = /^#[0-9a-f]{6}$/i;

export function normalizeHex(value: string): string {
  const normalized = value.trim().toLowerCase();
  if (!HEX_COLOR.test(normalized)) throw new Error(`Invalid color: ${value}. Use #RRGGBB.`);
  return normalized;
}

export function rgb(hex: string): [number, number, number] {
  const value = normalizeHex(hex).slice(1);
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
  ];
}

export function nearestMacAccent(hex: string): number {
  const candidates: Array<[number, string]> = [
    [0, "#ff3b30"],
    [1, "#ff9500"],
    [2, "#ffcc00"],
    [3, "#34c759"],
    [4, "#007aff"],
    [5, "#af52de"],
    [6, "#ff2d55"],
  ];
  const source = rgb(hex);
  return candidates.reduce(
    (best, candidate) => {
      const color = rgb(candidate[1]);
      const distance = color.reduce((sum, channel, index) => sum + (channel - source[index]) ** 2, 0);
      return distance < best.distance ? { value: candidate[0], distance } : best;
    },
    { value: 4, distance: Number.POSITIVE_INFINITY },
  ).value;
}

export function derivedPalette(values: {
  background: string;
  foreground: string;
  accent: string;
  red: string;
  yellow: string;
  green: string;
  cyan: string;
  blue: string;
  magenta: string;
}): ThemePalette {
  const v = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, normalizeHex(value)]));
  return {
    accent: v.accent,
    selection: mixHex(v.background, v.accent, 0.25),
    muted: mixHex(v.background, v.foreground, 0.25),
    background: v.background,
    dark_background: mixHex(v.background, "#000000", 0.18),
    darker_background: mixHex(v.background, "#000000", 0.32),
    lighter_background: mixHex(v.background, v.foreground, 0.08),
    foreground: v.foreground,
    dark_foreground: mixHex(v.foreground, v.background, 0.42),
    light_foreground: mixHex(v.foreground, "#ffffff", 0.12),
    bright_foreground: mixHex(v.foreground, "#ffffff", 0.22),
    red: v.red,
    yellow: v.yellow,
    orange: mixHex(v.red, v.yellow, 0.5),
    green: v.green,
    cyan: v.cyan,
    blue: v.blue,
    magenta: v.magenta,
    brown: mixHex(v.red, v.background, 0.55),
    bright_red: mixHex(v.red, "#ffffff", 0.18),
    bright_yellow: mixHex(v.yellow, "#ffffff", 0.18),
    bright_green: mixHex(v.green, "#ffffff", 0.18),
    bright_cyan: mixHex(v.cyan, "#ffffff", 0.18),
    bright_blue: mixHex(v.blue, "#ffffff", 0.18),
    bright_magenta: mixHex(v.magenta, "#ffffff", 0.18),
  };
}

export function mixHex(first: string, second: string, weight: number): string {
  const a = rgb(first);
  const b = rgb(second);
  const channels = a.map((channel, index) => Math.round(channel * (1 - weight) + b[index] * weight));
  return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}
