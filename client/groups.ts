import type { WorkspaceIndicator } from "./model";
import type { AgentRef } from "@getpaseo/plugin/client";
import {
  refKey,
  type Group,
  type GroupedItems,
  type GroupRef,
  type MachineOrder,
  type Nesting,
  type Space,
} from "../shared/preferences";
import {
  keys,
  projectBlock,
  type Item,
  type ListState,
  type ProjectBlock,
  type ProjectFacts,
  type ProjectInput,
} from "./layout";
import { moveToGroup, newId, withoutGroup } from "../shared/group-ops";
import { aggregateIndicator } from "./model";
import { nestSubProjects } from "./nesting";
import {
  listKeys,
  mergeOrder,
  orderItems,
  resolveSort,
  sortByRank,
  type OrderState,
} from "./order";

/**
 * The machine and group views as a tree: machines, groups, projects and single workspaces.
 * Pure functions from plain data; renderers only draw it. The project and status grouping
 * stay in client/layout.ts.
 */

/** A workspace row: Paseo gives each its own id inside its host. */
export interface RowItem extends Item {
  readonly id: string;
}

/** Default lists groups first, then the rest; Machine nests both under machine headings. */
export type GroupView = "machine" | "default";

/** A chat that can sit in a group: open, and not a background helper. */
export interface ChatItem extends AgentRef {
  readonly indicator: WorkspaceIndicator;
}

/** One thing listed under a machine, group or Ungrouped. */
export type Entry<P extends Item, T extends RowItem> =
  | {
      type: "project";
      block: ProjectBlock<P, T>;
      /** The project's only workspace, when it shows as one row. */
      single: T | null;
      /** Every workspace of the project listed here, for sorting by activity. */
      items: readonly T[];
      /** Identity in its list: the project's ref key, without the machine when machines merge. */
      orderKey: string;
      /**
       * Name the machine, as no heading says which: on the header of one machine's block, else
       * on each row.
       */
      tagHost: boolean;
      /** Sub-projects shown under this one (one level). */
      children?: Entry<P, T>[];
    }
  | { type: "row"; key: string; orderKey: string; row: T; tagHost: boolean }
  | { type: "chat"; key: string; orderKey: string; chat: ChatItem; tagHost: boolean };

/** The workspaces an entry stands for. */
const entryRowKeys = <P extends Item, T extends RowItem>(entry: Entry<P, T>): string[] =>
  entry.type === "row"
    ? [entry.row.key]
    : entry.type === "chat"
      ? []
      : [
          ...entry.items.map((item) => item.key),
          ...(entry.children ?? []).flatMap(entryRowKeys),
        ];

/** Fold, count and most urgent status, shared by every node with a heading. */
interface Heading {
  collapseKey: string;
  collapsed: boolean;
  /** Entries directly under the heading; workspaces under a machine heading. */
  count: number;
  /** Most urgent status below, for the folded heading. */
  aggregate: WorkspaceIndicator;
}

export interface GroupNode<P extends Item, T extends RowItem> extends Heading {
  group: Group;
  /** The machine this part of the group belongs to; null when the group spans machines. */
  hostId: string | null;
  entries: Entry<P, T>[];
}

export interface MachineNode<P extends Item, T extends RowItem> extends Heading {
  /** Null: one list with no machine heading. */
  hostId: string | null;
  groups: GroupNode<P, T>[];
  entries: Entry<P, T>[];
}

export interface UngroupedNode<P extends Item, T extends RowItem> extends Heading {
  entries: Entry<P, T>[];
}

/** Top level, in order: `groups`, then `machines` or `ungrouped`. Machines nest their groups. */
export interface Tree<P extends Item, T extends RowItem> {
  groups: GroupNode<P, T>[];
  machines: MachineNode<P, T>[];
  ungrouped: UngroupedNode<P, T> | null;
}

export interface TreeInput<P extends Item, T extends RowItem> {
  /** Projects in name order, already filtered by host. */
  projects: readonly ProjectInput<P>[];
  facts: ProjectFacts<T>;
  groups: readonly Group[];
  spaces: readonly Space[];
  activeSpace: string | null;
  view: GroupView;
  nesting: Nesting;
  showGroups: boolean;
  singleRows: boolean;
  groupedItems: GroupedItems;
  multiHost: boolean;
  /** Saved orders and sorts, with the global sort as the default. */
  ordering: OrderState;
  /** Chats that exist and can show; a chat ref in a group that is not here drops out. */
  chats: readonly ChatItem[];
  /** Child project view key to its parent's; both in one list nests the child under it. */
  subProjects?: Readonly<Record<string, string>>;
  /** Manual keeps the dragged machine order; Name and Recent follow `state.compareHosts`. */
  machineOrder?: MachineOrder;
}

const hostRowKey = (hostId: string, id: string) => `${hostId}|${id}`;
const hostViewKey = (hostId: string, viewKey: string) => `${hostId}|${viewKey}`;

/** The space in use; an id that no longer exists means everything. */
export function currentSpace(spaces: readonly Space[], activeSpace: string | null) {
  return activeSpace === null ? undefined : spaces.find((space) => space.id === activeSpace);
}

/** Groups that show: all of them, or the active space's. Off means none. */
function visibleGroups(
  groups: readonly Group[],
  space: Space | undefined,
  showGroups: boolean,
): Group[] {
  if (!showGroups) return [];
  return space ? groups.filter((group) => space.groupIds.includes(group.id)) : [...groups];
}

/**
 * Whether the active space lets a row show: its projects, plus anything in its groups. Without
 * a space every row shows. Groups count even while the group level is hidden.
 */
function spaceFilter(
  space: Space | undefined,
  groups: readonly Group[],
): (row: RowItem, viewKey: string) => boolean {
  if (!space) return () => true;
  const projects = new Set<string>();
  const rows = new Set<string>();
  for (const group of groups) {
    if (!space.groupIds.includes(group.id)) continue;
    for (const ref of group.items) {
      if (ref.kind === "project") projects.add(hostViewKey(ref.hostId, ref.viewKey));
      if (ref.kind === "workspace") rows.add(hostRowKey(ref.hostId, ref.workspaceId));
    }
  }
  return (row, viewKey) =>
    space.projectKeys.includes(viewKey) ||
    projects.has(hostViewKey(row.hostId, viewKey)) ||
    rows.has(hostRowKey(row.hostId, row.id));
}

/** Keys of the rows the active space lets through; null means every row. */
export function allowedRowKeys<T extends RowItem>(
  space: Space | undefined,
  groups: readonly Group[],
  facts: ProjectFacts<T>,
): Set<string> | null {
  if (!space) return null;
  const allowed = spaceFilter(space, groups);
  const keep = new Set<string>();
  for (const [viewKey, rows] of facts.rows)
    for (const row of rows) if (allowed(row, viewKey)) keep.add(row.key);
  return keep;
}

/**
 * Where to go so the open workspace shows: `undefined` when it already does (or is unknown),
 * else the first space that holds it, else null for All.
 */
export function spaceToShow<T extends RowItem>(
  spaces: readonly Space[],
  groups: readonly Group[],
  facts: ProjectFacts<T>,
  activeSpace: string | null,
  rowKey: string,
): string | null | undefined {
  const current = currentSpace(spaces, activeSpace);
  if (!current) return undefined;
  const known = [...facts.rows.values()].some((rows) => rows.some((row) => row.key === rowKey));
  if (!known) return undefined;
  const holds = (space: Space) => allowedRowKeys(space, groups, facts)?.has(rowKey) ?? true;
  if (holds(current)) return undefined;
  return spaces.find(holds)?.id ?? null;
}

/** The rows a set of allowed keys lets through; null lets everything through. */
export function restrictRows<T extends Item>(
  rows: readonly T[],
  allowed: ReadonlySet<string> | null,
): T[] {
  return allowed ? rows.filter((row) => allowed.has(row.key)) : [...rows];
}

const entryIndicators = <P extends Item, T extends RowItem>(
  entries: readonly Entry<P, T>[],
  facts: ProjectFacts<T>,
): WorkspaceIndicator[] =>
  entries.flatMap((entry) =>
    entry.type === "project"
      ? [entry.block.aggregate, ...entryIndicators(entry.children ?? [], facts)]
      : entry.type === "chat"
        ? [entry.chat.indicator]
        : [facts.indicators.get(entry.row.key) ?? "done"],
  );

/**
 * Build the machine or group view. By machine nests machine > group > project, or with
 * `groupFirst` shows groups on top and only ungrouped projects under their machine. By group
 * lists groups first (empty ones too, as drop targets) and the rest under "Ungrouped". Groups
 * off, or no groups, leaves just the machines.
 */
export function buildTree<P extends Item, T extends RowItem>(
  input: TreeInput<P, T>,
  state: ListState,
): Tree<P, T> {
  const { facts, singleRows, multiHost } = input;
  const space = currentSpace(input.spaces, input.activeSpace);
  const { ordering } = input;
  const shown = visibleGroups(input.groups, space, input.showGroups);
  const groups = mergeOrder(
    ordering.order[listKeys.groups],
    shown.map((group) => group.id),
  ).map((id) => shown.find((group) => group.id === id) as Group);
  const inSpace = spaceFilter(space, input.groups);

  // Every listed row by host and id, and which project it belongs to.
  const rowIndex = new Map<string, T>();
  const viewKeyOf = new Map<string, string>();
  for (const [viewKey, rows] of facts.rows)
    for (const row of rows) {
      rowIndex.set(hostRowKey(row.hostId, row.id), row);
      viewKeyOf.set(row.key, viewKey);
    }
  const chatIndex = new Map(input.chats.map((chat) => [hostRowKey(chat.hostId, chat.id), chat]));
  const refsOf = new Map<string, P[]>();
  for (const { ref, viewKey } of input.projects) {
    const refs = refsOf.get(hostViewKey(ref.hostId, viewKey)) ?? [];
    refs.push(ref);
    refsOf.set(hostViewKey(ref.hostId, viewKey), refs);
  }

  // What groups hold, so Ungrouped can leave it out (unless "show in both").
  const groupOnly = input.groupedItems === "groupOnly";
  const claimedRows = new Set<string>();
  const ownRows = new Set<string>();
  for (const group of groups)
    for (const ref of group.items) {
      if (ref.kind === "workspace") {
        const row = rowIndex.get(hostRowKey(ref.hostId, ref.workspaceId));
        if (row) ownRows.add(row.key);
      }
      if (ref.kind === "project") {
        for (const row of facts.rows.get(ref.viewKey) ?? [])
          if (row.hostId === ref.hostId) claimedRows.add(row.key);
      }
    }
  if (groupOnly) for (const key of ownRows) claimedRows.add(key);

  const projectEntry = (
    viewKey: string,
    hostId: string | null,
    options: { skip: (row: T) => boolean; scope?: string; tag: boolean; orderKey?: string },
  ): Entry<P, T> | null => {
    const refs =
      hostId === null
        ? input.projects.filter((p) => p.viewKey === viewKey).map((p) => p.ref)
        : (refsOf.get(hostViewKey(hostId, viewKey)) ?? []);
    if (refs.length === 0) return null;
    const listed = (facts.rows.get(viewKey) ?? []).filter(
      (row) => (hostId === null || row.hostId === hostId) && !options.skip(row),
    );
    if (listed.length === 0) return null;
    const items = orderItems(listed, listKeys.rows(viewKey), ordering, {
      keyOf: (row) => row.key,
      rowKeysOf: (row) => [row.key],
    });
    return {
      type: "project",
      block: projectBlock(viewKey, hostId, refs, items, facts, state, options.scope),
      single: singleRows && items.length === 1 ? items[0] : null,
      items,
      orderKey:
        options.orderKey ??
        (hostId === null ? `project:${viewKey}` : `project:${hostId}:${viewKey}`),
      tagHost: options.tag,
    };
  };

  const withSubProjects = (list: Entry<P, T>[]): Entry<P, T>[] =>
    nestSubProjects(
      list,
      input.subProjects ?? {},
      (entry) => (entry.type === "project" ? entry.block.viewKey : null),
      (parent, children) => (parent.type === "project" ? { ...parent, children } : parent),
    );

  /** Ungrouped projects of one machine, or merged across machines when `hostId` is null. */
  const ungrouped = (hostId: string | null, split: boolean): Entry<P, T>[] => {
    const seen = new Set<string>();
    const entries: Entry<P, T>[] = [];
    for (const { ref, viewKey } of input.projects) {
      if (hostId !== null && ref.hostId !== hostId) continue;
      const blockHost = split ? ref.hostId : null;
      const id = hostViewKey(blockHost ?? "", viewKey);
      if (seen.has(id)) continue;
      seen.add(id);
      const entry = projectEntry(viewKey, blockHost, {
        skip: (row) => (groupOnly && claimedRows.has(row.key)) || !inSpace(row, viewKey),
        tag: multiHost && hostId === null,
      });
      if (entry) entries.push(entry);
    }
    // Projects are in name order until the list is dragged or given a sort.
    return withSubProjects(
      orderItems(entries, listKeys.projects(hostId), ordering, {
        keyOf: (entry) => entry.orderKey,
        rowKeysOf: entryRowKeys,
        fallback: "manual",
      }),
    );
  };

  const heading = (
    collapseKey: string,
    entries: readonly Entry<P, T>[],
    extra: readonly WorkspaceIndicator[] = [],
  ): Heading => ({
    collapseKey,
    collapsed: state.collapsed.has(collapseKey),
    count: entries.length,
    aggregate: aggregateIndicator([...entryIndicators(entries, facts), ...extra]),
  });

  /** One group's entries, on one machine or (null) across machines. */
  const groupNode = (group: Group, hostId: string | null): GroupNode<P, T> => {
    let entries: Entry<P, T>[] = [];
    for (const ref of group.items) {
      if (hostId !== null && ref.hostId !== hostId) continue;
      if (ref.kind === "project") {
        const entry = projectEntry(ref.viewKey, ref.hostId, {
          // Workspaces filed on their own sit where they were put.
          skip: (row) => groupOnly && ownRows.has(row.key),
          scope: `group:${group.id}`,
          tag: multiHost && hostId === null,
          orderKey: refKey(ref),
        });
        if (entry) entries.push(entry);
      } else if (ref.kind === "workspace") {
        const row = rowIndex.get(hostRowKey(ref.hostId, ref.workspaceId));
        if (row)
          entries.push({
            type: "row",
            key: `${group.id}|${row.key}`,
            orderKey: refKey(ref),
            row,
            tagHost: multiHost && hostId === null,
          });
      } else {
        const chat = chatIndex.get(hostRowKey(ref.hostId, ref.agentId));
        // A missing or closed chat drops out; the next write prunes its ref.
        if (chat)
          entries.push({
            type: "chat",
            key: `${group.id}|${chat.key}`,
            orderKey: refKey(ref),
            chat,
            tagHost: multiHost && hostId === null,
          });
      }
    }
    // A group's own item order is its hand order; a sort replaces it for display.
    const sort = resolveSort(ordering, listKeys.groupItems(group.id), "manual");
    if (sort !== "manual") entries = sortByRank(entries, sort, ordering.ranks, entryRowKeys);
    entries = withSubProjects(entries);
    return {
      ...heading(keys.group(group.id, hostId), entries),
      group,
      hostId,
      entries,
    };
  };

  const machinesOf = (withGroups: boolean): MachineNode<P, T>[] => {
    // Without headings, everything is one list and projects merge across machines.
    const split = state.groupHosts;
    const sorted = [...new Set(input.projects.map(({ ref }) => ref.hostId))].sort(
      state.compareHosts,
    );
    const manual = (input.machineOrder ?? "manual") === "manual";
    const hostIds = split
      ? manual
        ? mergeOrder(ordering.order[listKeys.machines], sorted)
        : sorted
      : [null];
    const machines: MachineNode<P, T>[] = [];
    for (const hostId of hostIds) {
      const inGroups = withGroups
        ? groups.map((group) => groupNode(group, hostId)).filter((node) => node.count > 0)
        : [];
      const entries = ungrouped(hostId, hostId !== null);
      if (inGroups.length === 0 && entries.length === 0) continue;
      const all = [...inGroups.flatMap((node) => node.entries), ...entries];
      machines.push({
        ...heading(hostId === null ? "" : keys.host(hostId), all),
        // A machine heading counts its workspaces, as Paseo counts a host's.
        count: all.flatMap(entryRowKeys).length,
        hostId,
        groups: inGroups,
        entries,
      });
    }
    return machines;
  };

  if (groups.length === 0 || (input.view === "machine" && input.nesting === "machineFirst")) {
    return { groups: [], machines: machinesOf(true), ungrouped: null };
  }

  const top = groups.map((group) => groupNode(group, null));
  if (input.view === "machine") {
    return {
      groups: top.filter((node) => node.count > 0),
      machines: machinesOf(false),
      ungrouped: null,
    };
  }
  // Default merges a project across machines like Paseo's own list, unless headings split them.
  const rest = ungrouped(null, state.groupHosts);
  return {
    groups: top,
    machines: [],
    ungrouped: rest.length > 0 ? { ...heading(keys.ungrouped, rest), entries: rest } : null,
  };
}

/** Every fold in the tree: machines, groups, Ungrouped and projects, once each. */
export function treeDisclosures<P extends Item, T extends RowItem>(tree: Tree<P, T>): string[] {
  const out: string[] = [];
  const entries = (list: readonly Entry<P, T>[]) => {
    for (const entry of list)
      if (entry.type === "project" && !entry.single) out.push(entry.block.collapseKey);
  };
  for (const node of tree.groups) {
    out.push(node.collapseKey);
    entries(node.entries);
  }
  for (const machine of tree.machines) {
    if (machine.hostId !== null) out.push(machine.collapseKey);
    for (const node of machine.groups) {
      out.push(node.collapseKey);
      entries(node.entries);
    }
    entries(machine.entries);
  }
  if (tree.ungrouped) {
    out.push(tree.ungrouped.collapseKey);
    entries(tree.ungrouped.entries);
  }
  return [...new Set(out)];
}

export function treeIsEmpty<P extends Item, T extends RowItem>(tree: Tree<P, T>): boolean {
  return tree.groups.length === 0 && tree.machines.length === 0 && !tree.ungrouped;
}

// Group editing ------------------------------------------------------------------------------

/**
 * The groups without the chats that are gone. A machine with no known chat keeps its refs, as
 * it may be offline or its chat list not loaded yet.
 */
export function pruneChats(groups: readonly Group[], live: ReadonlySet<string>): Group[] {
  const known = new Set([...live].map((key) => key.slice(0, key.indexOf("|"))));
  return groups.map((group) => {
    const items = group.items.filter(
      (item) =>
        item.kind !== "chat" ||
        !known.has(item.hostId) ||
        live.has(hostRowKey(item.hostId, item.agentId)),
    );
    return items.length === group.items.length ? group : { ...group, items };
  });
}

/** Identity of a chat among the live ones, as `pruneChats` expects. */
export const chatKey = hostRowKey;

/**
 * Pinned rows the active space lets through. A pinned workspace shows when its project is in the
 * space, or it or its project sits in one of the space's groups. Without a space all show.
 */
export function pinnedInSpace<T extends RowItem>(
  space: Space | undefined,
  groups: readonly Group[],
  pinned: readonly T[],
  viewKeyOf: (row: T) => string,
): T[] {
  if (!space) return [...pinned];
  const allowed = spaceFilter(space, groups);
  return pinned.filter((row) => allowed(row, viewKeyOf(row)));
}

/** How many workspaces the active space hides: the listed ones and the pinned ones. */
export function hiddenBySpace<T extends RowItem>(
  facts: ProjectFacts<T>,
  allowed: ReadonlySet<string> | null,
  pinned: { all: number; shown: number },
): number {
  if (!allowed) return 0;
  let total = 0;
  for (const rows of facts.rows.values()) total += rows.length;
  return Math.max(0, total - allowed.size) + Math.max(0, pinned.all - pinned.shown);
}

export function groupOf(groups: readonly Group[], ref: GroupRef): Group | undefined {
  const id = refKey(ref);
  return groups.find((group) => group.items.some((item) => refKey(item) === id));
}

export { moveToGroup, newId, withoutGroup };
