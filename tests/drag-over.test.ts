import assert from "node:assert/strict";
import test from "node:test";
import { landingOffset, nearestItem, slideOffsets, type Rect } from "../client/drag-over";

// Three projects, 10 apart: a small one, a tall one with its rows open, a small one.
const rects = new Map<string, Rect>([
  ["a", { y: 100, height: 40 }],
  ["b", { y: 150, height: 120 }],
  ["c", { y: 280, height: 40 }],
]);

test("a held row goes where its middle is nearest, and stays home until then", () => {
  assert.equal(nearestItem(rects, "a", 0), "a");
  assert.equal(nearestItem(rects, "a", 40), "a");
  assert.equal(nearestItem(rects, "a", 60), "b");
  assert.equal(nearestItem(rects, "a", 500), "c");
  assert.equal(nearestItem(rects, "c", -500), "a");
});

test("the rows it passes slide by the room it leaves, the others stay", () => {
  assert.deepEqual([...slideOffsets(rects, "a", "b")], [["b", -50]]);
  assert.deepEqual([...slideOffsets(rects, "a", "c")], [["b", -50], ["c", -50]]);
  assert.deepEqual([...slideOffsets(rects, "c", "a")], [["a", 50], ["b", 50]]);
  assert.deepEqual([...slideOffsets(rects, "b", "b")], []);
});

test("it lands against the row it took the place of", () => {
  // Down: b and c moved up by 50, so a ends with its bottom where c's was.
  assert.equal(landingOffset(rects, "a", "c"), 180);
  assert.equal(landingOffset(rects, "c", "a"), -180);
  assert.equal(landingOffset(rects, "b", "a"), -50);
});
