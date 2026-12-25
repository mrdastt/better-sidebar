import { placesOf } from "../client/places";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ICON_CHOICES, parseIcon } from "../shared/icons";
import { DEFAULT_LAYOUT, layoutSettings, type Group, type Space } from "../shared/preferences";
import { resetAll, resetPatch } from "../shared/reset";
import { pinnedInSpace, pruneChats } from "../client/groups";
import { chatState, raisedState, raisedUntil, strongerRaised, statusInset, rowLabel, statusLine, statusText, workspaceState } from "../client/model";
import { RAISED_AT_KEY, RAISED_FRESH_MS, RAISED_KEY, STATUS_KEYS } from "../shared/plugin-keys";
import { metricsFor } from "../client/ui/metrics";

const parse = (value: unknown) => layoutSettings.schema.parse(value);

describe("icons", () => {
  it("accepts the set and one emoji, and nothing else", () => {
    for (const choice of ICON_CHOICES) assert.equal(parseIcon(choice.name), choice.name);
    assert.equal(parseIcon("  🚀 "), "🚀");
    assert.equal(parseIcon("👨‍👩‍👧"), "👨‍👩‍👧");
    assert.equal(parseIcon("🇸🇪"), "🇸🇪");
    assert.equal(parseIcon("🚀🚀"), undefined);
    assert.equal(parseIcon("A"), undefined);
    assert.equal(parseIcon("Banana"), undefined);
    assert.equal(parseIcon(""), undefined);
    assert.equal(parseIcon(7), undefined);
  });
});

describe("look settings", () => {
  it("makes the stored tag style the default label style, Tag for filled ones", () => {
    assert.equal(parse({}).appearance.tagStyle, "tag");
    assert.equal(parse({ appearance: { tagStyle: "filled" } }).appearance.tagStyle, "tag");
    assert.equal(parse({ appearance: { tagStyle: "solid" } }).appearance.tagStyle, "tag");
    assert.equal(parse({ appearance: { tagStyle: "tinted" } }).appearance.tagStyle, "text");
    assert.equal(parse({ appearance: { tagStyle: "outline" } }).appearance.tagStyle, "outline");
    // A stored dot stays dot.
    assert.equal(parse({ appearance: { tagStyle: "dot" } }).appearance.tagStyle, "dot");
    assert.equal(parse({ appearance: { tagStyle: "neon" } }).appearance.tagStyle, "tag");
  });

  it("keeps each label's own style and icon, dropping damaged entries one by one", () => {
    const next = parse({
      labelStyles: {
        review: { style: "outline", icon: "Eye" },
        blocked: { style: "neon", icon: "Nope" },
        idea: "x",
      },
    });
    assert.deepEqual(next.labelStyles, {
      review: { style: "outline", icon: "Eye" },
      blocked: { style: "default" },
    });
  });

  it("keeps good project icons and drops damaged ones one by one", () => {
    const next = parse({ projectIcons: { a: "Rocket", b: "Nope", c: "🚀", d: 4, e: "🚀🚀" } });
    assert.deepEqual(next.projectIcons, { a: "Rocket", c: "🚀" });
    assert.deepEqual(parse({ projectIcons: "x" }).projectIcons, {});
  });

  it("keeps good label colors and drops unknown ones", () => {
    const next = parse({ labelColors: { reply: "teal", you: "magenta", mine: 3 } });
    assert.deepEqual(next.labelColors, { reply: "teal" });
  });

  it("falls back to dot for an unknown status display", () => {
    assert.equal(parse({ statusDisplay: "label" }).statusDisplay, "label");
    assert.equal(parse({ statusDisplay: "banner" }).statusDisplay, "dot");
    assert.equal(parse({}).statusDisplay, "dot");
  });

  it("colors only the status line's icon until all in color is chosen", () => {
    assert.equal(parse({}).appearance.statusLine, "icon");
    // Stored before the setting existed, and by a newer version with a choice this one doesn't know.
    assert.equal(parse({ appearance: { size: 100, marks: "filled" } }).appearance.statusLine, "icon");
    const damaged = parse({ appearance: { size: 110, statusLine: "rainbow" } }).appearance;
    assert.deepEqual([damaged.statusLine, damaged.size], ["icon", 110]);
    assert.equal(parse({ appearance: { statusLine: "all" } }).appearance.statusLine, "all");
  });

  it("cleans a group's icon without losing the group", () => {
    const next = parse({
      groups: [
        { id: "g1", name: "A", icon: "Star" },
        { id: "g2", name: "B", icon: "nonsense" },
        { id: "g3", name: "C", icon: "🔥" },
      ],
    });
    assert.deepEqual(
      next.groups.map((group) => group.icon),
      ["Star", undefined, "🔥"],
    );
  });
});

describe("resets", () => {
  const changed = parse({
    order: { projects: ["a"] },
    sorts: { pinned: "newest" },
    pinnedGrouping: "machine",
    hostOverrides: { h: { color: "coral", icon: "gpu" } },
    projectColors: { a: "teal" },
    projectIcons: { a: "Rocket" },
    labelColors: { reply: "red" },
    groups: [{ id: "g", name: "G", color: "red", icon: "Star", items: [] }],
    spaces: [{ id: "s", name: "S", color: "red", icon: "🚀", groupIds: ["g"], projectKeys: [] }],
    appearance: { preset: "vivid", density: "compact", tagStyle: "outline", guides: "off", statusLine: "all" },
    statusDisplay: "replace",
    view: "status",
  });

  it("resets order only", () => {
    const next = { ...changed, ...resetPatch("order", changed) };
    assert.deepEqual(next.order, {});
    assert.deepEqual(next.sorts, {});
    assert.equal(next.pinnedGrouping, "flat");
    assert.equal(next.appearance.preset, "vivid");
    assert.equal(next.view, "status");
  });

  it("resets colors and icons but keeps groups and spaces", () => {
    const next = { ...changed, ...resetPatch("colors", changed) };
    assert.deepEqual(next.hostOverrides, {});
    assert.deepEqual(next.projectColors, {});
    assert.deepEqual(next.projectIcons, {});
    assert.equal(next.groups[0].color, "auto");
    assert.equal(next.groups[0].icon, undefined);
    assert.equal(next.groups[0].name, "G");
    assert.equal(next.spaces[0].color, "auto");
    assert.equal(next.spaces[0].icon, undefined);
    assert.deepEqual(next.spaces[0].groupIds, ["g"]);
    assert.equal(next.appearance.tagStyle, "outline");
  });

  it("resets labels and look on their own", () => {
    const labels = { ...changed, ...resetPatch("labels", changed) };
    assert.deepEqual(labels.labelColors, {});
    assert.equal(labels.appearance.tagStyle, DEFAULT_LAYOUT.appearance.tagStyle);
    assert.deepEqual(labels.labelStyles, {});
    assert.equal(labels.appearance.preset, "vivid");
    const look = { ...changed, ...resetPatch("look", changed) };
    assert.equal(look.appearance.preset, "paseo");
    assert.equal(look.appearance.size, 100);
    assert.equal(look.appearance.tagStyle, "outline");
    assert.equal(look.statusDisplay, "dot");
    assert.equal(look.appearance.statusLine, "icon");
    assert.equal(labels.appearance.statusLine, "all");
  });

  it("resets all four", () => {
    const next = { ...changed, ...resetAll(changed) };
    assert.deepEqual(next.appearance, DEFAULT_LAYOUT.appearance);
    assert.deepEqual(next.order, {});
    assert.deepEqual(next.labelColors, {});
    assert.equal(next.statusDisplay, "dot");
    assert.equal(next.groups.length, 1);
  });
});

const withChats = (...refs: [string, string][]): Group => ({
  id: "g",
  name: "G",
  color: "auto",
  items: refs.map(([hostId, agentId]) => ({ kind: "chat" as const, hostId, agentId })),
});

describe("chat refs", () => {
  it("prunes chats that are gone but keeps machines with no known chat", () => {
    const live = new Set(["h1|a1"]);
    const [pruned] = pruneChats([withChats(["h1", "a1"], ["h1", "gone"], ["h2", "x"])], live);
    assert.deepEqual(
      pruned.items.map((item) => (item.kind === "chat" ? `${item.hostId}|${item.agentId}` : "")),
      ["h1|a1", "h2|x"],
    );
  });

  it("keeps the same group object when nothing is pruned", () => {
    const group = withChats(["h1", "a1"]);
    assert.equal(pruneChats([group], new Set(["h1|a1"]))[0], group);
  });
});

describe("chat status", () => {
  const base = { status: "idle", requiresAttention: false, attentionReason: null } as const;
  it("reads status and attention", () => {
    assert.equal(chatState({ ...base, status: "running" }).word, "Running");
    assert.equal(chatState({ ...base, status: "initializing" }).word, "Waiting");
    assert.equal(chatState({ ...base, status: "error" }).word, "Failed");
    assert.equal(
      chatState({ ...base, requiresAttention: true, attentionReason: "permission" }).indicator,
      "needs_input",
    );
    assert.equal(
      chatState({ ...base, requiresAttention: true, attentionReason: "finished" }).word,
      "Done",
    );
    assert.equal(chatState(base).word, "Idle");
  });
  it("reads a running chat with an open permission request as needing you", () => {
    const state = chatState({ ...base, status: "running" }, true);
    assert.deepEqual(state, { indicator: "needs_input", word: "Needs you" });
  });
  describe("a chat with a raised state", () => {
    const raised = (state: unknown) => ({ metadata: { [RAISED_KEY]: state } });
    it("needs you while its work waits on an answer, even when the chat is idle or done", () => {
      assert.equal(chatState({ ...base, ...raised("needs-you") }).word, "Needs you");
      const done = { ...base, requiresAttention: true, attentionReason: "finished", ...raised("needs-you") } as const;
      assert.equal(chatState(done).indicator, "needs_input");
    });
    it("runs while its work goes on, though the chat itself is idle or done", () => {
      assert.deepEqual(chatState({ ...base, ...raised("working") }), { indicator: "running", word: "Running" });
      const done = { ...base, requiresAttention: true, attentionReason: "finished", ...raised("working") } as const;
      assert.equal(chatState(done).word, "Running");
    });
    it("orders needs you, then failed, then running", () => {
      // A raised needs-you beats the chat's own failure.
      assert.equal(chatState({ ...base, status: "error", ...raised("needs-you") }).word, "Needs you");
      // A raised working never hides the chat's own failure or its own question.
      assert.equal(chatState({ ...base, status: "error", ...raised("working") }).word, "Failed");
      const errored = { ...base, requiresAttention: true, attentionReason: "error", ...raised("working") } as const;
      assert.equal(chatState(errored).word, "Failed");
      assert.equal(chatState({ ...base, ...raised("working") }, true).word, "Needs you");
      const asking = { ...base, requiresAttention: true, attentionReason: "permission", ...raised("working") } as const;
      assert.equal(chatState(asking).word, "Needs you");
    });
    it("is what it would be without one once the mark is gone or unknown", () => {
      for (const value of [undefined, null, "", "stopped", 1]) {
        assert.deepEqual(chatState({ ...base, ...raised(value) }), chatState(base));
        assert.equal(chatState({ ...base, status: "running", ...raised(value) }).word, "Running");
      }
      assert.deepEqual(chatState({ ...base, metadata: {} }), chatState(base));
    });
  });
});

describe("workspace status with raised states", () => {
  it("is Paseo's own without one", () => {
    for (const indicator of ["done", "attention", "running", "waiting", "failed", "needs_input"] as const)
      assert.equal(workspaceState(indicator, null), indicator);
  });
  it("needs you whenever a chat's raised state does, over every status", () => {
    for (const indicator of ["done", "attention", "running", "waiting", "failed", "needs_input"] as const)
      assert.equal(workspaceState(indicator, "needs-you"), "needs_input");
  });
  it("keeps Paseo's failed or needs you over a raised working, and runs otherwise", () => {
    assert.equal(workspaceState("failed", "working"), "failed");
    assert.equal(workspaceState("needs_input", "working"), "needs_input");
    for (const indicator of ["done", "attention", "running", "waiting"] as const)
      assert.equal(workspaceState(indicator, "working"), "running");
  });
  it("takes the strongest mark of its chats and ignores unknown ones", () => {
    assert.equal(strongerRaised("working", "needs-you"), "needs-you");
    assert.equal(strongerRaised(null, "working"), "working");
    assert.equal(strongerRaised(null, null), null);
    assert.equal(raisedState({ [RAISED_KEY]: "stopped" }), null);
    assert.equal(raisedState(undefined), null);
  });
  it("stops counting a mark whose writer stopped renewing it, and keeps one without a time", () => {
    const at = "2026-12-18T10:00:00.000Z";
    const written = Date.parse(at);
    const mark = { [RAISED_KEY]: "needs-you", [RAISED_AT_KEY]: at };
    assert.equal(raisedState(mark, written + RAISED_FRESH_MS), "needs-you");
    assert.equal(raisedState(mark, written + RAISED_FRESH_MS + 1), null);
    assert.equal(raisedUntil(mark), written + RAISED_FRESH_MS);
    for (const time of [undefined, null, 5, "soon"]) {
      assert.equal(raisedState({ ...mark, [RAISED_AT_KEY]: time }, written * 2), "needs-you");
      assert.equal(raisedUntil({ [RAISED_AT_KEY]: time }), null);
    }
  });
});

const [STATUS_KEY, OTHER_STATUS_KEY] = STATUS_KEYS;

describe("status line on a row", () => {
  it("reads what a plugin wrote, with the step while the chat works", () => {
    const status = statusLine({ [STATUS_KEY]: { text: "Running tests", step: 3, of: 5, state: "working", updatedAt: "x" } });
    assert.deepEqual(status, { text: "Running tests", step: 3, of: 5, state: "working" });
    assert.equal(statusText(status!), "3/5 Running tests");
    const done = statusLine({ [STATUS_KEY]: { text: "Login fixed", step: 5, of: 5, state: "done", updatedAt: "x" } });
    assert.equal(statusText(done!), "Login fixed");
  });
  it("says a chat waits only when it counts what it waits for", () => {
    const line = (waitingOn?: unknown, state = "working") =>
      statusText(statusLine({ [STATUS_KEY]: { text: "Building", step: 1, of: 2, state, waitingOn } })!);
    assert.equal(line(2), "Waiting · Building");
    for (const odd of [undefined, null, 0, -1, 1.5, "x", true]) assert.equal(line(odd), "1/2 Building");
    assert.equal(line(2, "done"), "Building");
  });
  it("is read out in the row's label, after the sidebar's own status word", () => {
    const row = { name: "Shop", indicator: "needs_input" as const, metadata: null };
    assert.equal(rowLabel(row as never), "Shop, Needs you");
    const status = { text: "Running tests", step: 3, of: 5, state: "working" };
    assert.equal(
      rowLabel({ ...row, metadata: { [STATUS_KEY]: status } } as never),
      "Shop, Needs you, Working: Running tests, step 3 of 5",
    );
  });
  it("reads both documented keys, the sidebar's own first", () => {
    const line = (text: string) => ({ text, state: "working" });
    assert.equal(statusLine({ "plaza.status": line("Theirs") })?.text, "Theirs");
    assert.equal(statusLine({ [STATUS_KEY]: line("Ours"), [OTHER_STATUS_KEY]: line("Theirs") })?.text, "Ours");
    assert.equal(statusLine({ [STATUS_KEY]: null, [OTHER_STATUS_KEY]: line("Theirs") })?.text, "Theirs");
  });
  it("shows nothing for no status or one it can't read", () => {
    assert.equal(statusLine(undefined), null);
    assert.equal(statusLine({ [STATUS_KEY]: null }), null);
    assert.equal(statusLine({ [STATUS_KEY]: { text: "", state: "working" } }), null);
    assert.equal(statusLine({ [STATUS_KEY]: { text: "Hi", state: "dreaming" } }), null);
    assert.equal(statusLine({ [STATUS_KEY]: { text: "Hi", state: "working", step: -1, of: "5" } })?.step, null);
  });
});

describe("status line on a pinned row", () => {
  it("starts under the title, past the tile", () => {
    // Paseo rows: the tile with its badge fills the leading slot, as the status does elsewhere.
    const paseo = metricsFor(false);
    assert.equal(statusInset("pinned", true, paseo), statusInset("project", false, paseo));
    // One-line rows draw the status and the tile apart, so the line clears both.
    const oneLine = metricsFor(false, true);
    assert.equal(statusInset("pinned", true, oneLine), oneLine.slot + 8 + oneLine.tile + 8);
    assert.equal(statusInset("status", false, paseo), 0);
  });
});

describe("Pinned and the active space", () => {
  const space: Space = { id: "s", name: "S", color: "auto", groupIds: ["g"], projectKeys: ["a"], items: [] };
  const pinned = [
    { key: "h1:p1", hostId: "h1", id: "p1" },
    { key: "h1:p2", hostId: "h1", id: "p2" },
    { key: "h2:p3", hostId: "h2", id: "p3" },
  ];
  const viewKeys: Record<string, string> = { "h1:p1": "a", "h1:p2": "b", "h2:p3": "c" };
  const keyOf = (row: { key: string }) => viewKeys[row.key];
  const group: Group = {
    id: "g",
    name: "G",
    color: "auto",
    items: [{ kind: "project", hostId: "h2", viewKey: "c" }],
  };

  it("shows everything without a space", () => {
    assert.equal(pinnedInSpace(undefined, placesOf([], [group]), pinned, keyOf).length, 3);
  });

  it("keeps pinned workspaces of the space's projects and groups only", () => {
    const shown = pinnedInSpace(space, placesOf([space], [group]), pinned, keyOf).map((row) => row.key);
    assert.deepEqual(shown, ["h1:p1", "h2:p3"]);
  });

  it("ignores a group the space does not include", () => {
    const other = { ...space, groupIds: [] };
    assert.deepEqual(
      pinnedInSpace(other, placesOf([other], [group]), pinned, keyOf).map((row) => row.key),
      ["h1:p1"],
    );
  });
});

describe("stored layout stays valid JSON", () => {
  it("drops a damaged group icon without leaving an undefined value", () => {
    const parsed = layoutSettings.schema.parse({
      groups: [{ id: "g", name: "Work", icon: "flask", items: [] }],
    });
    assert.equal("icon" in parsed.groups[0], false);
    assert.deepEqual(JSON.parse(JSON.stringify(parsed)), parsed);
  });
});
