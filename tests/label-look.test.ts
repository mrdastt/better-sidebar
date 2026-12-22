import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveLabel, rowLabels } from "../shared/label-look";
import { DEFAULT_PREFERENCES } from "../shared/preferences";

const values = {
  appearance: { ...DEFAULT_PREFERENCES.appearance, tagStyle: "dot" as const },
  labelColors: { urgent: "red" as const },
  labelStyles: {
    urgent: { style: "outline" as const, icon: "Ban" },
    review: { style: "default" as const, icon: "Eye" },
  },
};

describe("label look", () => {
  it("uses a label's own style, else the default style, and its chosen colour or none", () => {
    assert.deepEqual(resolveLabel("Urgent", values), {
      name: "Urgent",
      key: "urgent",
      style: "outline",
      color: "red",
      icon: "Ban",
    });
    assert.deepEqual(resolveLabel("review", values), {
      name: "review",
      key: "review",
      style: "dot",
      color: null,
      icon: "Eye",
    });
    assert.deepEqual(resolveLabel("idea", values), {
      name: "idea",
      key: "idea",
      style: "dot",
      color: null,
    });
  });

  it("draws every label in the default style, neutral, while the Labels feature is off", () => {
    assert.deepEqual(resolveLabel("Urgent", values, false), {
      name: "Urgent",
      key: "urgent",
      style: "dot",
      color: null,
    });
  });

  it("shows two labels on a row and counts the rest", () => {
    assert.deepEqual(rowLabels(["a"]), { shown: ["a"], more: 0 });
    assert.deepEqual(rowLabels(["a", "b"]), { shown: ["a", "b"], more: 0 });
    assert.deepEqual(rowLabels(["a", "b", "c", "d", "e"]), { shown: ["a", "b"], more: 3 });
  });
});
