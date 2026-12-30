import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import { createLabelEngine } from "../server/labels";

/** A one-workspace daemon that records the calls the engine makes. */
function fakeDaemon(labels: string[], ours: string[]) {
  const calls: string[] = [];
  const reads = { count: 0 };
  const state = { labels, metadata: { "better-sidebar.auto": ours } as Record<string, unknown> };
  const paseo = {
    workspaces: {
      list: async () => (reads.count++, {
        entries: [
          {
            id: "w1",
            name: "w",
            title: "Fix it",
            projectDisplayName: "P",
            labels: state.labels,
            metadata: state.metadata,
          },
        ],
        pageInfo: { hasMore: false, nextCursor: null },
      }),
      ref: () => ({
        setMetadata: async (patch: Record<string, unknown>) => {
          calls.push(`meta ${JSON.stringify(patch["better-sidebar.auto"])}`);
          Object.assign(state.metadata, patch);
        },
        setLabel: async (name: string, { assigned }: { assigned: boolean }) => {
          calls.push(`${assigned ? "add" : "remove"} ${name}`);
          state.labels = assigned
            ? [...state.labels, name]
            : state.labels.filter((l) => l !== name);
        },
      }),
    },
    agents: {
      list: async () => ({
        entries: [
          {
            agent: {
              workspaceId: "w1",
              status: "running",
              pendingPermissions: [],
              labels: {},
              provider: "claude",
              model: "opus",
              archivedAt: null,
            },
          },
        ],
        pageInfo: { hasMore: false, nextCursor: null },
      }),
    },
  };
  return { paseo: paseo as never, calls, state, reads };
}

const settings = async () => ({
  rules: [{ id: "r", match: "title" as const, contains: "fix", label: "Bugs", enabled: true }],
  flags: { status: true, reply: false, you: false, model: false },
});
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

describe("label engine", () => {
  it("sets labels, records them, and clean removes only those", async () => {
    const { paseo, calls, state } = fakeDaemon(["mine"], []);
    const engine = createLabelEngine({ settings });
    engine.request(paseo, false);
    engine.request(paseo, true); // a clean replaces the pending sync
    await settle();
    assert.deepEqual(calls, []); // nothing of ours yet, so nothing to remove

    const second = fakeDaemon(["mine", "Old"], ["Old"]);
    engine.request(second.paseo, true);
    await settle();
    assert.deepEqual(second.state.labels, ["mine"]);
    assert.deepEqual(second.state.metadata["better-sidebar.auto"], []);
    assert.equal(state.labels.includes("mine"), true);
    engine.stop();
  });

  it("adds rule and status labels once, records them, and leaves hand-set ones", async () => {
    const { paseo, calls, state } = fakeDaemon(["mine"], []);
    const engine = createLabelEngine({ settings, delayMs: 5 });
    engine.touch(paseo);
    engine.touch(paseo); // a burst is one pass
    await settle();
    assert.deepEqual(state.labels, ["mine", "Bugs", "Running"]);
    assert.deepEqual(state.metadata["better-sidebar.auto"], ["Bugs", "Running"]);
    assert.equal(calls.filter((call) => call.startsWith("add")).length, 2);
    engine.stop();
  });

  const NOTHING = { rules: [], flags: { status: false, reply: false, you: false, model: false } };

  it("reads the workspaces once, not after every event, while nothing is on", async () => {
    const { paseo, reads } = fakeDaemon(["mine"], []);
    const engine = createLabelEngine({ settings: async () => NOTHING, delayMs: 0 });
    for (let event = 0; event < 20; event++) {
      engine.touch(paseo);
      await new Promise((resolve) => setTimeout(resolve, 2));
    }
    await settle();
    assert.equal(reads.count, 1);
    engine.stop();
  });

  it("removes its labels when the last rule goes off, also before the first pass after a start", async () => {
    for (const early of [true, false]) {
      const { paseo, state } = fakeDaemon(["mine", ...(early ? ["Bugs"] : [])], early ? ["Bugs"] : []);
      let now = early ? NOTHING : await settings();
      const engine = createLabelEngine({ settings: async () => now, delayMs: 0 });
      engine.touch(paseo);
      await settle();
      if (!early) {
        assert.ok(state.labels.includes("Bugs"));
        now = NOTHING;
        engine.touch(paseo);
        await settle();
      }
      assert.deepEqual(state.labels, ["mine"]);
      engine.stop();
    }
  });
});

describe("label engine's connection", () => {
  const ENDED = "Caller-scoped context.paseo cannot be used after its handler returned; use the current handler's context.paseo or server.paseo.";
  /** An RPC's connection; after `end()` it fails as Paseo 0.23's does once its handler returned. */
  function scoped(paseo: object) {
    let ended = false;
    const guard = <T extends object>(target: T): T => new Proxy(target, {
      get(from, key) {
        const value = Reflect.get(from, key);
        if (typeof value === "function") return (...args: unknown[]) => { if (ended) throw new Error(ENDED); return value.apply(from, args); };
        return value && typeof value === "object" ? guard(value) : value;
      },
    });
    return { paseo: guard(paseo), end: () => { ended = true; } };
  }
  /** The plugin on a host, with one rule on. */
  async function start(own?: object) {
    const { default: contribute } = await import("../index.server");
    const { DEFAULT_LAYOUT } = await import("../shared/preferences");
    const { rules, flags } = await settings();
    const rpcs = new Map<string, (input: object, context: object) => unknown>(), hooks = new Map<string, (input: object, context: object) => unknown>();
    const stop = contribute({
      ...(own ? { paseo: own } : {}),
      registerSettings: () => ({ read: async () => ({ status: "ready", revision: "1", values: { ...DEFAULT_LAYOUT, labelRules: rules, autoLabels: flags } }), subscribe: () => () => undefined }),
      handle: (contract: { name: string }, handler: never) => { rpcs.set(contract.name, handler); },
      addHook: (name: string, handler: never) => { hooks.set(name, handler); return () => undefined; },
    } as never) as () => void;
    return { sync: rpcs.get("labels.sync")!, asked: hooks.get("agent.permission.before")!, stop };
  }
  const later = () => new Promise((resolve) => setTimeout(resolve, 2200));

  it("is the plugin's own: a pass still runs after the call that asked for it ended", async () => {
    const own = fakeDaemon(["mine"], []), rpc = scoped(own.paseo), plugin = await start(own.paseo);
    await plugin.sync({ clean: false }, { paseo: rpc.paseo });
    rpc.end();
    await later();
    assert.deepEqual(own.state.labels, ["mine", "Bugs", "Running"]);
    plugin.stop();
  });

  it("runs no pass at the start, when no chat is open yet: it would take their labels off", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const daemon = fakeDaemon(["mine", "Running"], ["Running"]), plugin = await start(daemon.paseo);
      mock.timers.tick(60_000);
      for (let i = 0; i < 50; i++) await new Promise((resolve) => setImmediate(resolve));
      assert.equal(daemon.reads.count, 0);
      plugin.stop();
    } finally {
      mock.timers.reset();
    }
  });

  it("is the call's on a host that gives the plugin none", async () => {
    const daemon = fakeDaemon(["mine"], []), plugin = await start();
    await plugin.sync({ clean: false }, { paseo: scoped(daemon.paseo).paseo });
    await later();
    assert.deepEqual(daemon.state.labels, ["mine", "Bugs", "Running"]);
    plugin.stop();
  });

  it("decides nothing about an approval, and doesn't hold it up", async () => {
    const plugin = await start(), started = Date.now();
    assert.equal(await plugin.asked({}, { paseo: fakeDaemon([], []).paseo }), undefined);
    assert.ok(Date.now() - started < 500);
    plugin.stop();
  });
});
