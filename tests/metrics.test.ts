import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { metricsFor } from "../client/ui/metrics";

describe("row metrics", () => {
  it("match Paseo's own sidebar at 100% on pointer layouts", () => {
    const { paseo, rowGap, chatMinHeight, moreMinHeight, slot, tile, indent, guideX, rowRadius, mark, font, line, ...sizes } =
      metricsFor(false);
    assert.equal(paseo, true);
    assert.equal(rowGap, 2);
    assert.equal(tile, 16);
    assert.equal(mark, 6);
    assert.deepEqual(font, { row: 14, chat: 13, meta: 12, head: 12, micro: 11 });
    assert.deepEqual(line, { row: 20, meta: 16 });
    assert.deepEqual(sizes, {
      rowMinHeight: 36,
      rowPaddingY: 8,
      projectRowPaddingY: 8,
      headerMinHeight: 36,
      headerPaddingY: 8,
      projectHeaderMinHeight: 40,
      projectHeaderPaddingY: 8,
      headerMargin: 4,
      projectSpacing: 12,
      statusSpacing: 12,
    });
  });

  it("grow text and its lines with Paseo's interface size, and leave tiles and row heights", () => {
    const big = metricsFor(false, false, 100, 21);
    assert.equal(big.rowMinHeight, 36);
    assert.equal(big.tile, 16);
    assert.deepEqual(big.font, { row: 21, chat: 19.5, meta: 18, head: 18, micro: 16.5 });
    assert.deepEqual(big.line, { row: 30, meta: 24 });
  });

  it("keep stock's lines for smaller text", () => {
    const small = metricsFor(false, false, 100, 11);
    assert.ok(small.font.row < 14);
    assert.deepEqual(small.line, { row: 20, meta: 16 });
  });

  it("scale rows, text, tiles and marks together with Size", () => {
    const small = metricsFor(false, false, 80);
    const large = metricsFor(false, false, 130);
    assert.ok(small.rowMinHeight < 36 && large.rowMinHeight > 36);
    assert.ok(small.tile < 16 && large.tile > 16);
    assert.ok(small.font.row < 14 && large.font.row > 14);
    assert.ok(small.mark <= 6 && large.mark > 6);
  });

  it("keep a 44 tap height on touch at every Size", () => {
    for (const size of [80, 100, 130]) {
      const touch = metricsFor(true, false, size);
      assert.ok(touch.rowMinHeight >= 44);
      assert.ok(touch.headerMinHeight >= 44);
      assert.ok(touch.projectHeaderMinHeight >= 44);
    }
  });

  it("give One-line rows one rhythm with no gaps between blocks", () => {
    const one = metricsFor(false, true);
    assert.equal(one.paseo, false);
    assert.equal(one.rowMinHeight, 36);
    assert.equal(one.projectHeaderMinHeight, 36);
    assert.equal(one.rowGap, 0);
    assert.equal(one.projectSpacing, 0);
    assert.equal(one.headerMargin, 0);
    assert.ok(metricsFor(false, true, 90).rowMinHeight < 36);
  });
});
