import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AUTO_PIN_WINDOW_MS, autoPinPicks, chatStartedByProgram, workspaceMarkedSkip, type PinCandidate, type PinChat } from "../client/auto-pin";
import { autoPinTimes, layoutSettings } from "../shared/preferences";

const since = "2026-12-18T10:00:00.000Z";
const both = { project: since, noProject: since };
const at = (minutes: number) => new Date(Date.parse(since) + minutes * 60_000).toISOString();
const now = Date.parse(at(5));
const workspace = (key: string, minutes: number, over: Partial<PinCandidate> = {}): PinCandidate => ({
  key,
  createdAt: at(minutes),
  pinned: false,
  background: false,
  skip: false,
  child: false,
  noProject: false,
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
    assert.deepEqual(autoPinPicks([workspace("a", 4)], [chat("a")], { project: null, noProject: null }, now, new Set()), []);
  });

  it("pins a workspace created after the switch, once its first chat shows", () => {
    const seen = new Set<string>();
    assert.deepEqual(autoPinPicks([workspace("a", 4)], [], both, now, seen), []);
    assert.deepEqual(autoPinPicks([workspace("a", 4)], [chat("a")], both, now, seen), ["a"]);
  });

  it("leaves chats from before the switch, and ones too old to be new", () => {
    const old = workspace("old", -1);
    const stale = workspace("stale", 1);
    const late = Date.parse(at(1)) + AUTO_PIN_WINDOW_MS + 1;
    assert.deepEqual(autoPinPicks([old, stale], [chat("old"), chat("stale")], both, late, new Set()), []);
  });

  it("never pins again a workspace that was unpinned", () => {
    const seen = new Set<string>();
    assert.deepEqual(autoPinPicks([workspace("a", 4)], [chat("a")], both, now, seen), ["a"]);
    // You unpin it: Paseo reports it unpinned again.
    assert.deepEqual(autoPinPicks([workspace("a", 4)], [chat("a")], both, now + 1000, seen), []);
  });

  it("skips background workspaces and chats other plugins run", () => {
    const picks = autoPinPicks(
      [workspace("bg", 4, { background: true }), workspace("marked", 4, { skip: true }), workspace("helper", 4), workspace("mine", 4)],
      [chat("bg"), chat("marked"), chat("helper", { skip: true }), chat("mine"), chat("mine", { background: true })],
      both,
      now,
      new Set(),
    );
    assert.deepEqual(picks, ["mine"]);
  });

  it("skips what agents and schedules start, and still pins what you start", () => {
    const picks = autoPinPicks(
      [workspace("worker", 4, { child: true }), workspace("subagent", 4), workspace("scheduled", 4), workspace("mine", 4)],
      [chat("worker"), chat("subagent", { child: true }), chat("scheduled", { skip: chatStartedByProgram({ "paseo.schedule-id": "s1", "paseo.schedule-run": "r1" }) }), chat("mine")],
      both,
      now,
      new Set(),
    );
    assert.deepEqual(picks, ["mine"]);
  });

  it("waits for a real chat: a background helper alone is not one", () => {
    assert.deepEqual(autoPinPicks([workspace("a", 4)], [chat("a", { background: true })], both, now, new Set()), []);
  });

  it("skips a chat or workspace another plugin labels better-sidebar.skip-pin, and pins one you made by hand", () => {
    // Chats as two other plugins start them: labels of their own, and the documented one.
    const helperChat = { "my-helpers.run": "r1", "better-sidebar.skip-pin": "true" };
    const assistantChat = { "my-assistants.name": "ada", "better-sidebar.skip-pin": "true" };
    const picks = autoPinPicks(
      ["helper", "assistant", "labeled", "mine"].map((key) => workspace(key, 4, { skip: workspaceMarkedSkip(key === "labeled" ? ["better-sidebar.skip-pin"] : []) })),
      [chat("helper", { skip: chatStartedByProgram(helperChat) }), chat("assistant", { skip: chatStartedByProgram(assistantChat) }), chat("labeled"), chat("mine", { skip: chatStartedByProgram({}) })],
      both,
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
      both,
      now,
      new Set(),
    );
    assert.deepEqual(picks, ["mine", "opened"]);
  });

  it("pins a workspace you labeled yourself, and skips one with a schedule's mark", () => {
    const picks = autoPinPicks(
      [workspace("labeled", 4, { skip: workspaceMarkedSkip(["frontend"]) }), workspace("scheduled", 4, { skip: workspaceMarkedSkip(["paseo.schedule-id"]) })],
      [chat("labeled", { skip: chatStartedByProgram({}) }), chat("scheduled")],
      both,
      now,
      new Set(),
    );
    assert.deepEqual(picks, ["labeled"]);
  });
});

describe("pin new chats with no project", () => {
  const stored = (values: Record<string, unknown>) => autoPinTimes(layoutSettings.schema.parse(values));
  const picks = (times: ReturnType<typeof stored>) =>
    autoPinPicks(
      [workspace("in", 4), workspace("loose", 4, { noProject: true })],
      [chat("in"), chat("loose")],
      times,
      now,
      new Set(),
    );

  it("follows the first switch until it is set, also when the stored value is damaged", () => {
    assert.deepEqual(picks(stored({})), []);
    assert.deepEqual(picks(stored({ autoPinSince: since })), ["in", "loose"]);
    assert.deepEqual(picks(stored({ autoPinSince: since, autoPinNoProjectSince: 7 })), ["in", "loose"]);
    // An unset switch is not written: a layout from an older version reads the same.
    assert.equal("autoPinNoProjectSince" in layoutSettings.schema.parse({ autoPinSince: since }), false);
  });

  it("stands on its own once set", () => {
    assert.deepEqual(picks(stored({ autoPinSince: since, autoPinNoProjectSince: null })), ["in"]);
    assert.deepEqual(picks(stored({ autoPinSince: null, autoPinNoProjectSince: since })), ["loose"]);
  });

  it("turning it on later leaves chats made before that", () => {
    const seen = new Set<string>();
    const before = workspace("before", 2, { noProject: true });
    const after = workspace("after", 4, { noProject: true });
    assert.deepEqual(autoPinPicks([before], [chat("before")], stored({ autoPinSince: since, autoPinNoProjectSince: null }), now, seen), []);
    const on = stored({ autoPinSince: since, autoPinNoProjectSince: at(3) });
    assert.deepEqual(autoPinPicks([before, after], [chat("before"), chat("after")], on, now, new Set()), ["after"]);
    assert.deepEqual(autoPinPicks([before, after], [chat("before"), chat("after")], on, now, seen), ["after"]);
  });

  it("skips the same chats as the first switch", () => {
    const loose = (key: string, over: Partial<PinCandidate> = {}) => workspace(key, 4, { noProject: true, ...over });
    const result = autoPinPicks(
      [loose("worker", { child: true }), loose("marked", { skip: true }), loose("script"), loose("mine")],
      [chat("worker"), chat("marked"), chat("script", { skip: true }), chat("mine")],
      stored({ autoPinNoProjectSince: since }),
      now,
      new Set(),
    );
    assert.deepEqual(result, ["mine"]);
  });
});
