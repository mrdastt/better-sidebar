import type { LabelRule } from "./labels";
import { refKey, type Group, type GroupRef, type Space } from "./preferences";

/** Group and rule editing shared by the sidebar and the agent tools. Pure functions from plain data. */

/** A new random id that nothing in `taken` uses; two devices rarely pick the same one. */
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

/** A change that adds a rule. Its id is made here: the change runs again when a save's answer is lost. */
export function addRule(rule: Omit<LabelRule, "id">): (rules: readonly LabelRule[]) => LabelRule[] {
  const id = newId([], "r");
  return (rules) => [...rules, { id, ...rule }];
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

/** What can be moved to a space: whatever a group holds, or a whole group. */
export type SpaceItem = GroupRef | { kind: "group"; groupId: string };

const isIn = (space: Space, item: SpaceItem): boolean =>
  item.kind === "group"
    ? space.groupIds.includes(item.groupId)
    : item.kind === "project"
      ? space.projectKeys.includes(item.viewKey)
      : space.items.some((held) => refKey(held) === refKey(item));

/** The spaces without `item` in them (or only in `from`); what it is in may still place it. */
export function outOfSpace(spaces: readonly Space[], item: SpaceItem, from?: string): Space[] {
  return spaces.map((space) => {
    if ((from !== undefined && space.id !== from) || !isIn(space, item)) return space;
    if (item.kind === "group")
      return { ...space, groupIds: space.groupIds.filter((id) => id !== item.groupId) };
    if (item.kind === "project")
      return { ...space, projectKeys: space.projectKeys.filter((key) => key !== item.viewKey) };
    return { ...space, items: space.items.filter((held) => refKey(held) !== refKey(item)) };
  });
}

/**
 * The spaces after moving an item into `spaceId`: it leaves the one it was in. A group takes its
 * projects with it; chats and workspaces with a space of their own stay where they are.
 */
export function moveToSpace(
  spaces: readonly Space[],
  groups: readonly Group[],
  item: SpaceItem,
  spaceId: string,
): Space[] {
  let next = outOfSpace(spaces, item);
  if (item.kind === "group")
    for (const held of groups.find((group) => group.id === item.groupId)?.items ?? [])
      if (held.kind === "project") next = outOfSpace(next, held);
  return next.map((space) => {
    if (space.id !== spaceId) return space;
    if (item.kind === "group") return { ...space, groupIds: [...space.groupIds, item.groupId] };
    if (item.kind === "project")
      return { ...space, projectKeys: [...space.projectKeys, item.viewKey] };
    return { ...space, items: [...space.items, item] };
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
