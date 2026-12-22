import {
  COLOR_NAMES,
  type ColorChoice,
  type ColorName,
  HOST_COLOR_NAMES,
  type GroupColor,
  type HostChoice,
  type HostColor,
  isCustomColor,
  type Preset,
  type ProjectColor,
  type SidebarPreferences,
} from "../shared/preferences";
import type { IdentityColor } from "./palette";

/**
 * The colour presets. A preset gives each colour a tile
 * fill (per theme for Soft) and one ink for the tile letter. Text in a colour (outline and text
 * labels, group icons) uses the fill in dark themes and a deeper tone of the hue in light ones,
 * so every choice stays readable. The ten automatic colours are fixed values; the six extra
 * project colours follow the same OKLCH rules.
 */
type Fills = Record<ProjectColor, string>;

const SOFT_DARK: Fills = {
  violet: "#c4b4e5",
  sky: "#8cc8e0",
  emerald: "#97ccae",
  orange: "#e2b293",
  pink: "#e1acc4",
  indigo: "#b0bbeb",
  teal: "#88cdc8",
  red: "#e8acaa",
  amber: "#d3bb8a",
  blue: "#9cc2ea",
  rose: "#e6abb8",
  cyan: "#86cbd3",
  lime: "#b3c695",
  fuchsia: "#d5afd7",
  slate: "#b1c0cd",
  brown: "#bd9e86",
};

const SOFT_LIGHT: Fills = {
  violet: "#ddcffa",
  sky: "#aee1f6",
  emerald: "#b6e4ca",
  orange: "#f8ceb2",
  pink: "#f7c8dd",
  indigo: "#cbd5ff",
  teal: "#aae5e0",
  red: "#fdc9c6",
  amber: "#ead5ab",
  blue: "#badbfe",
  rose: "#fbc8d2",
  cyan: "#a9e4ea",
  lime: "#cedfb4",
  fuchsia: "#eccbee",
  slate: "#cadae7",
  brown: "#ddbda4",
};

/** Stock Paseo's tile colours (identityColor), white letter; the last six are ours in the same tone. */
const PASEO: Fills = {
  violet: "#7a6aa8",
  sky: "#3d7ea6",
  emerald: "#388068",
  orange: "#a4673a",
  pink: "#b05c80",
  indigo: "#6a70b8",
  teal: "#368080",
  red: "#b06260",
  amber: "#8f7838",
  blue: "#5179b0",
  rose: "#a85a6c",
  cyan: "#2f7f8c",
  lime: "#5f7a38",
  fuchsia: "#93589a",
  slate: "#5f7080",
  brown: "#7d5e46",
};

/** Stock's identityForeground for coloured text; the last six follow Soft and our light text. */
const PASEO_TEXT_DARK: Fills = {
  ...SOFT_DARK,
  violet: "#a392d5",
  sky: "#6aa6ce",
  emerald: "#6cae96",
  orange: "#cc8f64",
  pink: "#d87da3",
  indigo: "#9299d5",
  teal: "#6cacab",
  red: "#d88381",
  amber: "#b29d64",
  blue: "#7ba1d5",
};

/** Greys a step apart, so tiles stay apart without hue. */
const MONO: Fills = {
  violet: "#a9adac",
  sky: "#9ca09f",
  emerald: "#b5b9b8",
  orange: "#8f9392",
  pink: "#c1c5c4",
  indigo: "#a3a7a6",
  teal: "#969a99",
  red: "#b0b4b3",
  amber: "#898d8c",
  blue: "#bbbfbe",
  rose: "#a5a9a8",
  cyan: "#9a9e9d",
  lime: "#b9bdbc",
  fuchsia: "#929695",
  slate: "#c5c9c8",
  brown: "#8c908f",
};

const VIVID: Fills = {
  violet: "#9769dc",
  sky: "#0098d2",
  emerald: "#00a461",
  orange: "#d06300",
  pink: "#cd5394",
  indigo: "#6b79ea",
  teal: "#00a49d",
  red: "#d95256",
  amber: "#b47a00",
  blue: "#1289e7",
  rose: "#d55078",
  cyan: "#00a0b6",
  lime: "#6f9600",
  fuchsia: "#b75cbd",
  slate: "#72899d",
  brown: "#94582a",
};

/** Readable text in a colour on a light background: OKLCH L 0.50 C 0.09 of the hue. */
const LIGHT_TEXT: Fills = {
  violet: "#6b578f",
  sky: "#116d8a",
  emerald: "#2b7351",
  orange: "#8a542d",
  pink: "#894d6a",
  indigo: "#545e96",
  teal: "#00736f",
  red: "#904d4c",
  amber: "#7b5f1b",
  blue: "#386695",
  rose: "#8e4c5c",
  cyan: "#00717c",
  lime: "#576c2f",
  fuchsia: "#7d507f",
  slate: "#586571",
  brown: "#78553c",
};

/** Mono text on light themes: one grey for every name. */
const MONO_LIGHT_TEXT = Object.fromEntries(Object.keys(MONO).map((name) => [name, "#5c605f"])) as Fills;

/** Stock's identityForeground on light themes. */
const PASEO_TEXT_LIGHT: Partial<Fills> = {
  violet: "#6d49b5",
  sky: "#3d6985",
  emerald: "#3e6e5d",
  orange: "#845838",
  pink: "#974168",
  indigo: "#5251c2",
  teal: "#3e6d6c",
  red: "#9c4243",
  amber: "#716239",
  blue: "#39649e",
};

/**
 * Warm, Cool and Muted: OKLCH L 0.60, 0.58 and 0.56 at chroma 0.11, 0.10 and 0.05, hues leaning
 * up to 25 degrees toward orange (Warm) or blue (Cool). Tiles take a white letter in both themes;
 * text is the hue at L 0.76 on dark and L 0.47 on light, raised or lowered until it reads.
 */
const WARM: Fills = {
  violet: "#a168a4",
  sky: "#00939a",
  emerald: "#638f49",
  orange: "#b36c3e",
  pink: "#b76275",
  indigo: "#8a70b8",
  teal: "#2d9570",
  red: "#b96559",
  amber: "#a87529",
  blue: "#6d7ac2",
  rose: "#b96368",
  cyan: "#009583",
  lime: "#8f8226",
  fuchsia: "#b0638b",
  slate: "#607ec2",
  brown: "#b56a42",
};
const WARM_TEXT_DARK: Fills = {
  violet: "#d19bd4",
  sky: "#58c4ca",
  emerald: "#96bf7f",
  orange: "#e49f76",
  pink: "#e796a7",
  indigo: "#bba3e7",
  teal: "#70c5a1",
  red: "#e9998d",
  amber: "#d8a768",
  blue: "#9eacf0",
  rose: "#e9979a",
  cyan: "#61c6b3",
  lime: "#bfb366",
  fuchsia: "#e197bb",
  slate: "#92b0f1",
  brown: "#e59e79",
};
const WARM_TEXT_LIGHT: Fills = {
  violet: "#79437c",
  sky: "#006c73",
  emerald: "#3e6822",
  orange: "#8a4613",
  pink: "#8c3d51",
  indigo: "#654a8f",
  teal: "#006d4b",
  red: "#8e3f35",
  amber: "#7f4f00",
  blue: "#4a5498",
  rose: "#8e3d44",
  cyan: "#006e5d",
  lime: "#695b00",
  fuchsia: "#863e64",
  slate: "#3c5898",
  brown: "#8b4519",
};
const COOL: Fills = {
  violet: "#6e73b5",
  sky: "#2586a8",
  emerald: "#168d7e",
  orange: "#99732b",
  pink: "#98659b",
  indigo: "#597ab6",
  teal: "#008b94",
  red: "#a9607b",
  amber: "#7e7f32",
  blue: "#4180b1",
  rose: "#a1628d",
  cyan: "#07899d",
  lime: "#4b8b5a",
  fuchsia: "#846cad",
  slate: "#3683ae",
  brown: "#ae615c",
};
const COOL_TEXT_DARK: Fills = {
  violet: "#a4abea",
  sky: "#6fbddd",
  emerald: "#6ac4b4",
  orange: "#cfab6d",
  pink: "#cf9ed1",
  indigo: "#91b2eb",
  teal: "#64c2c9",
  red: "#e099b2",
  amber: "#b4b672",
  blue: "#7fb8e6",
  rose: "#d89bc3",
  cyan: "#66c0d3",
  lime: "#87c293",
  fuchsia: "#baa4e2",
  slate: "#78bae3",
  brown: "#e59b94",
};
const COOL_TEXT_LIGHT: Fills = {
  violet: "#4f5392",
  sky: "#006586",
  emerald: "#006c5e",
  orange: "#785300",
  pink: "#774579",
  indigo: "#3a5a93",
  teal: "#006a73",
  red: "#86405c",
  amber: "#5f5f06",
  blue: "#1d608e",
  rose: "#7f426c",
  cyan: "#00687c",
  lime: "#296a3b",
  fuchsia: "#644c8a",
  slate: "#08628b",
  brown: "#8a423d",
};
const MUTED: Fills = {
  violet: "#796e8e",
  sky: "#547b8b",
  emerald: "#5b7e6a",
  orange: "#8c6d58",
  pink: "#8c6979",
  indigo: "#6c7392",
  teal: "#517e7b",
  red: "#906967",
  amber: "#827353",
  blue: "#5e7791",
  rose: "#8f6870",
  cyan: "#507d82",
  lime: "#6e7a5a",
  fuchsia: "#846b85",
  slate: "#5a798f",
  brown: "#8d6c5a",
};
const MUTED_TEXT_DARK: Fills = {
  violet: "#b5abca",
  sky: "#93b8c7",
  emerald: "#99baa7",
  orange: "#c8aa96",
  pink: "#c8a6b5",
  indigo: "#a8afce",
  teal: "#91bbb7",
  red: "#cca6a4",
  amber: "#beaf91",
  blue: "#9cb4cd",
  rose: "#cba6ad",
  cyan: "#90babf",
  lime: "#aab798",
  fuchsia: "#c0a8c1",
  slate: "#98b6cb",
  brown: "#caa998",
};
const MUTED_TEXT_LIGHT: Fills = {
  violet: "#5f5573",
  sky: "#3a6170",
  emerald: "#416451",
  orange: "#715440",
  pink: "#714f5f",
  indigo: "#525977",
  teal: "#376461",
  red: "#75504e",
  amber: "#68593a",
  blue: "#455d76",
  rose: "#734f57",
  cyan: "#366368",
  lime: "#546041",
  fuchsia: "#69516a",
  slate: "#405f74",
  brown: "#725341",
};

const WHITE = "#ffffff";
const DARK_INK = "#1b1d1c";

interface PresetDefinition {
  fills: (dark: boolean) => Fills;
  ink: (dark: boolean) => string;
  /** Text in the colour; the fill on dark and LIGHT_TEXT on light when not set. */
  text?: (dark: boolean) => Partial<Fills>;
}

export const PRESET_DEFINITIONS: Record<Preset, PresetDefinition> = {
  soft: { fills: (dark) => (dark ? SOFT_DARK : SOFT_LIGHT), ink: (dark) => (dark ? DARK_INK : "#2a2c2b") },
  paseo: { fills: () => PASEO, ink: () => WHITE, text: (dark) => (dark ? PASEO_TEXT_DARK : PASEO_TEXT_LIGHT) },
  mono: { fills: () => MONO, ink: () => DARK_INK, text: (dark) => (dark ? MONO : MONO_LIGHT_TEXT) },
  vivid: { fills: () => VIVID, ink: () => WHITE },
  warm: { fills: () => WARM, ink: () => WHITE, text: (dark) => (dark ? WARM_TEXT_DARK : WARM_TEXT_LIGHT) },
  cool: { fills: () => COOL, ink: () => WHITE, text: (dark) => (dark ? COOL_TEXT_DARK : COOL_TEXT_LIGHT) },
  muted: { fills: () => MUTED, ink: () => WHITE, text: (dark) => (dark ? MUTED_TEXT_DARK : MUTED_TEXT_LIGHT) },
};

/** A colour under a preset and theme: tile fill and ink, readable text, and a 16% tint. */
export function colorFor(name: ProjectColor, preset: Preset, dark: boolean): IdentityColor {
  const definition = PRESET_DEFINITIONS[preset];
  const fill = definition.fills(dark)[name];
  const text = definition.text?.(dark)[name] ?? (dark ? fill : LIGHT_TEXT[name]);
  return { fill, ink: definition.ink(dark), text, tint: `${fill}29` };
}

/** The channel mix of two #rrggbb colours, `amount` of the way from `from` to `to`. */
function mix(from: string, to: string, amount: number): string {
  const channel = (hex: string, index: number) => parseInt(hex.slice(index, index + 2), 16);
  return `#${[1, 3, 5]
    .map((index) => Math.round(channel(from, index) + (channel(to, index) - channel(from, index)) * amount))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("")}`;
}

/** WCAG relative luminance of a #rrggbb colour. */
function luminance(hex: string): number {
  const channel = (index: number) => {
    const value = parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/**
 * A custom colour: the fill as typed under every preset, the letter dark or white by its
 * luminance, and text moved toward white on dark or black on light until it reads.
 */
export function customColor(hex: string, dark: boolean): IdentityColor {
  const ink = luminance(hex) > 0.3 ? DARK_INK : WHITE;
  let text = hex;
  for (let step = 1; step <= 10; step += 1) {
    const ratio = dark ? (luminance(text) + 0.05) / 0.058 : 0.955 / (luminance(text) + 0.05);
    if (ratio >= 4.5) break;
    text = mix(hex, dark ? WHITE : "#000000", step / 10);
  }
  return { fill: hex, ink, text, tint: `${hex}29` };
}

/** A chosen colour, named or custom, under a preset and theme. */
export function choiceColor(choice: ColorChoice, preset: Preset, dark: boolean): IdentityColor {
  return isCustomColor(choice) ? customColor(choice, dark) : colorFor(choice, preset, dark);
}

/** A label's colour: a named choice keeps its Soft value under every preset. */
export const labelColor = (choice: ColorChoice, dark: boolean) => choiceColor(choice, "soft", dark);

/** The preset colour each stored host colour maps to. */
const HOST_HUES: Record<HostColor, ProjectColor> = {
  coral: "red",
  gold: "amber",
  mint: "emerald",
  aqua: "teal",
  azure: "blue",
  lavender: "violet",
  peach: "orange",
  silver: "slate",
};

/** A machine's colour: an older host colour maps to its hue; the rest as any chosen colour. */
export function hostColor(name: HostChoice, preset: Preset, dark: boolean): IdentityColor {
  return name in HOST_HUES
    ? colorFor(HOST_HUES[name as HostColor], preset, dark)
    : choiceColor(name as ColorChoice, preset, dark);
}

function hash(key: string): number {
  let value = 0;
  for (const character of key) value = (value * 31 + character.charCodeAt(0)) >>> 0;
  return value;
}

/** The color a project or group prefers when nobody chose one: the built-in sidebar's hash. */
export function autoColorName(key: string): ColorName {
  return COLOR_NAMES[hash(key) % COLOR_NAMES.length];
}

/** Each colour's OKLCH hue in degrees, to tell near colours apart. */
const HUES: Record<ProjectColor, number> = {
  violet: 300,
  sky: 225,
  emerald: 160,
  orange: 55,
  pink: 350,
  indigo: 275,
  teal: 190,
  red: 22,
  amber: 85,
  blue: 250,
  rose: 5,
  cyan: 205,
  lime: 125,
  fuchsia: 325,
  slate: 240,
  brown: 50,
};
const RING = [...COLOR_NAMES].sort((a, b) => HUES[a] - HUES[b]);
const hueGap = (a: ProjectColor, b: ProjectColor) => {
  const gap = Math.abs(HUES[a] - HUES[b]) % 360;
  return Math.min(gap, 360 - gap);
};

/**
 * Automatic colours for projects in list order: each keeps its hashed colour unless that is
 * under 40 degrees of hue from the colour just above it (chosen or automatic) or the same as the
 * one above that; then it takes the next colour round the hue ring that is not. Nothing above a
 * project depends on it, and below an added or removed project the colours settle back as soon as
 * one project keeps its own (usually the next one or two). Chosen colours are not in the result.
 */
export function spreadColors(
  keys: readonly string[],
  chosen: Readonly<Record<string, ColorChoice>>,
): Map<string, ColorName> {
  const out = new Map<string, ColorName>();
  // A custom colour has no hue on the ring, so it constrains nothing below it.
  let above: (ProjectColor | undefined)[] = [];
  const fits = (color: ColorName) =>
    (!above[0] || hueGap(color, above[0]) >= 40) && color !== above[1];
  for (const key of keys) {
    const own = chosen[key];
    let color: ProjectColor | undefined = own && !isCustomColor(own) ? own : undefined;
    if (!own) {
      const start = RING.indexOf(autoColorName(key));
      const steps = RING.map((_, step) => RING[(start + step) % RING.length]);
      const picked = steps.find(fits) ?? steps[0];
      out.set(key, picked);
      color = picked;
    }
    above = [color, above[0]];
  }
  return out;
}

/** The host color a host gets when nobody chose one. */
export function autoHostColorName(hostId: string): HostColor {
  return HOST_COLOR_NAMES[hash(hostId) % HOST_COLOR_NAMES.length];
}

export interface Colors {
  host(hostId: string): IdentityColor;
  project(viewKey: string): IdentityColor;
  /** The colour a project has when nobody chose one. */
  projectAuto(viewKey: string): ColorName;
  /** A label's chosen colour; null keeps it neutral. */
  label(labelKey: string): IdentityColor | null;
  named(name: ColorChoice): IdentityColor;
  /** A group's or space's color: the chosen one, else automatic from its id. */
  group(id: string, color: GroupColor): IdentityColor;
}

/**
 * Colors for the current preferences. Machines, projects and groups take the preset (tiles are
 * where a preset shows); labels keep their Soft colours under every preset.
 */
export function makeColors(
  values: Pick<
    SidebarPreferences,
    "appearance" | "hostOverrides" | "projectColors" | "labelColors"
  >,
  dark: boolean,
  /** Every project's view key in name order, so neighbours get apart colours. */
  projectOrder: readonly string[] = [],
): Colors {
  const preset = values.appearance.preset;
  const named = (name: ColorChoice) => choiceColor(name, preset, dark);
  // Paseo's colours are stock's: every project keeps its hashed colour, as the built-in sidebar.
  const spread = preset === "paseo" ? new Map<string, ColorName>() : spreadColors(projectOrder, values.projectColors);
  return {
    named,
    host: (hostId) => {
      const chosen = values.hostOverrides[hostId]?.color;
      return hostColor(chosen && chosen !== "auto" ? chosen : autoHostColorName(hostId), preset, dark);
    },
    project: (viewKey) =>
      named(values.projectColors[viewKey] ?? spread.get(viewKey) ?? autoColorName(viewKey)),
    projectAuto: (viewKey) => spread.get(viewKey) ?? autoColorName(viewKey),
    label: (labelKey) => {
      const chosen = values.labelColors[labelKey];
      return chosen ? labelColor(chosen, dark) : null;
    },
    group: (id, color) => named(color === "auto" ? autoColorName(id) : color),
  };
}
