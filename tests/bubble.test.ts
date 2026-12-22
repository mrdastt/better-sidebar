import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bubbleHeight, bubblePath, placeBubble, tailPath } from "../client/bubble";
import { hoverCard } from "../client/ui/tokens";

const height = bubbleHeight();
const sidebar = { x: 0, y: 0, width: 280, height: 800 };
const wide = { width: 1200, height: 800 };
const tight = { width: 320, height: 800 };
const row = (top: number) => ({ top, bottom: top + 36 });

describe("hover callout geometry", () => {
  it("keeps a compact fixed height", () => {
    assert.ok(hoverCard.width >= 220 && hoverCard.width <= 240);
    assert.ok(height >= 95 && height <= 120);
  });

  it("places to the right of the sidebar, vertically centred on the row, with a left tail", () => {
    const place = placeBubble({ row: row(300), x: 120, sidebar, viewport: wide, height });
    assert.equal(place.side, "right");
    assert.equal(place.left, sidebar.width + hoverCard.gap);
    assert.equal(place.top, 318 - height / 2);
    assert.equal(place.boxWidth, hoverCard.width + hoverCard.tail.height);
    assert.equal(place.boxHeight, height);
    assert.equal(place.tipX, 0);
    assert.equal(place.tipY, height / 2);
  });

  it("clamps vertically to the viewport and slides the left tail off the rounded corners", () => {
    const top = placeBubble({ row: row(4), x: 120, sidebar, viewport: wide, height });
    assert.equal(top.side, "right");
    assert.equal(top.top, hoverCard.margin);
    assert.ok(top.tailAt >= hoverCard.radius + hoverCard.tail.half);
    const bottom = placeBubble({ row: row(760), x: 120, sidebar, viewport: wide, height });
    assert.equal(bottom.side, "right");
    assert.equal(bottom.top + height, wide.height - hoverCard.margin);
    assert.ok(bottom.tailAt <= height - hoverCard.radius - hoverCard.tail.half);
  });

  it("falls back above the row inside the sidebar when there is no room on the right", () => {
    const place = placeBubble({ row: row(500), x: 120, sidebar, viewport: tight, height });
    assert.equal(place.side, "above");
    assert.equal(place.top + place.boxHeight, 500 - hoverCard.gap);
    assert.equal(place.left + place.tipX, 120);
    assert.equal(place.tipY, place.boxHeight);
  });

  it("falls back below the row near the top when there is no room on the right", () => {
    const place = placeBubble({ row: row(40), x: 120, sidebar, viewport: tight, height });
    assert.equal(place.side, "below");
    assert.equal(place.top, 76 + hoverCard.gap);
    assert.equal(place.tipY, 0);
  });

  it("keeps fallback placement inside the sidebar and narrows on a narrow sidebar", () => {
    const narrow = { x: 0, y: 0, width: 200, height: 800 };
    const place = placeBubble({ row: row(500), x: 100, sidebar: narrow, viewport: { width: 200, height: 800 }, height });
    assert.equal(place.side, "above");
    assert.equal(place.width, 200 - 2 * hoverCard.margin);
    const edge = placeBubble({ row: row(500), x: 278, sidebar, viewport: tight, height });
    assert.equal(edge.left + edge.width, sidebar.width - hoverCard.margin);
    assert.ok(edge.tailAt <= edge.width - hoverCard.radius - hoverCard.tail.half);
  });
});

describe("hover callout outline", () => {
  it("puts the tail tip at the active edge for right, above and below placements", () => {
    const right = placeBubble({ row: row(300), x: 120, sidebar, viewport: wide, height });
    assert.ok(tailPath(right).includes(`0,${right.tipY}`));
    assert.ok(bubblePath(right, 0.5).includes(`0.5,${right.tipY}`));

    const above = placeBubble({ row: row(500), x: 120, sidebar, viewport: tight, height });
    assert.ok(tailPath(above).includes(`${above.tipX},${above.boxHeight}`));

    const below = placeBubble({ row: row(40), x: 120, sidebar, viewport: tight, height });
    assert.ok(tailPath(below).includes(`${below.tipX},0`));
  });
});
