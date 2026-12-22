import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DISPLAY_NAME } from "../shared/name";
import { registerShortcuts } from "../client/shortcuts";

function fakeClient(opts: { actions?: boolean; sidebarView?: boolean } = {}) {
  const actions: { id: string; title: string; run?: () => unknown }[] = [];
  const keys: { action: string; combo: string }[] = [];
  const rows: { id: string; action?: string; onSelect?: () => unknown }[] = [];
  const removed: string[] = [];
  const toggled: string[] = [];
  const view = { toggle: async (id: string) => { toggled.push(id); } };
  const client = {
    addCommandCenterItem: (row: (typeof rows)[number]) => { rows.push(row); return () => removed.push(`row:${row.id}`); },
    ...(opts.actions !== false && {
      addAction: (a: (typeof actions)[number]) => { actions.push(a); return () => removed.push(`action:${a.id}`); },
      addKeybinding: (k: (typeof keys)[number]) => { keys.push(k); return () => removed.push(`key:${k.action}`); },
    }),
    ...(opts.sidebarView && { sidebarView: view }),
  };
  return { client: client as never, actions, keys, rows, removed, toggled };
}

describe("sidebar shortcuts", () => {
  it("adds each command as an action with a Command Center row, and a key for Switch to space", () => {
    const { client, actions, keys, rows } = fakeClient();
    const sent: string[] = [];
    const send = (c: string) => { sent.push(c); };
    registerShortcuts(client, { send, viewId: "hosts" });
    assert.deepEqual(actions.map((a) => a.title), ["Switch to space", "New space", "Manage spaces"]);
    assert.deepEqual(rows.map((r) => r.action), ["space-switch", "space-new", "space-manage"]);
    assert.deepEqual(keys, [{ action: "space-switch", combo: "Mod+Alt+S" }]);
    actions[2]!.run!();
    assert.deepEqual(sent, ["manage"]);
  });

  it("falls back to plain Command Center rows on an app without actions", () => {
    const { client, rows } = fakeClient({ actions: false, sidebarView: true });
    const sent: string[] = [];
    const send = (c: string) => { sent.push(c); };
    registerShortcuts(client, { send, viewId: "hosts" });
    assert.deepEqual(rows.map((r) => r.id), ["space-switch", "space-new", "space-manage"]);
    rows[1]!.onSelect!();
    assert.deepEqual(sent, ["new"]);
  });

  it("offers the sidebar switch only when the app can switch sidebars", () => {
    const old = fakeClient();
    registerShortcuts(old.client, { send: () => {}, viewId: "hosts" });
    assert.equal(old.actions.some((a) => a.id === "sidebar-switch"), false);

    const now = fakeClient({ sidebarView: true });
    registerShortcuts(now.client, { send: () => {}, viewId: "hosts" });
    const action = now.actions.find((a) => a.id === "sidebar-switch")!;
    assert.equal(action.title, `Switch between ${DISPLAY_NAME} and Paseo's sidebar`);
    void action.run!();
    assert.deepEqual(now.toggled, ["hosts"]);
  });

  it("removes everything it added", () => {
    const { client, removed } = fakeClient({ sidebarView: true });
    registerShortcuts(client, { send: () => {}, viewId: "hosts" })();
    assert.equal(removed.length, 3 * 2 + 1 + 3);
  });
});
