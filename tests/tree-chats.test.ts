import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WorkspaceIndicator } from "../client/model";
import { chatChildren } from "../client/model";

const chat = (id: string, indicator: WorkspaceIndicator) => ({ id, indicator });
const ids = (list: { id: string }[]) => list.map((item) => item.id);

describe("chats under a workspace", () => {
  const chats = [chat("a", "done"), chat("b", "running"), chat("c", "needs_input"), chat("d", "attention")];

  it("lists none for a workspace with one chat", () => {
    assert.deepEqual(chatChildren([chat("a", "running")], "all", false), { shown: [], hidden: 0 });
  });

  it("lists the running and waiting chats in Active only, the rest behind +N more", () => {
    const children = chatChildren(chats, "active", false);
    assert.deepEqual(ids(children.shown), ["b", "c"]);
    assert.equal(children.hidden, 2);
  });

  it("lists every chat in All, or once +N more is open", () => {
    assert.deepEqual(ids(chatChildren(chats, "all", false).shown), ["a", "b", "c", "d"]);
    assert.deepEqual(chatChildren(chats, "active", true).hidden, 0);
  });
});
