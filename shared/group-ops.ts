import { refKey, type Group, type GroupRef, type Space } from "./preferences";

/** Group editing shared by the sidebar and the agent tools. Pure functions from plain data. */

/** A new random id that no group or space uses; two devices rarely pick the same one. */
export function newId(
  taken: readonly { id: string }[],
  prefix: string,
  random: () => number = Math.random,
): string {
  for (;;) {
    const id = `${prefix}${random().toString(36).slice(2, 8)}`;
    if (!taken.some((item) => item.id === id)) return id;
  }
}

/** The groups after moving an item into `groupId` (or out of every group when null). */
export function moveToGroup(
  groups: readonly Group[],
  ref: GroupRef,
  groupId: string | null,
): Group[] {
  const id = refKey(ref);
  return groups.map((group) => {
    const items = group.items.filter((item) => refKey(item) !== id);
    return group.id === groupId ? { ...group, items: [...items, ref] } : { ...group, items };
  });
}

/**
 * The spaces after deleting a group: its id leaves every space. Items are not deleted with it;
 * they simply stop being in a group.
 */
export function withoutGroup(
  groups: readonly Group[],
  spaces: readonly Space[],
  groupId: string,
): { groups: Group[]; spaces: Space[] } {
  return {
    groups: groups.filter((group) => group.id !== groupId),
    spaces: spaces.map((space) => ({
      ...space,
      groupIds: space.groupIds.filter((id) => id !== groupId),
    })),
  };
}
