import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_PREFERENCES, LAYOUT_PRESETS, type SidebarPreferences } from "../shared/preferences";
import { forgetPresetTweaks, presetChanged, presetPatch, STOCK_ROW_ITEMS } from "../shared/presets";

const apply = (values: SidebarPreferences, preset: (typeof LAYOUT_PRESETS)[number], fresh = false) => ({
  ...values,
  ...presetPatch(preset, values, fresh),
});

describe("presets", () => {
  it("start a new user on the Paseo preset, unchanged", () => {
    assert.equal(DEFAULT_PREFERENCES.layoutPreset, "paseo");
    assert.equal(presetChanged(DEFAULT_PREFERENCES), false);
    assert.deepEqual(DEFAULT_PREFERENCES.rowItems, STOCK_ROW_ITEMS);
  });

  it("set view, features and look together, and read as unchanged right after", () => {
    for (const preset of LAYOUT_PRESETS) {
      const values = apply(DEFAULT_PREFERENCES, preset);
      assert.equal(values.layoutPreset, preset);
      assert.equal(presetChanged(values), false, preset);
    }
    const dense = apply(DEFAULT_PREFERENCES, "dense");
    assert.equal(dense.appearance.rowStyle, "compact");
    assert.equal(dense.appearance.size, 90);
    const organised = apply(DEFAULT_PREFERENCES, "organised");
    assert.equal(organised.view, "machine");
    assert.ok(organised.features.groups && organised.features.tree);
    assert.equal(apply(DEFAULT_PREFERENCES, "triage").view, "status");
  });

  it("notice a tweak after a preset", () => {
    const values = apply(DEFAULT_PREFERENCES, "organised");
    assert.equal(presetChanged({ ...values, features: { ...values.features, spaces: true } }), true);
    assert.equal(presetChanged({ ...values, appearance: { ...values.appearance, size: 110 } }), true);
  });

  it("never touch groups, spaces, order or chosen colours", () => {
    const mine = {
      ...DEFAULT_PREFERENCES,
      projectColors: { repo: "teal" as const },
      order: { pinned: ["a"] },
    };
    for (const preset of LAYOUT_PRESETS) {
      const patch = presetPatch(preset, mine);
      for (const key of ["groups", "spaces", "order", "sorts", "projectColors", "labelRules", "labelColors"])
        assert.ok(!(key in patch), `${preset} sets ${key}`);
    }
  });

  it("leave the chosen status line alone", () => {
    const mine = { ...DEFAULT_PREFERENCES, appearance: { ...DEFAULT_PREFERENCES.appearance, statusLine: "all" as const } };
    assert.equal(presetChanged(mine), false);
    for (const preset of LAYOUT_PRESETS) assert.equal(apply(mine, preset, true).appearance.statusLine, "all", preset);
  });

  it("keep each preset's tweaks while another is in use, and forget them on Reset", () => {
    const paseo = apply(DEFAULT_PREFERENCES, "paseo");
    const tweaked = { ...paseo, appearance: { ...paseo.appearance, size: 120 }, features: { ...paseo.features, spaces: true } };
    const organised = apply(tweaked, "organised");
    assert.equal(organised.appearance.size, 100);
    assert.equal(organised.features.spaces, false);
    assert.deepEqual(organised.presetTweaks.paseo, { features: { spaces: true }, appearance: { size: 120 } });
    const back = apply(organised, "paseo");
    assert.equal(back.appearance.size, 120);
    assert.equal(back.features.spaces, true);
    assert.equal(presetChanged(back), true);
    assert.equal(back.presetTweaks.paseo, undefined);
    // Reset on the Paseo card while away, then return: Paseo's own values.
    const forgot = { ...organised, ...forgetPresetTweaks("paseo", organised) };
    const plain = apply(forgot, "paseo");
    assert.equal(plain.appearance.size, 100);
    assert.equal(presetChanged(plain), false);
    // Back to Paseo from a tweaked Paseo: its own values, nothing kept.
    const fresh = apply(back, "paseo", true);
    assert.equal(presetChanged(fresh), false);
    assert.deepEqual(fresh.presetTweaks, {});
  });

  it("read a stored layout without saved tweaks as having none", () => {
    assert.deepEqual(DEFAULT_PREFERENCES.presetTweaks, {});
  });
});
