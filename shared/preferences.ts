import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";
import { parseIcon } from "./icons";
import { AUTO_LABELS, RULE_MATCHES, type AutoLabelFlags } from "./labels";

/** Default is Paseo's own structure; Machine puts machines over groups and projects. */
export const VIEWS = ["default", "machine", "status", "flat"] as const;
/** When machine headings show (with the feature on): two or more machines, or always. */
const HEADINGS = ["auto", "on"] as const;
/** A quiet section heading, or an icon badge in the machine's color. */
const HEADING_STYLES = ["label", "badge"] as const;
/** Order of machine headings: dragged by hand, by name, or by latest activity. */
export const MACHINE_ORDERS = ["manual", "name", "recent"] as const;
/** Chats under their workspace: the ones that run or need you, or all of them. */
const TREE_CHATS = ["active", "all"] as const;
/** The Spaces bar at the bottom of the view: icons, dots that grow into icons on hover, or none. */
const SPACES_BARS = ["icons", "dots", "off"] as const;
export type SpacesBar = (typeof SPACES_BARS)[number];
/** What separates Pinned from Workspaces. */
const DIVIDERS = ["none", "line", "space"] as const;
/** The feature switches (Sidebar page); a feature that is off shows nowhere. */
const FEATURES = [
  "groups",
  "spaces",
  "labels",
  "tree",
  "headings",
  "singleRows",
  "inbox",
  "statusChips",
  "olderFold",
  "stickyHeaders",
] as const;
export const NESTINGS = ["machineFirst", "groupFirst"] as const;
export const GROUPED_ITEMS = ["groupOnly", "both"] as const;
/** The Sort menu: newest created, latest activity, or by hand. */
const SORTS = ["created", "lastPrompt", "manual"] as const;
/** Order of one list: dragged by hand, or by created time, or by last activity. */
export const LIST_SORTS = ["manual", "newest", "recent"] as const;
export const PINNED_GROUPINGS = ["flat", "machine"] as const;
export const TITLE_SOURCES = ["title", "branch"] as const;
const TRAILING = ["timestamp", "diff", "none"] as const;
export const CHECKS_DISPLAY = ["iconAndText", "icon", "none"] as const;

/** Display menu shortcuts: needs input, running, failed. */
export const QUICK_FILTERS = ["needs", "running", "failed"] as const;
export type QuickFilter = (typeof QUICK_FILTERS)[number];

export const COLOR_NAMES = [
  "violet",
  "sky",
  "emerald",
  "orange",
  "pink",
  "indigo",
  "teal",
  "red",
  "amber",
  "blue",
] as const;
/** Colour presets. Soft is the default; a stored "default" (the old palette) is Soft. */
export const PRESETS = ["soft", "paseo", "mono", "vivid", "warm", "cool", "muted"] as const;
/** The machine on a row's second line. */
export const HOST_ITEMS = ["off", "icon", "name"] as const;
export type HostItem = (typeof HOST_ITEMS)[number];
/** Starting points on the Sidebar settings page (shared/presets.ts holds what each sets). */
export const LAYOUT_PRESETS = ["paseo", "organised", "dense", "triage"] as const;
export type LayoutPreset = (typeof LAYOUT_PRESETS)[number];
/** The Size setting in percent: 80 to 130 in steps of 5. */
export const SIZE_RANGE = { min: 80, max: 130, step: 5, default: 100 } as const;

/** The Size a stored density stands for (Density became Size). */
function sizeForDensity(density: unknown): number {
  return density === "compact" ? 90 : density === "comfortable" ? 110 : 100;
}

const sizeValue = z
  .number()
  .transform((value) =>
    Math.min(SIZE_RANGE.max, Math.max(SIZE_RANGE.min, Math.round(value / SIZE_RANGE.step) * SIZE_RANGE.step)),
  );
/**
 * How a label is drawn: a soft neutral pill (tinted when the label has a colour), an outline,
 * coloured text, or a dot before the name. Older documents stored filled, solid or tinted.
 */
export const LABEL_STYLES = ["tag", "outline", "text", "dot"] as const;
/** What the status shows: a dot with a hover card, a word beside it, or a word instead. */
export const STATUS_DISPLAYS = ["dot", "label", "replace"] as const;
export const GUIDES = ["off", "thin", "thick"] as const;
/** Row sizes in every view: Paseo's own (measured) or a tighter compact set. */
const ROW_STYLES = ["paseo", "compact"] as const;
/** Status marks: Paseo's own small dots, solid dots, or hollow rings. */
export const MARK_STYLES = ["paseo", "filled", "outline"] as const;
/** The line under a row that says what a chat is doing: only its icon in color, or the text too. */
export const STATUS_LINES = ["icon", "all"] as const;
/** Where machine tag, project chip, branch and labels sit: a second line, or right-aligned. */
export const TAG_PLACES = ["below", "right"] as const;
/** What a chat row under a workspace leads with. */
export const CHAT_ROW_LEADS = ["both", "mark", "icon"] as const;
/** A group heading's tile: up to three overlapped project tiles, or the group's icon. */
export const GROUP_TILES = ["stack", "icon"] as const;
export const TIME_FORMATS = ["relative", "absolute"] as const;
export const HOST_ICONS = ["auto", "laptop", "desktop", "server", "gpu", "cloud"] as const;

/** Colors a project can be given: the ten automatic ones and six more. */
export const PROJECT_COLOR_NAMES = [
  ...COLOR_NAMES,
  "rose",
  "cyan",
  "lime",
  "fuchsia",
  "slate",
  "brown",
] as const;
/**
 * Colors a host can be given: a light, bright set of its own, read as heading text and guide
 * lines, and never one of the project colors.
 */
export const HOST_COLOR_NAMES = [
  "coral",
  "gold",
  "mint",
  "aqua",
  "azure",
  "lavender",
  "peach",
  "silver",
] as const;

/** An automatic color: the built-in identity palette, varied by preset. */
export type ColorName = (typeof COLOR_NAMES)[number];
export type ProjectColor = (typeof PROJECT_COLOR_NAMES)[number];
export type HostColor = (typeof HOST_COLOR_NAMES)[number];
/** A colour typed by hand, stored as lowercase `#rrggbb`. */
type CustomColor = `#${string}`;
/** A colour chosen for a machine, project, group or label: a named one or a custom one. */
export type ColorChoice = ProjectColor | CustomColor;
/** A machine also reads the older host colour names. */
export type HostChoice = HostColor | ColorChoice;

export const isCustomColor = (value: unknown): value is CustomColor =>
  typeof value === "string" && /^#[0-9a-f]{6}$/.test(value);

/** Typed text as a custom colour: `#abc`, `abc` or `#aabbcc` in any case; undefined otherwise. */
export function parseHexColor(text: string): CustomColor | undefined {
  const hex = text.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{3}$/.test(hex)) return `#${[...hex].map((digit) => digit + digit).join("")}`;
  return /^[0-9a-f]{6}$/.test(hex) ? `#${hex}` : undefined;
}

const isProjectColor = (value: unknown): value is ProjectColor =>
  (PROJECT_COLOR_NAMES as readonly unknown[]).includes(value);
const isColorChoice = (value: unknown): value is ColorChoice => isProjectColor(value) || isCustomColor(value);
/** A chosen colour, or "auto"; anything else reads as "auto". */
const colorChoice = z.custom<ColorChoice | "auto">((value) => value === "auto" || isColorChoice(value));
export type Preset = (typeof PRESETS)[number];
export type GroupTile = (typeof GROUP_TILES)[number];
export type LabelStyle = (typeof LABEL_STYLES)[number];
export type TimeFormat = (typeof TIME_FORMATS)[number];
export type HostIcon = (typeof HOST_ICONS)[number];
export type ViewMode = (typeof VIEWS)[number];
export type MachineOrder = (typeof MACHINE_ORDERS)[number];
export type TreeChats = (typeof TREE_CHATS)[number];
export type Feature = (typeof FEATURES)[number];
export type Features = Record<Feature, boolean>;
export type Nesting = (typeof NESTINGS)[number];
export type GroupedItems = (typeof GROUPED_ITEMS)[number];
export type Sort = (typeof SORTS)[number];
export type ListSort = (typeof LIST_SORTS)[number];
export type PinnedGrouping = (typeof PINNED_GROUPINGS)[number];
export type TitleSource = (typeof TITLE_SOURCES)[number];

/** Row items with a switch in the Show menu. */
const rowItems = z.object({
  branch: z.boolean().default(false),
  /** The project on line 2 where no heading names it (stock's Project item). */
  project: z.boolean().catch(false).default(false),
  /** The machine on line 2 (stock's Host item): off, its icon, or icon and name. An old switch maps over. */
  host: z
    .preprocess((value) => (value === true ? "name" : value === false ? "off" : value), z.enum(HOST_ITEMS))
    .catch("name")
    .default("name"),
  labels: z.boolean().default(true),
});

const OLD_TAG_STYLES: Record<string, string> = { solid: "tag", filled: "tag", tinted: "text" };

/** Older documents hold filled, solid or tinted; each becomes the nearest label style. */
function migrateTagStyle(value: unknown): unknown {
  return typeof value === "string" ? (OLD_TAG_STYLES[value] ?? value) : value;
}

/** Settings page values. Each field falls back to its default on a value it does not know. */
const appearance = z.preprocess(
  (value) =>
    typeof value === "object" && value !== null && !("size" in value)
      ? {
          ...value,
          // One-line rows replaced the Compact row style, whose smaller look is now Size 90.
          size:
            (value as { rowStyle?: unknown }).rowStyle === "compact"
              ? 90
              : sizeForDensity((value as { density?: unknown }).density),
        }
      : value,
  z.object({
  // The old "default" palette is Soft.
  preset: z.preprocess((value) => (value === "default" ? "soft" : value), z.enum(PRESETS)).catch("paseo"),
  /** Row height, text, tiles and marks together, in percent. */
  size: sizeValue.catch(SIZE_RANGE.default).default(SIZE_RANGE.default),
  /** The style of labels that have none of their own. */
  tagStyle: z.preprocess(migrateTagStyle, z.enum(LABEL_STYLES)).catch("tag"),
  guides: z.enum(GUIDES).catch("thin"),
  timeFormat: z.enum(TIME_FORMATS).catch("relative"),
  /** "compact" is One-line rows (one line per row; branch and labels in the hover card). */
  rowStyle: z.enum(ROW_STYLES).catch("paseo").default("paseo"),
  marks: z.enum(MARK_STYLES).catch("paseo").default("paseo"),
  statusLine: z.enum(STATUS_LINES).catch("icon").default("icon"),
  tagPlace: z.enum(TAG_PLACES).catch("below").default("below"),
  chatRows: z.enum(CHAT_ROW_LEADS).catch("both").default("both"),
  groupTile: z.enum(GROUP_TILES).catch("stack").default("stack"),
  groupCard: z.boolean().catch(true).default(true),
  hoverCard: z.boolean().catch(true).default(true),
  }),
);

const APPEARANCE_DEFAULTS: z.output<typeof appearance> = {
  preset: "paseo",
  size: SIZE_RANGE.default,
  tagStyle: "tag",
  guides: "thin",
  timeFormat: "relative",
  rowStyle: "paseo",
  marks: "paseo",
  statusLine: "icon",
  tagPlace: "below",
  chatRows: "both",
  groupTile: "stack",
  groupCard: true,
  hoverCard: true,
};

/** Paseo renames hosts itself, so a host keeps its own name; a 0.4.0 `name` is stripped. */
const hostOverride = z.object({
  color: z
    .custom<HostChoice | "auto">(
      (value) => value === "auto" || isColorChoice(value) || (HOST_COLOR_NAMES as readonly unknown[]).includes(value),
    )
    .catch("auto"),
  icon: z.enum(HOST_ICONS).catch("auto"),
});

/** Server id to override; an entry that is not an override is dropped, not the whole map. */
const hostOverrides = z
  .record(z.string(), z.unknown())
  .catch({})
  .transform((entries) => {
    const kept: Record<string, z.output<typeof hostOverride>> = {};
    for (const [hostId, value] of Object.entries(entries)) {
      const parsed = hostOverride.safeParse(value);
      if (parsed.success) kept[hostId] = parsed.data;
    }
    return kept;
  });

/** View key to color; entries with an unknown color are dropped. */
const projectColors = z
  .record(z.string(), z.unknown())
  .catch({})
  .transform(
    (entries) =>
      Object.fromEntries(
        Object.entries(entries).filter(([, color]) => isColorChoice(color)),
      ) as Record<string, ColorChoice>,
  );

/** View key to icon; entries that are not a set icon or one emoji are dropped. */
const projectIcons = z
  .record(z.string(), z.unknown())
  .catch({})
  .transform((entries) => {
    const kept: Record<string, string> = {};
    for (const [viewKey, value] of Object.entries(entries)) {
      const icon = parseIcon(value);
      if (icon) kept[viewKey] = icon;
    }
    return kept;
  });

/** Lowercased label name to color; entries with an unknown color are dropped. */
const labelColors = projectColors;

/** One label's own look: a style (or the default one) and an optional small icon. */
const labelLook = z.object({
  style: z.enum([...LABEL_STYLES, "default"]).catch("default").default("default"),
  icon: z.unknown().transform(parseIcon).optional().catch(undefined),
});
export type LabelLook = z.output<typeof labelLook>;

/** Lowercased label name to its look; a damaged entry is dropped, not the whole map. */
const labelLooks = z
  .record(z.string(), z.unknown())
  .catch({})
  .transform((entries) => {
    const kept: Record<string, LabelLook> = {};
    for (const [key, value] of Object.entries(entries)) {
      const parsed = labelLook.safeParse(value);
      if (parsed.success) kept[key] = parsed.data;
    }
    return kept;
  });

const text = z.string().trim().min(1);

/** A label rule. An entry with no text or label is dropped; a damaged switch reads as on. */
const labelRule = z.object({
  id: text,
  match: z.enum(RULE_MATCHES),
  contains: text,
  label: text,
  enabled: z.boolean().catch(true),
});

/** The automatic labels, each off until turned on; a damaged value reads as off. */
const autoLabelFlags = z.object(
  Object.fromEntries(
    AUTO_LABELS.map((name) => [name, z.boolean().catch(false).default(false)]),
  ) as {
    [Name in (typeof AUTO_LABELS)[number]]: z.ZodDefault<z.ZodCatch<z.ZodBoolean>>;
  },
);
const AUTO_LABEL_DEFAULTS: AutoLabelFlags = {
  status: false,
  reply: false,
  you: false,
  model: false,
};

/** The actions an agent may be allowed; one settings switch each. Group creation uses `add`. */
export const AGENT_ACTIONS = [
  "list",
  "add",
  "label",
  "pin",
  "rename",
  "reorder",
  "move",
  "delete",
] as const;
export type AgentAction = (typeof AGENT_ACTIONS)[number];
export type AgentPermissions = Record<AgentAction, boolean>;

/** Read-and-add actions are on; actions that change what is already arranged are off. */
export const AGENT_PERMISSION_DEFAULTS: AgentPermissions = {
  list: true,
  add: true,
  label: true,
  pin: true,
  rename: false,
  reorder: false,
  move: false,
  delete: false,
};

/** One switch per action; a damaged switch reads as its default. */
const agentPermissions = z.object(
  Object.fromEntries(
    AGENT_ACTIONS.map((action) => [
      action,
      z.boolean().catch(AGENT_PERMISSION_DEFAULTS[action]).default(AGENT_PERMISSION_DEFAULTS[action]),
    ]),
  ) as Record<AgentAction, z.ZodDefault<z.ZodCatch<z.ZodBoolean>>>,
);

/** Child view key to parent view key; entries that are not two different keys are dropped. */
const subProjects = z
  .record(z.string(), z.unknown())
  .catch({})
  .transform((entries) => {
    const kept: Record<string, string> = {};
    for (const [child, parent] of Object.entries(entries))
      if (typeof parent === "string" && parent !== "" && parent !== child) kept[child] = parent;
    // One level only: a parent that is itself a child is dropped.
    for (const child of Object.keys(kept)) if (kept[kept[child]] !== undefined) delete kept[child];
    return kept;
  });

/** List key to item keys; a damaged entry is dropped, not the whole map. */
const orderMap = z
  .record(z.string(), z.unknown())
  .catch({})
  .transform((entries) => {
    const kept: Record<string, string[]> = {};
    for (const [listKey, value] of Object.entries(entries)) {
      if (!Array.isArray(value)) continue;
      const items = value.filter((item): item is string => typeof item === "string");
      kept[listKey] = [...new Set(items)];
    }
    return kept;
  });

/** List key to sort; entries with an unknown sort are dropped. */
const sortMap = z
  .record(z.string(), z.unknown())
  .catch({})
  .transform(
    (entries) =>
      Object.fromEntries(
        Object.entries(entries).filter(([, sort]) =>
          (LIST_SORTS as readonly unknown[]).includes(sort),
        ),
      ) as Record<string, ListSort>,
  );

/** An array whose damaged entries are dropped one by one, never the whole list. */
function lenientList<S extends z.ZodType>(entry: S, dedupeBy?: (value: z.output<S>) => string) {
  return z
    .array(z.unknown())
    .catch([])
    .transform((entries) => {
      const seen = new Set<string>();
      const kept: z.output<S>[] = [];
      for (const value of entries) {
        const parsed = entry.safeParse(value);
        if (!parsed.success) continue;
        const id = dedupeBy?.(parsed.data);
        if (id !== undefined) {
          if (seen.has(id)) continue;
          seen.add(id);
        }
        kept.push(parsed.data);
      }
      return kept;
    });
}

const workspaceRef = z.object({ kind: z.literal("workspace"), hostId: text, workspaceId: text });
const chatRef = z.object({ kind: z.literal("chat"), hostId: text, agentId: text });

/** What a group holds: a project, a workspace or a single chat, from any machine. */
const groupRef = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("project"), hostId: text, viewKey: text }),
  workspaceRef,
  chatRef,
]);
export type GroupRef = z.output<typeof groupRef>;

const groupColor = colorChoice;

/** The plugin's own folder. An entry with no id or name is dropped. */
const group = z.object({
  id: text,
  name: text,
  color: groupColor.catch("auto"),
  /** A lucide icon name or an emoji; none means the name's initial. */
  icon: z.unknown().transform(parseIcon).optional().catch(undefined),
  items: lenientList(groupRef, refKey).default([]),
});
export type Group = z.output<typeof group>;
export type GroupColor = z.output<typeof groupColor>;

/** A single workspace or chat moved into a Space on its own, from any machine. */
const spaceItem = z.discriminatedUnion("kind", [workspaceRef, chatRef]);

/** A holder of groups, projects, workspaces and chats; the sidebar shows one at a time. */
const space = z.object({
  id: text,
  name: text,
  color: groupColor.catch("auto"),
  /** One emoji (or a set icon name) for the Spaces bar; none shows the space's coloured dot. */
  icon: z.unknown().transform(parseIcon).optional().catch(undefined),
  groupIds: lenientList(text).default([]),
  projectKeys: lenientList(text).default([]),
  // Its own key, so an older version that does not know it still reads the rest.
  items: lenientList(spaceItem, refKey).default([]),
});
export type Space = z.output<typeof space>;

/** Identity of a ref inside a group, so one item is never listed twice. */
export function refKey(ref: GroupRef): string {
  if (ref.kind === "project") return `project:${ref.hostId}:${ref.viewKey}`;
  if (ref.kind === "workspace") return `workspace:${ref.hostId}:${ref.workspaceId}`;
  return `chat:${ref.hostId}:${ref.agentId}`;
}

/** Every feature off (the Paseo preset): a new user's sidebar starts exactly like Paseo's own. */
const FEATURE_DEFAULTS: Features = Object.fromEntries(FEATURES.map((name) => [name, false])) as Features;

/** One switch per feature; a damaged switch reads as its default. */
const features = z.object(
  Object.fromEntries(
    FEATURES.map((name) => [
      name,
      z.boolean().catch(FEATURE_DEFAULTS[name]).default(FEATURE_DEFAULTS[name]),
    ]),
  ) as {
    [Name in Feature]: z.ZodDefault<z.ZodCatch<z.ZodBoolean>>;
  },
);

/** Shared with every device and machine: layout, look, colors and icons. */
const layoutFields = {
  /** The preset last picked on the Sidebar page; the page says when values moved away from it. */
  layoutPreset: z.enum(LAYOUT_PRESETS).catch("paseo").default("paseo"),
  /**
   * Each preset's tweaks, kept when the user leaves it and put back on return: only the values
   * that differ from what the preset sets (shared/presets.ts). A layout without it reads as none.
   */
  presetTweaks: z
    .record(z.string(), z.unknown())
    .catch({})
    .default({})
    .transform((entries) => {
      const kept: Partial<Record<LayoutPreset, Record<string, unknown>>> = {};
      for (const preset of LAYOUT_PRESETS) {
        const value = entries[preset];
        if (typeof value === "object" && value !== null && !Array.isArray(value))
          kept[preset] = value as Record<string, unknown>;
      }
      return kept;
    }),
  view: z.enum(VIEWS).catch("default").default("default"),
  features: features.default(FEATURE_DEFAULTS).catch(FEATURE_DEFAULTS),
  /** When machine headings show, over each machine's projects and in Status, Flat and Pinned. */
  headings: z.enum(HEADINGS).catch("auto").default("auto"),
  headingStyle: z.enum(HEADING_STYLES).catch("label").default("label"),
  machineOrder: z.enum(MACHINE_ORDERS).catch("manual").default("manual"),
  /** The Tree feature: which chats show under their workspace. */
  treeChats: z.enum(TREE_CHATS).catch("active").default("active"),
  /** The project tile in front of the title on rows with no project heading above (Pinned). */
  pinnedIcon: z.boolean().catch(true).default(true),
  /**
   * "Pin new chats automatically": when it was turned on, or null when off. Only workspaces
   * created after it are pinned (client/auto-pin.ts). Shared, as Paseo's pins themselves are.
   */
  autoPinSince: z.string().nullable().catch(null).default(null),
  /**
   * "Pin new chats with no project": the same for workspaces without a project. Absent until it
   * is set by hand; until then it follows `autoPinSince` (`autoPinTimes`).
   */
  autoPinNoProjectSince: z.string().nullable().optional().catch(undefined),
  // Stock has no divider between Pinned and Workspaces.
  pinnedDivider: z.enum(DIVIDERS).catch("none").default("none"),
  /** The Older fold feature: workspaces idle for more than this many days fold away. */
  olderDays: z.number().int().min(1).max(365).catch(14).default(14),
  nesting: z.enum(NESTINGS).catch("machineFirst").default("machineFirst"),
  groupedItems: z.enum(GROUPED_ITEMS).catch("groupOnly").default("groupOnly"),
  groups: lenientList(group, (value) => value.id).default([]),
  spaces: lenientList(space, (value) => value.id).default([]),
  /** The Spaces feature's bar at the bottom of the view. */
  spacesBar: z.enum(SPACES_BARS).catch("dots").default("dots"),
  sort: z.enum(SORTS).default("created"),
  /** Hand order per list; see client/order.ts for the list keys. */
  order: orderMap.default({}),
  /** Sort per list. A list with none follows `sort` (Pinned: recent). */
  sorts: sortMap.default({}),
  /** Pinned's own grouping, apart from the main list. */
  pinnedGrouping: z.enum(PINNED_GROUPINGS).catch("flat").default("flat"),
  titleSource: z.enum(TITLE_SOURCES).default("title"),
  trailing: z.enum(TRAILING).default("timestamp"),
  checks: z.enum(CHECKS_DISPLAY).default("iconAndText"),
  // `prefault` parses the empty object, so the item defaults above apply.
  rowItems: rowItems.prefault({}),
  showBackground: z.boolean().default(false),
  // Missing or not an object (null, a newer shape): fall back rather than invalidate the document.
  appearance: appearance.default(APPEARANCE_DEFAULTS).catch(APPEARANCE_DEFAULTS),
  /** Per server id: color and icon. */
  hostOverrides: hostOverrides.default({}),
  /** Per project view key: tag and tile color. */
  projectColors: projectColors.default({}),
  /** Per project view key: a lucide icon from the set or one emoji, instead of the initial. */
  projectIcons: projectIcons.default({}),
  /** Per lowercased label name: its colour. A label with none stays neutral. */
  labelColors: labelColors.default({}),
  /** Per lowercased label name: its own style and icon. */
  labelStyles: labelLooks.default({}),
  /** "Title or project contains X: label Y", applied by the plugin server as Paseo labels. */
  labelRules: lenientList(labelRule, (value) => value.id).default([]),
  /** Labels the plugin server works out from each workspace's chats. */
  autoLabels: autoLabelFlags.default(AUTO_LABEL_DEFAULTS).catch(AUTO_LABEL_DEFAULTS),
  /** What the status shows beside each row. */
  statusDisplay: z.enum(STATUS_DISPLAYS).catch("dot").default("dot"),
  /** Show projects nested by their shared parent folders. */
  nestByFolder: z.boolean().catch(false).default(false),
  /** Child project view key to its parent's, one level. */
  subProjects: subProjects.default({}),
  /** Which sidebar actions agents may use. */
  agentPermissions: agentPermissions.default(AGENT_PERMISSION_DEFAULTS),
};

/** This device only: what is folded and filtered right now. */
const deviceFields = {
  /** Server ids. Empty means every host. */
  hostFilter: z.array(z.string()).default([]),
  /** Project view keys. Empty means every project. */
  projectFilter: z.array(z.string()).default([]),
  /** Lowercased label names; the empty string stands for "Unlabelled". Empty means no filter. */
  labelFilter: z.array(z.string()).default([]),
  /** Quick filters on the workspace's status; empty means none. */
  quickFilter: z.array(z.enum(QUICK_FILTERS)).catch([]).default([]),
  /** Collapse keys; client/layout.ts owns their format. */
  collapsed: z.array(z.string()).default([]),
  /** Space id; null shows everything. An id that no longer exists also shows everything. */
  activeSpace: z.string().nullable().catch(null).default(null),
};

const filled = (value: unknown) =>
  Array.isArray(value)
    ? value.length > 0
    : typeof value === "object" && value !== null && Object.keys(value).length > 0;

/**
 * The features a document saved before the Features page already uses: groups, spaces, labels
 * (rules, colors or automatic labels) and single rows. Everything else starts off.
 */
function usedFeatures(doc: Record<string, unknown>): Features {
  const auto = doc.autoLabels;
  const anyAuto =
    typeof auto === "object" && auto !== null && Object.values(auto).some((on) => on === true);
  return {
    ...FEATURE_DEFAULTS,
    groups: filled(doc.groups) || doc.view === "group",
    spaces: filled(doc.spaces),
    labels: filled(doc.labelRules) || filled(doc.labelColors) || filled(doc.labelStyles) || anyAuto,
    singleRows: doc.singleRows === true,
    // Host headings were a Show switch; off stays off.
    headings: (doc.rowItems as Record<string, unknown> | undefined)?.host !== false,
  };
}

/**
 * Older documents. Before views there was `grouping` (status, or project which is now Machine).
 * Before the Features page there were no `features`: they follow what the document uses, and
 * the Group view becomes Default with Groups on.
 */
function migrate(value: unknown): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return value;
  let doc = value as Record<string, unknown>;
  if (!("view" in doc) && "grouping" in doc) {
    const { grouping, ...rest } = doc;
    doc = grouping === "status" ? { ...rest, view: "status" } : { ...rest, view: "machine" };
  }
  if ("features" in doc || Object.keys(doc).length === 0) return doc;
  const next: Record<string, unknown> = { ...doc, features: usedFeatures(doc) };
  if (doc.view === "group") next.view = "default";
  return next;
}

/**
 * Drops keys whose value is undefined (an optional field that fell back). Paseo stores settings
 * as JSON and rejects the whole document when a value is undefined, so one damaged icon would
 * otherwise hide every group, order and color.
 */
function jsonSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

// Unknown keys are dropped, so an older document with keys no longer used still loads.
const layoutSchema = z
  .preprocess(migrate, z.object(layoutFields))
  .transform(jsonSafe);
export type LayoutValues = z.output<typeof layoutSchema>;
export const DEFAULT_LAYOUT: LayoutValues = layoutSchema.parse({});

/** When each automatic pin switch was turned on, or null when it is off. */
export interface AutoPinTimes {
  /** For workspaces in a project. */
  project: string | null;
  /** For workspaces without one. */
  noProject: string | null;
}

/** The two automatic pin switches as they work now: the second follows the first until it is set. */
export function autoPinTimes(
  values: Pick<LayoutValues, "autoPinSince" | "autoPinNoProjectSince">,
): AutoPinTimes {
  const { autoPinSince: project, autoPinNoProjectSince: noProject } = values;
  return { project, noProject: noProject === undefined ? project : noProject };
}

/** The keys stored in the shared layout; everything else stays on the device. */
const LAYOUT_KEYS = Object.keys(layoutFields) as (keyof typeof layoutFields)[];

/**
 * The layout. Host scoped: the plugin server stores it in `layout.json`. The plugin runs on one
 * machine, and Paseo draws the sidebar with that machine's copy, so every device shows this one.
 */
export const layoutSettings = defineSettings({
  id: "layout",
  scope: "host",
  version: 1,
  schema: layoutSchema,
});

/** The shared part of a patch. */
export function layoutPart(patch: Partial<SidebarPreferences>): Partial<LayoutValues> {
  const part: Record<string, unknown> = {};
  for (const key of LAYOUT_KEYS) if (key in patch) part[key] = patch[key];
  return part as Partial<LayoutValues>;
}

/** The device part of a patch. */
export function devicePart(patch: Partial<SidebarPreferences>): Partial<DeviceValues> {
  const part: Record<string, unknown> = {};
  for (const key of DEVICE_KEYS) if (key in patch) part[key] = patch[key];
  return part as Partial<DeviceValues>;
}

/**
 * The two parts a device can keep its own copy of. Order: hand order of every list, the sorts, the
 * default sort, machine order and Pinned's grouping (the set the Order reset covers). Layout:
 * every other layout key.
 */
export type Part = "order" | "layout";
const ORDER_KEYS = new Set<string>(["order", "sorts", "sort", "machineOrder", "pinnedGrouping"]);
export const partOf = (key: string): Part => (ORDER_KEYS.has(key) ? "order" : "layout");

/** The fields of `part` in `values`. */
export function pickPart(values: LayoutValues, part: Part): Partial<LayoutValues> {
  const picked: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) if (partOf(key) === part) picked[key] = value;
  return picked as Partial<LayoutValues>;
}

/**
 * Whether this device keeps its own copy of a part: `deviceOnly` is the look,
 * labels and groups, and the order too unless `deviceOnlyOrder` says otherwise (a device that
 * chose before the split keeps its choice for both).
 */
export function ownOnDevice(device: Pick<DeviceValues, "deviceOnly" | "deviceOnlyOrder">, part: "order" | "layout") {
  return part === "order" ? (device.deviceOnlyOrder ?? device.deviceOnly) : device.deviceOnly;
}

/** The sidebar's values: per part, this device's own copy when it keeps one, else the shared one. */
export function combine(layout: LayoutValues, device: DeviceValues): SidebarPreferences {
  const ownOrder = ownOnDevice(device, "order") && device.local !== null;
  const ownLayout = ownOnDevice(device, "layout") && device.local !== null;
  const values: Record<string, unknown> = {};
  for (const key of LAYOUT_KEYS) {
    const own = partOf(key) === "order" ? ownOrder : ownLayout;
    values[key] = own && device.local ? device.local[key] : layout[key];
  }
  for (const key of DEVICE_KEYS) values[key] = device[key];
  return values as SidebarPreferences;
}

const deviceSchema = z.object({
  ...deviceFields,
  /** "This device only" for the look, labels and groups: use `local` instead of the shared layout. */
  deviceOnly: z.boolean().default(false),
  /** The same for the order; absent: follows `deviceOnly` (devices that chose before the split). */
  deviceOnlyOrder: z.boolean().optional().catch(undefined),
  /** This device's own layout while it keeps a part; a copy of the shared one when turned on. */
  local: layoutSchema.nullable().catch(null).default(null),
});
export type DeviceValues = z.output<typeof deviceSchema>;
const DEVICE_KEYS = Object.keys(deviceFields) as (keyof typeof deviceFields)[];

/** Folds, filters and the "This device only" switch. Device scoped: never synced. */
export const deviceSettings = defineSettings({
  id: "device",
  scope: "device",
  version: 1,
  schema: deviceSchema,
});

const schema = z.object({ ...layoutFields, ...deviceFields });

/** What the sidebar reads: the shared layout (or this device's own) plus this device's state. */
export type SidebarPreferences = z.output<typeof schema>;

export const DEFAULT_PREFERENCES: SidebarPreferences = schema.parse({});

/**
 * The project keys this device has seen, by `host:project id` (client/runtime.tsx). Device scoped:
 * a host that is offline when the app starts keeps its rows' keys, so their order and colours.
 */
export const projectKeySettings = defineSettings({
  id: "project-keys",
  scope: "device",
  version: 1,
  schema: z.object({ keys: z.record(z.string(), z.string()).catch({}).default({}) }),
});

/**
 * The workspace that was open last on this device. The app opens it again after a reload; that is
 * not the user opening it, so the Space they picked stays. Kept apart from the folds and filters:
 * it changes with every workspace opened, and nothing drawn reads it.
 */
export const lastWorkspaceSettings = defineSettings({
  id: "last-workspace",
  scope: "device",
  version: 1,
  schema: z.object({ key: z.string().nullable().catch(null).default(null) }),
});
