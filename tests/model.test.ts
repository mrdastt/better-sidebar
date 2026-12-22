import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  filterCount,
  formatAge,
  formatCost,
  formatTime,
  INDICATOR_WORD,
  isOlder,
  knownIndicator,
  placeMenu,
  quickCount,
  quickMatches,
  usageOf,
} from "../client/model";

// Local-time dates, so the tests hold in any time zone.
const at = (day: number, hour: number, minute: number) =>
  new Date(2026, 10, day, hour, minute).toISOString();
const now = (day: number, hour: number, minute: number) =>
  new Date(2026, 10, day, hour, minute).getTime();

describe("formatTime", () => {
  it("shows a clock time for earlier today", () => {
    assert.equal(formatTime(at(24, 9, 5), now(24, 15, 0), "absolute"), "09:05");
  });

  it("shows a date for yesterday, even under 24 hours ago", () => {
    assert.equal(formatTime(at(23, 23, 50), now(24, 0, 10), "absolute"), "Nov 23");
  });

  it("shows nothing without a time", () => {
    assert.equal(formatTime(null, now(24, 0, 0), "absolute"), null);
  });

  it("matches the existing relative format", () => {
    const when = at(24, 9, 5);
    const current = now(24, 12, 0);
    assert.equal(formatTime(when, current, "relative"), formatAge(when, current));
  });
});

describe("filterCount", () => {
  it("counts each picked machine, project and label and each quick filter", () => {
    const none = { hostFilter: [], projectFilter: [], labelFilter: [], quickFilter: [] };
    assert.equal(filterCount(none), 0);
    assert.equal(
      filterCount({
        hostFilter: ["a"],
        projectFilter: [],
        labelFilter: ["x", ""],
        quickFilter: ["running"],
      }),
      4,
    );
  });
});

describe("placeMenu", () => {
  const view = { width: 1000, height: 800 };
  const size = { width: 248, height: 300 };
  it("opens at the pointer, and flips left and up near the window's edges", () => {
    const at = placeMenu({ x: 100, y: 100, width: 0, height: 0 }, size, view);
    assert.equal(at.left, 100);
    assert.equal(at.top, 100);
    const corner = placeMenu({ x: 900, y: 700, width: 0, height: 0 }, size, view);
    assert.equal(corner.left, 900 - 248);
    assert.equal(corner.top, 700 - 300);
    assert.deepEqual([corner.originX, corner.originY], [248, 300]);
  });

  it("opens under a trigger, its end edge on the trigger's, and stays in the window", () => {
    const at = placeMenu({ x: 200, y: 50, width: 24, height: 24 }, size, view);
    assert.equal(at.left, 8);
    assert.equal(at.top, 50 + 24 + 4);
    const tall = placeMenu({ x: 0, y: 10, width: 0, height: 0 }, { width: 248, height: 2000 }, view);
    assert.equal(tall.top, 10);
    assert.equal(tall.maxHeight, 800 - 8 - 10);
  });

  it("shifts over the anchor to show whole when neither side has room", () => {
    const short = { width: 1000, height: 600 };
    const at = placeMenu({ x: 100, y: 330, width: 0, height: 0 }, { width: 248, height: 410 }, short);
    assert.equal(at.top, 600 - 8 - 410);
    assert.equal(at.up, false);
    assert.ok(at.maxHeight >= 410);
  });
});

describe("isOlder", () => {
  const now = Date.parse("2026-12-01T12:00:00Z");
  const at = (days: number) => new Date(now - days * 86_400_000).toISOString();
  const ws = (indicator: "done" | "running", statusEnteredAt: string | null) => ({
    indicator,
    statusEnteredAt,
    lastPromptAt: null,
    createdAt: at(100),
  });

  it("folds idle workspaces past the cut-off only", () => {
    assert.equal(isOlder(ws("done", at(15)), now, 14), true);
    assert.equal(isOlder(ws("done", at(13)), now, 14), false);
    assert.equal(isOlder(ws("running", at(40)), now, 14), false);
  });

  it("never folds a workspace raised to needing you or running", () => {
    assert.equal(isOlder(ws("done", at(40)), now, 14, "needs-you"), false);
    assert.equal(isOlder(ws("done", at(40)), now, 14, "working"), false);
    assert.equal(isOlder(ws("done", at(40)), now, 14, null), true);
  });

  it("falls back to the creation time, and keeps rows with no time", () => {
    assert.equal(isOlder(ws("done", null), now, 14), true);
    assert.equal(
      isOlder({ indicator: "done", statusEnteredAt: null, lastPromptAt: null, createdAt: null }, now, 14),
      false,
    );
  });
});

describe("chat usage", () => {
  it("keeps the cost a mid-turn update leaves out", () => {
    const first = usageOf({ lastUsage: { contextWindowUsedTokens: 1000, contextWindowMaxTokens: 10000, totalCostUsd: 6.08 } }, null);
    const next = usageOf({ lastUsage: { contextWindowUsedTokens: 2000, contextWindowMaxTokens: 10000 } }, first);
    assert.deepEqual(next, { contextUsed: 2000, contextMax: 10000, costUsd: 6.08, error: null });
  });

  it("is null for a chat with nothing to show", () => {
    assert.equal(usageOf({}, null), null);
  });

  it("formats cost short", () => {
    assert.deepEqual([0.004, 6.077, 42.53, 229.33].map(formatCost), ["<$0.01", "$6.08", "$42.5", "$229"]);
  });
});

describe("statuses", () => {
  it("names waiting and reads a status from a newer Paseo as running", () => {
    assert.equal(INDICATOR_WORD[knownIndicator("waiting")], "Waiting");
    assert.equal(INDICATOR_WORD[knownIndicator("paused_by_future")], "Running");
  });

  it("keeps waiting workspaces under the Running filter and chip", () => {
    assert.equal(quickMatches("running", "waiting"), true);
    assert.equal(quickMatches("needs", "waiting"), false);
    const counts = new Map([["running", 2], ["waiting", 1], ["failed", 4]]);
    assert.equal(quickCount("running", counts), 3);
  });
});
