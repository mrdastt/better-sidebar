import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WorkspaceIndicator } from "../client/model";
import type { Group, Space } from "../shared/preferences";
import {
  allowedRowKeys,
  buildTree,
  wholeList,
  hiddenBySpace,
  type ChatItem,
  currentSpace,
  deleteQuestion,
  groupOf,
  heldByGroup,
  heldBySpace,
  moveToGroup,
  newId,
  projectRefs,
  restrictRows,
  spaceToShow,
  treeDisclosures,
  treeIsEmpty,
  withoutGroup,
  type Entry,
  type RowItem,
  type TreeInput,
} from "../client/groups";
import { listKeys, placeBefore, writeOrder } from "../client/order";
import { RuntimeStore } from "../client/runtime-store";
import type { ListState } from "../client/layout";
import { placesOf } from "../client/places";
import type { OrderState } from "../client/order";

const H1 = "h1";
const H2 = "h2";

const ref = (hostId: string, id: string) => ({ key: `${hostId}:${id}`, hostId, id });
const project = (hostId: string, id: string, viewKey: string) => ({
  ref: { key: `${hostId}:${id}`, hostId },
  viewKey,
});

// Project a: two workspaces on h1, one on h2. b: one on h1. c: two on h2.
const w1 = ref(H1, "w1");
const w2 = ref(H1, "w2");
const w3 = ref(H2, "w3");
const w4 = ref(H1, "w4");
const w5 = ref(H2, "w5");
const w6 = ref(H2, "w6");
const projects = [
  project(H1, "pa", "a"),
  project(H2, "pa2", "a"),
  project(H1, "pb", "b"),
  project(H2, "pc", "c"),
];
const rows = new Map<string, RowItem[]>([
  ["a", [w1, w2, w3]],
  ["b", [w4]],
  ["c", [w5, w6]],
]);
const status = (patch: Record<string, WorkspaceIndicator> = {}) =>
  new Map<string, WorkspaceIndicator>(Object.entries(patch));

const state = (patch: Partial<ListState> = {}): ListState => ({
  groupHosts: true,
  compareHosts: (a, b) => a.localeCompare(b),
  collapsed: new Set(),
  expanded: new Set(),
  activeKey: null,
  spacing: { project: 6, headerMargin: 2 },
  ...patch,
});

const group = (id: string, items: Group["items"], name = id): Group => ({
  id,
  name,
  color: "auto",
  items,
});

/** Newest first follows this order; recent is the reverse. */
const RANKED = [w1, w2, w3, w4, w5, w6].map((row) => row.key);
const rank = (keys: string[]) => new Map(keys.map((key, index) => [key, index]));

export function ordering(patch: Partial<OrderState> = {}): OrderState {
  return {
    order: {},
    sorts: {},
    globalSort: "created",
    ranks: { newest: rank(RANKED), recent: rank([...RANKED].reverse()) },
    ...patch,
  };
}

function input(
  patch: Partial<TreeInput<{ key: string; hostId: string }, RowItem>> = {},
  indicators = status(),
): TreeInput<{ key: string; hostId: string }, RowItem> {
  return {
    projects,
    facts: { rows, indicators },
    groups: [],
    spaces: [],
    activeSpace: null,
    view: "machine",
    nesting: "machineFirst",
    showGroups: true,
    singleRows: true,
    groupedItems: "groupOnly",
    multiHost: true,
    ordering: ordering(),
    chats: [],
    ...patch,
  };
}

describe("wholeList", () => {
  const space = { id: "s", name: "S", color: "auto" as const, groupIds: [], projectKeys: ["c"], items: [] };
  const inSpace = (patch: Parameters<typeof input>[0] = {}) => input({ spaces: [space], activeSpace: "s", ...patch });

  it("gives a machine's projects, also the ones the space hides", () => {
    assert.deepEqual(wholeList(listKeys.projects(H1), inSpace(), [], state()), [`project:${H1}:a`, `project:${H1}:b`]);
    const merged = wholeList(listKeys.projects(null), inSpace({ view: "default" }), [], state({ groupHosts: false }));
    assert.deepEqual(merged, ["project:a", "project:b", "project:c"]);
  });
  it("gives a project's rows on every machine, in the list's own sort", () => {
    const sorted = inSpace({ ordering: ordering({ sorts: { [listKeys.rows("a")]: "recent" } }) });
    assert.deepEqual(wholeList(listKeys.rows("a"), sorted, [], state()), [w3.key, w2.key, w1.key]);
  });
  it("gives every pin, newest first until dragged", () => {
    assert.deepEqual(wholeList(listKeys.pinned, inSpace(), [w5, w1], state()), [w5.key, w1.key]);
  });
});

describe("a drag keeps the saved place of everything it doesn't show", () => {
  // Every machine answered: what its list of workspaces doesn't name is no reason to forget a key.
  const store = new RuntimeStore();
  store.keepWorkspaces(H1, new Set(["w1", "w2", "w4"]));
  store.keepWorkspaces(H2, new Set(["w3", "w5", "w6"]));
  const drag = (listKey: string, saved: string[], patch: Parameters<typeof input>[0], move: [string, string]) => {
    const order = { [listKey]: saved };
    const whole = wholeList(listKey, input({ ...patch, ordering: ordering({ order }) }), [], state());
    const shown = placeBefore(whole, ...move);
    return writeOrder(order, listKey, shown, { all: whole, gone: (key) => store.workspaceGone(key) })[listKey];
  };
  const [a, b] = [`project:${H1}:a`, `project:${H1}:b`];

  it("a project in a group", () => {
    const groups: Group[] = [{ id: "g", name: "G", color: "auto", items: [{ kind: "project", hostId: H1, viewKey: "filed" }] }];
    const more = {
      groups,
      projects: [...projects, project(H1, "pf", "filed")],
      facts: { rows: new Map([...rows, ["filed", [ref(H1, "w1")]]]), indicators: new Map() },
    };
    const filed = `project:${H1}:filed`;
    assert.deepEqual(drag(listKeys.projects(H1), [a, filed, b], more, [b, a]), [b, filed, a]);
  });
  it("a chat in a Space", () => {
    const chat = `chat:${H1}:c1`;
    assert.deepEqual(drag(listKeys.projects(H1), [a, chat, b], {}, [b, a]), [b, chat, a]);
  });
  it("a project without a workspace", () => {
    const empty = `project:${H1}:empty`;
    const more = { projects: [...projects, project(H1, "pe", "empty")] };
    assert.deepEqual(drag(listKeys.projects(H1), [a, empty, b], more, [b, a]), [b, empty, a]);
  });
  it("a machine without projects", () => {
    store.keepWorkspaces("h3", new Set());
    assert.deepEqual(drag(listKeys.machines, [H1, "h3", H2], {}, [H2, H1]), [H2, "h3", H1]);
  });
  it("but forgets a workspace its machine has no more", () => {
    const key = listKeys.rows("a");
    assert.deepEqual(drag(key, [w1.key, "h1:old", w2.key, w3.key], { facts: { rows, indicators: new Map() } }, [w3.key, w1.key]), [w3.key, w1.key, w2.key]);
  });
});

type E = Entry<{ key: string; hostId: string }, RowItem>;
/** Entries as short text: `a(2)` a block with two rows, `a=w3` a single row, `row=w5`. */
const show = (entries: readonly E[]) =>
  entries.map((entry) =>
    entry.type === "row"
      ? `row=${entry.row.id}`
      : entry.type === "chat"
        ? `chat=${entry.chat.id}`
        : entry.single
          ? `${entry.block.viewKey}=${entry.single.id}`
          : `${entry.block.viewKey}(${entry.block.rows.rows.length})`,
  );

describe("machine view", () => {
  it("lists each machine's projects, a project with one workspace as one row", () => {
    const tree = buildTree(input(), state());
    assert.deepEqual(
      tree.machines.map((machine) => [machine.hostId, show(machine.entries)]),
      [
        [H1, ["a(2)", "b=w4"]],
        [H2, ["a=w3", "c(2)"]],
      ],
    );
    assert.equal(tree.groups.length, 0);
    assert.equal(tree.ungrouped, null);
  });

  it("keeps every project a block when single rows are off", () => {
    const tree = buildTree(input({ singleRows: false }), state());
    assert.deepEqual(show(tree.machines[0].entries), ["a(2)", "b(1)"]);
    // A machine heading counts workspaces, not the projects under it.
    assert.equal(tree.machines[0].count, 3);
  });

  it("merges projects across machines when headings are off", () => {
    const tree = buildTree(input(), state({ groupHosts: false }));
    assert.equal(tree.machines.length, 1);
    assert.equal(tree.machines[0].hostId, null);
    assert.deepEqual(show(tree.machines[0].entries), ["a(3)", "b=w4", "c(2)"]);
  });

  it("nests a machine's part of a group between the machine and its projects", () => {
    const g = group("g", [
      { kind: "project", hostId: H1, viewKey: "a" },
      { kind: "workspace", hostId: H2, workspaceId: "w5" },
    ]);
    const tree = buildTree(input({ groups: [g] }), state());
    const [m1, m2] = tree.machines;
    assert.deepEqual(
      m1.groups.map((node) => [node.group.id, show(node.entries)]),
      [["g", ["a(2)"]]],
    );
    assert.deepEqual(
      m2.groups.map((node) => [node.group.id, show(node.entries)]),
      [["g", ["row=w5"]]],
    );
    // Grouped items leave the machine's own list.
    assert.deepEqual(show(m1.entries), ["b=w4"]);
    assert.deepEqual(show(m2.entries), ["a=w3", "c=w6"]);
    assert.equal(
      m1.groups[0].entries[0].type === "project" && m1.groups[0].entries[0].tagHost,
      false,
    );
  });

  it("shows grouped items in both places when asked", () => {
    const g = group("g", [{ kind: "project", hostId: H1, viewKey: "a" }]);
    const tree = buildTree(input({ groups: [g], groupedItems: "both" }), state());
    assert.deepEqual(show(tree.machines[0].groups[0].entries), ["a(2)"]);
    assert.deepEqual(show(tree.machines[0].entries), ["a(2)", "b=w4"]);
  });

  it("leaves a group with nothing on a machine, or empty, out of the machine view", () => {
    const g = group("g", [{ kind: "project", hostId: H1, viewKey: "a" }]);
    const empty = group("e", []);
    const tree = buildTree(input({ groups: [g, empty] }), state());
    assert.deepEqual(
      tree.machines[0].groups.map((node) => node.group.id),
      ["g"],
    );
    assert.deepEqual(tree.machines[1].groups, []);
  });

  it("puts groups on top with machine tags when groups come first", () => {
    const g = group("g", [
      { kind: "project", hostId: H1, viewKey: "a" },
      { kind: "project", hostId: H2, viewKey: "c" },
    ]);
    const tree = buildTree(input({ groups: [g], nesting: "groupFirst" }), state());
    assert.deepEqual(
      tree.groups.map((node) => show(node.entries)),
      [["a(2)", "c(2)"]],
    );
    assert.deepEqual(
      tree.groups[0].entries.map((entry) => entry.type === "project" && entry.tagHost),
      [true, true],
    );
    // Machines keep only what no group holds.
    assert.deepEqual(
      tree.machines.map((machine) => [
        machine.hostId,
        show(machine.entries),
        machine.groups.length,
      ]),
      [
        [H1, ["b=w4"], 0],
        [H2, ["a=w3"], 0],
      ],
    );
  });

  it("ignores groups when they are turned off", () => {
    const g = group("g", [{ kind: "project", hostId: H1, viewKey: "a" }]);
    const tree = buildTree(input({ groups: [g], showGroups: false }), state());
    assert.deepEqual(show(tree.machines[0].entries), ["a(2)", "b=w4"]);
    assert.equal(tree.machines[0].groups.length, 0);
  });

  it("drops grouped items whose workspaces are not listed", () => {
    const g = group("g", [
      { kind: "workspace", hostId: H1, workspaceId: "gone" },
      { kind: "project", hostId: H1, viewKey: "nope" },
      { kind: "chat", hostId: H1, agentId: "x" },
    ]);
    const tree = buildTree(input({ groups: [g] }), state());
    assert.equal(tree.machines[0].groups.length, 0);
  });
});

describe("group view", () => {
  const g1 = group("g1", [
    { kind: "workspace", hostId: H1, workspaceId: "w1" },
    { kind: "project", hostId: H2, viewKey: "c" },
    { kind: "workspace", hostId: H2, workspaceId: "w3" },
  ]);
  const empty = group("empty", []);

  it("lists groups mixing machines, empty ones too, then Ungrouped", () => {
    const tree = buildTree(input({ view: "default", groups: [g1, empty] }), state());
    assert.deepEqual(
      tree.groups.map((node) => [node.group.id, show(node.entries)]),
      [
        ["g1", ["row=w1", "c(2)", "row=w3"]],
        ["empty", []],
      ],
    );
    assert.equal(tree.machines.length, 0);
    // w1 and w3 left project a; c left Ungrouped entirely.
    assert.deepEqual(show(tree.ungrouped?.entries ?? []), ["a=w2", "b=w4"]);
  });

  it("tags the machine on rows and blocks when machines are mixed", () => {
    const tree = buildTree(input({ view: "default", groups: [g1] }), state());
    const tags = tree.groups[0].entries.map((entry) => entry.tagHost);
    assert.deepEqual(tags, [true, true, true]);
    assert.ok(tree.ungrouped?.entries.every((entry) => entry.tagHost));
  });

  it("does not tag with a single machine", () => {
    const tree = buildTree(input({ view: "default", groups: [g1], multiHost: false }), state());
    assert.ok(tree.groups[0].entries.every((entry) => !entry.tagHost));
  });

  it("splits a project by machine in Ungrouped", () => {
    const tree = buildTree(input({ view: "default", groups: [empty] }), state());
    assert.deepEqual(show(tree.ungrouped?.entries ?? []), ["a(2)", "a=w3", "b=w4", "c(2)"]);
  });

  it("falls back to machines when there are no groups", () => {
    const tree = buildTree(input({ view: "default" }), state());
    assert.equal(tree.machines.length, 2);
    assert.equal(tree.ungrouped, null);
  });
});

describe("folded status", () => {
  const g = group("g", [
    { kind: "project", hostId: H1, viewKey: "a" },
    { kind: "workspace", hostId: H1, workspaceId: "w4" },
  ]);

  it("shows the most urgent status below a heading", () => {
    const tree = buildTree(
      input(
        { groups: [g] },
        status({ "h1:w1": "running", "h1:w2": "attention", "h1:w4": "failed" }),
      ),
      state(),
    );
    const machine = tree.machines[0];
    assert.equal(machine.groups[0].aggregate, "failed");
    assert.equal(machine.aggregate, "failed");
    const second = buildTree(
      input({ groups: [g] }, status({ "h1:w1": "running", "h1:w2": "attention" })),
      state(),
    );
    assert.equal(second.machines[0].groups[0].aggregate, "running");
    assert.equal(second.machines[1].aggregate, "done");
  });

  it("puts needs input above failed above running above review", () => {
    const order = (indicators: Record<string, WorkspaceIndicator>) =>
      buildTree(input({ groups: [g] }, status(indicators)), state()).machines[0].groups[0]
        .aggregate;
    assert.equal(order({ "h1:w1": "attention", "h1:w2": "running" }), "running");
    assert.equal(order({ "h1:w1": "failed", "h1:w2": "needs_input" }), "needs_input");
    assert.equal(order({ "h1:w1": "attention", "h1:w2": "waiting" }), "waiting");
    assert.equal(order({ "h1:w1": "waiting", "h1:w2": "running" }), "running");
  });

  it("reads the fold from the stored keys, per machine for a group", () => {
    const tree = buildTree(
      input({ groups: [g] }),
      state({ collapsed: new Set(["group:g@h1", "host:h2"]) }),
    );
    assert.equal(tree.machines[0].groups[0].collapsed, true);
    assert.equal(tree.machines[1].collapsed, true);
    assert.equal(tree.machines[0].collapsed, false);
  });
});

describe("spaces", () => {
  const g = group("g", [{ kind: "project", hostId: H1, viewKey: "a" }]);
  const other = group("other", [{ kind: "project", hostId: H2, viewKey: "c" }]);
  const space: Space = {
    id: "s",
    name: "Work",
    color: "auto",
    groupIds: ["g"],
    projectKeys: ["b"],
      items: [],
  };

  it("shows only the space's groups and projects", () => {
    const tree = buildTree(
      input({ groups: [g, other], spaces: [space], activeSpace: "s" }),
      state(),
    );
    assert.deepEqual(
      tree.machines.map((machine) => machine.hostId),
      [H1],
    );
    assert.deepEqual(
      tree.machines[0].groups.map((node) => node.group.id),
      ["g"],
    );
    assert.deepEqual(show(tree.machines[0].entries), ["b=w4"]);
  });

  it("filters the group view too, and a hidden group's items show as nothing", () => {
    const tree = buildTree(
      input({ view: "default", groups: [g, other], spaces: [space], activeSpace: "s" }),
      state(),
    );
    assert.deepEqual(
      tree.groups.map((node) => node.group.id),
      ["g"],
    );
    assert.deepEqual(show(tree.ungrouped?.entries ?? []), ["b=w4"]);
  });

  it("shows everything for an unknown space id", () => {
    assert.equal(currentSpace([space], "gone"), undefined);
    const tree = buildTree(input({ spaces: [space], activeSpace: "gone" }), state());
    assert.equal(tree.machines.length, 2);
  });

  it("works while groups are hidden: the space's group items still count", () => {
    const tree = buildTree(
      input({ groups: [g], spaces: [space], activeSpace: "s", showGroups: false }),
      state(),
    );
    assert.deepEqual(show(tree.machines[0].entries), ["a(2)", "b=w4"]);
  });

  it("limits status and flat rows to the same set", () => {
    const allowed = allowedRowKeys(space, placesOf([space], [g, other]), { rows });
    assert.deepEqual([...(allowed ?? [])].sort(), ["h1:w1", "h1:w2", "h1:w4"]);
    assert.equal(allowedRowKeys(undefined, placesOf([], [g]), { rows }), null);
    assert.deepEqual(
      restrictRows([w1, w3, w4], allowed).map((row) => row.id),
      ["w1", "w4"],
    );
    assert.deepEqual(
      restrictRows([w1, w3], null).map((row) => row.id),
      ["w1", "w3"],
    );
  });

  it("reports an empty tree", () => {
    const none: Space = { id: "n", name: "None", color: "auto", groupIds: [], projectKeys: [], items: [] };
    const tree = buildTree(input({ spaces: [none], activeSpace: "n" }), state());
    assert.equal(treeIsEmpty(tree), true);
  });
});

describe("folds", () => {
  it("lists every fold of the tree once", () => {
    const g = group("g", [
      { kind: "project", hostId: H1, viewKey: "a" },
      { kind: "project", hostId: H2, viewKey: "c" },
    ]);
    const tree = buildTree(input({ groups: [g] }), state());
    assert.deepEqual(treeDisclosures(tree).sort(), [
      "group:g@h1",
      "group:g@h2",
      "host:h1",
      "host:h2",
      "project:a",
      "project:c",
    ]);
  });

  it("includes Ungrouped in the group view", () => {
    const g = group("g", [{ kind: "project", hostId: H1, viewKey: "a" }]);
    const tree = buildTree(input({ view: "default", groups: [g] }), state());
    assert.ok(treeDisclosures(tree).includes("ungrouped"));
    assert.ok(treeDisclosures(tree).includes("group:g"));
  });
});

describe("editing groups", () => {
  const item = { kind: "workspace", hostId: H1, workspaceId: "w1" } as const;
  const a = group("a", [item]);
  const b = group("b", []);

  it("moves an item between groups, out of all, or into a new one", () => {
    const moved = moveToGroup([a, b], item, "b");
    assert.equal(groupOf(moved, item)?.id, "b");
    assert.equal(moved[0].items.length, 0);
    assert.equal(groupOf(moveToGroup(moved, item, null), item), undefined);
    assert.equal(moveToGroup([a], item, "a")[0].items.length, 1);
  });

  it("deleting a group keeps no items in it and leaves every space", () => {
    const space: Space = {
      id: "s",
      name: "S",
      color: "auto",
      groupIds: ["a", "b"],
      projectKeys: [],
      items: [],
    };
    const result = withoutGroup([a, b], [space], "a");
    assert.deepEqual(
      result.groups.map((g) => g.id),
      ["b"],
    );
    assert.deepEqual(result.spaces[0].groupIds, ["b"]);
    // The item is simply in no group now: it shows under its project again.
    assert.equal(groupOf(result.groups, item), undefined);
    const tree = buildTree(input({ groups: result.groups }), state());
    assert.deepEqual(show(tree.machines[0].entries), ["a(2)", "b=w4"]);
  });

  it("makes ids that no group uses", () => {
    const values = [0.5, 0.5, 0.25];
    const id = newId(
      [{ id: `g${(0.5).toString(36).slice(2, 8)}` }],
      "g",
      () => values.shift() ?? 0.1,
    );
    assert.equal(id, `g${(0.25).toString(36).slice(2, 8)}`);
  });
});

describe("ordering in the tree", () => {
  it("lists machines in hand order, new ones last", () => {
    const tree = buildTree(input({ ordering: ordering({ order: { machines: [H2] } }) }), state());
    assert.deepEqual(
      tree.machines.map((machine) => machine.hostId),
      [H2, H1],
    );
  });

  it("keeps name order for projects until the list has a hand order or a sort", () => {
    const base = buildTree(input(), state());
    assert.deepEqual(show(base.machines[0].entries), ["a(2)", "b=w4"]);
    const manual = ordering({
      order: { [`projects:${H1}`]: [`project:${H1}:b`, `project:${H1}:a`] },
    });
    const hand = buildTree(input({ ordering: manual }), state());
    assert.deepEqual(show(hand.machines[0].entries), ["b=w4", "a(2)"]);
    const recent = ordering({ sorts: { [`projects:${H1}`]: "recent" } });
    const sorted = buildTree(input({ ordering: recent }), state());
    assert.deepEqual(show(sorted.machines[0].entries), ["b=w4", "a(2)"]);
  });

  it("orders a project's workspaces by hand, by its own sort, else by the global sort", () => {
    const rowsOf = (tree: ReturnType<typeof buildTree>) =>
      (tree.machines[0].entries[0] as Extract<E, { type: "project" }>).block.rows.rows.map(
        (row) => row.id,
      );
    const hand = ordering({ sorts: { "rows:a": "manual" }, order: { "rows:a": [w2.key, w1.key] } });
    assert.deepEqual(rowsOf(buildTree(input({ ordering: hand }), state())), ["w2", "w1"]);
    const recent = ordering({ sorts: { "rows:a": "recent" } });
    assert.deepEqual(rowsOf(buildTree(input({ ordering: recent }), state())), ["w2", "w1"]);
    assert.deepEqual(rowsOf(buildTree(input(), state())), ["w1", "w2"]);
  });

  it("sorts a group's items only when the group has a sort", () => {
    const g = group("g", [
      { kind: "project", hostId: H1, viewKey: "b" },
      { kind: "project", hostId: H1, viewKey: "a" },
    ]);
    const hand = buildTree(input({ groups: [g], nesting: "groupFirst" }), state());
    assert.deepEqual(show(hand.groups[0].entries), ["b=w4", "a(2)"]);
    const sorted = buildTree(
      input({
        groups: [g],
        nesting: "groupFirst",
        ordering: ordering({ sorts: { "items:g": "newest" } }),
      }),
      state(),
    );
    assert.deepEqual(show(sorted.groups[0].entries), ["a(2)", "b=w4"]);
  });

  it("lists groups in hand order", () => {
    const groups = [group("g1", []), group("g2", [])];
    const tree = buildTree(
      input({
        groups,
        view: "default",
        ordering: ordering({ order: { groups: ["g2", "g1"] } }),
      }),
      state(),
    );
    assert.deepEqual(
      tree.groups.map((node) => node.group.id),
      ["g2", "g1"],
    );
  });
});

const chat = (hostId: string, id: string, indicator: ChatItem["indicator"]): ChatItem => ({
  kind: "agent",
  key: `${hostId}:${id}`,
  hostId,
  id,
  indicator,
});

describe("chats in groups", () => {
  const filed = (...ids: string[]): Group =>
    group(
      "g",
      ids.map((agentId) => ({ kind: "chat" as const, hostId: H1, agentId })),
    );

  it("lists live chats in order and drops missing ones", () => {
    const tree = buildTree(
      input({
        groups: [filed("a1", "gone", "a2")],
        view: "default",
        chats: [chat(H1, "a2", "running"), chat(H1, "a1", "done")],
      }),
      state(),
    );
    const node = tree.groups[0];
    assert.deepEqual(show(node.entries), ["chat=a1", "chat=a2"]);
    assert.equal(node.count, 2);
    assert.equal(node.aggregate, "running");
  });

  it("shows no chat while none is live", () => {
    const tree = buildTree(input({ groups: [filed("a1")], view: "default" }), state());
    assert.deepEqual(show(tree.groups[0].entries), []);
  });
});

describe("hidden by space", () => {
  const space: Space = { id: "s", name: "S", color: "auto", groupIds: [], projectKeys: ["a"], items: [] };
  const facts = input().facts;
  const total = [...facts.rows.values()].reduce((sum, list) => sum + list.length, 0);

  it("counts the listed workspaces the space hides and the pinned ones", () => {
    const allowed = allowedRowKeys(currentSpace([space], "s"), placesOf([space], []), facts);
    const shown = allowed?.size ?? 0;
    assert.ok(shown > 0 && shown < total);
    assert.equal(hiddenBySpace(facts, allowed, { all: 3, shown: 1 }), total - shown + 2);
  });

  it("is zero without a space", () => {
    assert.equal(hiddenBySpace(facts, null, { all: 3, shown: 1 }), 0);
  });
});

describe("sub-projects in the tree", () => {
  it("nests a child project under its parent in the same list", () => {
    const tree = buildTree(input({ subProjects: { b: "a" } }), state());
    const h1 = tree.machines.find((machine) => machine.hostId === H1);
    assert.deepEqual(show(h1?.entries ?? []), ["a(2)"]);
    const [parent] = h1?.entries ?? [];
    assert.deepEqual(parent.type === "project" ? show(parent.children ?? []) : [], ["b=w4"]);
  });

  it("keeps a child where it is when its parent sits on another machine's list", () => {
    const tree = buildTree(input({ subProjects: { b: "c" } }), state());
    const h1 = tree.machines.find((machine) => machine.hostId === H1);
    assert.deepEqual(show(h1?.entries ?? []), ["a(2)", "b=w4"]);
  });

  it("counts the child's status in the folded machine heading", () => {
    const tree = buildTree(
      input({ subProjects: { b: "a" } }, status({ [w4.key]: "needs_input" })),
      state(),
    );
    assert.equal(tree.machines.find((machine) => machine.hostId === H1)?.aggregate, "needs_input");
  });
});

describe("a project on two machines, in one block", () => {
  const block = (groups: Group[]) => {
    const tree = buildTree(input({ view: "default", groups }), state({ groupHosts: false }));
    const entries = tree.ungrouped?.entries ?? [];
    return entries.find((entry) => entry.type === "project" && entry.block.viewKey === "a");
  };
  const filed = (entry: ReturnType<typeof block>) => (entry?.type === "project" ? projectRefs(entry.block) : []);

  it("is filed in a group whole", () => {
    const refs = filed(block([group("g", [])]));
    assert.deepEqual(refs.map((ref) => ref.hostId), [H1, H2]);
    const groups = refs.reduce((list, ref) => moveToGroup(list, ref, "g"), [group("g", [])]);
    assert.equal(block(groups), undefined);
  });
  it("is filed with the rest of it when one machine's part is in a group already", () => {
    const half = group("g", [{ kind: "project", hostId: H1, viewKey: "a" }]);
    assert.deepEqual(filed(block([half])).map((ref) => ref.hostId), [H2]);
  });
});

describe("space for the open workspace", () => {
  const facts = { rows, indicators: status() };
  const spaces: Space[] = [
    { id: "s1", name: "One", color: "auto", groupIds: [], projectKeys: ["a"], items: [] },
    { id: "s2", name: "Two", color: "auto", groupIds: [], projectKeys: ["b"], items: [] },
  ];

  it("stays when the workspace is in the current space or no space is on", () => {
    assert.equal(spaceToShow(spaces, placesOf(spaces, []), facts.rows, "s1", w1.key), undefined);
    assert.equal(spaceToShow(spaces, placesOf(spaces, []), facts.rows, null, w4.key), undefined);
  });

  it("switches to the first space that holds it", () => {
    assert.equal(spaceToShow(spaces, placesOf(spaces, []), facts.rows, "s1", w4.key), "s2");
  });

  it("switches to All when no space holds it", () => {
    assert.equal(spaceToShow(spaces, placesOf(spaces, []), facts.rows, "s1", w5.key), null);
  });

  it("waits for a workspace it does not know yet", () => {
    assert.equal(spaceToShow(spaces, placesOf(spaces, []), facts.rows, "s1", "h9:nope"), undefined);
  });
});

describe("deleting a group or Space", () => {
  it("says what stays: a kind of its own by name, a mix as items, a project on two machines once", () => {
    const row = (workspaceId: string) => ({ kind: "workspace" as const, hostId: "a", workspaceId });
    const project = (hostId: string) => ({ kind: "project" as const, hostId, viewKey: "shop" });
    assert.equal(
      deleteQuestion("Shop", heldByGroup({ items: [row("1"), row("2")] })),
      "Delete Shop? Its 2 workspaces stay in the sidebar.",
    );
    assert.equal(
      deleteQuestion("Shop", heldByGroup({ items: [project("a"), project("b")] })),
      "Delete Shop? Its 1 project stays in the sidebar.",
    );
    assert.equal(
      deleteQuestion("Work", heldBySpace({ groupIds: ["g"], projectKeys: ["p"], items: [row("1")] })),
      "Delete Work? Its 3 items stay in the sidebar.",
    );
    assert.deepEqual(heldBySpace({ groupIds: [], projectKeys: [], items: [] }), []);
  });
});
