import { useMemo } from "react";
import type { GroupColor, GroupRef, Group, Space } from "../shared/preferences";
import { useOptionalSidebar } from "./context";
import { moveToGroup, newId, pruneChats, withoutGroup } from "./groups";
import { toggled } from "./model";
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
  createSpace(name: string): void;
  renameSpace(id: string, name: string): void;
  setSpaceColor(id: string, color: GroupColor): void;
  /** One emoji; undefined shows the space's dot. */
  setSpaceIcon(id: string, icon: string | undefined): void;
  deleteSpace(id: string): void;
  toggleSpaceGroup(id: string, groupId: string): void;
  toggleSpaceProject(id: string, viewKey: string): void;
  /** Null shows everything. */
  setActiveSpace(id: string | null): void;
}

const mapOne = <T extends { id: string }>(list: readonly T[], id: string, patch: Partial<T>) =>
  list.map((item) => (item.id === id ? { ...item, ...patch } : item));

export function useGroupActions(preferences: Preferences): GroupActions {
  const { update } = preferences;
  // Every write to the groups also drops refs to chats that are gone.
  const store = useOptionalSidebar()?.live;
  return useMemo<GroupActions>(
    () => ({
      createGroup: (name, refs = []) =>
        update((current) => {
          const id = newId(current.groups, "g");
          const group: Group = { id, name, color: "auto", items: [] };
          const next = refs.reduce((groups, ref) => moveToGroup(groups, ref, id), [...current.groups, group]);
          return { groups: store ? pruneChats(next, store.get().liveChats) : next };
        }),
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
          return { groups: store ? pruneChats(groups, store.get().liveChats) : groups };
        }),
      createSpace: (name) =>
        update((current) => {
          const id = newId(current.spaces, "s");
          const space: Space = { id, name, color: "auto", groupIds: [], projectKeys: [] };
          return { spaces: [...current.spaces, space], activeSpace: id };
        }),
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
      toggleSpaceGroup: (id, groupId) =>
        update((current) => ({
          spaces: current.spaces.map((space) =>
            space.id === id ? { ...space, groupIds: toggled(space.groupIds, groupId) } : space,
          ),
        })),
      toggleSpaceProject: (id, viewKey) =>
        update((current) => ({
          spaces: current.spaces.map((space) =>
            space.id === id
              ? { ...space, projectKeys: toggled(space.projectKeys, viewKey) }
              : space,
          ),
        })),
      setActiveSpace: (activeSpace) => update({ activeSpace }),
    }),
    [update, store],
  );
}
