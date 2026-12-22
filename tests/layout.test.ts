import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WorkspaceIndicator } from "../client/model";
import {
  buildPinned,
  keys,
  buildRowList,
  buildStatusGroups,
  nestRows,
  statusDisclosures,
  toggleAll,
  type Item,
  type ListState,
} from "../client/layout";
import { buildTree, treeDisclosures, type Entry } from "../client/groups";

const LOCAL = "srv_local";
const REMOTE = "srv_remote";

const row = (hostId: string, id: string) => ({ key: `${hostId}/${id}`, hostId, id });
const rows = (hostId: string, count: number, prefix = "w") =>
  Array.from({ length: count }, (_, index) => row(hostId, `${prefix}${index}`));
const ids = (items: readonly { key: string }[]) => items.map((item) => item.key);

function state(patch: Partial<ListState> = {}): ListState {
  return {
    groupHosts: true,
    compareHosts: (a, b) => (a === LOCAL ? -1 : b === LOCAL ? 1 : a.localeCompare(b)),
    collapsed: new Set(),
    expanded: new Set(),
    activeKey: null,
    spacing: { project: 6, headerMargin: 2 },
    ...patch,
  };
}

describe("buildRowList", () => {
  // The show-more rules, without host headings.
  const flat = state({ groupHosts: false });

  it("keeps every non-done row past the limit and hides done ones", () => {
    const items = rows(LOCAL, 10);
    const done = new Set(ids(items.slice(8)));
    const list = buildRowList("s", items, flat, {
      limit: 7,
      isDone: (item) => done.has(item.key),
    });
    assert.equal(list.rows.length, 8);
    assert.deepEqual(list.more, { hidden: 2, expanded: false });
  });

  it("folds older rows behind Older before counting Show more, never the open one", () => {
    const items = rows(LOCAL, 10);
    const older = new Set(ids(items.slice(5)));
    const list = buildRowList("s", items, state({ groupHosts: false, activeKey: items[6].key }), {
      limit: 7,
      isOlder: (item) => older.has(item.key),
    });
    assert.deepEqual(ids(list.rows), ids([...items.slice(0, 5), items[6]]));
    assert.equal(list.more, null);
    assert.deepEqual(ids(list.older?.rows ?? []), ids([items[5], ...items.slice(7)]));
    assert.equal(list.older?.open, false);
    assert.equal(list.keys.length, 10);
    const open = buildRowList("s", items, state({ groupHosts: false, expanded: new Set(["s|older"]) }), {
      limit: 7,
      isOlder: (item) => older.has(item.key),
    });
    assert.equal(open.older?.open, true);
    assert.equal(buildRowList("s", items, flat, { limit: 7 }).older, null);
  });

  it("hoists the open workspace when the limit would hide it", () => {
    const items = rows(LOCAL, 10);
    const list = buildRowList("s", items, state({ groupHosts: false, activeKey: items[9].key }), {
      limit: 7,
    });
    assert.equal(list.rows[0].key, items[9].key);
    assert.deepEqual(list.more, { hidden: 2, expanded: false });
  });

  it("offers Show less only when folding would hide rows", () => {
    const items = rows(LOCAL, 9);
    const list = buildRowList("s", items, state({ groupHosts: false, expanded: new Set(["s"]) }), {
      limit: 7,
      isDone: () => false,
    });
    assert.equal(list.rows.length, 9);
    assert.equal(list.more, null);
  });

  it("leaves out hosts whose rows the limit hides, instead of an empty heading", () => {
    const items = [...rows(LOCAL, 8), ...rows(REMOTE, 2)];
    const list = buildRowList("pinned", items, state(), { limit: 8 });
    assert.deepEqual(
      list.hosts?.map((host) => host.hostId),
      [LOCAL],
    );
    assert.deepEqual(list.more, { hidden: 2, expanded: false });
  });

  it("keeps a folded host's heading with its total, and does not count its rows as hidden", () => {
    const items = [...rows(REMOTE, 3), ...rows(LOCAL, 2)];
    const collapsed = new Set([keys.sectionHost("pinned", REMOTE)]);
    const list = buildPinned(items, state({ collapsed }));
    assert.deepEqual(
      list.hosts?.map((host) => [host.hostId, host.collapsed, host.total, host.rows.length]),
      [
        [LOCAL, false, 2, 2],
        [REMOTE, true, 3, 0],
      ],
    );
    assert.equal(list.more, null);
  });

  it("puts the hoisted row inside its own host group", () => {
    const items = [...rows(LOCAL, 7), ...rows(REMOTE, 3)];
    const active = items[9].key;
    const list = buildRowList("s", items, state({ activeKey: active }), { limit: 7 });
    const remote = list.hosts?.find((host) => host.hostId === REMOTE);
    assert.deepEqual(ids(remote?.rows ?? []), [active]);
  });

  it("gives a section with a single host its heading too", () => {
    const list = buildRowList("status:attention", rows(REMOTE, 2), state(), { limit: 7 });
    assert.deepEqual(
      list.hosts?.map((host) => [host.hostId, host.rows.length]),
      [[REMOTE, 2]],
    );
  });

  it("stays flat when hosts are not kept together", () => {
    const items = [row(REMOTE, "a"), row(LOCAL, "b")];
    const list = buildRowList("s", items, state({ groupHosts: false }), { limit: 7 });
    assert.equal(list.hosts, null);
    assert.deepEqual(ids(list.rows), ids(items));
  });
});

describe("project blocks (buildTree without groups)", () => {
  const project = (hostId: string, id: string) => ({ key: `${hostId}/${id}`, hostId, id });
  const facts = (
    byView: Record<string, ReturnType<typeof row>[]>,
    extra: { done?: string[] } = {},
  ) => {
    const indicators = new Map<string, WorkspaceIndicator>();
    for (const items of Object.values(byView))
      for (const item of items)
        indicators.set(item.key, extra.done?.includes(item.key) ? "done" : "running");
    return { rows: new Map(Object.entries(byView)), indicators };
  };
  const tree = (
    projects: { ref: ReturnType<typeof project>; viewKey: string }[],
    data: ReturnType<typeof facts>,
    listState: ListState,
  ) =>
    buildTree(
      {
        projects,
        facts: data,
        groups: [],
        spaces: [],
        activeSpace: null,
        view: "machine",
        nesting: "machineFirst",
        showGroups: true,
        singleRows: false,
        groupedItems: "groupOnly",
        multiHost: true,
        ordering: { order: {}, sorts: {}, globalSort: "created", ranks: { newest: new Map(), recent: new Map() } },
        chats: [],
        machineOrder: "name",
      },
      listState,
    );
  const blocks = (entries: readonly Entry<Item, ReturnType<typeof row>>[]) =>
    entries.flatMap((entry) => (entry.type === "project" ? [entry.block] : []));

  it("splits a project across machines under machine headings, local machine first", () => {
    const layout = tree(
      [
        { ref: project(REMOTE, "p1"), viewKey: "repo" },
        { ref: project(LOCAL, "p2"), viewKey: "repo" },
      ],
      facts({ repo: [row(LOCAL, "a"), row(REMOTE, "b")] }),
      state(),
    );
    assert.deepEqual(
      layout.machines.map((machine) => [machine.hostId, blocks(machine.entries).map((block) => ids(block.rows.rows))]),
      [
        [LOCAL, [[`${LOCAL}/a`]]],
        [REMOTE, [[`${REMOTE}/b`]]],
      ],
    );
  });

  it("merges a project across machines without headings", () => {
    const layout = tree(
      [
        { ref: project(REMOTE, "p1"), viewKey: "repo" },
        { ref: project(LOCAL, "p2"), viewKey: "repo" },
      ],
      facts({ repo: [row(LOCAL, "a"), row(REMOTE, "b")] }),
      state({ groupHosts: false }),
    );
    assert.deepEqual(layout.machines.map((machine) => machine.hostId), [null]);
    const [block] = blocks(layout.machines[0].entries);
    assert.equal(block.projects.length, 2);
    assert.equal(block.rows.rows.length, 2);
  });

  it("folds a project under every machine by its view key", () => {
    const layout = tree(
      [
        { ref: project(LOCAL, "p1"), viewKey: "repo" },
        { ref: project(REMOTE, "p2"), viewKey: "repo" },
      ],
      facts({ repo: [row(LOCAL, "a"), row(REMOTE, "b")] }),
      state({ collapsed: new Set([keys.project("repo")]) }),
    );
    assert.ok(layout.machines.every((machine) => blocks(machine.entries).every((block) => block.collapsed)));
  });

  it("leaves out projects with no listed workspace, and machines left with none", () => {
    // Unused, all pinned, or all filtered out: no listed rows either way.
    const layout = tree(
      [
        { ref: project(LOCAL, "used"), viewKey: "used" },
        { ref: project(LOCAL, "unused"), viewKey: "unused" },
        { ref: project(REMOTE, "pinned"), viewKey: "pinned-only" },
      ],
      facts({ used: [row(LOCAL, "a")] }),
      state(),
    );
    assert.deepEqual(
      layout.machines.map((machine) => [machine.hostId, blocks(machine.entries).map((block) => block.viewKey)]),
      [[LOCAL, ["used"]]],
    );
  });

  it("marks a folded machine and still counts its workspaces", () => {
    const layout = tree(
      [
        { ref: project(LOCAL, "p1"), viewKey: "one" },
        { ref: project(REMOTE, "p2"), viewKey: "two" },
        { ref: project(REMOTE, "p3"), viewKey: "three" },
      ],
      facts({ one: [row(LOCAL, "a")], two: [row(REMOTE, "b")], three: [row(REMOTE, "c")] }),
      state({ collapsed: new Set([keys.host(REMOTE)]) }),
    );
    const remote = layout.machines.find((machine) => machine.hostId === REMOTE);
    assert.equal(remote?.count, 2);
    assert.equal(remote?.collapsed, true);
  });

  it("aggregates the most urgent status, ignoring done rows", () => {
    const items = [row(LOCAL, "a"), row(LOCAL, "b")];
    const layout = tree(
      [{ ref: project(LOCAL, "p"), viewKey: "repo" }],
      facts({ repo: items }, { done: [items[0].key] }),
      state({ groupHosts: false }),
    );
    assert.equal(blocks(layout.machines[0].entries)[0].aggregate, "running");
  });
});

describe("buildStatusGroups", () => {
  it("orders groups like the built-in list and puts unknown statuses last", () => {
    const groups = ["done", "future_status", "waiting", "needs_input", "running"].map((key) => ({
      key,
      title: null,
      items: [row(LOCAL, key)],
    }));
    assert.deepEqual(
      buildStatusGroups(groups, state()).map((group) => group.indicator),
      ["needs_input", "running", "waiting", "done", "future_status"],
    );
  });
});

describe("fold all", () => {
  const project = (hostId: string, id: string) => ({ key: `${hostId}/${id}`, hostId, id });

  it("lists every machine and project fold once", () => {
    const facts = {
      rows: new Map([["repo", [row(LOCAL, "a"), row(LOCAL, "b"), row(REMOTE, "c"), row(REMOTE, "d")]]]),
      indicators: new Map(),
    };
    const layout = buildTree(
      {
        projects: [
          { ref: project(LOCAL, "p1"), viewKey: "repo" },
          { ref: project(REMOTE, "p2"), viewKey: "repo" },
        ],
        facts,
        groups: [],
        spaces: [],
        activeSpace: null,
        view: "machine",
        nesting: "machineFirst",
        showGroups: true,
        singleRows: false,
        groupedItems: "groupOnly",
        multiHost: true,
        ordering: { order: {}, sorts: {}, globalSort: "created", ranks: { newest: new Map(), recent: new Map() } },
        chats: [],
      },
      state(),
    );
    assert.deepEqual(
      treeDisclosures(layout).sort(),
      [keys.host(LOCAL), keys.host(REMOTE), keys.project("repo")].sort(),
    );
  });

  it("lists status groups and their host headings", () => {
    const groups = [{ key: "done", title: null, items: [row(LOCAL, "a"), row(REMOTE, "b")] }];
    assert.deepEqual(statusDisclosures(buildStatusGroups(groups, state())), [
      keys.status("done"),
      keys.sectionHost(keys.status("done"), LOCAL),
      keys.sectionHost(keys.status("done"), REMOTE),
    ]);
  });

  it("folds everything while anything is open, then unfolds, keeping other keys", () => {
    const all = ["a", "b"];
    const folded = toggleAll(["pinned", "a"], all);
    assert.deepEqual(folded, ["pinned", "a", "b"]);
    assert.deepEqual(toggleAll(folded, all), ["pinned"]);
  });
});

describe("nestRows", () => {
  it("puts a child under its listed parent and keeps an orphan in place", () => {
    const [a, b, c, d] = rows(LOCAL, 4);
    const parentOf = new Map([
      [b.key, a.key],
      [d.key, "gone"],
    ]);
    const nested = nestRows([a, b, c, d], parentOf);
    assert.deepEqual(ids(nested.top), ids([a, c, d]));
    assert.deepEqual(ids(nested.children.get(a.key) ?? []), ids([b]));
  });
});
