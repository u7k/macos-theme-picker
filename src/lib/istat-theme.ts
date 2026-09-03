import { rgb } from "./colors";

const ISTAT_THEMES = [
  ["red", "#ff3b30"],
  ["orange", "#ff9500"],
  ["yellow", "#ffcc00"],
  ["green", "#34c759"],
  ["blue", "#007aff"],
  ["purple", "#af52de"],
  ["pink", "#ff2d55"],
  ["graphite", "#8e8e93"],
] as const;

export function nearestIStatTheme(hex: string): string {
  const source = rgb(hex);
  return ISTAT_THEMES.reduce(
    (best, candidate) => {
      const color = rgb(candidate[1]);
      const distance = color.reduce((sum, channel, index) => sum + (channel - source[index]) ** 2, 0);
      return distance < best.distance ? { name: candidate[0], distance } : best;
    },
    { name: "blue", distance: Number.POSITIVE_INFINITY },
  ).name;
}

export function renderIStatThemeDictionary(dark: string, light: string): string {
  return `{ Dark = ${JSON.stringify(dark)}; Light = ${JSON.stringify(light)}; }`;
}
