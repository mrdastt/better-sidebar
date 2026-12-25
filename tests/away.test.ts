import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AWAY_STEPS, AWAY_STEP_MS } from "../client/away";
import { shownStatus } from "../client/model";
import { STATUS_KEYS } from "../shared/plugin-keys";
import { RuntimeStore, sameMachines, watchAgents, watchWorkspaces } from "../client/runtime-store";

// A phone loses every connection when it sleeps: on each return, every machine goes away and comes
// back, and nothing that is drawn may change for it.

const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

/** A host whose list comes in pages of one; `entries` is what it has now. */
function host(entries: () => object[]) {
  const list = async ({ page }: { page: { cursor?: string } }) => {
    const all = entries();
    const at = Number(page.cursor ?? 0);
    const hasMore = at + 1 < all.length;
    return {
      entries: all.slice(at, at + 1),
      pageInfo: { hasMore, nextCursor: hasMore ? String(at + 1) : null },
      subscription: { release: async () => undefined, subscribe: () => () => undefined },
    };
  };
  return { workspaces: { list }, agents: { list } } as never;
}

describe("a machine that goes away and comes back", () => {
  it("keeps its workspaces and chats meanwhile, and forgets only what its next complete list no longer has", async () => {
    const store = new RuntimeStore();
    const workspace = (id: string) => ({ id, githubRuntime: null, scripts: [{ type: "service", scriptName: id, lifecycle: "running", health: "healthy" }] });
    const chat = (id: string, tokens: number) => ({ agent: { id, pendingPermissions: [], lastUsage: { contextWindowUsedTokens: tokens, contextWindowMaxTokens: 100 } } });
    let workspaces = [workspace("w1"), workspace("w2")];
    let chats = [chat("a1", 10), chat("a2", 20)];
    const watch = () => {
      const stops = [watchWorkspaces(store, host(() => workspaces), "h"), watchAgents(store, host(() => chats), "h")];
      return () => stops.forEach((stop) => stop());
    };
    const stop = watch();
    await settled();
    const before = [store.workspace("h", "w1"), store.workspace("h", "w2"), store.chatUsage("h", "a1"), store.chatUsage("h", "a2")];
    assert.equal(store.chatUsage("h", "a2")?.contextUsed, 20);

    let redraws = 0;
    store.subscribe(() => redraws++);
    stop();
    const stopAgain = watch();
    await settled();
    assert.equal(redraws, 0);
    assert.deepEqual([store.workspace("h", "w1"), store.workspace("h", "w2"), store.chatUsage("h", "a1"), store.chatUsage("h", "a2")], before);

    stopAgain();
    workspaces = [workspace("w2")];
    chats = [chat("a2", 20)];
    watch();
    await settled();
    assert.equal(store.chatUsage("h", "a1"), null);
    assert.equal(store.chatUsage("h", "a2")?.contextUsed, 20);
    assert.notDeepEqual(store.workspace("h", "w1"), before[0]);
    assert.deepEqual(store.workspace("h", "w2"), before[1]);
  });

  it("leaves the machine list as it was while the names are the same", () => {
    const machines = [{ serverId: "a", label: "Workstation" }, { serverId: "b", label: "Laptop" }];
    assert.equal(sameMachines(machines, machines.map((machine) => ({ ...machine, status: "connecting" }))), machines);
    const renamed = [machines[0]!, { serverId: "b", label: "Travel laptop" }];
    assert.equal(sameMachines(machines, renamed), renamed);
    assert.deepEqual(sameMachines(machines, [machines[0]!]), [machines[0]]);
  });
});

/** Timers that run by hand: `pass(ms)` runs what is due, at most one step of a chain per call, as after a sleep. */
function handTimers() {
  let due: { run: () => void; ms: number }[] = [];
  return {
    set: (run: () => void, ms: number) => {
      const entry = { run, ms };
      due.push(entry);
      return entry;
    },
    clear: (handle: unknown) => void (due = due.filter((entry) => entry !== handle)),
    pass: (ms: number) => {
      const now = due;
      due = [];
      for (const entry of now)
        if (entry.ms <= ms) entry.run();
        else due.push({ ...entry, ms: entry.ms - ms });
    },
  };
}

describe("a machine that is away", () => {
  const start = () => {
    const timers = handTimers();
    const store = new RuntimeStore(timers);
    let redraws = 0;
    store.subscribe(() => redraws++);
    return { timers, store, redraws: () => redraws };
  };

  it("shows only after ten seconds offline without a break, and is back at once", () => {
    const { timers, store, redraws } = start();
    store.setOffline(["h"]);
    for (let step = 1; step < AWAY_STEPS; step++) timers.pass(AWAY_STEP_MS);
    assert.deepEqual([store.isAway("h"), store.isOffline("h")], [false, true]);
    store.setOffline([]);
    assert.equal(store.isOffline("h"), false);
    store.setOffline(["h"]);
    for (let step = 1; step < AWAY_STEPS; step++) timers.pass(AWAY_STEP_MS);
    assert.equal(redraws(), 0);
    timers.pass(AWAY_STEP_MS);
    assert.deepEqual([store.isAway("h"), store.isAway("other"), redraws()], [true, false, 1]);
    store.setOffline([]);
    assert.deepEqual([store.isAway("h"), redraws()], [false, 2]);
  });

  it("does not count a phone's sleep as time away", () => {
    const { timers, store } = start();
    store.setOffline(["h"]);
    timers.pass(60 * 60_000);
    assert.equal(store.isAway("h"), false);
  });

  it("has no working line on its rows, but keeps what is done", () => {
    const line = (state: string) => ({ [STATUS_KEYS[0]!]: { text: "Building", state } });
    assert.equal(shownStatus(line("working"), true), null);
    assert.equal(shownStatus(line("working"), false)?.text, "Building");
    assert.equal(shownStatus(line("done"), true)?.text, "Building");
  });
});
