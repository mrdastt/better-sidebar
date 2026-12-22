import { DEFAULT_LAYOUT, type LayoutValues } from "./preferences";

/** The areas the Look page can reset on their own. */
const RESET_AREAS = ["order", "colors", "labels", "look"] as const;
export type ResetArea = (typeof RESET_AREAS)[number];

type Patch = Partial<LayoutValues>;

const appearanceOf = (current: LayoutValues, keep: "tagStyle" | "everythingElse") => {
  const base = DEFAULT_LAYOUT.appearance;
  return keep === "tagStyle"
    ? { ...base, tagStyle: current.appearance.tagStyle }
    : { ...current.appearance, tagStyle: base.tagStyle };
};

/**
 * What one reset changes, as a patch over the shared layout. Groups, Spaces, views and every
 * item stay; only the named area goes back to its defaults.
 * - order: hand order, sorts, Pinned's own grouping, machine order.
 * - colors: host, project, group, Space and label colors, plus every icon.
 * - labels: the default label style and each label's colour, style and icon.
 * - look: preset, size, one-line rows, guides, time format, the status display, the machine heading
 *   style and Pinned's icon and divider.
 */
export function resetPatch(area: ResetArea, current: LayoutValues): Patch {
  switch (area) {
    case "order":
      return {
        order: {},
        sorts: {},
        sort: DEFAULT_LAYOUT.sort,
        pinnedGrouping: DEFAULT_LAYOUT.pinnedGrouping,
        machineOrder: DEFAULT_LAYOUT.machineOrder,
      };
    case "colors":
      return {
        hostOverrides: {},
        projectColors: {},
        projectIcons: {},
        labelColors: {},
        groups: current.groups.map(({ icon: _icon, ...group }) => ({ ...group, color: "auto" })),
        spaces: current.spaces.map(({ icon: _icon, ...space }) => ({ ...space, color: "auto" })),
      };
    case "labels":
      return {
        labelColors: {},
        labelStyles: {},
        appearance: appearanceOf(current, "everythingElse"),
      };
    case "look":
      return {
        appearance: appearanceOf(current, "tagStyle"),
        statusDisplay: DEFAULT_LAYOUT.statusDisplay,
        headingStyle: DEFAULT_LAYOUT.headingStyle,
        pinnedIcon: DEFAULT_LAYOUT.pinnedIcon,
        pinnedDivider: DEFAULT_LAYOUT.pinnedDivider,
      };
  }
}

/** All four areas at once. */
export function resetAll(current: LayoutValues): Patch {
  const patch = RESET_AREAS.reduce<Patch>(
    (all, area) => ({ ...all, ...resetPatch(area, current) }),
    {},
  );
  // Labels and Look each keep the other's part of the appearance; together nothing is kept.
  return { ...patch, appearance: DEFAULT_LAYOUT.appearance };
}
