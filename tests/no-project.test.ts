import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { archiveSeveral, archiveWorkspace } from "../client/archive";
import { errorText } from "../client/error-text";
import { allowedRowKeys, buildTree, treeDisclosures, treeIsEmpty, type RowItem, type TreeInput } from "../client/groups";
import { keys, type ListState } from "../client/layout";
import { isVisible, type Workspace } from "../client/model";
import { placesOf } from "../client/places";
import { RowBoundary } from "../client/row-boundary";
import { RuntimeStore } from "../client/runtime-store";
import { makeSample, withSampleLabels } from "../client/sample";
import { readFacts } from "../server/agent-tools";
import { createLabelEngine } from "../server/labels";
import { describeSidebar, findWorkspace, moveItems } from "../server/sidebar-ops";
import { NO_PROJECT } from "../shared/no-project";
import { DEFAULT_LAYOUT, DEFAULT_PREFERENCES } from "../shared/preferences";

const [H1, H2] = ["h1", "h2"];
const ref = (hostId: string, id: string) => ({ key: `${hostId}:${id}`, hostId, id });
const [loose1, loose2, other, inProject] = [ref(H1, "l1"), ref(H1, "l2"), ref(H2, "l3"), ref(H1, "w1")];
const none = (hostId: string) => ({ ref: { key: `none:${hostId}`, hostId }, viewKey: NO_PROJECT });
const project = { ref: { key: "h1:p", hostId: H1 }, viewKey: "a" };

const state = (patch: Partial<ListState> = {}): ListState => ({
  groupHosts: false,
  compareHosts: (a, b) => a.localeCompare(b),
  collapsed: new Set(),
  expanded: new Set(),
  activeKey: null,
  spacing: { project: 6, headerMargin: 2 },
  ...patch,
});

type Input = TreeInput<{ key: string; hostId: string }, RowItem>;
const input = (patch: Partial<Input> = {}): Input => ({
  // Out of place on purpose: the group is first whatever the order says.
  projects: [project, none(H1), none(H2)],
  facts: {
    rows: new Map([
      ["a", [inProject]],
      [NO_PROJECT, [loose1, loose2, other]],
    ]),
    indicators: new Map(),
  },
  groups: [],
  spaces: [],
  activeSpace: null,
  view: "default",
  nesting: "machineFirst",
  showGroups: true,
  singleRows: false,
  groupedItems: "groupOnly",
  multiHost: true,
  ordering: {
    order: { "projects:": ["project:a", `project:${NO_PROJECT}`] },
    sorts: {},
    globalSort: "manual",
    ranks: { newest: new Map(), recent: new Map() },
  },
  chats: [],
  ...patch,
});

const show = (entries: readonly Input["projects"][number][] | ReturnType<typeof buildTree>["machines"][number]["entries"]) =>
  entries.map((entry) =>
    "block" in entry ? `${entry.block.viewKey}: ${entry.block.rows.rows.map((row) => row.key).join(" ")}` : "?",
  );

describe("the No project group", () => {
  it("is one group on top, merged across machines, whatever the saved order", () => {
    const [list] = buildTree(input(), state()).machines;
    assert.deepEqual(show(list!.entries), [`${NO_PROJECT}: h1:l1 h1:l2 h2:l3`, "a: h1:w1"]);
  });

  it("is under each machine in By machine, also on a machine with nothing else", () => {
    const { machines } = buildTree(input({ view: "machine" }), state({ groupHosts: true }));
    assert.deepEqual(
      machines.map((machine) => [machine.hostId, show(machine.entries)]),
      [
        [H1, [`${NO_PROJECT}: h1:l1 h1:l2`, "a: h1:w1"]],
        [H2, [`${NO_PROJECT}: h2:l3`]],
      ],
    );
  });

  it("shows without any project, keeps its heading with one row, and is gone with none", () => {
    const rows = (list: RowItem[]) => ({ rows: new Map([[NO_PROJECT, list]]), indicators: new Map() });
    const alone = buildTree(input({ projects: [none(H1)], facts: rows([loose1]), singleRows: true }), state());
    const [entry] = alone.machines[0]!.entries;
    assert.ok(entry?.type === "project" && entry.single === null);
    assert.ok(treeIsEmpty(buildTree(input({ projects: [none(H1)], facts: rows([]) }), state())));
  });

  it("folds under one remembered key", () => {
    const fold = keys.project(NO_PROJECT);
    const tree = buildTree(input(), state({ collapsed: new Set([fold]) }));
    const [entry] = tree.machines[0]!.entries;
    assert.ok(entry?.type === "project" && entry.block.collapsed);
    assert.ok(treeDisclosures(tree).includes(fold));
  });

  it("leaves a workspace moved to a group to that group, first in the ungrouped rest", () => {
    const groups = [
      { id: "g", name: "g", color: "auto" as const, items: [{ kind: "workspace" as const, hostId: H1, workspaceId: "l1" }] },
    ];
    const tree = buildTree(input({ groups }), state());
    assert.deepEqual(tree.groups[0]!.entries.map((entry) => entry.type === "row" && entry.row.key), ["h1:l1"]);
    assert.deepEqual(show(tree.ungrouped!.entries), [`${NO_PROJECT}: h1:l2 h2:l3`, "a: h1:w1"]);
  });

  it("can be held by a Space, whole or one workspace", () => {
    const space = { id: "s", name: "s", color: "auto" as const, groupIds: [], projectKeys: [NO_PROJECT], items: [] };
    const held = (one: typeof space | (Omit<typeof space, "items"> & { items: { kind: "workspace"; hostId: string; workspaceId: string }[] })) =>
      [...allowedRowKeys(one, placesOf([one], []), input().facts)!];
    assert.deepEqual(held(space), ["h1:l1", "h1:l2", "h2:l3"]);
    const single = { kind: "workspace" as const, hostId: H1, workspaceId: "l2" };
    assert.deepEqual(held({ ...space, projectKeys: [], items: [single] }), ["h1:l2"]);
  });
});

describe("a workspace without a project", () => {
  it("has one view key on every host, which the project filter takes", () => {
    const store = new RuntimeStore();
    assert.equal(store.viewKey(H1, null), NO_PROJECT);
    assert.equal(store.viewKey(H2, null), NO_PROJECT);
    assert.equal(store.project(H1, null), null);
    const workspace = { hostId: H1, projectId: null, indicator: "done", labels: [] } as unknown as Workspace;
    assert.ok(isVisible(workspace, { ...DEFAULT_PREFERENCES, projectFilter: [NO_PROJECT] }, NO_PROJECT));
    assert.ok(!isVisible(workspace, { ...DEFAULT_PREFERENCES, projectFilter: ["a"] }, NO_PROJECT));
  });

  it("gets sample labels by title only", () => {
    const sample = makeSample(0);
    const workspaces = [{ ...sample.workspaces[0]!, project: null, projectId: null, projectDisplayName: null, labels: [] }];
    const rule = (match: "title" | "project", contains: string, label: string) => ({ id: label, match, contains, label, enabled: true });
    const values = {
      ...DEFAULT_PREFERENCES,
      features: { ...DEFAULT_PREFERENCES.features, labels: true },
      labelRules: [rule("title", "checkout", "by title"), rule("project", "storefront", "by project")],
    };
    assert.deepEqual(withSampleLabels({ ...sample, agents: [], workspaces }, values).workspaces[0]!.labels, ["by title"]);
  });
});

/** A daemon with one project workspace and one without a project. */
const daemon = (setLabel: (id: string, name: string) => void = () => {}) =>
  ({
    projects: { list: async () => ({ projects: [{ projectId: "p", projectKey: "a", projectDisplayName: "One" }] }) },
    workspaces: {
      list: async () => ({
        entries: [
          { id: "w1", name: "main", title: null, projectId: "p", projectDisplayName: "One", labels: [] },
          { id: "l1", name: "loose", title: "Loose null", projectId: null, projectDisplayName: null, labels: [] },
        ],
        pageInfo: { hasMore: false, nextCursor: null },
      }),
      ref: (id: string) => ({
        setMetadata: async () => {},
        setLabel: async (name: string) => setLabel(id, name),
      }),
    },
    agents: { list: async () => ({ entries: [], pageInfo: { hasMore: false, nextCursor: null } }) },
  }) as never;

describe("the agent tools and labels", () => {
  it("list, find and move a workspace without a project", async () => {
    const facts = await readFacts(daemon(), H1);
    const listed = describeSidebar(DEFAULT_LAYOUT, facts).projects;
    assert.deepEqual(listed.map((entry) => [entry.ref, entry.name, entry.workspaces.map((w) => w.ref)]), [
      [null, "No project", ["workspace:l1"]],
      ["project:p", "One", ["workspace:w1"]],
    ]);
    // What sidebar_pin and sidebar_label look the workspace up with.
    assert.equal(findWorkspace(facts, "workspace:l1")?.workspace.name, "Loose null");
    const groups = [{ id: "g", name: "Later", color: "auto" as const, items: [] }];
    const moved = moveItems({ ...DEFAULT_LAYOUT, groups }, { items: ["workspace:l1"], group: "Later" }, facts);
    assert.ok(moved.ok);
    assert.deepEqual(moved.layout.groups[0]!.items, [{ kind: "workspace", hostId: H1, workspaceId: "l1" }]);
    const whole = moveItems({ ...DEFAULT_LAYOUT, groups }, { items: ["project:null"], group: "Later" }, facts);
    assert.ok(!whole.ok);
  });

  it("matches a label rule on the title, never on the missing project", async () => {
    const set: string[] = [];
    const rule = (match: "title" | "project", label: string) => ({ id: label, match, contains: "null", label, enabled: true });
    const engine = createLabelEngine({
      settings: async () => ({
        rules: [rule("title", "by title"), rule("project", "by project")],
        flags: { status: false, reply: false, you: false, model: false },
      }),
      delayMs: 0,
      onError: (error) => assert.fail(String(error)),
    });
    engine.touch(daemon((id, name) => set.push(`${id} ${name}`)));
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.deepEqual(set, ["l1 by title"]);
  });
});

describe("archiving", () => {
  const sentence = "This workspace's folder contains 2 items that will be permanently deleted.";
  /** Paseo 0.22 with files in the workspace's folder: refuses until forced. */
  const handle = () => {
    const calls: unknown[] = [];
    return {
      calls,
      archive: async (options?: { force?: boolean }) => {
        calls.push(options);
        return options?.force
          ? { error: null, archivedAt: "now" }
          : { error: sentence, archivedAt: null, warnings: [{ message: sentence }] };
      },
    };
  };

  it("never forces by itself: Paseo's sentence comes back and nothing else is sent", async () => {
    const workspace = handle();
    assert.deepEqual(await archiveWorkspace(workspace), [sentence]);
    assert.deepEqual(workspace.calls, [undefined]);
  });

  it("forces once the person confirmed the sentence", async () => {
    const workspace = handle();
    assert.deepEqual(await archiveWorkspace(workspace, true), []);
    assert.deepEqual(workspace.calls, [{ force: true }]);
  });

  it("reports an error, and an older Paseo without warnings as archived", async () => {
    await assert.rejects(archiveWorkspace({ archive: async () => ({ error: "Busy" }) }), /Busy/);
    assert.deepEqual(await archiveWorkspace({ archive: async () => ({ error: null }) }), []);
  });

  it("archives several, and names the ones that failed or were refused", async () => {
    const wrapped = "Request failed: The folder is busy requestType=workspace.archive.request code=handler_error";
    const handles: Record<string, Parameters<typeof archiveWorkspace>[0]> = {
      good: { archive: async () => ({ error: null }) },
      broken: { archive: async () => Promise.reject(new Error(wrapped)) },
      asks: handle(),
      fine: { archive: async () => ({ error: null }) },
    };
    assert.deepEqual(await archiveSeveral(Object.keys(handles), (name) => handles[name]!, false), [
      { ref: "broken", warnings: [], error: "The folder is busy" },
      { ref: "asks", warnings: [sentence], error: null },
    ]);
  });
});

describe("errorText", () => {
  it("leaves out an id at the end, and nothing else", () => {
    assert.equal(errorText(new Error(`Workspace not found: wks_${"1a".repeat(8)}`)), "Workspace not found");
    assert.equal(errorText("Request failed: Agent not found: 00000000-1111-2222-3333-444444444444 requestType=a.b code=c"), "Agent not found");
    for (const kept of ["Can't read: package_name", "Unknown branch: fix_login", "Folder is busy: /srv/wks_1/a.txt", "Port in use: 6767"])
      assert.equal(errorText(kept), kept);
  });
});

describe("a row that fails to draw", () => {
  it("shows its fallback, logs an error once, and draws again when its data changes", (t) => {
    const log = t.mock.method(console, "error", () => {});
    const data = { name: "one" };
    const props = { data, fallback: "fallback", children: "row" };
    const row = new RowBoundary(props);
    assert.equal(row.render(), "row");
    row.state = { ...row.state, ...RowBoundary.getDerivedStateFromError() };
    row.componentDidCatch(new Error("no project"));
    row.componentDidCatch(new Error("no project"));
    assert.equal(row.render(), "fallback");
    assert.equal(log.mock.callCount(), 1);
    assert.equal(RowBoundary.getDerivedStateFromProps(props, row.state), null);
    row.state = RowBoundary.getDerivedStateFromProps({ ...props, data: { name: "two" } }, row.state)!;
    assert.equal(row.render(), "row");
  });
});
