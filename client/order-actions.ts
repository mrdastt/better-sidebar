import { useMemo } from "react";
import type { ListSort, PinnedGrouping } from "../shared/preferences";
import { listKeys, reorderGroupItems, writeOrder } from "./order";
import type { Preferences } from "./preferences";

/** A list on screen: its key, the item keys it shows in order, and the group that owns it. */
export interface ListSlot {
  listKey: string;
  keys: readonly string[];
  /** Set when the list is a group's items: their order is the group's own. */
  groupId?: string;
  /** Some items of the list may be hidden, such as by a filter or a space. */
  partial?: boolean;
}

/** Edits to list order and sorts. Each reads the latest values, so quick edits do not clash. */
interface OrderActions {
  /** The list now shows `keys` in this order; dragging or moving switches it to Manual. */
  reorder(slot: ListSlot, keys: readonly string[]): void;
  setSort(listKey: string, sort: ListSort): void;
  setPinnedGrouping(grouping: PinnedGrouping): void;
}

export function useOrderActions(preferences: Preferences): OrderActions {
  const { update } = preferences;
  return useMemo<OrderActions>(
    () => ({
      reorder: (slot, keys) =>
        update((current) => {
          const sorts = { ...current.sorts, [slot.listKey]: "manual" as const };
          // Machines keep their own order setting; dragging one switches it to Manual too.
          if (slot.listKey === listKeys.machines)
            return {
              order: writeOrder(current.order, slot.listKey, keys, slot.partial),
              machineOrder: "manual" as const,
            };
          if (slot.groupId !== undefined)
            return { groups: reorderGroupItems(current.groups, slot.groupId, keys), sorts };
          return { order: writeOrder(current.order, slot.listKey, keys, slot.partial), sorts };
        }),
      setSort: (listKey, sort) =>
        update((current) => ({ sorts: { ...current.sorts, [listKey]: sort } })),
      setPinnedGrouping: (pinnedGrouping) => update({ pinnedGrouping }),
    }),
    [update],
  );
}
