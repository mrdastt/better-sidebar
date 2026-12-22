import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clientFor,
  HOST_OFFLINE,
  isReadChat,
  markWorkspaceRead,
  NOT_AVAILABLE,
  readState,
  workspaceReadItem,
  type HostRuntimeStore,
} from "../client/host-runtime";

/** The app's store as it is with two hosts: clients keyed by server id. */
function twoHosts(calls: string[]): HostRuntimeStore {
  const client = (host: string) => ({
    clearWorkspaceAttention: async (id: string) => void calls.push(`${host} read ${id}`),
    markWorkspaceUnread: async (id: string) => void calls.push(`${host} unread ${id}`),
  });
  const clients: Record<string, ReturnType<typeof client>> = { srv_one: client("one"), srv_two: client("two") };
  return { getClient: (serverId) => clients[serverId] ?? null };
}

describe("mark as read and unread", () => {
  it("follows stock: attention and failed read as unread, done as read, the rest neither", () => {
    assert.equal(readState("attention"), "unread");
    assert.equal(readState("failed"), "unread");
    assert.equal(readState("done"), "read");
    assert.equal(readState("running"), null);
    assert.equal(readState("needs_input"), null);
  });

  it("reaches each workspace's own host, one request per workspace", async () => {
    const calls: string[] = [];
    const store = twoHosts(calls);
    await workspaceReadItem({ hostId: "srv_two", id: "w2", status: "attention" }, true, store).run!();
    await workspaceReadItem({ hostId: "srv_one", id: "w1", status: "done" }, true, store).run!();
    assert.deepEqual(calls, ["two read w2", "one unread w1"]);
  });

  it("keeps the item with a reason when it cannot be used", () => {
    const store = twoHosts([]);
    const reason = (status: string, hostId = "srv_one", hasReadChat = true) =>
      workspaceReadItem({ hostId, id: "w", status }, hasReadChat, store).reason;
    assert.equal(reason("running"), "Running");
    assert.equal(reason("needs_input"), "Waiting for you");
    assert.equal(reason("done", "srv_one", false), "No finished chat yet");
    assert.equal(reason("attention", "srv_gone"), HOST_OFFLINE);
    assert.equal(workspaceReadItem({ hostId: "srv_one", id: "w", status: "done" }, true, {}).reason, NOT_AVAILABLE);
  });

  it("does not need the app's store to exist", () => {
    assert.equal(clientFor("srv_one", undefined), "route");
    assert.equal(markWorkspaceRead("srv_one", ["w1"]), null);
  });

  it("marks unread only through a finished root chat, as the daemon does", () => {
    const chat = { parentAgentId: null, background: false, status: "idle", requiresAttention: false };
    assert.equal(isReadChat(chat), true);
    assert.equal(isReadChat({ ...chat, status: "running" }), false);
    assert.equal(isReadChat({ ...chat, requiresAttention: true }), false);
    assert.equal(isReadChat({ ...chat, parentAgentId: "a1" }), false);
    assert.equal(isReadChat({ ...chat, background: true }), false);
  });
});
