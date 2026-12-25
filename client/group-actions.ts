import { useMemo } from "react";
import type { GroupColor, GroupRef, Group, Space } from "../shared/preferences";
import { useOptionalSidebar } from "./context";
import { moveToGroup, newId, pruneChats, withoutGroup } from "./groups";
import { moveToSpace, outOfSpace, type SpaceItem } from "../shared/group-ops";
import { listKeys } from "./order";
import type { Preferences } from "./preferences";

/** Edits to groups and spaces. Each reads the latest values, so quick edits do not clash. */
interface GroupActions {
  /** A new group, holding `refs` when given. */
  createGroup(name: string, refs?: readonly GroupRef[]): void;
  renameGroup(id: string, name: string): void;
  setGroupColor(id: string, color: GroupColor): void;
  /** A set icon or one emoji; undefined goes back to the initial. */
  setGroupIcon(id: string, icon: string | undefined): void;
  /** Its items go back to Ungrouped. */
  deleteGroup(id: string): void;
  /** Into a group, or out of every group when null. */
  moveTo(refs: readonly GroupRef[], groupId: string | null): void;
  /** A new space. With `items` they move into it and the view stays; empty, it opens. */
  createSpace(name: string, items?: readonly SpaceItem[]): void;
  renameSpace(id: string, name: string): void;
  setSpaceColor(id: string, color: GroupColor): void;
  /** One emoji; undefined shows the space's dot. */
  setSpaceIcon(id: string, icon: string | undefined): void;
  deleteSpace(id: string): void;
  /** Into a space, out of the one each item was in. */
  moveToSpace(items: readonly SpaceItem[], id: string): void;
  /** Out of every space, or only out of `from`: an item then follows its group or project again. */
  leaveSpace(items: readonly SpaceItem[], from?: string): void;
  /** Null shows everything. */
  setActiveSpace(id: string | null): void;
}

const mapOne = <T extends { id: string }>(list: readonly T[], id: string, patch: Partial<T>) =>
  list.map((item) => (item.id === id ? { ...item, ...patch } : item));

export function useGroupActions(preferences: Preferences): GroupActions {
  const { update } = preferences;
  // Every write to what groups and spaces hold also drops refs to chats that are gone.
  const store = useOptionalSidebar()?.live;
  return useMemo<GroupActions>(() => {
    const pruned = <T extends { items: readonly GroupRef[] }>(list: T[]) =>
      store ? pruneChats(list, store.get().liveChats) : list;
    return {
      createGroup: (name, refs = []) => {
        // Made here: a patch runs more than once, and each run must name the same group.
        const id = newId([], "g");
        update((current) => {
          const group: Group = { id, name, color: "auto", items: [] };
          const next = refs.reduce((groups, ref) => moveToGroup(groups, ref, id), [...current.groups, group]);
          return { groups: pruned(next) };
        });
      },
      renameGroup: (id, name) =>
        update((current) => ({ groups: mapOne(current.groups, id, { name }) })),
      setGroupColor: (id, color) =>
        update((current) => ({ groups: mapOne(current.groups, id, { color }) })),
      setGroupIcon: (id, icon) =>
        update((current) => ({ groups: mapOne(current.groups, id, { icon }) })),
      deleteGroup: (id) =>
        update((current) => {
          const { [listKeys.groupItems(id)]: _sort, ...sorts } = current.sorts;
          return {
            ...withoutGroup(current.groups, current.spaces, id),
            order: {
              ...current.order,
              [listKeys.groups]: (current.order[listKeys.groups] ?? []).filter((key) => key !== id),
            },
            sorts,
          };
        }),
      moveTo: (refs, groupId) =>
        update((current) => {
          const groups = refs.reduce((list, ref) => moveToGroup(list, ref, groupId), current.groups);
          return { groups: pruned(groups) };
        }),
      createSpace: (name, items = []) => {
        const id = newId([], "s");
        update((current) => {
          const space: Space = { id, name, color: "auto", groupIds: [], projectKeys: [], items: [] };
          const spaces = [...current.spaces, space];
          if (items.length === 0) return { spaces, activeSpace: id };
          return { spaces: pruned(items.reduce((list, item) => moveToSpace(list, current.groups, item, id), spaces)) };
        });
      },
      renameSpace: (id, name) =>
        update((current) => ({ spaces: mapOne(current.spaces, id, { name }) })),
      setSpaceColor: (id, color) =>
        update((current) => ({ spaces: mapOne(current.spaces, id, { color }) })),
      setSpaceIcon: (id, icon) =>
        update((current) => ({ spaces: mapOne(current.spaces, id, { icon }) })),
      deleteSpace: (id) =>
        update((current) => ({
          spaces: current.spaces.filter((space) => space.id !== id),
          activeSpace: current.activeSpace === id ? null : current.activeSpace,
        })),
      moveToSpace: (items, id) =>
        update((current) => ({
          spaces: pruned(
            items.reduce((list, item) => moveToSpace(list, current.groups, item, id), [...current.spaces]),
          ),
        })),
      leaveSpace: (items, from) =>
        update((current) => ({
          spaces: pruned(
            items.reduce((list, item) => outOfSpace(list, item, from), [...current.spaces]),
          ),
        })),
      setActiveSpace: (activeSpace) => update({ activeSpace }),
    };
  }, [update, store]);
}
