import type { Features, LayoutPreset, SidebarPreferences } from "./preferences";

/**
 * The Sidebar page's starting points. Each sets view, features and look
 * together; the user then tweaks single switches. A preset never touches groups, spaces, order,
 * labels, rules or colours chosen by hand.
 */
interface PresetInfo {
  name: string;
  /** One line: what the preset is for. */
  description: string;
}

export const PRESET_INFO: Record<LayoutPreset, PresetInfo> = {
  paseo: { name: "Paseo", description: "Looks and behaves like Paseo's own sidebar" },
  organised: { name: "Organized", description: "Machines, your groups and chats under their workspace" },
  dense: { name: "Dense", description: "One line per row, smaller, for many workspaces" },
  triage: { name: "Triage", description: "What needs you first, sorted by status" },
};

const NONE: Features = {
  groups: false,
  spaces: false,
  labels: false,
  tree: false,
  headings: false,
  singleRows: false,
  inbox: false,
  statusChips: false,
  olderFold: false,
  stickyHeaders: false,
};

/** What a preset sets. Features not listed are off; the Paseo preset turns everything off. */
interface PresetValues {
  view: SidebarPreferences["view"];
  features: Partial<Features>;
  oneLine: boolean;
  size: number;
  olderDays?: number;
  treeChats?: SidebarPreferences["treeChats"];
  /** Only the Paseo preset sets these: stock's colours, marks and row items. */
  stock?: true;
}

const PRESETS: Record<LayoutPreset, PresetValues> = {
  paseo: { view: "default", features: {}, oneLine: false, size: 100, stock: true },
  organised: {
    view: "machine",
    features: { groups: true, tree: true, headings: true, singleRows: true, stickyHeaders: true },
    oneLine: false,
    size: 100,
    treeChats: "active",
  },
  dense: {
    view: "default",
    features: { singleRows: true, olderFold: true },
    oneLine: true,
    size: 90,
    olderDays: 14,
  },
  triage: {
    view: "status",
    features: { inbox: true, statusChips: true, tree: true, olderFold: true },
    oneLine: false,
    size: 100,
    olderDays: 7,
    treeChats: "active",
  },
};

/** Stock's row items (Settings > Sidebar in Paseo, its defaults). */
export const STOCK_ROW_ITEMS: SidebarPreferences["rowItems"] = {
  branch: false,
  project: false,
  host: "name",
  labels: true,
};

type Values = SidebarPreferences;

/** What a preset sets: whole values for scalars, only the named fields for objects. */
type PresetSet = Partial<{
  [Key in keyof Values]: Values[Key] extends object ? Partial<Values[Key]> : Values[Key];
}>;

/** A preset's own values, before any tweak. */
function presetDefaults(preset: LayoutPreset): PresetSet {
  const spec = PRESETS[preset];
  return {
    view: spec.view,
    features: { ...NONE, ...spec.features },
    appearance: {
      rowStyle: spec.oneLine ? "compact" : "paseo",
      size: spec.size,
      ...(spec.stock ? { preset: "paseo" as const, marks: "paseo" as const } : null),
    },
    ...(spec.olderDays ? { olderDays: spec.olderDays } : null),
    ...(spec.treeChats ? { treeChats: spec.treeChats } : null),
    ...(spec.stock ? { rowItems: STOCK_ROW_ITEMS, pinnedDivider: "none" as const, pinnedIcon: true } : null),
  };
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The values that differ from what the preset sets: only the fields the preset owns. */
export function presetTweaks(preset: LayoutPreset, values: Values): PresetSet {
  const tweaks: Record<string, unknown> = {};
  for (const [key, own] of Object.entries(presetDefaults(preset))) {
    const current = values[key as keyof Values] as unknown;
    if (isObject(own) && isObject(current)) {
      const changed = Object.entries(own).filter(([field, value]) => current[field] !== value);
      if (changed.length) tweaks[key] = Object.fromEntries(changed.map(([field]) => [field, current[field]]));
    } else if (current !== own) tweaks[key] = current;
  }
  return tweaks as PresetSet;
}

/** `set` over the current values: objects field by field; a value of the wrong type is skipped. */
function merge(current: Values, set: PresetSet, onto: PresetSet = {}): Partial<Values> {
  const out: Record<string, unknown> = { ...onto };
  for (const [key, value] of Object.entries(set)) {
    const base = (out[key] ?? current[key as keyof Values]) as unknown;
    if (isObject(value) && isObject(base)) {
      const fields = Object.entries(value).filter(([field, v]) => typeof v === typeof base[field]);
      out[key] = { ...base, ...Object.fromEntries(fields) };
    } else if (typeof value === typeof base) out[key] = value;
  }
  return out as Partial<Values>;
}

/**
 * Switching preset: the one being left keeps its tweaks under its id in `presetTweaks`, and the
 * one chosen comes back with its own (its entry is then dropped: the live values hold them).
 * `fresh` is Back to: the preset's own values, its saved tweaks forgotten.
 */
export function presetPatch(preset: LayoutPreset, current: Values, fresh = false): Partial<Values> {
  const saved = { ...current.presetTweaks };
  const leaving = presetTweaks(current.layoutPreset, current);
  if (Object.keys(leaving).length && current.layoutPreset !== preset)
    saved[current.layoutPreset] = leaving as Record<string, unknown>;
  else delete saved[current.layoutPreset];
  const own = presetDefaults(preset);
  const patch = merge(current, own);
  const back: PresetSet = fresh ? {} : current.layoutPreset === preset ? leaving : ((saved[preset] ?? {}) as PresetSet);
  delete saved[preset];
  return { ...merge(current, back, patch), layoutPreset: preset, presetTweaks: saved };
}

/** Forgets a preset's saved tweaks (the Reset on a card that is not the current one). */
export function forgetPresetTweaks(preset: LayoutPreset, current: Values): Partial<Values> {
  const saved = { ...current.presetTweaks };
  delete saved[preset];
  return { presetTweaks: saved };
}

/** Whether the values moved away from the preset they started from. */
export function presetChanged(values: Values): boolean {
  return Object.keys(presetTweaks(values.layoutPreset, values)).length > 0;
}
