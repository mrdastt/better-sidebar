import { useMemo } from "react";
import { useOptionalSidebar } from "./context";
import type { ListSort, PinnedGrouping } from "../shared/preferences";
import { byHand, droppedOrder, listKeys, reorderGroupItems, writeOrder } from "./order";
import type { Preferences } from "./preferences";

/** A list on screen: its key, the item keys it shows in order, and the group that owns it. */
export interface ListSlot {
  listKey: string;
  keys: readonly string[];
  /** Set when the list is a group's items: their order is the group's own. */
  groupId?: string;
  /** The open row, when it is drawn first although its place is further down. */
  hoisted?: string;
}

/** Edits to list order and sorts. Each reads the latest values, so quick edits do not clash. */
interface OrderActions {
  /** `moved` was dropped and the list now shows `keys` in this order; that switches it to Manual. */
  reorder(slot: ListSlot, keys: readonly string[], moved: string): void;
  setSort(listKey: string, sort: ListSort): void;
  setPinnedGrouping(grouping: PinnedGrouping): void;
}

export function useOrderActions(preferences: Preferences): OrderActions {
  const { update } = preferences;
  const lists = useOptionalSidebar()?.lists;
  return useMemo<OrderActions>(
    () => ({
      reorder: (slot, shown, moved) => {
        const { keys, whole } = droppedOrder(shown, moved, slot.hoisted, {
          all: lists?.all(slot.listKey),
          gone: lists?.gone,
        });
        update((current) => {
          const sorts = { ...current.sorts, [slot.listKey]: "manual" as const };
          const hand = byHand(current, slot.listKey);
          const order = () => writeOrder(current.order, slot.listKey, keys, { ...whole, sorted: !hand });
          // Machines keep their own order setting; dragging one switches it to Manual too.
          if (slot.listKey === listKeys.machines)
            return { order: order(), machineOrder: "manual" as const };
          if (slot.groupId !== undefined)
            return { groups: reorderGroupItems(current.groups, slot.groupId, keys, hand ? moved : undefined), sorts };
          return { order: order(), sorts };
        });
      },
      setSort: (listKey, sort) =>
        update((current) => ({ sorts: { ...current.sorts, [listKey]: sort } })),
      setPinnedGrouping: (pinnedGrouping) => update({ pinnedGrouping }),
    }),
    [update, lists],
  );
}
