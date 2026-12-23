import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AUTO_PIN_WINDOW_MS, autoPinPicks, chatStartedByProgram, workspaceMarkedSkip, type PinCandidate, type PinChat } from "../client/auto-pin";
import { layoutSettings } from "../shared/preferences";

const since = "2026-12-18T10:00:00.000Z";
const at = (minutes: number) => new Date(Date.parse(since) + minutes * 60_000).toISOString();
const now = Date.parse(at(5));
const workspace = (key: string, minutes: number, over: Partial<PinCandidate> = {}): PinCandidate => ({
  key,
  createdAt: at(minutes),
  pinned: false,
  background: false,
  skip: false,
  child: false,
  ...over,
});
const chat = (workspaceKey: string, over: Partial<PinChat> = {}): PinChat => ({
  workspaceKey,
  background: false,
  skip: false,
  child: false,
  ...over,
});

describe("pin new chats automatically", () => {
  it("is off by default", () => {
    assert.equal(layoutSettings.schema.parse({}).autoPinSince, null);
    assert.deepEqual(autoPinPicks([workspace("a", 4)], [chat("a")], null, now, new Set()), []);
  });

  it("pins a workspace created after the switch, once its first chat shows", () => {
    const seen = new Set<string>();
    assert.deepEqual(autoPinPicks([workspace("a", 4)], [], since, now, seen), []);
    assert.deepEqual(autoPinPicks([workspace("a", 4)], [chat("a")], since, now, seen), ["a"]);
  });

  it("leaves chats from before the switch, and ones too old to be new", () => {
    const old = workspace("old", -1);
    const stale = workspace("stale", 1);
    const late = Date.parse(at(1)) + AUTO_PIN_WINDOW_MS + 1;
    assert.deepEqual(autoPinPicks([old, stale], [chat("old"), chat("stale")], since, late, new Set()), []);
  });

  it("never pins again a workspace that was unpinned", () => {
    const seen = new Set<string>();
    assert.deepEqual(autoPinPicks([workspace("a", 4)], [chat("a")], since, now, seen), ["a"]);
    // You unpin it: Paseo reports it unpinned again.
    assert.deepEqual(autoPinPicks([workspace("a", 4)], [chat("a")], since, now + 1000, seen), []);
  });

  it("skips background workspaces and chats other plugins run", () => {
    const picks = autoPinPicks(
      [workspace("bg", 4, { background: true }), workspace("marked", 4, { skip: true }), workspace("helper", 4), workspace("mine", 4)],
      [chat("bg"), chat("marked"), chat("helper", { skip: true }), chat("mine"), chat("mine", { background: true })],
      since,
      now,
      new Set(),
    );
    assert.deepEqual(picks, ["mine"]);
  });

  it("skips what agents and schedules start, and still pins what you start", () => {
    const picks = autoPinPicks(
      [workspace("worker", 4, { child: true }), workspace("subagent", 4), workspace("scheduled", 4), workspace("mine", 4)],
      [chat("worker"), chat("subagent", { child: true }), chat("scheduled", { skip: chatStartedByProgram({ "paseo.schedule-id": "s1", "paseo.schedule-run": "r1" }) }), chat("mine")],
      since,
      now,
      new Set(),
    );
    assert.deepEqual(picks, ["mine"]);
  });

  it("waits for a real chat: a background helper alone is not one", () => {
    assert.deepEqual(autoPinPicks([workspace("a", 4)], [chat("a", { background: true })], since, now, new Set()), []);
  });

  it("skips a chat or workspace another plugin labels better-sidebar.skip-pin, and pins one you made by hand", () => {
    // Chats as two other plugins start them: labels of their own, and the documented one.
    const helperChat = { "my-helpers.run": "r1", "better-sidebar.skip-pin": "true" };
    const assistantChat = { "my-assistants.name": "ada", "better-sidebar.skip-pin": "true" };
    const picks = autoPinPicks(
      ["helper", "assistant", "labeled", "mine"].map((key) => workspace(key, 4, { skip: workspaceMarkedSkip(key === "labeled" ? ["better-sidebar.skip-pin"] : []) })),
      [chat("helper", { skip: chatStartedByProgram(helperChat) }), chat("assistant", { skip: chatStartedByProgram(assistantChat) }), chat("labeled"), chat("mine", { skip: chatStartedByProgram({}) })],
      since,
      now,
      new Set(),
    );
    assert.deepEqual(picks, ["mine"]);
  });

  it("skips a chat a script labels, and pins one with no labels or only Paseo's own", () => {
    const labels: Record<string, Record<string, string>> = {
      script: { job: "nightly" },
      both: { "paseo.open-agent-tab.x": "true", job: "nightly" },
      mine: {},
      opened: { "paseo.open-agent-tab.x": "true" },
    };
    const keys = Object.keys(labels);
    const picks = autoPinPicks(
      keys.map((key) => workspace(key, 4)),
      keys.map((key) => chat(key, { skip: chatStartedByProgram(labels[key]) })),
      since,
      now,
      new Set(),
    );
    assert.deepEqual(picks, ["mine", "opened"]);
  });

  it("pins a workspace you labeled yourself, and skips one with a schedule's mark", () => {
    const picks = autoPinPicks(
      [workspace("labeled", 4, { skip: workspaceMarkedSkip(["frontend"]) }), workspace("scheduled", 4, { skip: workspaceMarkedSkip(["paseo.schedule-id"]) })],
      [chat("labeled", { skip: chatStartedByProgram({}) }), chat("scheduled")],
      since,
      now,
      new Set(),
    );
    assert.deepEqual(picks, ["labeled"]);
  });
});
