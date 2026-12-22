// Design tokens. Rows, headings and settings
// take sizes, radii, spacing and durations from here; colours come from Paseo's theme roles and
// client/palette.ts.
//
// Stock Paseo, measured at 1440x900 (interface size 14 and 16): row heights, tiles, icons and
// marks stay fixed while text follows the interface size. The Size setting then scales all of it.
import type { TextStyle } from "react-native";

/** Type roles at Paseo's 14 base: size, line and weight. */
export const TYPE = {
  title: { size: 17, line: 24, weight: "600" },
  heading: { size: 15, line: 22, weight: "500" },
  /** A workspace title, as stock draws it. */
  row: { size: 14, line: 20, weight: "400" },
  label: { size: 13, line: 18, weight: "500" },
  /** Prose on the settings pages: hints, explanations. */
  body: { size: 13, line: 18, weight: "400" },
  /** Time, branch, project and machine on line 2, section headings. */
  meta: { size: 12, line: 16, weight: "400" },
  micro: { size: 11, line: 14, weight: "500" },
  /** The tile's letter (stock: 9/400, fixed). */
  monogram: { size: 9, line: 16, weight: "400" },
} as const;
export type TypeRole = keyof typeof TYPE;

/** Paseo's authored interface size; text scales from it. */
export const UI_BASE = 14;
const SETTINGS_KEY = "@paseo:app-settings";

/** The user's Paseo interface size (web and desktop read it from Paseo's own settings). */
export function interfaceSize(): number {
  try {
    const storage = (globalThis as { localStorage?: { getItem(key: string): string | null } }).localStorage;
    const raw = storage?.getItem(SETTINGS_KEY);
    if (!raw) return UI_BASE;
    const stored = JSON.parse(raw) as { uiBaseFontSize?: unknown };
    const size = Number(stored.uiBaseFontSize);
    return Number.isFinite(size) && size >= 10 && size <= 21 ? Math.floor(size) : UI_BASE;
  } catch {
    return UI_BASE;
  }
}

/** A type role at the user's interface size and the Size setting (1 = 100%). */
export function font(role: TypeRole, scale = 1, ui = UI_BASE): TextStyle {
  const spec = TYPE[role];
  const text = role === "monogram" ? scale : (scale * ui) / UI_BASE;
  return {
    fontSize: Math.round(spec.size * text * 2) / 2,
    lineHeight: Math.round(spec.line * text),
    fontWeight: spec.weight,
  };
}

/** The 10 px caption inside chips and previews (no role: smaller than `micro`). */
export const FONT_TINY = 10;

/** Times and counts line up. */
export const tabular: TextStyle = { fontVariant: ["tabular-nums"] };

/** Colours that do not follow the theme: white on a solid fill, shadows, light-theme edge, sheet scrim. */
export const ink = {
  white: "#ffffff",
  shadow: "#000000",
  shadowSoft: "rgba(0, 0, 0, 0.16)",
  edge: "rgba(0,0,0,0.06)",
  scrim: "rgba(0,0,0,0.32)",
} as const;

/** The 4 px grid. */
export const space = { s1: 4, s2: 8, s3: 12, s4: 16, s5: 20, s6: 24, s8: 32 } as const;

/** r1 tiles and chips, r2 selected rows and inputs, r3 cards, r4 menus and sheets. */
/** Off-grid radii used more than once: chips, badges, small controls, full pills. */
export const radius = { r1: 4, r2: 8, r3: 12, r4: 16, chip: 6, badge: 5, control: 7, pill: 999 } as const;

/** Card grids (colour sets): columns by the grid's own width, never stretched on the last row. */
export const cardGrid = { columns: 4, narrowColumns: 2, narrowBelow: 480, gap: 8 } as const;

/** The touch minimum. */
export const TOUCH_TARGET = 44;

/** Stock row geometry at 100%, measured in the web app. */
export const STOCK_ROW = {
  oneLine: 36,
  twoLines: 52,
  /** Vertical padding of a row: 8 + 20 + 16 + 8 = 52 with a second line. */
  padY: 8,
  /** Line heights of the title and of line 2. */
  titleLine: 20,
  metaLine: 16,
  /** Between rows. */
  rowGap: 2,
  projectHeading: 40,
  /** Below a project heading and between projects. */
  headingMargin: 4,
  projectGap: 12,
  tile: 16,
  touchTile: 20,
  touchRow: 44,
  mark: 6,
  /** The badge ring around a status dot on a tile's corner. */
  ring: 2,
  lineIcon: 12,
  edge: 8,
  gap: 8,
  indent: 16,
  radius: 8,
  font: { row: 14, chat: 13, meta: 12, head: 12 },
} as const;

/** Stock's status mark colours on dark, sampled from its sidebar; light themes use the palette's. */
export const STOCK_MARKS_DARK = { idle: "#2f3332", running: "#5caaf6", warning: "#db932e", ink: "#141716" } as const;
/** The idle dot on light themes (stock's grey at the same weight). */
export const STOCK_IDLE_LIGHT = "#d0d3d2";

/** Easings and durations (ms). */
export const easing = {
  out: "cubic-bezier(0.23, 1, 0.32, 1)",
  inOut: "cubic-bezier(0.77, 0, 0.175, 1)",
  sheet: "cubic-bezier(0.32, 0.72, 0, 1)",
} as const;
export const easingPoints = {
  out: [0.23, 1, 0.32, 1],
  inOut: [0.77, 0, 0.175, 1],
} as const;
/** `pop`: small things appearing at the pointer (hover cards, the Inbox strip). */
export const duration = { hover: 80, press: 120, pop: 140, quick: 160, enter: 220, sheet: 300 } as const;

/**
 * The workspace hover card: a compact callout beside the hovered row, to the right of the sidebar
 * (portaled into the page body on web), vertically centred on the row with a small tail pointing
 * left at it. Falls back to above/below inside the sidebar when there is no room on the right.
 * One fixed template so every row's card is the same height.
 *
 * Size: `width` by the body height `bubbleHeight()` adds up from `pad`, `rows` and `gaps`
 * (client/bubble.ts), plus the tail. `chats` slots, `labels` inline chips before "+N".
 *
 * Surface: the theme's popover at `glass` opacity with a `blur` px backdrop blur (web), a hairline
 * along the outline including the tail, and two soft shadows (`near`, `far`), stronger on dark.
 *
 * Timing (ms): every open waits the full `delay` while the pointer rests on a row; moving to
 * another row, leaving, scrolling, wheeling or pressing closes it immediately. Enters in `enter`
 * ease-out (opacity + scale from `scale` at the tail tip); exits in `exit` fade. Reduced motion:
 * no scale.
 *
 * `meter`: a chat's context bar, amber from `warn` full, red from `full`.
 */
export const hoverCard = {
  width: 240,
  margin: 8,
  gap: 4,
  radius: 12,
  pad: { x: 10, y: 9 },
  rows: { title: 16, line: 15, slot: 15 },
  gaps: { title: 2, line: 2, divider: 5, slot: 2 },
  chats: 2,
  labels: 2,
  tail: { half: 7, height: 6, tip: 1.8, inset: 36 },
  glass: { light: 0.88, dark: 0.84, blur: 18, saturate: 1.4 },
  shadow: {
    near: { y: 1, blur: 2, light: 0.08, dark: 0.3 },
    far: { y: 8, blur: 20, light: 0.14, dark: 0.45 },
  },
  delay: 350,
  enter: 120,
  exit: 80,
  scale: 0.96,
  meter: { width: 14, height: 4, warn: 0.8, full: 0.95 },
} as const;

/**
 * The running mark: the status dot inside a faint ring (the track) with a brighter half arc
 * turning once every 1.4 s, linear. Sizes scale with the mark: the ring is `ring` times the mark,
 * the dot `dot` times it.
 */
/** Floating menus: width on desktop, the window margin they keep, and their soft shadow. */
export const menu = { width: 248, margin: 8, gap: 4, sheetMaxHeight: 0.7 } as const;

/** The grip between Paseo's top items and the list: one row per step, at most 70% of the sidebar. */
/**
 * Paseo 0.21+'s phone sidebar floats Search, Settings and New workspace over the list's bottom:
 * stock's 48 px controls sit 12 above the bottom edge (measured on the 0.22 web app: 784 to 832
 * of 844). The app adds the bottom safe area, which plugins cannot read, so native adds room for
 * a home indicator.
 */
export const phoneFloatingControls = { web: 12 + 48, native: 12 + 48 + 34 } as const;
/**
 * Room the phone list leaves at its end over those controls: their height and stock's 48 px
 * scrim above them.
 */
export const phoneFloatingClearance = {
  web: phoneFloatingControls.web + 48,
  native: phoneFloatingControls.native + 48,
} as const;
/** A bar at the bottom of the list (Spaces, Select) sits this far above the floating controls. */
export const phoneBarGap = 8;
export const navResize = { row: 40, maxShare: 0.7, hit: 8, line: 2 } as const;
export const menuShadow = (dark: boolean) => ({
  shadowColor: ink.shadow,
  shadowOpacity: dark ? 0.45 : 0.14,
  shadowRadius: 24,
  shadowOffset: { width: 0, height: 10 },
  elevation: 8,
});

export const runningArc = { turnMs: 1400, ring: 2, dot: 0.6, stroke: 1.5, track: 0.28 } as const;

/**
 * The Inbox strip pinned to the top of the list: the compact bar's height (touch keeps the
 * 44 px target), the inset round it, how much of the list the expanded overlay may cover, the
 * project tiles it shows before "+N", and its soft edge while stuck.
 */
export const inboxBar = { height: 28, touchHeight: TOUCH_TARGET, inset: 2, overlayShare: 0.6, tiles: 5 } as const;
export const stuckShadow = (dark: boolean) => ({
  shadowColor: ink.shadow,
  shadowOpacity: dark ? 0.35 : 0.1,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 3 },
  elevation: 3,
});
