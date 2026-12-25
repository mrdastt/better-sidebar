import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { changeLayout, createSidebarTools, offeredTools, type LayoutReader } from "../server/agent-tools";
import { layoutPath } from "../server/layout-file";
import {
  addItems,
  blocked,
  createGroup,
  deleteGroup,
  describeSidebar,
  inputs,
  moveItems,
  renameGroup,
  reorder,
  type Facts,
} from "../server/sidebar-ops";
import {
  AGENT_ACTIONS,
  AGENT_PERMISSION_DEFAULTS,
  DEFAULT_LAYOUT,
  layoutSettings,
  type LayoutValues,
} from "../shared/preferences";

const H = "srv_1";
const facts: Facts = {
  hostId: H,
  projects: [
    {
      projectId: "p1",
      viewKey: "key-one",
      name: "One",
      workspaces: [
        { id: "w1", name: "main", pinned: false, labels: [] },
        { id: "w2", name: "fix", pinned: true, labels: ["bug"] },
      ],
    },
    { projectId: "p2", viewKey: '["srv_1","p2"]', name: "Two", workspaces: [] },
  ],
};

const layout = (patch: Partial<LayoutValues> = {}): LayoutValues => ({ ...DEFAULT_LAYOUT, ...patch });
const ok = <T extends { ok: boolean }>(outcome: T) => {
  assert.equal(outcome.ok, true, JSON.stringify(outcome));
  return outcome as Extract<T, { ok: true }>;
};
const error = (outcome: { ok: boolean; error?: string }) => {
  assert.equal(outcome.ok, false);
  return outcome.error ?? "";
};
const groupsOf = (values: LayoutValues) =>
  values.groups.map((g) => [g.name, g.items.map((i) => (i.kind === "workspace" ? i.workspaceId : i.kind === "project" ? i.viewKey : i.agentId))]);

describe("agent permissions", () => {
  it("allows list, add, label and pin and blocks the rest by default", () => {
    const allowed = AGENT_ACTIONS.filter((a) => blocked(AGENT_PERMISSION_DEFAULTS, a) === null);
    assert.deepEqual(allowed, ["list", "add", "label", "pin"]);
  });

  it("names the switch in the error", () => {
    assert.match(blocked(AGENT_PERMISSION_DEFAULTS, "delete") ?? "", /Delete groups/);
    assert.match(blocked(AGENT_PERMISSION_DEFAULTS, "move") ?? "", /Move items/);
  });

  it("stores new switches as JSON and fills a missing or damaged one with its default", () => {
    const parsed = layoutSettings.schema.parse({
      agentPermissions: { rename: true, add: "no" },
      nestByFolder: "x",
      subProjects: { a: "b", b: "c", d: "d", e: 4 },
    }) as LayoutValues;
    assert.equal(parsed.agentPermissions.rename, true);
    assert.equal(parsed.agentPermissions.add, true);
    assert.equal(parsed.agentPermissions.delete, false);
    assert.equal(parsed.nestByFolder, false);
    // One level: a (under b) is dropped because b is itself a child; self and non-string parents go.
    assert.deepEqual(parsed.subProjects, { b: "c" });
    assert.deepEqual(JSON.parse(JSON.stringify(parsed)), parsed);
    assert.deepEqual(layoutSettings.schema.parse(JSON.parse(JSON.stringify(DEFAULT_LAYOUT))), DEFAULT_LAYOUT);
  });
});

describe("the tools a chat gets", () => {
  const tools = createSidebarTools({ settings: { read: async () => ({ status: "invalid", error: "x" }) } });
  const names = (groups: boolean, on: (action: string) => boolean) =>
    offeredTools(tools, {
      features: { ...DEFAULT_LAYOUT.features, groups },
      agentPermissions: Object.fromEntries(AGENT_ACTIONS.map((action) => [action, on(action)])) as never,
    }).map((tool) => tool.name.replace("sidebar_", ""));

  it("are those whose switch is on, and those for groups only with Groups on", () => {
    const byDefault = (action: string) => AGENT_PERMISSION_DEFAULTS[action as never] as boolean;
    assert.deepEqual(names(false, byDefault), ["list", "label", "pin"]);
    assert.deepEqual(names(true, byDefault), ["list", "group_create", "add", "label", "pin"]);
    assert.equal(names(true, () => true).length, tools.length);
    assert.deepEqual(names(true, () => false), []);
    for (const action of AGENT_ACTIONS) assert.ok(names(true, (one) => one === action).length > 0, action);
  });
});

describe("tool input", () => {
  it("accepts refs as kind:id and refuses anything else", () => {
    assert.ok(inputs.add.safeParse({ group: "g", items: ["workspace:w1", "chat:a"] }).success);
    assert.ok(!inputs.add.safeParse({ group: "g", items: ["w1"] }).success);
    assert.ok(!inputs.add.safeParse({ group: "g", items: [] }).success);
  });

  it("refuses empty names and unknown fields", () => {
    assert.ok(!inputs.create.safeParse({ name: "  " }).success);
    assert.ok(!inputs.rename.safeParse({ group: "g", name: "x", extra: 1 }).success);
    assert.ok(inputs.move.safeParse({ items: ["project:p1"], group: null }).success);
  });

  it("defaults label and pin to on", () => {
    assert.equal(inputs.label.parse({ workspace: "w1", label: "bug" }).assigned, true);
    assert.equal(inputs.pin.parse({ workspace: "w1" }).pinned, true);
  });
});

describe("sidebar edits", () => {
  it("creates a group holding resolved items", () => {
    const result = ok(createGroup(layout(), { name: "Work", items: ["workspace:w1", "project:p1"] }, facts));
    assert.deepEqual(groupsOf(result.layout), [["Work", ["w1", "key-one"]]]);
    assert.ok(result.id.startsWith("g"));
  });

  it("names the item it cannot find", () => {
    assert.match(error(createGroup(layout(), { name: "x", items: ["workspace:nope"] }, facts)), /nope/);
  });

  it("finds a group by id or exact name and renames it", () => {
    const made = ok(createGroup(layout(), { name: "Work" }, facts));
    const renamed = ok(renameGroup(made.layout, { group: "work", name: "Play" }));
    assert.equal(renamed.layout.groups[0].name, "Play");
    assert.match(error(renameGroup(made.layout, { group: "none", name: "x" })), /No group/);
  });

  it("adds only items that sit in no group", () => {
    const first = ok(createGroup(layout(), { name: "A", items: ["workspace:w1"] }, facts));
    const second = ok(createGroup(first.layout, { name: "B" }, facts));
    const added = ok(addItems(second.layout, { group: "B", items: ["workspace:w1", "workspace:w2"] }, facts));
    assert.equal(added.added, 1);
    assert.deepEqual(added.skipped, ["workspace:w1"]);
    assert.deepEqual(groupsOf(added.layout), [["A", ["w1"]], ["B", ["w2"]]]);
  });

  it("moves between groups and out of every group", () => {
    const a = ok(createGroup(layout(), { name: "A", items: ["workspace:w1"] }, facts));
    const b = ok(createGroup(a.layout, { name: "B" }, facts));
    const moved = ok(moveItems(b.layout, { items: ["workspace:w1"], group: "B" }, facts));
    assert.deepEqual(groupsOf(moved.layout), [["A", []], ["B", ["w1"]]]);
    const out = ok(moveItems(moved.layout, { items: ["workspace:w1"], group: null }, facts));
    assert.deepEqual(groupsOf(out.layout), [["A", []], ["B", []]]);
  });

  it("deletes a group, drops it from spaces and returns items to ungrouped", () => {
    const made = ok(createGroup(layout(), { name: "A", items: ["workspace:w1"] }, facts));
    const id = made.id;
    const withSpace = {
      ...made.layout,
      spaces: [{ id: "s1", name: "S", color: "auto" as const, groupIds: [id], projectKeys: [], items: [] }],
      order: { groups: [id] },
    };
    const gone = ok(deleteGroup(withSpace, { group: id }));
    assert.deepEqual(gone.layout.groups, []);
    assert.deepEqual(gone.layout.spaces[0].groupIds, []);
    assert.deepEqual(gone.layout.order.groups, []);
  });

  it("reorders a group's items and turns its sort to manual", () => {
    const made = ok(createGroup(layout(), { name: "A", items: ["workspace:w1", "workspace:w2", "project:p1"] }, facts));
    const result = ok(reorder(made.layout, { group: "A", order: ["project:p1", "workspace:w2"] }, facts));
    assert.deepEqual(groupsOf(result.layout), [["A", ["key-one", "w2", "w1"]]]);
    assert.equal(result.layout.sorts[`items:${made.id}`], "manual");
    assert.match(error(reorder(made.layout, { group: "A", order: ["project:p2"] }, facts)), /not in group/);
  });

  it("reorders the groups themselves, keeping unlisted ones after", () => {
    let current = layout();
    const ids: string[] = [];
    for (const name of ["A", "B", "C"]) {
      const made = ok(createGroup(current, { name }, facts));
      current = made.layout;
      ids.push(made.id);
    }
    const result = ok(reorder(current, { order: ["C", "A"] }, facts));
    assert.deepEqual(result.layout.order.groups, [ids[2], ids[0], ids[1]]);
  });

  it("lists groups, spaces and this machine's projects with refs", () => {
    const made = ok(createGroup(layout(), { name: "A", items: ["workspace:w2"] }, facts));
    const out = describeSidebar(made.layout, facts);
    assert.deepEqual(out.groups[0].items, [{ text: "workspace:w2", name: "One / fix" }]);
    assert.equal(out.projects[0].workspaces[1].pinned, true);
    assert.equal(out.projects[1].ref, "project:p2");
  });
});

describe("saving", () => {
  const withPermission = (action: (typeof AGENT_ACTIONS)[number], on: boolean): LayoutValues =>
    layout({ agentPermissions: { ...AGENT_PERMISSION_DEFAULTS, [action]: on } });

  /** A store whose file is a temp file, so the revision logic is the real one. */
  async function withStore(run: (file: string, reader: LayoutReader, staleReads: (count: number) => void) => Promise<void>) {
    const dir = await mkdtemp(path.join(os.tmpdir(), "bs-agents-"));
    try {
      const file = layoutPath(dir);
      const { createHash } = await import("node:crypto");
      const { mkdir, writeFile } = await import("node:fs/promises");
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, JSON.stringify({ version: 1, values: { features: { groups: true } } }));
      // Another client saves right after a read: the file changes under the tool.
      let stale = 0;
      const reader: LayoutReader = {
        async read() {
          const raw = await readFile(file, "utf8");
          const values = (await layoutSettings.schema.parseAsync(JSON.parse(raw).values)) as LayoutValues;
          const state = { status: "ready" as const, revision: createHash("sha256").update(raw).digest("hex"), values };
          if (stale > 0) {
            stale -= 1;
            await writeFile(file, JSON.stringify({ version: 1, values: { features: { groups: true }, view: "flat", nesting: stale === 0 ? "groupFirst" : "machineFirst" } }));
          }
          return state;
        },
      };
      await run(file, reader, (count) => {
        stale = count;
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  it("writes the changed layout and keeps it valid", async () => {
    await withStore(async (file, reader) => {
      const result = await changeLayout(reader, file, "add", (current) => createGroup(current, { name: "A" }, facts));
      assert.ok(!result.isError, result.text);
      const stored = JSON.parse(await readFile(file, "utf8"));
      assert.equal(stored.version, 1);
      assert.equal(stored.values.groups[0].name, "A");
    });
  });

  it("refuses a blocked action without touching the file", async () => {
    await withStore(async (file, reader) => {
      const before = await readFile(file, "utf8");
      const result = await changeLayout(reader, file, "delete", (current) => deleteGroup(current, { group: "x" }));
      assert.equal(result.isError, true);
      assert.match(result.text ?? "", /Delete groups/);
      assert.equal(await readFile(file, "utf8"), before);
    });
  });

  it("says that Groups is off instead of making a group nobody sees", async () => {
    await withStore(async (file, reader) => {
      const off: LayoutReader = {
        read: async () => {
          const state = await reader.read();
          return state.status === "ready" ? { ...state, values: layout() } : state;
        },
      };
      const result = await changeLayout(off, file, "add", (current) => createGroup(current, { name: "A" }, facts));
      assert.equal(result.isError, true);
      assert.match(result.text ?? "", /Groups is off/);
    });
  });

  it("reads again once when the file changed during the edit", async () => {
    await withStore(async (file, reader, staleReads) => {
      staleReads(1);
      let calls = 0;
      const result = await changeLayout(reader, file, "add", (current) => {
        calls += 1;
        return createGroup(current, { name: "A" }, facts);
      });
      assert.ok(!result.isError, result.text);
      assert.equal(calls, 2);
      const stored = JSON.parse(await readFile(file, "utf8"));
      assert.equal(stored.values.view, "flat");
      assert.equal(stored.values.groups[0].name, "A");
    });
  });

  it("gives up with a message after a second conflict", async () => {
    await withStore(async (file, reader, staleReads) => {
      staleReads(2);
      const result = await changeLayout(reader, file, "add", (current) => createGroup(current, { name: "A" }, facts));
      assert.equal(result.isError, true);
      assert.match(result.text ?? "", /changed while saving/);
    });
  });

  it("reads a switch turned on in the layout", async () => {
    assert.equal(blocked(withPermission("delete", true).agentPermissions, "delete"), null);
  });
});
