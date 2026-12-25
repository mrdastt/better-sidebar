import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SETTLE_MS, WaitingAgents, type Timers } from "../client/waiting";
import { chatKey } from "../client/groups";
import { RuntimeStore } from "../client/runtime-store";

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
    waiting.sync("worker", ["r1"]);
    advance(20);
    waiting.sync("worker", []);
    advance(SETTLE_MS * 2);
    assert.deepEqual(waiting.shown(), []);
    assert.deepEqual(pushes, []);
  });

  it("shows a request still open after the delay, and clears it when answered", () => {
    const { waiting, advance, pushes } = setup();
    waiting.sync("chat", ["r1"]);
    advance(SETTLE_MS - 1);
    waiting.sync("chat", ["r1"]); // the chat changed in some other way
    assert.deepEqual(waiting.shown(), []);
    advance(1);
    assert.deepEqual(pushes, [["chat"]]);
    waiting.sync("chat", []);
    assert.deepEqual(pushes, [["chat"], []]);
  });

  it("keeps showing a chat while one of its two requests is open", () => {
    const { waiting, advance, pushes } = setup();
    waiting.sync("chat", ["r1", "r2"]);
    advance(SETTLE_MS);
    waiting.sync("chat", ["r2"]);
    assert.deepEqual(waiting.shown(), ["chat"]);
    assert.deepEqual(pushes, [["chat"]]);
    waiting.sync("chat", []);
    assert.deepEqual(pushes, [["chat"], []]);
  });
});

describe("chats waiting for an answer, on every machine", () => {
  const agent = (id: string, asks: string[]) => ({ id, pendingPermissions: asks.map((ask) => ({ id: ask })) }) as never;
  const store = () => {
    const { timers, advance } = clock();
    return { store: new RuntimeStore(timers), advance };
  };

  it("tells two machines' chats with the same id apart", () => {
    const { store: chats, advance } = store();
    chats.setAgents("one", [agent("a", ["r"])]);
    chats.setAgents("two", [agent("a", [])]);
    advance(SETTLE_MS);
    assert.deepEqual([...chats.getWaiting()], [chatKey("one", "a")]);
  });
  it("forgets a chat its machine no longer lists, and only that machine's", () => {
    const { store: chats, advance } = store();
    chats.setAgents("one", [agent("a", ["r"]), agent("b", ["r"])]);
    chats.setAgents("two", [agent("c", ["r"])]);
    advance(SETTLE_MS);
    chats.keepAgents("one", new Set(["b"]));
    assert.deepEqual([...chats.getWaiting()], [chatKey("one", "b"), chatKey("two", "c")]);
    chats.removeAgent("one", "b");
    assert.deepEqual([...chats.getWaiting()], [chatKey("two", "c")]);
  });
});
