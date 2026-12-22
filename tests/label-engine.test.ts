import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createLabelEngine } from "../server/labels";

/** A one-workspace daemon that records the calls the engine makes. */
function fakeDaemon(labels: string[], ours: string[]) {
  const calls: string[] = [];
  const state = { labels, metadata: { "better-sidebar.auto": ours } as Record<string, unknown> };
  const paseo = {
    workspaces: {
      list: async () => ({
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
  return { paseo: paseo as never, calls, state };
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
});
