/** Theme order shown in the Omarchy manual's Themes gallery. */
export const DOCUMENTED_BUILTIN_THEME_ORDER = [
  "tokyo-night",
  "catppuccin",
  "lumon",
  "ethereal",
  "everforest",
  "gruvbox",
  "miasma",
  "hackerman",
  "osaka-jade",
  "kanagawa",
  "nord",
  "matte-black",
  "vantablack",
  "ristretto",
  "retro-82",
  "flexoki-light",
  "rose-pine",
  "catppuccin-latte",
  "white",
] as const;

const documentedIndex = new Map<string, number>(
  DOCUMENTED_BUILTIN_THEME_ORDER.map((themeId, index) => [themeId, index]),
);

export function compareBuiltInThemeIds(left: string, right: string): number {
  const leftIndex = documentedIndex.get(left) ?? Number.MAX_SAFE_INTEGER;
  const rightIndex = documentedIndex.get(right) ?? Number.MAX_SAFE_INTEGER;
  return leftIndex - rightIndex || left.localeCompare(right);
}
