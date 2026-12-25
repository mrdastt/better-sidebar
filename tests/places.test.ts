import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  allowedRowKeys,
  buildTree,
  hiddenBySpace,
  pinnedInSpace,
  pruneChats,
  rowsWithChats,
  spaceToShow,
  statusWithChats,
  type ChatItem,
  type Entry,
  type RowItem,
} from "../client/groups";
import type { ListState } from "../client/layout";
import { chatsInSpace, chatsUnder, inboxInSpace, placesOf } from "../client/places";
import { moveToSpace, outOfSpace, type SpaceItem } from "../shared/group-ops";
import { layoutSettings, type Group, type Space } from "../shared/preferences";

// Shop (two workspaces) and Blog (one) on machine h; Shop is filed in the group Work.
const H = "h";
const row = (id: string) => ({ key: `${H}:${id}`, hostId: H, id });
const [w1, w2, w3] = [row("w1"), row("w2"), row("w3")];
const rows = new Map<string, RowItem[]>([["shop", [w1, w2]], ["blog", [w3]]]);
const facts = { rows, indicators: new Map() };
const chat = (id: string, indicator: ChatItem["indicator"] = "done") =>
  ({ key: `${H}:${id}`, hostId: H, id, kind: "agent", indicator }) as unknown as ChatItem;
const c1 = chat("c1", "running");
const c2 = chat("c2");
const home1 = { ...w1, viewKey: "shop" };
const homes = new Map([[c1.key, home1], [c2.key, home1]]);

const space = (id: string, patch: Partial<Space> = {}): Space =>
  ({ id, name: id.toUpperCase(), color: "auto", groupIds: [], projectKeys: [], items: [], ...patch });
const work: Group = { id: "work", name: "Work", color: "auto", items: [{ kind: "project", hostId: H, viewKey: "shop" }] };
const shop: SpaceItem = { kind: "project", hostId: H, viewKey: "shop" };
const one: SpaceItem = { kind: "workspace", hostId: H, workspaceId: "w1" };
const talk: SpaceItem = { kind: "chat", hostId: H, agentId: "c1" };
const A = space("a", { projectKeys: ["shop"] });
const B = space("b");

const state: ListState = {
  groupHosts: false,
  compareHosts: () => 0,
  collapsed: new Set(),
  expanded: new Set(),
  activeKey: null,
  spacing: { project: 0, headerMargin: 0 },
};
const show = (entries: readonly Entry<{ key: string; hostId: string }, RowItem>[]): string[] =>
  entries.map((entry) =>
    entry.type === "project"
      ? `${entry.block.viewKey}(${entry.items.map((item) => item.id).join()})`
      : entry.type === "row"
        ? entry.row.id
        : `chat ${entry.chat.id}`,
  );
/** What the Default view lists in a space: its groups, then the rest. */
function listed(spaces: Space[], activeSpace: string, groups: Group[] = [], showGroups = true) {
  const tree = buildTree(
    {
      projects: ["shop", "blog"].map((viewKey) => ({ ref: { key: viewKey, hostId: H }, viewKey })),
      facts,
      groups,
      spaces,
      activeSpace,
      view: "default",
      nesting: "machineFirst",
      showGroups,
      singleRows: false,
      groupedItems: "groupOnly",
      multiHost: false,
      ordering: { order: {}, sorts: {}, globalSort: "manual", ranks: { newest: new Map(), recent: new Map() } },
      chats: [c1, c2],
      spaceChats: chatsInSpace(spaces.find((item) => item.id === activeSpace), placesOf(spaces, groups), [c1, c2], homes),
    },
    state,
  );
  return [
    ...tree.groups.map((node) => `${node.group.name}[${show(node.entries).join(" ")}]`),
    ...tree.machines.flatMap((node) => show(node.entries)),
    ...show(tree.ungrouped?.entries ?? []),
  ];
}
const allowedIn = (spaces: Space[], id: string, groups: Group[] = []) =>
  allowedRowKeys(spaces.find((item) => item.id === id), placesOf(spaces, groups), facts);

describe("moving to a space", () => {
  it("takes the item out of the space it was in", () => {
    const moved = moveToSpace(moveToSpace([A, B], [], one, "a"), [], one, "b");
    assert.deepEqual(moved.map((item) => item.items.length), [0, 1]);
    const project = moveToSpace([A, B], [], shop, "b");
    assert.deepEqual(project.map((item) => item.projectKeys), [[], ["shop"]]);
    assert.deepEqual(moveToSpace(project, [], shop, "b"), project);
  });

  it("a workspace moved to B leaves A, and its siblings stay with the project", () => {
    const spaces = moveToSpace([A, B], [], one, "b");
    assert.deepEqual(listed(spaces, "a"), ["shop(w2)"]);
    assert.deepEqual(listed(spaces, "b"), ["shop(w1)"]);
    assert.deepEqual([...allowedIn(spaces, "a")!], [w2.key]);
    assert.deepEqual([...allowedIn(spaces, "b")!], [w1.key]);
  });

  it("a chat whose project is in A, moved to B, is a row there and leaves its workspace's list in A", () => {
    const spaces = moveToSpace([A, B], [], talk, "b");
    const places = placesOf(spaces, []);
    assert.deepEqual(listed(spaces, "b"), ["chat c1"]);
    assert.deepEqual(listed(spaces, "a"), ["shop(w1,w2)"]);
    assert.deepEqual(chatsUnder(spaces[0], places, [c1, c2], home1), [c2]);
    assert.deepEqual(chatsUnder(undefined, places, [c1, c2], home1), [c1, c2]);
  });

  it("Remove from space puts it back with its project", () => {
    const spaces = outOfSpace(moveToSpace([A, B], [], one, "b"), one);
    assert.deepEqual(listed(spaces, "a"), ["shop(w1,w2)"]);
    assert.deepEqual(listed(spaces, "b"), []);
    const chats = outOfSpace(moveToSpace([A, B], [], talk, "b"), talk);
    assert.deepEqual(chatsUnder(chats[0], placesOf(chats, []), [c1, c2], home1), [c1, c2]);
  });

  it("a moved project or group leaves behind what has a space of its own", () => {
    const own = moveToSpace([A, B, space("c")], [work], one, "c");
    assert.deepEqual(listed(moveToSpace(own, [work], shop, "b"), "b"), ["shop(w2)"]);
    const group = moveToSpace(own, [work], { kind: "group", groupId: "work" }, "b");
    // The project was in A by itself; it goes with its group.
    assert.deepEqual(listed(group, "b", [work]), ["Work[shop(w2)]"]);
    assert.deepEqual(listed(group, "a", [work]), []);
    assert.deepEqual(listed(group, "c", [work]), ["shop(w1)"]);
  });

  it("a filed item moved out of its group's space shows by itself, and not in the group there", () => {
    const filed: Group = { ...work, items: [...work.items, talk as Group["items"][number]] };
    const spaces = moveToSpace([space("a", { groupIds: ["work"] }), B], [filed], talk, "b");
    assert.deepEqual(listed(spaces, "a", [filed]), ["Work[shop(w1,w2)]"]);
    assert.deepEqual(listed(spaces, "b", [filed]), ["chat c1"]);
  });

  it("shows a group's single chat while Groups is off, when its workspace is not in the space", () => {
    const chats: Group = { ...work, items: [talk as Group["items"][number]] };
    assert.deepEqual(listed([space("a", { groupIds: ["work"] })], "a", [chats], false), ["chat c1"]);
    assert.deepEqual(listed([space("a", { groupIds: ["work"] })], "a", [chats]), ["Work[chat c1]"]);
  });
});

describe("what decided the space (the picker's check and note)", () => {
  const home = { hostId: H, id: "w1", viewKey: "shop" };
  it("names the item, its project, its group or its workspace", () => {
    assert.deepEqual(placesOf([A], []).workspace(home), { spaceIds: ["a"], via: { kind: "project" } });
    const grouped = placesOf([space("a", { groupIds: ["work"] })], [work]);
    assert.deepEqual(grouped.workspace(home).via, { kind: "group", name: "Work", direct: false });
    assert.deepEqual(grouped.project(H, "shop").via, { kind: "group", name: "Work", direct: true });
    const own = placesOf(moveToSpace([A, B], [], one, "b"), []);
    assert.deepEqual(own.workspace(home), { spaceIds: ["b"], via: { kind: "self" } });
    assert.deepEqual(own.chat(c1, home), { spaceIds: ["b"], via: { kind: "workspace" } });
    assert.deepEqual(own.workspace({ ...home, viewKey: "blog", id: "w3" }), { spaceIds: [], via: null });
  });

  it("keeps a project in both spaces of an old layout until it is moved", () => {
    const old = [A, space("b", { projectKeys: ["shop"] })];
    assert.deepEqual(placesOf(old, []).project(H, "shop").spaceIds, ["a", "b"]);
    assert.deepEqual(listed(old, "b"), ["shop(w1,w2)"]);
    assert.deepEqual(placesOf(moveToSpace(old, [], shop, "a"), []).project(H, "shop").spaceIds, ["a"]);
    // Unticking it in one space's Manage page leaves the other alone.
    assert.deepEqual(outOfSpace(old, shop, "a").map((item) => item.projectKeys), [[], ["shop"]]);
  });
});

describe("every view agrees on a space with one workspace and one chat", () => {
  // w1's chat c1 and the workspace w3 are in B; w1 and w2 stay in A.
  const spaces = [talk, { kind: "workspace", hostId: H, workspaceId: "w3" } as SpaceItem].reduce(
    (list, item) => moveToSpace(list, [], item, "b"),
    [A, B],
  );
  const places = placesOf(spaces, []);
  const allowed = allowedIn(spaces, "b");
  const chats = chatsInSpace(spaces[1], places, [c1, c2], homes);

  it("list, Status and Flat", () => {
    assert.deepEqual(listed(spaces, "b"), ["blog(w3)", "chat c1"]);
    assert.deepEqual(rowsWithChats([w1, w2, w3], allowed, chats, homes), [c1, w3]);
    assert.deepEqual(
      statusWithChats([{ key: "done", title: "Done", items: [w1, w2, w3] }], allowed, chats).map(
        (group) => [group.key, group.items],
      ),
      [["done", [w3]], ["running", [c1]]],
    );
  });

  it("Pinned, the Inbox strip and the hidden count", () => {
    const viewKeyOf = (item: { id: string }) => (item.id === "w3" ? "blog" : "shop");
    assert.deepEqual(pinnedInSpace(spaces[1], places, [w1, w3], viewKeyOf), [w3]);
    const asks = chat("c1", "needs_input");
    const inbox = (id: 0 | 1) =>
      inboxInSpace(spaces[id], places, allowedIn(spaces, spaces[id].id), [w1], [asks], homes);
    assert.deepEqual(inbox(1), { workspaces: [], chats: [asks] });
    assert.deepEqual(inbox(0), { workspaces: [w1], chats: [] });
    assert.equal(hiddenBySpace(facts, allowed, { all: 0, shown: 0 }), 2);
  });

  it("opening the chat stays in its space; opening another workspace goes to its own", () => {
    assert.equal(spaceToShow(spaces, places, facts.rows, "b", w1.key, [c1, c2]), undefined);
    assert.equal(spaceToShow(spaces, places, facts.rows, "b", w2.key), "a");
    assert.equal(spaceToShow(spaces, places, facts.rows, "a", w3.key), "b");
  });

  it("leaves out a chat whose workspace the filters hide", () => {
    assert.deepEqual(chatsInSpace(spaces[1], places, [c1], new Map()), []);
  });
});

describe("space items in the layout file", () => {
  const parse = (values: unknown) => layoutSettings.schema.parse(values);

  it("loads a file from before them unchanged, and drops damaged or doubled ones", () => {
    assert.deepEqual(parse({ spaces: [{ id: "a", name: "A", groupIds: ["work"], projectKeys: ["shop"] }] }).spaces, [
      space("a", { groupIds: ["work"], projectKeys: ["shop"] }),
    ]);
    const { spaces } = parse({ spaces: [{ id: "a", name: "A", items: [one, one, talk, shop, { kind: "chat" }, 4] }] });
    assert.deepEqual(spaces[0].items, [one, talk]);
    assert.deepEqual(parse({ spaces: [{ id: "a", name: "A", items: "oops" }] }).spaces[0].items, []);
  });

  it("drops chats that are gone, and keeps those of a machine that is away", () => {
    const away = { kind: "chat", hostId: "other", agentId: "x" } as const;
    const held = space("a", { items: [one, talk, away] as Space["items"] });
    assert.deepEqual(pruneChats([held], new Set([`${H}|c2`]))[0].items, [one, away]);
  });
});
