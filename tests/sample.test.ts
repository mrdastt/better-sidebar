import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_PREFERENCES } from "../shared/preferences";
import { makeSample, previewValues, runQuery, withSampleLabels } from "../client/sample";

const NOW = Date.UTC(2026, 11, 1, 12);

describe("preview sample", () => {
  const sample = makeSample(NOW);

  it("links every chat to a workspace and every workspace to a project on a known machine", () => {
    const hosts = new Set(sample.hosts.map((host) => host.serverId));
    const workspaces = new Set(sample.workspaces.map((w) => w.ref.key));
    const projects = new Set(sample.projects.map((p) => p.ref.key));
    assert.ok(hosts.size >= 2);
    for (const chat of sample.agents) assert.ok(workspaces.has(chat.workspace.key), chat.id);
    for (const workspace of sample.workspaces) {
      assert.ok(workspace.project && projects.has(workspace.project.key), workspace.id);
      assert.ok(hosts.has(workspace.hostId), workspace.id);
    }
  });

  it("uses its own label names only", () => {
    const labels = [...new Set(sample.workspaces.flatMap((w) => w.labels))].sort();
    assert.deepEqual(labels, ["blocked", "idea", "review", "urgent"]);
  });

  it("clears filters, folds and the picked space, and swaps in sample groups", () => {
    const values = previewValues({
      ...DEFAULT_PREFERENCES,
      hostFilter: ["real"],
      quickFilter: ["running"],
      collapsed: ["x"],
      activeSpace: "s1",
    });
    assert.deepEqual(
      [values.hostFilter, values.quickFilter, values.collapsed.includes("x"), values.activeSpace],
      [[], [], false, null],
    );
    assert.equal(values.groups.length, 3);
    const viewKeys = new Set(sample.projects.map((p) => JSON.stringify([p.hostId, p.ref.id])));
    for (const item of values.groups.flatMap((group) => group.items))
      assert.ok(item.kind === "project" && viewKeys.has(item.viewKey));
    for (const viewKey of Object.keys(values.projectColors)) assert.ok(viewKeys.has(viewKey));
  });
});

describe("runQuery", () => {
  const items = [
    { hostId: "a", ref: "1", n: 2 },
    { hostId: "b", ref: "2", n: 1 },
    { hostId: "a", ref: "3", n: 3 },
  ];
  it("filters by host and where, then orders", () => {
    assert.deepEqual(runQuery(items, { hosts: ["a"], orderBy: ["n", "desc"] }), ["3", "1"]);
    assert.deepEqual(runQuery(items, { where: (i) => i.n > 1, orderBy: "n" }), ["1", "3"]);
  });
  it("groups in first-seen order", () => {
    assert.deepEqual(runQuery(items, { groupBy: (i) => i.hostId }), [
      { key: "a", title: null, color: null, items: ["1", "3"] },
      { key: "b", title: null, color: null, items: ["2"] },
    ]);
  });

  it("shows a rule's label and the automatic status label on matching sample rows", () => {
    const sample = makeSample(NOW);
    const target = sample.workspaces[0]!;
    const word = (target.title ?? target.name).split(" ")[0]!;
    const values = {
      ...DEFAULT_PREFERENCES,
      features: { ...DEFAULT_PREFERENCES.features, labels: true },
      labelRules: [{ id: "r", match: "title" as const, contains: word, label: "bug", enabled: true }],
      autoLabels: { ...DEFAULT_PREFERENCES.autoLabels, status: true },
    };
    const labelled = withSampleLabels(sample, values);
    const row = labelled.workspaces.find((w) => w.id === target.id)!;
    assert.ok(row.labels.includes("bug"));
    const withChats = new Set(sample.agents.map((a) => a.workspace.key));
    for (const w of labelled.workspaces)
      if (withChats.has(w.ref.key)) assert.ok(w.labels.some((l) => ["Running", "Waiting", "Idle", "Blocked"].includes(l)), w.id);
    // Labels off: the sample is untouched.
    assert.equal(withSampleLabels(sample, { ...values, features: { ...values.features, labels: false } }), sample);
  });
});

