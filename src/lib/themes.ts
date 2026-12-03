export interface FridayTheme {
  id: string;
  name: string;
  background: string;
  glow: string;
  accent: string;
  accentSoft: string;
  line: string;
  mode?: "dark" | "light";
}

export const fridayThemes: readonly FridayTheme[] = [
  { id: "light", name: "Light", background: "#eef4fa", glow: "#c8dbea", accent: "#1f91ad", accentSoft: "#4ba8bf", line: "rgba(31, 145, 173, .24)", mode: "light" },
  { id: "ocean", name: "Ocean", background: "#07152d", glow: "#1a459a", accent: "#36d7ee", accentSoft: "#79e5f5", line: "rgba(71, 207, 244, .2)" },
  { id: "arctic", name: "Arctic", background: "#071923", glow: "#12647b", accent: "#55e6f4", accentSoft: "#a1f2f8", line: "rgba(85, 230, 244, .23)" },
  { id: "emerald", name: "Emerald", background: "#071c19", glow: "#126b50", accent: "#4be0a4", accentSoft: "#9af2c9", line: "rgba(75, 224, 164, .22)" },
  { id: "forest", name: "Forest", background: "#111b12", glow: "#496322", accent: "#a6db62", accentSoft: "#c8ed8d", line: "rgba(166, 219, 98, .22)" },
  { id: "lime", name: "Lime", background: "#161c0a", glow: "#64741b", accent: "#c4e84d", accentSoft: "#def58b", line: "rgba(196, 232, 77, .23)" },
  { id: "gold", name: "Golden Hour", background: "#21170b", glow: "#805015", accent: "#ffc45e", accentSoft: "#ffdda0", line: "rgba(255, 196, 94, .24)" },
  { id: "sunset", name: "Sunset", background: "#24120f", glow: "#8d382b", accent: "#ff8669", accentSoft: "#ffb5a2", line: "rgba(255, 134, 105, .24)" },
  { id: "coral", name: "Coral", background: "#241017", glow: "#8d2b50", accent: "#ff6f91", accentSoft: "#ffa3b6", line: "rgba(255, 111, 145, .24)" },
  { id: "rose", name: "Rose", background: "#21101c", glow: "#702959", accent: "#f082c8", accentSoft: "#f6b2df", line: "rgba(240, 130, 200, .24)" },
  { id: "orchid", name: "Orchid", background: "#1e1022", glow: "#692d7d", accent: "#d58aff", accentSoft: "#e5b7ff", line: "rgba(213, 138, 255, .24)" },
  { id: "violet", name: "Violet", background: "#15102a", glow: "#49328e", accent: "#a995ff", accentSoft: "#c9bdff", line: "rgba(169, 149, 255, .24)" },
  { id: "amethyst", name: "Amethyst", background: "#1a1125", glow: "#5e3882", accent: "#c19aff", accentSoft: "#ddc2ff", line: "rgba(193, 154, 255, .24)" },
  { id: "indigo", name: "Indigo", background: "#10152d", glow: "#2b438d", accent: "#829bff", accentSoft: "#b4c1ff", line: "rgba(130, 155, 255, .24)" },
  { id: "sapphire", name: "Sapphire", background: "#091a31", glow: "#174e9e", accent: "#69a9ff", accentSoft: "#a5ceff", line: "rgba(105, 169, 255, .24)" },
  { id: "sky", name: "Sky", background: "#0a1927", glow: "#246586", accent: "#6bd4ff", accentSoft: "#a7e8ff", line: "rgba(107, 212, 255, .24)" },
  { id: "teal", name: "Teal", background: "#081d20", glow: "#147071", accent: "#4bdfd1", accentSoft: "#9af0e8", line: "rgba(75, 223, 209, .24)" },
  { id: "mint", name: "Mint", background: "#0c1d1b", glow: "#27775c", accent: "#77e3b2", accentSoft: "#b5f2d4", line: "rgba(119, 227, 178, .24)" },
  { id: "citrus", name: "Citrus", background: "#1a1c0c", glow: "#71801d", accent: "#e1e85b", accentSoft: "#f0f39a", line: "rgba(225, 232, 91, .24)" },
  { id: "copper", name: "Copper", background: "#20130e", glow: "#80411f", accent: "#f6a15f", accentSoft: "#ffca9d", line: "rgba(246, 161, 95, .24)" },
  { id: "crimson", name: "Crimson", background: "#210d13", glow: "#852536", accent: "#fa6677", accentSoft: "#ffa1aa", line: "rgba(250, 102, 119, .24)" },
  { id: "plum", name: "Plum", background: "#1c1020", glow: "#65314f", accent: "#db83c1", accentSoft: "#f1b3dd", line: "rgba(219, 131, 193, .24)" },
  { id: "mono", name: "Monochrome", background: "#14171c", glow: "#434b58", accent: "#c1c9d4", accentSoft: "#e0e5eb", line: "rgba(193, 201, 212, .22)" },
  { id: "silver", name: "Silver", background: "#121a20", glow: "#466276", accent: "#a5c7d9", accentSoft: "#d0e4ee", line: "rgba(165, 199, 217, .23)" },
  { id: "neon", name: "Neon", background: "#0a1717", glow: "#165a50", accent: "#59f2be", accentSoft: "#9dffdc", line: "rgba(89, 242, 190, .25)" },
];

export const DEFAULT_THEME_ID = "ocean";

export function getFridayTheme(themeId: string): FridayTheme {
  return fridayThemes.find((theme) => theme.id === themeId) ?? fridayThemes[0];
}

export function applyFridayTheme(theme: FridayTheme): void {
  const root = document.documentElement;
  root.dataset.theme = theme.mode ?? "dark";
  root.style.setProperty("--bg", theme.background);
  root.style.setProperty("--bg-glow", theme.glow);
  root.style.setProperty("--cyan", theme.accent);
  root.style.setProperty("--cyan-soft", theme.accentSoft);
  root.style.setProperty("--line", theme.line);
}
