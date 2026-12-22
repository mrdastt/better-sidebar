import type { Feature, SidebarPreferences } from "../shared/preferences";

/**
 * Which settings do nothing with the current choices, and why: one table read by the Look and
 * settings pages and the sidebar's own menus. A dimmed setting keeps its stored value.
 * Read from the code: Default and Flat never split by machine (only Pinned by machine does),
 * the tree builder (Machine and Default views) owns groups, single rows, folders, sub-projects
 * and the older fold, and Flat has no headers to stick.
 */
type SettingKey =
  | Feature
  | "machineOrder"
  | "pinnedGrouping"
  | "groupedItems"
  | "nesting"
  | "nestByFolder"
  | "subProjects"
  | "groupTile"
  | "groupCard"
  | "chatRows"
  | "treeChats"
  | "tagStyle"
  | "tagPlace"
  | "rowLabels"
  | "lineTwo"
  | "hoverCard";

interface AvailabilityContext {
  /** Two or more machines are known. */
  multiHost: boolean;
  /** A touch layout, which has no hover. */
  touch: boolean;
}

export type Availability = Partial<Record<SettingKey, string>>;

export const REASON = {
  treeViews: "Needs Machine or Default view",
  headingViews: "Shows in Machine and Status view",
  machineView: "Needs Machine view",
  notFlat: "Needs Machine, Default or Status view",
  tree: "Turn on Tree first",
  groups: "Turn on Groups first",
  labels: "Turn on Label tools first",
  headings: "Turn on Machine headings first",
  machines: "Needs two or more machines",
  pointer: "Web and desktop only",
  oneLine: "One-line rows show this in the hover card",
} as const;

type Values = Pick<
  SidebarPreferences,
  "view" | "features" | "headings" | "pinnedGrouping"
> & { appearance?: Pick<SidebarPreferences["appearance"], "rowStyle"> };

/** The reason each setting has no effect right now; a key that is missing is available. */
export function availability(values: Values, context: AvailabilityContext): Availability {
  const out: Availability = {};
  const { view, features } = values;
  const treeView = view === "machine" || view === "default";
  const headingView = view === "machine" || view === "status";
  const pinnedByMachine = values.pinnedGrouping === "machine";
  const enoughMachines = context.multiHost || values.headings === "on";
  const first = (key: SettingKey, ...reasons: (string | false)[]) => {
    const reason = reasons.find((r): r is string => typeof r === "string");
    if (reason) out[key] = reason;
  };

  first("headings", !enoughMachines && REASON.machines, !headingView && !pinnedByMachine && REASON.headingViews);
  first(
    "machineOrder",
    !features.headings && REASON.headings,
    !enoughMachines && REASON.machines,
    !headingView && !pinnedByMachine && REASON.headingViews,
  );
  first("pinnedGrouping", !features.headings && REASON.headings, !enoughMachines && REASON.machines);
  first("singleRows", !treeView && REASON.treeViews);
  first("olderFold", !treeView && REASON.treeViews);
  first("stickyHeaders", view === "flat" && REASON.notFlat);
  first("nestByFolder", !treeView && REASON.treeViews);
  first("subProjects", !treeView && REASON.treeViews);
  for (const key of ["groupedItems", "groupTile", "groupCard"] as const)
    first(key, !features.groups && REASON.groups, !treeView && REASON.treeViews);
  first("nesting", !features.groups && REASON.groups, view !== "machine" && REASON.machineView);
  first("chatRows", !features.tree && REASON.tree);
  first("treeChats", !features.tree && REASON.tree);
  // One-line rows have no second line: its items and Below title go to the hover card.
  const oneLine = values.appearance?.rowStyle === "compact" && REASON.oneLine;
  first("tagStyle", !features.labels && REASON.labels);
  first("tagPlace", !features.labels && REASON.labels, oneLine);
  // Paseo's own labels show without the Labels feature; only One-line rows hide them.
  first("rowLabels", oneLine);
  first("lineTwo", oneLine);
  first("hoverCard", context.touch && REASON.pointer);
  return out;
}
