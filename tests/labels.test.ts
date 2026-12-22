import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  autoLabels,
  desiredLabels,
  modelLabel,
  planLabels,
  ruleLabels,
  statusLabel,
  type AgentFacts,
  type AutoLabelFlags,
  type LabelRule,
} from "../shared/labels";
import { DEFAULT_LAYOUT, layoutSettings } from "../shared/preferences";
import { QUICK_INDICATOR, isVisible } from "../client/model";

const agent = (patch: Partial<AgentFacts> = {}): AgentFacts => ({
  status: "idle",
  requiresAttention: false,
  attentionReason: null,
  pendingPermissions: 0,
  background: false,
  labels: {},
  provider: "claude",
  model: "opus",
  thinkingOptionId: "high",
  ...patch,
});
const rule = (patch: Partial<LabelRule> = {}): LabelRule => ({
  id: "r1",
  match: "title",
  contains: "fix",
  label: "Bugs",
  enabled: true,
  ...patch,
});
const ALL: AutoLabelFlags = { status: true, reply: true, you: true, model: true };
const NONE: AutoLabelFlags = { status: false, reply: false, you: false, model: false };

describe("rules", () => {
  it("match title or project text, ignoring case", () => {
    const target = { title: "Fix the login", project: "Billing" };
    assert.deepEqual(ruleLabels([rule()], target), ["Bugs"]);
    assert.deepEqual(
      ruleLabels([rule({ match: "project", contains: "bill", label: "Money" })], target),
      ["Money"],
    );
    assert.deepEqual(ruleLabels([rule({ match: "project" })], target), []);
  });

  it("skip disabled rules and empty text or label", () => {
    const target = { title: "fix", project: "p" };
    assert.deepEqual(ruleLabels([rule({ enabled: false })], target), []);
    assert.deepEqual(ruleLabels([rule({ contains: " " })], target), []);
    assert.deepEqual(ruleLabels([rule({ label: " " })], target), []);
  });
});

describe("automatic labels", () => {
  it("status is the worst of the live chats", () => {
    assert.equal(statusLabel([]), null);
    assert.equal(statusLabel([agent()]), "Idle");
    assert.equal(statusLabel([agent(), agent({ requiresAttention: true })]), "Waiting");
    assert.equal(
      statusLabel([agent({ requiresAttention: true }), agent({ status: "running" })]),
      "Running",
    );
    assert.equal(
      statusLabel([agent({ status: "running" }), agent({ status: "error" })]),
      "Blocked",
    );
    assert.equal(statusLabel([agent({ status: "error", background: true })]), null);
  });

  it("reply means an agent waits on a permission", () => {
    assert.deepEqual(autoLabels([agent({ pendingPermissions: 1 })], { ...NONE, reply: true }), [
      "Reply",
    ]);
    assert.deepEqual(
      autoLabels([agent({ requiresAttention: true, attentionReason: "finished" })], {
        ...NONE,
        reply: true,
      }),
      [],
    );
  });

  it("you means a chat with no parent that is not background", () => {
    const flags = { ...NONE, you: true };
    assert.deepEqual(autoLabels([agent()], flags), ["You"]);
    assert.deepEqual(autoLabels([agent({ labels: { "paseo.parent-agent-id": "a1" } })], flags), []);
    assert.deepEqual(autoLabels([agent({ background: true })], flags), []);
  });

  it("model reads provider, model and effort, leaving out what is missing", () => {
    assert.equal(modelLabel(agent()), "claude · opus · high");
    assert.equal(modelLabel(agent({ thinkingOptionId: null })), "claude · opus");
    assert.equal(modelLabel(agent({ model: null, thinkingOptionId: "default" })), "claude");
  });

  it("only the switched-on ones appear, and nothing repeats", () => {
    assert.deepEqual(autoLabels([agent()], NONE), []);
    const two = [agent(), agent()];
    const names = desiredLabels({
      title: "fix",
      project: "p",
      rules: [rule({ label: "idle" })],
      flags: ALL,
      agents: two,
    });
    assert.deepEqual(names, ["idle", "You", "claude · opus · high"]);
  });
});

describe("ours versus hand-set", () => {
  it("adds what is wanted and records it", () => {
    assert.deepEqual(planLabels([], [], ["Running"]), {
      add: ["Running"],
      remove: [],
      ours: ["Running"],
    });
  });

  it("removes only our stale labels", () => {
    const plan = planLabels(["Running", "mine"], ["Running"], ["Idle"]);
    assert.deepEqual(plan, { add: ["Idle"], remove: ["Running"], ours: ["Idle"] });
  });

  it("never claims a label that was already there by hand", () => {
    const plan = planLabels(["Idle"], [], ["idle"]);
    assert.deepEqual(plan, { add: [], remove: [], ours: [] });
    // Once desired goes away, the hand-set label is still left alone.
    assert.deepEqual(planLabels(["Idle"], [], []), { add: [], remove: [], ours: [] });
  });

  it("drops a label the user removed by hand from the record", () => {
    assert.deepEqual(planLabels([], ["Running"], []), { add: [], remove: [], ours: [] });
  });

  it("keeps a label that is still wanted", () => {
    assert.deepEqual(planLabels(["Running"], ["Running"], ["Running"]), {
      add: [],
      remove: [],
      ours: ["Running"],
    });
  });

  it("removes every one of ours when nothing is wanted", () => {
    assert.deepEqual(planLabels(["a", "b", "mine"], ["a", "b"], []).remove, ["a", "b"]);
  });
});

describe("label settings", () => {
  const parse = (value: unknown) => layoutSettings.schema.parse(value);

  it("default to no rules and every automatic label off", () => {
    assert.deepEqual(DEFAULT_LAYOUT.labelRules, []);
    assert.deepEqual(DEFAULT_LAYOUT.autoLabels, NONE);
  });

  it("drop a damaged rule and keep the others", () => {
    const parsed = parse({
      labelRules: [
        rule(),
        { id: "r2", match: "nope", contains: "x", label: "y", enabled: true },
        { id: "r3", match: "project", contains: "", label: "y", enabled: true },
        rule({ id: "r1" }),
        "text",
        { id: "r4", match: "project", contains: "x", label: "Y", enabled: "maybe" },
      ],
    });
    assert.deepEqual(
      parsed.labelRules.map((item) => item.id),
      ["r1", "r4"],
    );
    assert.equal(parsed.labelRules[1]?.enabled, true);
  });

  it("read a damaged switch as off and a non-object as all off", () => {
    assert.deepEqual(parse({ autoLabels: { status: true, reply: "yes" } }).autoLabels, {
      ...NONE,
      status: true,
    });
    assert.deepEqual(parse({ autoLabels: 7 }).autoLabels, NONE);
    assert.deepEqual(parse({ labelRules: 5 }).labelRules, []);
  });

  it("stay valid JSON", () => {
    const stored = parse({ labelRules: [rule()], autoLabels: { model: true } });
    assert.deepEqual(JSON.parse(JSON.stringify(stored)), stored);
  });
});

describe("quick filters", () => {
  const workspace = (indicator: string) =>
    ({ indicator, background: false, hostId: "h", labels: [] }) as never;
  const filters = (quickFilter: ("needs" | "running" | "failed")[]) => ({
    showBackground: false,
    hostFilter: [],
    projectFilter: [],
    labelFilter: [],
    quickFilter,
  });

  it("keep workspaces whose status matches any chosen filter", () => {
    assert.equal(isVisible(workspace("needs_input"), filters(["needs"]), "p"), true);
    assert.equal(isVisible(workspace("running"), filters(["needs"]), "p"), false);
    assert.equal(isVisible(workspace("failed"), filters(["needs", "failed"]), "p"), true);
    assert.equal(isVisible(workspace("done"), filters([]), "p"), true);
    assert.deepEqual(Object.values(QUICK_INDICATOR), ["needs_input", "running", "failed"]);
  });

  it("judge a raised status, as the row shows it", () => {
    // Paseo says done; raised to needs you: the Needs you filter keeps it, Running does not.
    assert.equal(isVisible(workspace("attention"), filters(["needs"]), "p", "needs-you"), true);
    assert.equal(isVisible(workspace("attention"), filters(["running"]), "p", "needs-you"), false);
    // Raised to working: caught by Running, not by Needs you.
    assert.equal(isVisible(workspace("done"), filters(["running"]), "p", "working"), true);
    assert.equal(isVisible(workspace("done"), filters(["needs"]), "p", "working"), false);
    // Paseo's own failure stays failed under a raised working.
    assert.equal(isVisible(workspace("failed"), filters(["failed"]), "p", "working"), true);
    assert.equal(isVisible(workspace("failed"), filters(["running"]), "p", "working"), false);
  });
});
