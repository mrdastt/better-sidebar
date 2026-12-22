import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { layoutSettings, type Group } from "../shared/preferences";
import {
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
  it("replaces the list with what is shown, pruning gone keys, and leaves other lists", () => {
    const next = writeOrder({ rows: ["gone", "a"], other: ["z"] }, "rows", ["b", "a"]);
    assert.deepEqual(next, { rows: ["b", "a"], other: ["z"] });
  });
});

describe("writeOrder, partial list", () => {
  it("refills the places the shown items held and keeps the hidden ones in place", () => {
    const next = writeOrder({ l: ["a", "x", "b", "c"] }, "l", ["c", "a", "b"], true);
    assert.deepEqual(next.l, ["c", "x", "a", "b"]);
  });
  it("adds shown items that were never saved", () => {
    assert.deepEqual(writeOrder({}, "l", ["b", "a"], true).l, ["b", "a"]);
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
