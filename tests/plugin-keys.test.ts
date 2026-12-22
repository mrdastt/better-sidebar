import assert from "node:assert/strict";
import { it } from "node:test";
import { hasSkipMark } from "../client/auto-pin";

it("leaves chats with the skip label out of automatic pins", () => {
  assert.equal(hasSkipMark(["better-sidebar.skip-pin"]), true);
  assert.equal(hasSkipMark({ "better-sidebar.skip-pin": "true" }), true);
});
