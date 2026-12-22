// The hover callout's geometry: its fixed height, where it sits beside the sidebar (or falls back
// above/below inside it), and its outline. Pure maths, shared by client/floating.tsx and tests.
import { hoverCard } from "./ui/tokens";

const { pad, rows, gaps, tail } = hoverCard;

/** The body's height: the compact template's rows and gaps, the same for every workspace. */
export function bubbleHeight(): number {
  const chats = hoverCard.chats * rows.slot + (hoverCard.chats - 1) * gaps.slot;
  return (
    2 * pad.y +
    rows.title + // title + status/time
    gaps.title +
    rows.line + // project · machine (+ inline labels)
    gaps.line +
    rows.line + // git + pull request
    gaps.divider +
    1 + // hairline
    gaps.divider +
    chats
  );
}

export type BubbleSide = "right" | "above" | "below";

export interface Placement {
  side: BubbleSide;
  /** Top-left of the bubble box (including its tail) in the layer's coordinates. */
  left: number;
  top: number;
  /** Body width and height (excluding the tail). */
  width: number;
  height: number;
  /** Total box width and height (including the tail). */
  boxWidth: number;
  boxHeight: number;
  /** Body offset inside the box. */
  bodyX: number;
  bodyY: number;
  /** Tail tip coordinates inside the box (also the scale transform-origin). */
  tipX: number;
  tipY: number;
  /** Tail centre along its edge: y for "right", x for "above"/"below". */
  tailAt: number;
}

/**
 * Places the callout to the right of the sidebar, vertically centred on the row with its tail
 * pointing left at it. Falls back to above/below inside the sidebar only when there is no room
 * on the right. All coordinates share one space (window when portaled, sidebar otherwise).
 */
export function placeBubble({
  row,
  x,
  sidebar,
  viewport,
  height,
}: {
  row: { top: number; bottom: number };
  x: number;
  sidebar: { x: number; y: number; width: number; height: number };
  viewport: { width: number; height: number };
  height: number;
}): Placement {
  const { margin, gap, radius } = hoverCard;
  const sideBoxWidth = hoverCard.width + tail.height;
  const rightLeft = sidebar.x + sidebar.width + gap;
  if (rightLeft + sideBoxWidth + margin <= viewport.width && height + 2 * margin <= viewport.height) {
    const rowMid = (row.top + row.bottom) / 2;
    const top = Math.max(margin, Math.min(rowMid - height / 2, viewport.height - height - margin));
    const minTail = radius + tail.half;
    const maxTail = Math.max(minTail, height - radius - tail.half);
    const tailAt = Math.max(minTail, Math.min(rowMid - top, maxTail));
    return {
      side: "right",
      left: rightLeft,
      top,
      width: hoverCard.width,
      height,
      boxWidth: sideBoxWidth,
      boxHeight: height,
      bodyX: tail.height,
      bodyY: 0,
      tipX: 0,
      tipY: tailAt,
      tailAt,
    };
  }

  const width = Math.max(0, Math.min(hoverCard.width, sidebar.width - 2 * margin));
  const totalHeight = height + tail.height;
  const minTail = radius + tail.half;
  const maxTail = Math.max(minTail, width - radius - tail.half);
  const left = Math.max(
    sidebar.x + margin,
    Math.min(x - tail.inset, sidebar.x + sidebar.width - width - margin),
  );
  const above = row.top - gap - totalHeight >= sidebar.y + margin;
  const top = above
    ? row.top - gap - totalHeight
    : Math.max(
        sidebar.y + margin,
        Math.min(row.bottom + gap, sidebar.y + sidebar.height - totalHeight - margin),
      );
  const tailAt = Math.max(minTail, Math.min(x - left, maxTail));
  return {
    side: above ? "above" : "below",
    left,
    top,
    width,
    height,
    boxWidth: width,
    boxHeight: totalHeight,
    bodyX: 0,
    bodyY: above ? 0 : tail.height,
    tipX: tailAt,
    tipY: above ? totalHeight : 0,
    tailAt,
  };
}

const n = (value: number) => Math.round(value * 100) / 100;

/**
 * The outline as an SVG path in the box's coordinates: a rounded rectangle with one soft tail on
 * the active edge (`left` for side="right", `bottom` for "above", `top` for "below"). `inset`
 * pulls the outline in, half a pixel for a crisp hairline.
 */
export function bubblePath(place: Placement, inset = 0): string {
  const { side, bodyX, bodyY, width, height, tailAt: t } = place;
  const r = hoverCard.radius - inset;
  const x0 = bodyX + inset;
  const x1 = bodyX + width - inset;
  const y0 = bodyY + inset;
  const y1 = bodyY + height - inset;
  const { half, height: len, tip } = tail;
  const shoulder = half * 0.45;
  const parts: string[] = [`M${n(x0 + r)},${n(y0)}`];

  if (side === "below") {
    const point = y0 - len;
    parts.push(
      `L${n(t - half)},${n(y0)}`,
      `C${n(t - shoulder)},${n(y0)} ${n(t - tip)},${n(point)} ${n(t)},${n(point)}`,
      `C${n(t + tip)},${n(point)} ${n(t + shoulder)},${n(y0)} ${n(t + half)},${n(y0)}`,
    );
  }
  parts.push(
    `L${n(x1 - r)},${n(y0)}`,
    `A${n(r)},${n(r)} 0 0 1 ${n(x1)},${n(y0 + r)}`,
    `L${n(x1)},${n(y1 - r)}`,
    `A${n(r)},${n(r)} 0 0 1 ${n(x1 - r)},${n(y1)}`,
  );

  if (side === "above") {
    const point = y1 + len;
    parts.push(
      `L${n(t + half)},${n(y1)}`,
      `C${n(t + shoulder)},${n(y1)} ${n(t + tip)},${n(point)} ${n(t)},${n(point)}`,
      `C${n(t - tip)},${n(point)} ${n(t - shoulder)},${n(y1)} ${n(t - half)},${n(y1)}`,
    );
  }
  parts.push(
    `L${n(x0 + r)},${n(y1)}`,
    `A${n(r)},${n(r)} 0 0 1 ${n(x0)},${n(y1 - r)}`,
  );

  if (side === "right") {
    const point = x0 - len;
    parts.push(
      `L${n(x0)},${n(t + half)}`,
      `C${n(x0)},${n(t + shoulder)} ${n(point)},${n(t + tip)} ${n(point)},${n(t)}`,
      `C${n(point)},${n(t - tip)} ${n(x0)},${n(t - shoulder)} ${n(x0)},${n(t - half)}`,
    );
  }
  parts.push(
    `L${n(x0)},${n(y0 + r)}`,
    `A${n(r)},${n(r)} 0 0 1 ${n(x0 + r)},${n(y0)}`,
    "Z",
  );
  return parts.join(" ");
}

/**
 * Only the tail, as a filled shape just outside the body's edge (the body has its own surface),
 * overlapping the body by `overlap` so no seam shows.
 */
export function tailPath(place: Placement, overlap = 0.5): string {
  const { side, bodyX, bodyY, height, boxHeight, tailAt: t } = place;
  const { half, tip } = tail;
  const shoulder = half * 0.45;
  if (side === "right") {
    const edge = bodyX + overlap;
    const point = 0;
    return [
      `M${n(edge)},${n(t + half)}`,
      `C${n(edge)},${n(t + shoulder)} ${n(point)},${n(t + tip)} ${n(point)},${n(t)}`,
      `C${n(point)},${n(t - tip)} ${n(edge)},${n(t - shoulder)} ${n(edge)},${n(t - half)}`,
      "Z",
    ].join(" ");
  }
  const edge = side === "above" ? bodyY + height - overlap : bodyY + overlap;
  const point = side === "above" ? boxHeight : 0;
  return [
    `M${n(t - half)},${n(edge)}`,
    `C${n(t - shoulder)},${n(edge)} ${n(t - tip)},${n(point)} ${n(t)},${n(point)}`,
    `C${n(t + tip)},${n(point)} ${n(t + shoulder)},${n(edge)} ${n(t + half)},${n(edge)}`,
    "Z",
  ].join(" ");
}
