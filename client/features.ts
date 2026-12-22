import type { SidebarPreferences } from "../shared/preferences";

/**
 * What the sidebar does once the Features switches are applied: a feature that is off has no
 * effect, whatever its own settings say. Pure, so every view and the menus agree.
 */
export interface Effective {
  groups: boolean;
  singleRows: boolean;
  spaces: boolean;
  tree: boolean;
  labels: boolean;
  /** Machine headings show: always, or (auto) when two or more machines do. */
  headings: boolean;
  /** The active space, or null when there is none or Spaces is off. */
  activeSpace: string | null;
  inbox: boolean;
  statusChips: boolean;
  olderFold: boolean;
  stickyHeaders: boolean;
}

export function effective(
  values: Pick<
    SidebarPreferences,
    "features" | "headings" | "activeSpace"
  >,
  multiHost: boolean,
): Effective {
  const { features } = values;
  return {
    groups: features.groups,
    singleRows: features.singleRows,
    spaces: features.spaces,
    tree: features.tree,
    labels: features.labels,
    headings: features.headings && (values.headings === "on" || multiHost),
    activeSpace: features.spaces ? values.activeSpace : null,
    inbox: features.inbox,
    statusChips: features.statusChips,
    olderFold: features.olderFold,
    stickyHeaders: features.stickyHeaders,
  };
}
