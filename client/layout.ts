import type { WorkspaceIndicator } from "./model";
import {
  aggregateIndicator,
  clusterByHost,
  PINNED_LIMIT,
  statusRank,
  WORKSPACE_LIMIT,
} from "./model";

/**
 * The sidebar list model: what appears, in which order, folded or not. Pure functions from plain
 * data to a tree of sections, host groups, project blocks and row lists; renderers only draw it.
 */

/**
 * Every collapse and show-more key the view stores or tracks. Collapse keys persist in the
 * device preferences, so changing a format here needs a settings migration.
 */
export const keys = {
  pinned: "pinned",
  /** A project, under every host it appears on. */
  project: (viewKey: string) => `project:${viewKey}`,
  status: (indicator: WorkspaceIndicator) => `status:${indicator}`,
  /** A host heading above its projects in project grouping. */
  host: (hostId: string) => `host:${hostId}`,
  /** A group; under a machine heading each machine folds its own part of the group. */
  group: (groupId: string, hostId: string | null) =>
    hostId === null ? `group:${groupId}` : `group:${groupId}@${hostId}`,
  /** The "Ungrouped" heading in the group view. */
  ungrouped: "ungrouped",
  /** A host heading inside a section, such as Pinned or a status group. */
  sectionHost: (section: string, hostId: string) => `${section}|host:${hostId}`,
  /** A folder heading when projects nest by folder; `scope` is the list it sits in. */
  folder: (scope: string, path: string) => `folder:${scope}:${path}`,
  /** A project block's own rows: one per host when hosts are kept together. */
  block: (viewKey: string, hostId: string | null) =>
    hostId === null ? `block:${viewKey}` : `block:${hostId}:${viewKey}`,
};

/** Anything the list orders: a workspace or project ref. */
export interface Item {
  readonly key: string;
  readonly hostId: string;
}

export type CompareHosts = (a: string, b: string) => number;

/** State shared by every list: how hosts sort, and what is folded or expanded. */
export interface ListState {
  /**
   * Keep each host's items together under host headings. Decided for the whole view (the
   * preference, and visible workspaces spanning hosts), so a section with a single host still
   * gets its heading.
   */
  groupHosts: boolean;
  compareHosts: CompareHosts;
  collapsed: ReadonlySet<string>;
  /** Show-more keys expanded in this session. */
  expanded: ReadonlySet<string>;
  activeKey: string | null;
  /** Space below an open project block, and below a project header (all a folded block has). */
  spacing: { project: number; headerMargin: number };
}

// Row lists ----------------------------------------------------------------------------------

interface HostRows<T> {
  hostId: string;
  collapseKey: string;
  collapsed: boolean;
  /** Every row of the host in the list, shown or not. */
  total: number;
  /** Keys of every row of the host in order, shown or not, for ordering the list. */
  keys: string[];
  rows: T[];
}

export interface RowList<T> {
  key: string;
  /** Keys of every row in order, shown or not, for ordering the list. */
  keys: string[];
  /** Rows in order, when the list is not split into hosts. */
  rows: T[];
  /** Host groups in order, when hosts are kept together. */
  hosts: HostRows<T>[] | null;
  /** The "Show more" toggle, when folding would hide rows. */
  more: { hidden: number; expanded: boolean } | null;
  /** Idle rows past the Older cut-off, folded behind an "Older" row; null when there are none. */
  older: { key: string; open: boolean; rows: T[] } | null;
}

/**
 * Rows of one section with the built-in "Show more" rule: the first `limit` rows show, and in
 * workspace groups every row that is not done shows too. The open workspace always shows, first
 * in its host. Folded hosts keep their heading; hosts with nothing shown are left out.
 */
export function buildRowList<T extends Item>(
  key: string,
  items: readonly T[],
  state: ListState,
  options: { limit: number; isDone?: (item: T) => boolean; isOlder?: (item: T) => boolean },
): RowList<T> {
  // Older rows leave the list before Show more counts; the open workspace never folds away.
  const isOlder = options.isOlder;
  const olderRows = isOlder
    ? items.filter((item) => item.key !== state.activeKey && isOlder(item))
    : [];
  const olderKey = `${key}|older`;
  const older =
    olderRows.length > 0
      ? { key: olderKey, open: state.expanded.has(olderKey), rows: olderRows }
      : null;
  const recent = older ? items.filter((item) => !olderRows.includes(item)) : items;
  const ordered = state.groupHosts ? clusterByHost(recent, state.compareHosts) : [...recent];
  const hostIds = [...new Set(ordered.map((item) => item.hostId))];
  const split = state.groupHosts && hostIds.length > 0;
  const hostKey = (hostId: string) => keys.sectionHost(key, hostId);
  const open = split
    ? ordered.filter((item) => !state.collapsed.has(hostKey(item.hostId)))
    : ordered;

  let hoisted: T | null = null;
  const baseline: T[] = [];
  let hidden = 0;
  open.forEach((item, index) => {
    if (index < options.limit || (options.isDone ? !options.isDone(item) : false)) {
      baseline.push(item);
    } else if (item.key === state.activeKey) hoisted = item;
    else hidden += 1;
  });
  const expanded = state.expanded.has(key);
  const shown = expanded ? open : hoisted ? [hoisted, ...baseline] : baseline;
  const more = hidden > 0 ? { hidden, expanded } : null;
  const allKeys = [...ordered, ...olderRows].map((item) => item.key);
  if (!split) return { key, keys: allKeys, rows: shown, hosts: null, more, older };

  const hosts = hostIds
    .map((hostId) => {
      const collapseKey = hostKey(hostId);
      return {
        hostId,
        collapseKey,
        collapsed: state.collapsed.has(collapseKey),
        total: ordered.filter((item) => item.hostId === hostId).length,
        keys: ordered.filter((item) => item.hostId === hostId).map((item) => item.key),
        rows: shown.filter((item) => item.hostId === hostId),
      };
    })
    .filter((group) => group.collapsed || group.rows.length > 0);
  return { key, keys: allKeys, rows: [], hosts, more, older };
}

export function buildPinned<T extends Item>(items: readonly T[], state: ListState): RowList<T> {
  return buildRowList(keys.pinned, items, state, { limit: PINNED_LIMIT });
}

// Project grouping ---------------------------------------------------------------------------

export interface ProjectInput<P extends Item> {
  ref: P;
  viewKey: string;
}

/** Facts about workspaces, keyed for project grouping. */
export interface ProjectFacts<T extends Item> {
  /** Listed (visible, unpinned) rows per view key, in the workspace sort, across hosts. */
  rows: ReadonlyMap<string, readonly T[]>;
  indicators: ReadonlyMap<string, WorkspaceIndicator>;
  /** Keys of idle rows past the Older cut-off; absent with the Older fold off. */
  older?: ReadonlySet<string>;
}

export interface ProjectBlock<P extends Item, T extends Item> {
  key: string;
  viewKey: string;
  /** Host of the first project ref; the only host when hosts are kept together. */
  hostId: string;
  /** One ref per host the block covers; the first names the project. */
  projects: P[];
  collapseKey: string;
  collapsed: boolean;
  /** Status of its rows, for the folded badge. */
  aggregate: WorkspaceIndicator;
  rows: RowList<T>;
  spacing: number;
}

/**
 * One project's block: its rows, fold and status. `items` are the rows to list (never empty).
 * `scope` keeps blocks of the same project apart where it appears more than once, such as in a
 * group and under its machine.
 */
export function projectBlock<P extends Item, T extends Item>(
  viewKey: string,
  hostId: string | null,
  refs: P[],
  items: readonly T[],
  facts: ProjectFacts<T>,
  state: ListState,
  scope?: string,
): ProjectBlock<P, T> {
  const base = keys.block(viewKey, hostId);
  const key = scope ? `${scope}|${base}` : base;
  const collapseKey = keys.project(viewKey);
  const collapsed = state.collapsed.has(collapseKey);
  const indicators = items.flatMap((item) => facts.indicators.get(item.key) ?? []);
  return {
    key,
    viewKey,
    hostId: refs[0].hostId,
    projects: refs,
    collapseKey,
    collapsed,
    aggregate: aggregateIndicator(indicators),
    // A block holds one host or merges hosts on purpose, so its rows are never split.
    rows: buildRowList(
      key,
      items,
      { ...state, groupHosts: false },
      {
        limit: WORKSPACE_LIMIT,
        isDone: (item) => facts.indicators.get(item.key) === "done",
        isOlder: facts.older ? (item) => facts.older?.has(item.key) ?? false : undefined,
      },
    ),
    spacing: collapsed ? 0 : state.spacing.project,
  };
}

// Status grouping ----------------------------------------------------------------------------

export interface StatusSection<T extends Item> {
  indicator: WorkspaceIndicator;
  title: string | null;
  collapseKey: string;
  collapsed: boolean;
  rows: RowList<T>;
}

export function buildStatusGroups<T extends Item>(
  groups: readonly { key: string; title: string | null; items: readonly T[] }[],
  state: ListState,
): StatusSection<T>[] {
  return [...groups]
    .sort((a, b) => statusRank(a.key) - statusRank(b.key))
    .map((group) => {
      const indicator = group.key as WorkspaceIndicator;
      const collapseKey = keys.status(indicator);
      return {
        indicator,
        title: group.title,
        collapseKey,
        collapsed: state.collapsed.has(collapseKey),
        rows: buildRowList(collapseKey, group.items, state, {
          limit: WORKSPACE_LIMIT,
          isDone: () => indicator === "done",
        }),
      };
    });
}

// Fold all / unfold all ------------------------------------------------------------------------

/** Every fold in status grouping: status groups and the host headings inside them. */
export function statusDisclosures<T extends Item>(sections: readonly StatusSection<T>[]): string[] {
  return unique(
    sections.flatMap((section) => [
      section.collapseKey,
      ...(section.rows.hosts ?? []).map((host) => host.collapseKey),
    ]),
  );
}

const unique = (items: readonly string[]) => [...new Set(items)];

/**
 * The stored collapse keys after "fold all" or "unfold all" over `disclosures`: fold all while
 * anything is open, otherwise unfold all. Other keys, such as Pinned, are kept.
 */
export function toggleAll(collapsed: readonly string[], disclosures: readonly string[]): string[] {
  const anyOpen = disclosures.some((key) => !collapsed.includes(key));
  if (anyOpen) return unique([...collapsed, ...disclosures]);
  return collapsed.filter((key) => !disclosures.includes(key));
}

/**
 * Tree: a workspace whose parent (the workspace whose agent made it) is in the same list sits
 * under that parent instead of in its own place. A child whose parent is not listed (archived,
 * filtered, elsewhere) keeps its place. One level: a child's own children stay under it only by
 * the same rule.
 */
export function nestRows<T extends Item>(
  rows: readonly T[],
  parentOf: ReadonlyMap<string, string>,
): { top: T[]; children: Map<string, T[]> } {
  const listed = new Set(rows.map((row) => row.key));
  const children = new Map<string, T[]>();
  const top: T[] = [];
  for (const row of rows) {
    const parent = parentOf.get(row.key);
    if (parent !== undefined && parent !== row.key && listed.has(parent)) {
      const list = children.get(parent) ?? [];
      list.push(row);
      children.set(parent, list);
    } else top.push(row);
  }
  return { top, children };
}
