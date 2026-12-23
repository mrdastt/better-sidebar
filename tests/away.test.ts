import assert from "node:assert/strict";
import { describe, it } from "node:test";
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
    const chat = (id: string, tokens: number) => ({ agent: { id, lastUsage: { contextWindowUsedTokens: tokens, contextWindowMaxTokens: 100 } } });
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
