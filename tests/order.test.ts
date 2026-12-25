import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { layoutSettings, type Group } from "../shared/preferences";
import { emptyQueue, begin, enqueue, retry, settle } from "../client/save-queue";
import { reorder } from "../server/sidebar-ops";
import type { LayoutValues } from "../shared/preferences";
import {
  byHand,
  droppedOrder,
  mergeOrder,
  orderItems,
  placeBefore,
  reorderGroupItems,
  resolveSort,
  sortedDrop,
  sortByRank,
  writeOrder,
  type OrderState,
} from "../client/order";

const ranks = (newest: string[], recent: string[]) => ({
  newest: new Map(newest.map((key, index) => [key, index])),
  recent: new Map(recent.map((key, index) => [key, index])),
});

function state(patch: Partial<OrderState> = {}): OrderState {
  return {
    order: {},
    sorts: {},
    globalSort: "created",
    ranks: ranks(["a", "b", "c"], ["c", "b", "a"]),
    ...patch,
  };
}

describe("mergeOrder", () => {
  it("keeps the saved order, new items go last in arrival order", () => {
    assert.deepEqual(mergeOrder(["c", "a"], ["a", "b", "c", "d"]), ["c", "a", "b", "d"]);
  });
  it("ignores saved keys that no longer exist", () => {
    assert.deepEqual(mergeOrder(["x", "b", "y", "a"], ["a", "b"]), ["b", "a"]);
  });
  it("treats no saved order as the arrival order", () => {
    assert.deepEqual(mergeOrder(undefined, ["b", "a"]), ["b", "a"]);
  });
});

describe("writeOrder", () => {
  it("saves what is shown, drops keys that are gone, and leaves other lists", () => {
    const next = writeOrder({ "rows:p": ["gone", "a"], other: ["z"] }, "rows:p", ["b", "a"], {
      all: ["a", "b"],
      gone: (key) => key === "gone",
    });
    assert.deepEqual(next, { "rows:p": ["b", "a"], other: ["z"] });
  });
  it("refills the places the shown items held and keeps the hidden ones in place", () => {
    const order = { l: ["a", "x", "b", "c"] };
    assert.deepEqual(writeOrder(order, "l", ["c", "a", "b"], { all: order.l }).l, ["c", "x", "a", "b"]);
  });
  it("keeps the other keys of a list in place when a space shows two of them", () => {
    const all = ["e", "d", "c", "b", "a"];
    assert.deepEqual(writeOrder({ pinned: all }, "pinned", ["b", "d"], { all }).pinned, ["e", "b", "c", "d", "a"]);
  });
  it("starts from the whole list when it was never dragged", () => {
    const all = ["a", "m", "b", "n", "c"];
    assert.deepEqual(writeOrder({}, "l", ["n", "m"], { all }).l, ["a", "n", "b", "m", "c"]);
  });
  it("keeps a machine's keys behind the one they followed while it is away", () => {
    const order = { l: ["a", "far1", "far2", "b", "far3"] };
    assert.deepEqual(writeOrder(order, "l", ["b", "a"], { all: ["a", "b"] }).l, ["b", "far1", "far2", "a", "far3"]);
  });
});

describe("dropping a row while the open one is drawn first", () => {
  const all = Array.from({ length: 12 }, (_, index) => `r${index + 1}`);
  const screen = ["r11", ...all.slice(0, 7)];
  const drop = (active: string, over: string) => {
    const shown = placeBefore(screen, active, sortedDrop(screen, active, over)!.before);
    const { keys, whole } = droppedOrder(shown, active, "r11", { all });
    return writeOrder({}, "l", keys, whole).l!;
  };
  it("puts another row where it was dropped and leaves the open one in its place", () => {
    const next = drop("r3", "r11");
    assert.deepEqual(next.slice(0, 7), ["r3", "r1", "r2", "r4", "r5", "r6", "r7"]);
    assert.equal(next.indexOf("r11"), 10);
  });
  it("moves only the open row when that is the one dragged", () => {
    const rest = all.filter((key) => key !== "r11");
    assert.deepEqual(drop("r11", "r2"), ["r1", "r2", "r11", ...rest.slice(2)]);
    assert.deepEqual(drop("r11", "r7"), [...rest.slice(0, 7), "r11", ...rest.slice(7)]);
  });
});

describe("a drag that is saved late", () => {
  const keys = ["a", "b", "h1", "h2"];
  const late = (saved: string[], shown: string[], moved: string, sorted = false) =>
    writeOrder({ l: saved }, "l", shown, { all: keys, moved, sorted }).l;

  it("keeps the order another device gave the rows this one hides", () => {
    assert.deepEqual(late(["a", "b", "h2", "h1"], ["b", "a"], "b"), ["b", "a", "h2", "h1"]);
  });
  it("keeps a row where it was moved meanwhile, and moves only its own", () => {
    assert.deepEqual(late(["h2", "a", "b", "h1"], ["b", "a", "h1", "h2"], "b"), ["h2", "b", "a", "h1"]);
  });
  it("changes nothing when it was stored already", () => {
    assert.deepEqual(late(["b", "a", "h1", "h2"], ["b", "a", "h1", "h2"], "b"), ["b", "a", "h1", "h2"]);
    assert.deepEqual(late(["b", "h1", "h2", "a"], ["b", "h1", "h2", "a"], "a"), ["b", "h1", "h2", "a"]);
  });
  it("starts from the list's sort, not from an old hand order, when it had a sort", () => {
    assert.deepEqual(late(["h2", "h1", "b", "a"], ["b", "a", "h1", "h2"], "b", true), ["b", "a", "h1", "h2"]);
  });

  // The save fails; before it is tried again an agent's tool writes the same file.
  const facts = { hostId: "h", projects: [] } as unknown as Parameters<typeof reorder>[2];
  const across = (stored: LayoutValues, drag: (doc: LayoutValues) => Partial<LayoutValues>, order: string[], inGroup?: string) => {
    const first = begin(enqueue(emptyQueue<LayoutValues>(), drag), stored, "1");
    const tool = reorder(stored, { order, group: inGroup }, facts);
    assert.ok(first && tool.ok, tool.ok ? "" : tool.error);
    return begin(retry(settle(first.next, false, "1")), tool.layout, "2")?.doc as LayoutValues;
  };
  const chat = (id: string) => ({ kind: "chat" as const, hostId: "h", agentId: id });
  const group = (id: string, items: Group["items"] = []): Group => ({ id, name: id, color: "auto", items });

  it("keeps the groups an agent put in order", () => {
    const names = ["g1", "g2", "g3", "g4"];
    const stored = layoutSettings.schema.parse({ groups: names.map((id) => group(id)), order: { groups: names } });
    const drag = ({ order }: LayoutValues) => ({ order: writeOrder(order, "groups", ["g3", "g1", "g2", "g4"], { all: names, moved: "g3" }) });
    assert.deepEqual(across(stored, drag, ["g4"]).order.groups, ["g4", "g3", "g1", "g2"]);
  });
  it("keeps the items an agent put in order inside a group", () => {
    const refs = ["1", "2", "3", "4"].map(chat);
    const stored = layoutSettings.schema.parse({ groups: [group("g", refs)], sorts: { "items:g": "manual" } });
    const shown = ["chat:h:3", "chat:h:1", "chat:h:2", "chat:h:4"];
    const drag = ({ groups }: LayoutValues) => ({ groups: reorderGroupItems(groups, "g", shown, "chat:h:3") });
    const next = across(stored, drag, ["chat:4"], "g");
    assert.deepEqual(next.groups[0]!.items, ["4", "3", "1", "2"].map(chat));
  });
  it("leaves a group alone that the dragged item was taken out of", () => {
    const left = [group("g", [chat("1"), chat("2")])];
    assert.deepEqual(reorderGroupItems(left, "g", ["chat:h:3", "chat:h:1", "chat:h:2"], "chat:h:3"), left);
  });
});

describe("byHand", () => {
  const values = { sorts: {}, sort: "created" as const, machineOrder: "name" as const };
  it("follows the Display menu's Sort for a project's rows only", () => {
    assert.equal(byHand(values, "rows:p"), false);
    assert.equal(byHand({ ...values, sort: "manual" }, "rows:p"), true);
    assert.equal(byHand(values, "projects:h"), true);
    assert.equal(byHand({ ...values, sorts: { pinned: "recent" } }, "pinned"), false);
    assert.equal(byHand(values, "machines"), false);
  });
});

describe("placeBefore", () => {
  it("inserts before a key, or last for null", () => {
    assert.deepEqual(placeBefore(["a", "b", "c"], "c", "a"), ["c", "a", "b"]);
    assert.deepEqual(placeBefore(["a", "b", "c"], "a", null), ["b", "c", "a"]);
  });
});

describe("reorderGroupItems", () => {
  const ws = (id: string) => ({ kind: "workspace" as const, hostId: "h", workspaceId: id });
  const group: Group = {
    id: "g",
    name: "G",
    color: "auto",
    items: [ws("1"), ws("2"), ws("3"), ws("4")],
  };
  it("refills the shown places and leaves hidden items where they are", () => {
    // Item 2 is hidden (say, on another machine): 1, 3 and 4 swap order around it.
    const [next] = reorderGroupItems([group], "g", [
      "workspace:h:4",
      "workspace:h:1",
      "workspace:h:3",
    ]);
    assert.deepEqual(
      next.items.map((item) => (item.kind === "workspace" ? item.workspaceId : "")),
      ["4", "2", "1", "3"],
    );
  });
});

describe("resolveSort", () => {
  it("prefers the list's own choice, then the fallback, then the global sort", () => {
    assert.equal(resolveSort(state({ sorts: { l: "manual" } }), "l", "recent"), "manual");
    assert.equal(resolveSort(state(), "l", "recent"), "recent");
    assert.equal(resolveSort(state(), "l"), "newest");
    assert.equal(resolveSort(state({ globalSort: "lastPrompt" }), "l"), "recent");
  });
});

describe("orderItems", () => {
  const items = ["a", "b", "c"].map((key) => ({ key }));
  const options = {
    keyOf: (item: { key: string }) => item.key,
    rowKeysOf: (i: { key: string }) => [i.key],
  };
  const keysOf = (list: readonly { key: string }[]) => list.map((item) => item.key);

  it("manual follows the saved order and puts new items last", () => {
    const manual = state({ sorts: { l: "manual" }, order: { l: ["c", "a"] } });
    assert.deepEqual(keysOf(orderItems(items, "l", manual, options)), ["c", "a", "b"]);
  });
  it("newest and recent use their ranks", () => {
    assert.deepEqual(keysOf(orderItems(items, "l", state(), options)), ["a", "b", "c"]);
    const recent = state({ globalSort: "lastPrompt" });
    assert.deepEqual(keysOf(orderItems(items, "l", recent, options)), ["c", "b", "a"]);
  });
  it("a list's own sort beats the global one", () => {
    const own = state({ sorts: { l: "recent" } });
    assert.deepEqual(keysOf(orderItems(items, "l", own, options)), ["c", "b", "a"]);
  });
  it("a project ranks by its best workspace; unranked items keep their place", () => {
    const projects = [
      { key: "p1", rows: ["x", "c"] },
      { key: "p2", rows: ["a"] },
      { key: "p3", rows: [] as string[] },
    ];
    const out = sortByRank(projects, "newest", ranks(["a", "b", "c"], []), (p) => p.rows);
    assert.deepEqual(
      out.map((p) => p.key),
      ["p2", "p1", "p3"],
    );
  });
});

describe("sorted drop", () => {
  const keys = ["a", "b", "c", "d"];
  const drop = (active: string, over: string) => {
    const plan = sortedDrop(keys, active, over);
    return plan ? placeBefore(keys, active, plan.before) : null;
  };
  it("takes the place of the item it is over, like dnd-kit's arrayMove", () => {
    assert.deepEqual(drop("a", "c"), ["b", "c", "a", "d"]);
    assert.deepEqual(drop("a", "d"), ["b", "c", "d", "a"]);
    assert.deepEqual(drop("d", "b"), ["a", "d", "b", "c"]);
    assert.deepEqual(drop("c", "a"), ["c", "a", "b", "d"]);
    assert.deepEqual(drop("b", "c"), ["a", "c", "b", "d"]);
  });
  it("names the item it lands before, null for last", () => {
    assert.deepEqual(sortedDrop(keys, "a", "c"), { before: "d" });
    assert.deepEqual(sortedDrop(keys, "b", "d"), { before: null });
    assert.deepEqual(sortedDrop(keys, "d", "b"), { before: "b" });
  });
  it("plans nothing over itself or an item outside the list", () => {
    assert.equal(sortedDrop(keys, "b", "b"), null);
    assert.equal(sortedDrop(keys, "b", "x"), null);
    assert.equal(sortedDrop(keys, "x", "b"), null);
  });
});

describe("stored order and sorts", () => {
  it("default to empty and drop damaged entries", () => {
    const empty = layoutSettings.schema.parse({});
    assert.deepEqual(empty.order, {});
    assert.deepEqual(empty.sorts, {});
    assert.equal(empty.pinnedGrouping, "flat");
    const damaged = layoutSettings.schema.parse({
      order: { a: ["x", "x", 3, "y"], b: "nope" },
      sorts: { a: "recent", b: "sideways" },
      pinnedGrouping: "elsewhere",
    });
    assert.deepEqual(damaged.order, { a: ["x", "y"] });
    assert.deepEqual(damaged.sorts, { a: "recent" });
    assert.equal(damaged.pinnedGrouping, "flat");
  });
});
