export const BUILTIN_THEME_SOURCE_REF = "d3d9bea1eed3ade224a4bbf0389a4d5ac2ad534e";

export const DEFAULT_WALLPAPERS: Record<string, string> = {
  catppuccin: "1-totoro.webp",
  "catppuccin-latte": "1-color-fade.webp",
  ethereal: "1-cosmic.webp",
  everforest: "1-tree-tops.webp",
  "flexoki-light": "1-orb.webp",
  gruvbox: "1-the-backwater.jpg",
  hackerman: "1-synth-scape.jpg",
  kanagawa: "1-kanagawa.jpg",
  "last-horizon": "1-eyes-wide.webp",
  lumon: "01-united-in-severance.webp",
  lupine: "01-cherry-blossom-bokeh.webp",
  "matte-black": "0-ship-at-sea.jpg",
  miasma: "01-nature-of-fear.webp",
  nord: "0-black-moon.jpg",
  "osaka-jade": "1-glowing-city.webp",
  "retro-82": "1-in-the-groove.webp",
  ristretto: "0-launch.webp",
  "rose-pine": "1-funky-shapes.webp",
  solitude: "1-on-pole.webp",
  "tokyo-night": "0-winding-road.webp",
  vantablack: "0-dot-hands.webp",
  white: "1-white.webp",
};

export function wallpaperUrl(themeId: string, filename: string): string {
  return `https://raw.githubusercontent.com/basecamp/omarchy/${BUILTIN_THEME_SOURCE_REF}/themes/${encodeURIComponent(themeId)}/backgrounds/${encodeURIComponent(filename)}`;
}
