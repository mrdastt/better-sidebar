import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { layoutSettings } from "../shared/preferences";
import { spaceBarLook } from "../client/space-bar-model";
import { emojiClusters } from "../shared/icons";

const layout = (values: unknown) => layoutSettings.schema.parse(values);

describe("space icon and Spaces bar setting", () => {
  it("keeps one emoji and drops a damaged icon without losing the space", () => {
    const next = layout({
      spaces: [
        { id: "a", name: "Work", icon: "💼" },
        { id: "b", name: "Home", icon: "not an emoji" },
        { id: "c", name: "Lab", icon: 42 },
        { id: "d", name: "Plain" },
      ],
    });
    assert.deepEqual(
      next.spaces.map((space) => [space.id, space.icon]),
      [["a", "💼"], ["b", undefined], ["c", undefined], ["d", undefined]],
    );
  });

  it("defaults the bar to Dots and reads a damaged value as Dots", () => {
    assert.equal(layout({}).spacesBar, "dots");
    assert.equal(layout({ spacesBar: "icons" }).spacesBar, "icons");
    assert.equal(layout({ spacesBar: "huge" }).spacesBar, "dots");
  });
});

describe("spaceBarLook", () => {
  const rest = { hovered: false, touch: false };
  it("shows a space without an icon as its dot in every mode", () => {
    for (const mode of ["dots", "icons"] as const)
      for (const bar of [rest, { hovered: true, touch: false }, { hovered: false, touch: true }])
        assert.equal(spaceBarLook(mode, { hasIcon: false, active: true }, bar), "dot");
  });

  it("resting Dots shows only the active space's icon", () => {
    assert.equal(spaceBarLook("dots", { hasIcon: true, active: true }, rest), "icon");
    assert.equal(spaceBarLook("dots", { hasIcon: true, active: false }, rest), "dot");
  });

  it("a hovered bar, touch, or Icons mode shows every icon", () => {
    const item = { hasIcon: true, active: false };
    assert.equal(spaceBarLook("dots", item, { hovered: true, touch: false }), "icon");
    assert.equal(spaceBarLook("dots", item, { hovered: false, touch: true }), "icon");
    assert.equal(spaceBarLook("icons", item, rest), "icon");
  });
});

describe("emojiClusters (no Intl.Segmenter)", () => {
  it("keeps variation selectors, ZWJ sequences, skin tones, keycaps and flags whole", () => {
    for (const emoji of ["❤️", "👨‍💻", "👍🏽", "1️⃣", "🇳🇱", "🏳️‍🌈"])
      assert.deepEqual(emojiClusters(emoji), [emoji], emoji);
  });
  it("splits two pictures and two flags apart", () => {
    assert.deepEqual(emojiClusters("🚀🔥"), ["🚀", "🔥"]);
    assert.deepEqual(emojiClusters("🇳🇱🇩🇪"), ["🇳🇱", "🇩🇪"]);
  });
});
