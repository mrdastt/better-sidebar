import type { Group, ListSort, MachineOrder, SidebarPreferences, Sort } from "../shared/preferences";
import type { CompareHosts } from "./layout";
import { compareNames } from "./model";
import { listKeys, refill, writeOrder, type WholeList } from "../shared/order-keys";
import { refKey } from "../shared/preferences";

/**
 * List order: hand order per list, the three sorts, moving an item and where a drop lands. Pure
 * functions from plain data; the drag layer and menus only call them.
 */

/** Where each row ranks in each sort; a lower rank is newer. */
export interface Ranks {
  newest: ReadonlyMap<string, number>;
  recent: ReadonlyMap<string, number>;
}

/** What ordering a list needs: the saved choices and the global default. */
export interface OrderState {
  order: Readonly<Record<string, readonly string[]>>;
  sorts: Readonly<Record<string, ListSort>>;
  /** The Display menu's Sort: the default for a list with no choice of its own. */
  globalSort: Sort;
  ranks: Ranks;
}

export const SORT_LABEL: Record<ListSort, string> = {
  manual: "Manual",
  newest: "Newest",
  recent: "Recent",
};

const GLOBAL_SORT: Record<Sort, ListSort> = {
  created: "newest",
  lastPrompt: "recent",
  manual: "manual",
};

/**
 * Pinned rows start in Paseo's own order, newest pin first: a manual list with nothing saved
 * keeps the order the query gives, until rows are dragged.
 */
export const PINNED_SORT: ListSort = "manual";

/**
 * A list's sort: its own choice, else `fallback`, else the global one (created is newest, last
 * prompt is recent, manual is manual).
 */
export function resolveSort(
  state: Pick<OrderState, "sorts" | "globalSort">,
  listKey: string,
  fallback?: ListSort,
): ListSort {
  return state.sorts[listKey] ?? fallback ?? GLOBAL_SORT[state.globalSort];
}

/**
 * Items in saved order. Saved keys that are gone are ignored; items not saved yet go to the
 * end, in the order they came in (a new workspace lands at the bottom).
 */
export function mergeOrder(saved: readonly string[] | undefined, present: readonly string[]) {
  const here = new Set(present);
  const kept = [...new Set(saved ?? [])].filter((key) => here.has(key));
  const known = new Set(kept);
  return [...kept, ...present.filter((key) => !known.has(key))];
}

/** Items in rank order for a sort, ties and unranked items keeping their place. */
export function sortByRank<T>(
  items: readonly T[],
  sort: "newest" | "recent",
  ranks: Ranks,
  rowKeysOf: (item: T) => readonly string[],
): T[] {
  const table = ranks[sort];
  const rankOf = (item: T) =>
    rowKeysOf(item).reduce((best, key) => Math.min(best, table.get(key) ?? Infinity), Infinity);
  return items
    .map((item, index) => ({ item, index, rank: rankOf(item) }))
    .sort((a, b) => (a.rank === b.rank ? a.index - b.index : a.rank < b.rank ? -1 : 1))
    .map(({ item }) => item);
}

/**
 * Items of one list in its order: by hand, or by newest or recent activity. `rowKeysOf` names
 * the workspaces an item stands for (a project stands for all of its rows).
 */
export function orderItems<T>(
  items: readonly T[],
  listKey: string,
  state: OrderState,
  options: {
    keyOf: (item: T) => string;
    rowKeysOf: (item: T) => readonly string[];
    fallback?: ListSort;
  },
): T[] {
  const sort = resolveSort(state, listKey, options.fallback);
  if (sort !== "manual") return sortByRank(items, sort, state.ranks, options.rowKeysOf);
  const byKey = new Map(items.map((item) => [options.keyOf(item), item]));
  const keys = mergeOrder(state.order[listKey], [...byKey.keys()]);
  return keys.map((key) => byKey.get(key) as T);
}

/** The keys with `key` put before `before`, or last when `before` is null. */
export function placeBefore(keys: readonly string[], key: string, before: string | null) {
  const rest = keys.filter((item) => item !== key);
  const at = before === null ? -1 : rest.indexOf(before);
  if (at === -1) return [...rest, key];
  rest.splice(at, 0, key);
  return rest;
}

/**
 * A group's items after the ones the list shows (`visible`, as ref keys) take a new order. The
 * places they held are refilled in that order; items the list does not show stay where they are.
 * With `moved`, only that one takes a new place among the items the group holds by now.
 */
export function reorderGroupItems(
  groups: readonly Group[],
  groupId: string,
  visible: readonly string[],
  moved?: string,
): Group[] {
  return groups.map((group) => {
    if (group.id !== groupId) return group;
    const items = new Map(group.items.map((item) => [refKey(item), item]));
    if (moved !== undefined && !items.has(moved)) return group;
    const keys = refill([...items.keys()], visible.filter((key) => items.has(key)), moved);
    return { ...group, items: keys.map((key) => items.get(key)!) };
  });
}

// Drop position ------------------------------------------------------------------------------

/**
 * Where a sorted drag of `active` lands once it is over `over`, as the item it goes before (null
 * means last). Moving down it takes the place after `over`, moving up the place before it. Null
 * where it would not move.
 */
export function sortedDrop(
  keys: readonly string[],
  active: string,
  over: string,
): { before: string | null } | null {
  const from = keys.indexOf(active);
  const to = keys.indexOf(over);
  if (from === -1 || to === -1 || from === to) return null;
  return { before: from < to ? (keys[to + 1] ?? null) : over };
}

/**
 * What `writeOrder` saves after a drop that shows `shown`. The open row may be drawn first though
 * its place is further down (`hoisted`): it goes back to its place, unless it is the one that
 * was dragged.
 */
export function droppedOrder(
  shown: readonly string[],
  moved: string,
  hoisted: string | undefined,
  list: Pick<WholeList, "all" | "gone">,
): { keys: readonly string[]; whole: WholeList } {
  if (hoisted === moved) return { keys: shown, whole: { ...list, moved, away: true } };
  return { keys: shown.filter((key) => key !== hoisted), whole: { ...list, moved } };
}

/** Whether a list is in hand order in these values. Only a project's rows follow the Display menu's Sort. */
export function byHand(
  values: Pick<SidebarPreferences, "sorts" | "sort" | "machineOrder">,
  listKey: string,
): boolean {
  if (listKey === listKeys.machines) return values.machineOrder === "manual";
  const fallback = listKey.startsWith(listKeys.rows("")) ? undefined : "manual";
  return resolveSort({ sorts: values.sorts, globalSort: values.sort }, listKey, fallback) === "manual";
}

export { listKeys, writeOrder };

/**
 * How machine headings sort. Manual keeps the dragged order (client/groups.ts applies it) over
 * the built-in one: this device first, then by name. Name is by name alone. Recent puts the
 * machine with the latest activity first; `recency` maps a host to its best activity rank.
 */
export function machineComparer(
  order: MachineOrder,
  hosts: { compare: CompareHosts; label(hostId: string): string },
  recency: ReadonlyMap<string, number>,
): CompareHosts {
  if (order === "name")
    return (a, b) => compareNames(hosts.label(a), hosts.label(b)) || a.localeCompare(b);
  if (order === "recent")
    return (a, b) =>
      (recency.get(a) ?? Infinity) - (recency.get(b) ?? Infinity) || hosts.compare(a, b);
  return hosts.compare;
}
