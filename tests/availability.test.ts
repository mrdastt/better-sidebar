import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { availability, REASON } from "../client/availability";
import { DEFAULT_PREFERENCES } from "../shared/preferences";

const allOn = {
  ...DEFAULT_PREFERENCES,
  features: { ...DEFAULT_PREFERENCES.features, groups: true, labels: true, tree: true, headings: true },
};
const two = { multiHost: true, touch: false };

describe("availability", () => {
  it("leaves everything on in Machine view with two machines", () => {
    assert.deepEqual(availability({ ...allOn, view: "machine" }, two), {});
  });

  it("dims the tree-only and heading settings in Flat view", () => {
    const out = availability({ ...allOn, view: "flat" }, two);
    assert.equal(out.singleRows, REASON.treeViews);
    assert.equal(out.groupedItems, REASON.treeViews);
    assert.equal(out.olderFold, REASON.treeViews);
    assert.equal(out.stickyHeaders, REASON.notFlat);
    assert.equal(out.headings, REASON.headingViews);
    assert.equal(out.nesting, REASON.machineView);
    // Works in every view.
    assert.equal(out.chatRows, undefined);
    assert.equal(out.tagPlace, undefined);
    // Pinned by machine still uses the headings, so they stay available.
    assert.equal(availability({ ...allOn, view: "flat", pinnedGrouping: "machine" }, two).headings, undefined);
  });

  it("names the feature to turn on first", () => {
    const off = { ...allOn, view: "machine" as const, features: { ...allOn.features, tree: false, labels: false, groups: false } };
    const out = availability(off, two);
    assert.equal(out.chatRows, REASON.tree);
    assert.equal(out.treeChats, REASON.tree);
    assert.equal(out.tagStyle, REASON.labels);
    assert.equal(out.groupCard, REASON.groups);
  });

  it("needs two machines for headings set to auto", () => {
    const out = availability({ ...allOn, view: "machine", headings: "auto" }, { multiHost: false, touch: false });
    assert.equal(out.headings, REASON.machines);
    assert.equal(out.machineOrder, REASON.machines);
    assert.equal(availability({ ...allOn, view: "machine", headings: "on" }, { multiHost: false, touch: false }).headings, undefined);
  });
});
