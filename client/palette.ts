import type { PluginTheme } from "@getpaseo/plugin";
import { STOCK_MARKS_DARK } from "./ui/tokens";

/**
 * Plugins receive eleven theme colors. The built-in sidebar also uses sidebar surfaces, an extra
 * muted foreground and saturated status dots that are not exposed, so recognise the built-in
 * themes by their `surface0` and use the app's values; blend for unknown themes.
 */
export interface SidebarPalette {
  dark: boolean;
  /** Sidebar background; `transparent` when the theme is unknown. */
  background: string;
  /** A solid color behind the rows, for knockouts and fades. */
  backdrop: string;
  hover: string;
  selected: string;
  pressed: string;
  extraMuted: string;
  borderAccent: string;
  dot: { success: string; danger: string; warning: string; running: string };
  /** Status words: the mark colours, a step deeper on light themes so 11 px text reads. */
  word: { success: string; danger: string; warning: string; running: string };
  /** The status line under a row: readable on the open row too, where the marks' colours aren't. */
  line: { running: string; success: string };
  /** The status line's gray text on the open row; other rows use `foregroundMuted`, too faint there on light themes. */
  mutedOnSelected: string;
  merged: string;
  /** Text on a solid identity fill, such as a project tile or chip. */
  onIdentity: string;
  /** The built-in sidebar's chevron color, which ignores the theme. */
  chevron: string;
  /** Workspace titles: a step under the full text color. */
  text2: string;
  /** Tree guide lines: neutral and faint. */
  guide: string;
  tagFill: string;
  tagText: string;
  borderStrong: string;
  popover: string;
}

interface KnownTheme {
  background: string;
  hover: string;
  selected: string;
  extraMuted: string;
}

const KNOWN: Record<string, KnownTheme & { dark: boolean }> = {
  "#ffffff": {
    dark: false,
    background: "#f4f4f5",
    hover: "#e5e5e6",
    selected: "#d4d4d5",
    extraMuted: "#a1a1aa",
  },
  "#181b1a": {
    dark: true,
    background: "#141716",
    hover: "#1f2120",
    selected: "#282a29",
    extraMuted: "#717574",
  },
  "#18181b": {
    dark: true,
    background: "#131316",
    hover: "#1e1e20",
    selected: "#272729",
    extraMuted: "#71717a",
  },
  "#161820": {
    dark: true,
    background: "#121420",
    hover: "#1d1e27",
    selected: "#27282f",
    extraMuted: "#6b6e82",
  },
  "#1f1f1e": {
    dark: true,
    background: "#1a1918",
    hover: "#232222",
    selected: "#2c2b2b",
    extraMuted: "#78746f",
  },
  "#282c34": {
    dark: true,
    background: "#21252d",
    hover: "#2a2d33",
    selected: "#32353a",
    extraMuted: "#a0a4b2",
  },
  "#000000": {
    dark: true,
    background: "#000000",
    hover: "#111111",
    selected: "#1d1d1d",
    extraMuted: "#71717a",
  },
};

/** Status colors, soft but clear: done, failed, needs you, running. */
const DARK_DOTS = { success: "#7ecf9a", danger: "#e89090", warning: "#e0be6e", running: "#8ab4e8" };
const LIGHT_DOTS = {
  success: "#2f9a5c",
  danger: "#c4524a",
  warning: "#b07f12",
  running: "#3f78c4",
};

const LIGHT_WORDS = {
  success: "#23784a",
  danger: "#b0443d",
  warning: "#8a6410",
  running: "#3a6db3",
};

/** Paseo's own dark and light themes; other themes blend from their colors. */
const V2_DARK = {
  text2: "#d5d8d7",
  guide: "rgba(250,250,250,0.075)",
  tagFill: "rgba(250,250,250,0.07)",
  tagText: "#c3c7c6",
  borderStrong: "#2f3534",
  popover: "#222524",
};
const V2_LIGHT = {
  text2: "#2b2b30",
  guide: "rgba(26,26,30,0.10)",
  tagFill: "rgba(26,26,30,0.06)",
  tagText: "#4a4a52",
  borderStrong: "#d9d9de",
  popover: "#ffffff",
};

/** `#rgb` or `#rrggbb` to `#rrggbb`, or null for anything else. */
function normalizeHex(color: string): string | null {
  const value = color.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(value)) return value;
  if (/^#[0-9a-f]{3}$/.test(value))
    return `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`;
  if (/^#[0-9a-f]{8}$/.test(value)) return value.slice(0, 7);
  return null;
}

function isDark(color: string): boolean {
  const hex = normalizeHex(color);
  if (!hex) return true;
  const [r, g, b] = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.5;
}

/** Color with alpha, as `#rrggbbaa`. Falls back to the color itself when it is not hex. */
/** A solid colour `t` of the way from `a` to `b`; `a` when either is not #rrggbb. */
export function mixHex(a: string, b: string, t: number): string {
  const hex = /^#[0-9a-f]{6}$/i;
  if (!hex.test(a) || !hex.test(b)) return a;
  const channel = (color: string, at: number) => parseInt(color.slice(at, at + 2), 16);
  const out = [1, 3, 5].map((at) =>
    Math.round(channel(a, at) + (channel(b, at) - channel(a, at)) * t)
      .toString(16)
      .padStart(2, "0"),
  );
  return `#${out.join("")}`;
}

export function withAlpha(color: string, alpha: number): string {
  const hex = normalizeHex(color);
  if (!hex) return color;
  const byte = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
    .toString(16)
    .padStart(2, "0");
  return `${hex}${byte}`;
}

export function makePalette(theme: PluginTheme): SidebarPalette {
  const { colors } = theme;
  const known = KNOWN[normalizeHex(colors.surface0) ?? ""];
  const dark = known?.dark ?? isDark(colors.surface0);
  const fallback: KnownTheme = {
    background: "transparent",
    hover: withAlpha(colors.foreground, dark ? 0.05 : 0.07),
    selected: withAlpha(colors.foreground, dark ? 0.09 : 0.15),
    extraMuted: withAlpha(colors.foregroundMuted, 0.65),
  };
  const values = known ?? fallback;
  const paseoTheme = known && (normalizeHex(colors.surface0) === "#181b1a" || !known.dark);
  const v2 = paseoTheme
    ? dark
      ? V2_DARK
      : V2_LIGHT
    : {
        text2: withAlpha(colors.foreground, 0.86),
        guide: withAlpha(colors.foreground, dark ? 0.075 : 0.1),
        tagFill: withAlpha(colors.foreground, dark ? 0.07 : 0.06),
        tagText: withAlpha(colors.foreground, 0.75),
        borderStrong: colors.border,
        popover: colors.surface1,
      };
  return {
    ...v2,
    dark,
    background: values.background,
    backdrop: known ? values.background : colors.surface0,
    hover: values.hover,
    selected: values.selected,
    pressed: colors.surface2,
    extraMuted: values.extraMuted,
    borderAccent: v2.borderStrong,
    dot: dark ? DARK_DOTS : LIGHT_DOTS,
    word: dark ? DARK_DOTS : LIGHT_WORDS,
    line: dark
      ? { running: STOCK_MARKS_DARK.running, success: DARK_DOTS.success }
      : { running: "#2b5b9e", success: "#1b653b" },
    mutedOnSelected: known?.dark
      ? colors.foregroundMuted
      : mixHex(colors.foregroundMuted, colors.foreground, 0.35),
    merged: dark ? "#a890d5" : "#7347af",
    onIdentity: "#ffffff",
    chevron: "#9ca3af",
  };
}

export interface IdentityColor {
  fill: string;
  ink: string;
  /** Text drawn on a tint of the fill. */
  text: string;
  /** The fill at 16% alpha, such as a tinted label. */
  tint: string;
}
