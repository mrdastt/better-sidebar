import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  DEFAULT_LAYOUT,
  DEFAULT_PREFERENCES,
  HOST_COLOR_NAMES,
  PROJECT_COLOR_NAMES,
  combine,
  devicePart,
  deviceSettings,
  layoutPart,
  layoutSettings,
} from "../shared/preferences";
import { effective } from "../client/features";

const layout = (values: unknown) => layoutSettings.schema.parse(values);
const device = (values: unknown) => deviceSettings.schema.parse(values);

describe("settings documents", () => {
  it("keeps the layout on the host and folds and filters on the device", () => {
    assert.equal(layoutSettings.scope, "host");
    assert.equal(deviceSettings.scope, "device");
    assert.ok("appearance" in DEFAULT_LAYOUT);
    assert.equal("collapsed" in DEFAULT_LAYOUT, false);
  });

  it("splits a patch into its device and shared parts", () => {
    const patch = { view: "status" as const, collapsed: ["pinned"] };
    assert.deepEqual(layoutPart(patch), { view: "status" });
    assert.deepEqual(devicePart(patch), { collapsed: ["pinned"] });
  });

  it("shows the shared layout by default", () => {
    const values = combine(layout({ view: "status" }), device({ collapsed: ["pinned"] }));
    assert.equal(values.view, "status");
    assert.deepEqual(values.collapsed, ["pinned"]);
    assert.equal("deviceOnly" in values, false);
  });

  it("shows this device's own layout when This device only is on", () => {
    const own = layout({ view: "machine", appearance: { size: 90 } });
    const values = combine(layout({ view: "status" }), device({ deviceOnly: true, local: own }));
    assert.equal(values.view, "machine");
    assert.equal(values.appearance.size, 90);
  });

  it("falls back to the shared layout when the device copy is missing or damaged", () => {
    const stored = device({ deviceOnly: true, local: { appearance: "nope", titleSource: 7 } });
    assert.equal(stored.local, null);
    assert.equal(combine(layout({ view: "status" }), stored).view, "status");
  });

  it("defaults to machine headings when two or more machines show", () => {
    assert.equal(DEFAULT_PREFERENCES.headings, "auto");
  });
});

describe("appearance settings", () => {
  it("defaults to Paseo's colours at Size 100", () => {
    assert.deepEqual(DEFAULT_PREFERENCES.appearance, {
      preset: "paseo",
      size: 100,
      tagStyle: "tag",
      guides: "thin",
      timeFormat: "relative",
      rowStyle: "paseo",
      marks: "paseo",
      statusLine: "icon",
      tagPlace: "below",
      chatRows: "both",
      groupTile: "stack",
      groupCard: true,
      hoverCard: true,
    });
    assert.deepEqual(DEFAULT_PREFERENCES.hostOverrides, {});
    assert.deepEqual(DEFAULT_PREFERENCES.projectColors, {});
  });

  it("falls back per field on unknown stored values", () => {
    const next = layoutSettings.schema.parse({
      appearance: { preset: "neon", density: "compact" },
      hostOverrides: { srv_a: { name: "Mini", color: "magenta", icon: "toaster" } },
      projectColors: { repo: "magenta", ok: "teal" },
    });
    assert.equal(next.appearance.preset, "paseo");
    // Density became Size: Compact is 90.
    assert.equal(next.appearance.size, 90);
    assert.deepEqual(next.hostOverrides.srv_a, { color: "auto", icon: "auto" });
    assert.deepEqual(next.projectColors, { ok: "teal" });
  });

  it("turns the old Compact row style into One-line rows at Size 90", () => {
    const one = layoutSettings.schema.parse({ appearance: { rowStyle: "compact" } });
    assert.equal(one.appearance.rowStyle, "compact");
    assert.equal(one.appearance.size, 90);
    const stock = layoutSettings.schema.parse({ appearance: { rowStyle: "paseo", density: "comfortable" } });
    assert.equal(stock.appearance.size, 110);
    assert.equal(layoutSettings.schema.parse({ appearance: { size: 117 } }).appearance.size, 115);
    assert.equal(layoutSettings.schema.parse({ appearance: { size: 300 } }).appearance.size, 130);
  });
});

describe("damaged settings", () => {
  it("drops only the bad host entry and keeps the others", () => {
    const next = layoutSettings.schema.parse({
      hostOverrides: { a: { name: "Mini", color: "coral", icon: "gpu" }, b: null },
    });
    assert.deepEqual(next.hostOverrides, { a: { color: "coral", icon: "gpu" } });
  });

  it("falls back to default appearance instead of invalidating the document", () => {
    const parsed = layoutSettings.schema.safeParse({ appearance: null, view: "status" });
    assert.ok(parsed.success);
    assert.equal(parsed.data.view, "status");
    assert.equal(parsed.data.appearance.size, 100);
  });
});

describe("color choices", () => {
  it("offers hosts eight colors of their own", () => {
    assert.equal(HOST_COLOR_NAMES.length, 8);
    assert.equal(PROJECT_COLOR_NAMES.length, 16);
  });

  it("gives hosts every colour and custom ones, and turns an unknown one back to auto", () => {
    const next = layoutSettings.schema.parse({
      hostOverrides: {
        a: { color: "teal", icon: "gpu" },
        b: { color: "#12abef", icon: "auto" },
        c: { color: "magenta", icon: "gpu" },
      },
    });
    assert.deepEqual(next.hostOverrides.a, { color: "teal", icon: "gpu" });
    assert.deepEqual(next.hostOverrides.b, { color: "#12abef", icon: "auto" });
    assert.deepEqual(next.hostOverrides.c, { color: "auto", icon: "gpu" });
  });

  it("keeps a new project color and drops an unknown one", () => {
    const next = layoutSettings.schema.parse({
      projectColors: { web: "cyan", api: "magenta", app: "#a1b2c3", bad: "#zzz" },
    });
    assert.deepEqual(next.projectColors, { web: "cyan", app: "#a1b2c3" });
  });
});

describe("groups, spaces and views", () => {
  it("defaults to the Default view with every feature off (the Paseo preset)", () => {
    assert.equal(DEFAULT_LAYOUT.view, "default");
    const on = Object.entries(DEFAULT_LAYOUT.features).filter(([, value]) => value);
    assert.deepEqual(on, []);
    assert.equal(DEFAULT_LAYOUT.headings, "auto");
    assert.equal(DEFAULT_LAYOUT.nesting, "machineFirst");
    assert.equal(DEFAULT_LAYOUT.groupedItems, "groupOnly");
    assert.deepEqual(DEFAULT_LAYOUT.groups, []);
    assert.deepEqual(DEFAULT_LAYOUT.spaces, []);
    assert.equal(DEFAULT_PREFERENCES.activeSpace, null);
  });

  it("maps a saved grouping to a view", () => {
    assert.equal(layout({ grouping: "project" }).view, "machine");
    assert.equal(layout({ grouping: "status" }).view, "status");
    assert.equal(layout({ grouping: "status", view: "group" }).view, "default");
  });

  it("falls back per field on an unknown value", () => {
    const parsed = layout({ view: "tree", nesting: 3, groupedItems: null });
    assert.equal(parsed.view, "default");
    assert.equal(parsed.nesting, "machineFirst");
    assert.equal(parsed.groupedItems, "groupOnly");
  });

  it("drops damaged groups, items and duplicates one by one", () => {
    const parsed = layout({
      groups: [
        {
          id: "a",
          name: "Work",
          color: "chartreuse",
          icon: "",
          items: [
            { kind: "project", hostId: "h1", viewKey: "p" },
            { kind: "project", hostId: "h1", viewKey: "p" },
            { kind: "workspace", hostId: "h1", workspaceId: "w" },
            { kind: "chat", hostId: "h2", agentId: "c" },
            { kind: "chat", hostId: "h2" },
            { kind: "folder", hostId: "h2" },
            "nope",
          ],
        },
        { id: "a", name: "Duplicate id", items: [] },
        { id: "b", name: "  ", items: [] },
        { name: "No id" },
        42,
        { id: "c", name: "Plain" },
      ],
    });
    assert.deepEqual(
      parsed.groups.map((group) => group.id),
      ["a", "c"],
    );
    assert.equal(parsed.groups[0].color, "auto");
    assert.equal(parsed.groups[0].icon, undefined);
    assert.deepEqual(
      parsed.groups[0].items.map((item) => item.kind),
      ["project", "workspace", "chat"],
    );
    assert.deepEqual(parsed.groups[1].items, []);
  });

  it("keeps a good document when groups or spaces are not lists", () => {
    const parsed = layout({ groups: "oops", spaces: { a: 1 }, view: "flat" });
    assert.deepEqual(parsed.groups, []);
    assert.deepEqual(parsed.spaces, []);
    assert.equal(parsed.view, "flat");
  });

  it("drops damaged spaces and ids inside them", () => {
    const parsed = layout({
      spaces: [
        { id: "s1", name: "Work", color: "red", groupIds: ["a", 3, ""], projectKeys: ["k", null] },
        { id: "s2" },
        { id: "s1", name: "Again" },
      ],
    });
    assert.equal(parsed.spaces.length, 1);
    assert.deepEqual(parsed.spaces[0].groupIds, ["a"]);
    assert.deepEqual(parsed.spaces[0].projectKeys, ["k"]);
  });

  it("keeps the active space on the device, not in the shared layout", () => {
    assert.deepEqual(devicePart({ activeSpace: "s1" }), { activeSpace: "s1" });
    assert.deepEqual(layoutPart({ activeSpace: "s1" }), {});
    assert.equal(device({ activeSpace: 5 }).activeSpace, null);
  });
});

describe("features", () => {
  it("turns on what an older document already uses, and nothing else", () => {
    const parsed = layout({
      view: "machine",
      groups: [{ id: "g", name: "Work", items: [] }],
      spaces: [],
      singleRows: false,
      autoLabels: { status: false, reply: true },
    });
    assert.deepEqual(parsed.features, {
      groups: true,
      spaces: false,
      labels: true,
      tree: false,
      headings: true,
      singleRows: false,
      inbox: false,
      statusChips: false,
      olderFold: false,
      stickyHeaders: false,
    });
    assert.equal(parsed.view, "machine");
  });

  it("makes the Group view Default with Groups on", () => {
    const parsed = layout({ view: "group", groups: [] });
    assert.equal(parsed.view, "default");
    assert.equal(parsed.features.groups, true);
  });

  it("keeps host headings off as machine headings off", () => {
    assert.equal(layout({ view: "flat", rowItems: { host: false } }).features.headings, false);
    assert.equal(layout({ view: "flat", rowItems: { host: true } }).features.headings, true);
  });

  it("leaves saved features alone", () => {
    const parsed = layout({ groups: [{ id: "g", name: "G" }], features: { groups: false } });
    assert.equal(parsed.features.groups, false);
    assert.equal(parsed.features.tree, false);
  });
});

describe("a saved layout from an older version", () => {
  const stored = JSON.parse(
    readFileSync(new URL("./fixtures/saved-layout.json", import.meta.url), "utf8"),
  ) as { values: Record<string, unknown> };
  const raw = stored.values;
  const parsed = layout(raw);

  it("loads with nothing lost", () => {
    assert.equal(parsed.view, "flat");
    // Single items came in 0.9.0; everything the file held is as it was.
    assert.deepEqual(parsed.spaces, (raw.spaces as object[]).map((space) => ({ ...space, items: [] })));
    assert.deepEqual(parsed.groups, raw.groups);
    assert.deepEqual(parsed.order, raw.order);
    assert.deepEqual(parsed.sorts, raw.sorts);
    assert.equal(parsed.pinnedGrouping, "machine");
    assert.equal(parsed.nestByFolder, true);
    assert.deepEqual(parsed.autoLabels, raw.autoLabels);
    assert.deepEqual(parsed.agentPermissions, raw.agentPermissions);
    // The old Default palette is gone: its preset reads as Soft, the rest is kept.
    const stored = raw.appearance as Record<string, unknown>;
    assert.equal(stored.preset, "default");
    // A stored layout with no row style or mark choice gets Paseo's; its density became Size.
    const { density: _density, ...kept } = stored;
    assert.deepEqual(parsed.appearance, {
      ...kept,
      preset: "soft",
      size: 100,
      rowStyle: "paseo",
      marks: "paseo",
      statusLine: "icon",
      tagPlace: "below",
      chatRows: "both",
      groupTile: "stack",
      groupCard: true,
      hoverCard: true,
    });
    assert.deepEqual(parsed.projectColors, raw.projectColors);
    assert.deepEqual(parsed.hostOverrides, raw.hostOverrides);
  });

  it("turns on the features it uses: spaces, labels, headings and single rows", () => {
    assert.deepEqual(
      Object.entries(parsed.features)
        .filter(([, on]) => on)
        .map(([name]) => name),
      ["spaces", "labels", "headings", "singleRows"],
    );
    assert.equal(parsed.headings, "auto");
  });

  it("stays valid JSON and reads back the same", () => {
    const again = layout(JSON.parse(JSON.stringify(parsed)));
    assert.deepEqual(again, parsed);
  });

  it("drops the unknown `stamps` key of an older layout", () => {
    const older = layout({ ...raw, stamps: { order: 1765500000000, layout: 1765500000001 } });
    assert.deepEqual(older, parsed);
    assert.equal("stamps" in older, false);
  });
});

describe("effective features", () => {
  const values = (patch: Partial<typeof DEFAULT_PREFERENCES> = {}) => ({
    ...DEFAULT_PREFERENCES,
    ...patch,
  });

  it("shows machine headings only with two machines, unless set to always", () => {
    const on = { ...DEFAULT_PREFERENCES.features, headings: true };
    assert.equal(effective(values({ features: on }), false).headings, false);
    assert.equal(effective(values({ features: on }), true).headings, true);
    assert.equal(effective(values({ features: on, headings: "on" }), false).headings, true);
    const off = { ...DEFAULT_PREFERENCES.features, headings: false };
    assert.equal(effective(values({ features: off, headings: "on" }), true).headings, false);
  });

  it("ignores the active space while Spaces is off", () => {
    assert.equal(effective(values({ activeSpace: "s1" }), false).activeSpace, null);
    const spaces = { ...DEFAULT_PREFERENCES.features, spaces: true };
    assert.equal(effective(values({ features: spaces, activeSpace: "s1" }), false).activeSpace, "s1");
  });
});
