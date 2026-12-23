import { refKey, type Group, type GroupRef, type Space } from "../shared/preferences";

/**
 * Which Space each thing is in. A Space holds what was moved into it: groups, projects, single
 * workspaces and single chats. The closest placement wins: a chat's own Space, else its group's,
 * else its workspace's; a workspace's own, else its group's, else its project's; a project's own,
 * else its group's. A layout saved before that rule may name two Spaces for one project or group;
 * it is then in both.
 */

/** What decided the Space: the item itself, a group (`direct`: the item is filed in it), or its project or workspace. */
type Via =
  | { kind: "self" }
  | { kind: "group"; name: string; direct: boolean }
  | { kind: "project" }
  | { kind: "workspace" };

export interface Placement {
  spaceIds: readonly string[];
  via: Via | null;
}

/** A workspace and the project it belongs to. */
export interface Home {
  hostId: string;
  id: string;
  viewKey: string;
}

export interface Places {
  group(groupId: string): Placement;
  project(hostId: string, viewKey: string): Placement;
  workspace(home: Home): Placement;
  chat(chat: { hostId: string; id: string }, home: Home | undefined): Placement;
}

const NOWHERE: Placement = { spaceIds: [], via: null };

export function placesOf(spaces: readonly Space[], groups: readonly Group[]): Places {
  const own = new Map<string, string[]>();
  const add = (key: string, spaceId: string) => own.set(key, [...(own.get(key) ?? []), spaceId]);
  for (const space of spaces) {
    for (const id of space.groupIds) add(`group:${id}`, space.id);
    // A project's key is the same on every machine it is on, so it moves as one.
    for (const viewKey of space.projectKeys) add(`project:${viewKey}`, space.id);
    for (const item of space.items) add(refKey(item), space.id);
  }
  const filed = new Map<string, { spaceIds: string[]; name: string }>();
  for (const group of groups) {
    const spaceIds = own.get(`group:${group.id}`);
    if (!spaceIds) continue;
    for (const item of group.items) {
      const before = filed.get(refKey(item));
      filed.set(refKey(item), {
        spaceIds: [...new Set([...(before?.spaceIds ?? []), ...spaceIds])],
        name: before?.name ?? group.name,
      });
    }
  }
  const place = (ownKey: string, ref: GroupRef, up: () => Placement): Placement => {
    const mine = own.get(ownKey);
    if (mine) return { spaceIds: mine, via: { kind: "self" } };
    const group = filed.get(refKey(ref));
    if (group)
      return { spaceIds: group.spaceIds, via: { kind: "group", name: group.name, direct: true } };
    return up();
  };
  /** What an item gets from the thing it is in: that thing decided, unless its group did. */
  const from = (placement: Placement, kind: "project" | "workspace"): Placement => {
    const { via } = placement;
    if (via?.kind === "self") return { ...placement, via: { kind } };
    return via?.kind === "group" ? { ...placement, via: { ...via, direct: false } } : placement;
  };
  const project = (hostId: string, viewKey: string) =>
    place(`project:${viewKey}`, { kind: "project", hostId, viewKey }, () => NOWHERE);
  const workspace = (home: Home) => {
    const ref: GroupRef = { kind: "workspace", hostId: home.hostId, workspaceId: home.id };
    return place(refKey(ref), ref, () => from(project(home.hostId, home.viewKey), "project"));
  };
  return {
    group: (groupId) => {
      const mine = own.get(`group:${groupId}`);
      return mine ? { spaceIds: mine, via: { kind: "self" } } : NOWHERE;
    },
    project,
    workspace,
    chat: (chat, home) => {
      const ref: GroupRef = { kind: "chat", hostId: chat.hostId, agentId: chat.id };
      return place(refKey(ref), ref, () => (home ? from(workspace(home), "workspace") : NOWHERE));
    },
  };
}

/**
 * The chats a Space shows as rows of their own: the ones moved into it, and the ones filed in its
 * groups unless their whole workspace shows. The rest show under their workspace.
 */
export function chatsInSpace<C extends { key: string; hostId: string; id: string }>(
  space: Space | undefined,
  places: Places,
  chats: readonly C[],
  homes: ReadonlyMap<string, Home>,
): C[] {
  if (!space) return [];
  return chats.filter((chat) => {
    // No home: the filters hide its workspace.
    const home = homes.get(chat.key);
    if (!home) return false;
    const { spaceIds, via } = places.chat(chat, home);
    if (!spaceIds.includes(space.id)) return false;
    if (via?.kind === "self") return true;
    return (
      via?.kind === "group" && via.direct && !places.workspace(home).spaceIds.includes(space.id)
    );
  });
}

/** A workspace's chats that show under it: without the ones moved to a Space of their own. */
export function chatsUnder<C extends { hostId: string; id: string }>(
  space: Space | undefined,
  places: Places,
  chats: readonly C[],
  home: Home | undefined,
): readonly C[] {
  if (!space || !home) return chats;
  return chats.filter((chat) => {
    const { spaceIds, via } = places.chat(chat, home);
    return via?.kind !== "self" && spaceIds.includes(space.id);
  });
}

/** What the Inbox strip lists in a Space: its waiting workspaces, then its waiting chats not already under one. */
export function inboxInSpace<
  W extends { key: string },
  C extends { key: string; hostId: string; id: string; indicator: string },
>(
  space: Space,
  places: Places,
  allowed: ReadonlySet<string> | null,
  workspaces: readonly W[],
  chats: readonly C[],
  homes: ReadonlyMap<string, Home & { key: string }>,
): { workspaces: W[]; chats: C[] } {
  const shown = workspaces.filter((row) => !allowed || allowed.has(row.key));
  const listed = new Set(shown.map((row) => row.key));
  return {
    workspaces: shown,
    chats: chats.filter((chat) => {
      if (chat.indicator !== "needs_input") return false;
      const home = homes.get(chat.key);
      return (
        !(home && listed.has(home.key)) && places.chat(chat, home).spaceIds.includes(space.id)
      );
    }),
  };
}
