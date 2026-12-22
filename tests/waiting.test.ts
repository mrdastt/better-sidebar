import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SETTLE_MS, WaitingAgents, type Timers } from "../server/waiting";

/** A manual clock standing in for setTimeout. */
function clock() {
  let now = 0;
  let next = 0;
  const due = new Map<number, { at: number; run: () => void }>();
  const timers: Timers = {
    set: (run, ms) => {
      due.set(++next, { at: now + ms, run });
      return next;
    },
    clear: (handle) => void due.delete(handle as number),
  };
  const advance = (ms: number) => {
    now += ms;
    for (const [id, timer] of [...due].sort((a, b) => a[1].at - b[1].at)) {
      if (timer.at > now) continue;
      due.delete(id);
      timer.run();
    }
  };
  return { timers, advance };
}

function setup() {
  const { timers, advance } = clock();
  const pushes: string[][] = [];
  const waiting = new WaitingAgents(() => pushes.push(waiting.shown()), timers);
  return { waiting, advance, pushes };
}

describe("WaitingAgents", () => {
  it("never shows a request answered within the settle delay", () => {
    const { waiting, advance, pushes } = setup();
    waiting.request("worker", "r1");
    advance(20);
    waiting.settle("worker", "r1");
    advance(SETTLE_MS * 2);
    assert.deepEqual(waiting.shown(), []);
    assert.deepEqual(pushes, []);
  });

  it("shows a request still open after the delay, and clears it when answered", () => {
    const { waiting, advance, pushes } = setup();
    waiting.request("chat", "r1");
    advance(SETTLE_MS - 1);
    assert.deepEqual(waiting.shown(), []);
    advance(1);
    assert.deepEqual(pushes, [["chat"]]);
    waiting.settle("chat", "r1");
    assert.deepEqual(pushes, [["chat"], []]);
  });

  it("keeps showing an agent while one of its two requests is open", () => {
    const { waiting, advance, pushes } = setup();
    waiting.request("chat", "r1");
    waiting.request("chat", "r2");
    advance(SETTLE_MS);
    waiting.settle("chat", "r1");
    assert.deepEqual(waiting.shown(), ["chat"]);
    assert.deepEqual(pushes, [["chat"]]);
    waiting.settle("chat", null);
    assert.deepEqual(pushes, [["chat"], []]);
  });

  it("drops an unshown request when the turn ends", () => {
    const { waiting, advance, pushes } = setup();
    waiting.request("chat", "r1");
    waiting.settle("chat", null);
    advance(SETTLE_MS);
    assert.deepEqual(pushes, []);
  });
});
