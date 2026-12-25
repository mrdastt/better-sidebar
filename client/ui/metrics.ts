// Row, heading and spacing sizes for the sidebar, from the stock row tokens (tokens.ts STOCK_ROW),
// scaled by the Size setting; text also follows Paseo's interface size, as stock does.
import { STOCK_ROW as R, TOUCH_TARGET, TYPE, UI_BASE } from "./tokens";

export interface Metrics {
  /** Stock's rows (line 2 when an item has something to say), not One-line rows. */
  paseo: boolean;
  rowMinHeight: number;
  rowPaddingY: number;
  /** Rows under a project header. */
  projectRowPaddingY: number;
  headerMinHeight: number;
  headerPaddingY: number;
  projectHeaderMinHeight: number;
  projectHeaderPaddingY: number;
  headerMargin: number;
  projectSpacing: number;
  statusSpacing: number;
  rowGap: number;
  /** Chat rows under a workspace, and the "+N more" line. */
  chatMinHeight: number;
  moreMinHeight: number;
  /** The leading slot (chevron or status), the project tile, and one tree level. */
  slot: number;
  tile: number;
  indent: number;
  /** Where a parent's guide line runs, from the parent row's left edge. */
  guideX: number;
  rowRadius: number;
  /** The status mark's diameter. */
  mark: number;
  font: { row: number; chat: number; meta: number; head: number; micro: number };
  /** Line heights of a title and of a second line; larger text grows them, smaller keeps them. */
  line: { row: number; meta: number };
}

const half = (value: number) => Math.round(value * 2) / 2;

function base(touch: boolean, oneLine: boolean): Metrics {
  const row = touch ? R.touchRow : R.oneLine;
  const pad = R.padY;
  const slot = touch ? R.touchTile : R.tile;
  const heading = touch ? R.touchRow : R.oneLine;
  return {
    paseo: !oneLine,
    rowMinHeight: row,
    rowPaddingY: pad,
    projectRowPaddingY: pad,
    headerMinHeight: oneLine && !touch ? 28 : heading,
    headerPaddingY: oneLine && !touch ? 4 : pad,
    projectHeaderMinHeight: touch || oneLine ? heading : R.projectHeading,
    projectHeaderPaddingY: pad,
    // One-line rows: one rhythm, no gaps between blocks.
    headerMargin: oneLine ? 0 : R.headingMargin,
    projectSpacing: oneLine ? 0 : R.projectGap,
    statusSpacing: oneLine ? 6 : R.projectGap,
    rowGap: oneLine ? 0 : R.rowGap,
    chatMinHeight: row - 4,
    moreMinHeight: touch ? TOUCH_TARGET : oneLine ? row - 6 : 24,
    slot,
    tile: touch ? R.touchTile : R.tile,
    indent: R.indent,
    guideX: R.edge + slot / 2,
    rowRadius: R.radius,
    mark: R.mark,
    font: { ...R.font, micro: TYPE.micro.size },
    line: { row: R.titleLine, meta: R.metaLine },
  };
}

/**
 * Sizes on this layout, at a Size (percent, 100 is stock) and the user's Paseo interface size.
 * The interface size changes text and, above Paseo's base, its lines, so no letter is cut; tiles and
 * icons stay, as stock's do. Size scales everything. Touch rows never drop below 44.
 */
export function metricsFor(touch: boolean, oneLine = false, size = 100, ui = UI_BASE): Metrics {
  const metrics = base(touch, oneLine);
  const k = size / 100;
  const text = (k * ui) / UI_BASE;
  if (k === 1 && text === 1) return metrics;
  const out = { ...metrics } as Metrics;
  for (const key of Object.keys(metrics) as (keyof Metrics)[]) {
    const value = metrics[key];
    if (typeof value === "number") (out as unknown as Record<string, number>)[key] = half(value * k);
  }
  out.font = {
    row: half(metrics.font.row * text),
    chat: half(metrics.font.chat * text),
    meta: half(metrics.font.meta * text),
    head: half(metrics.font.head * text),
    micro: half(metrics.font.micro * text),
  };
  const line = Math.max(k, text);
  out.line = { row: half(metrics.line.row * line), meta: half(metrics.line.meta * line) };
  out.guideX = R.edge + out.slot / 2;
  if (touch) {
    out.rowMinHeight = Math.max(TOUCH_TARGET, out.rowMinHeight);
    out.headerMinHeight = Math.max(TOUCH_TARGET, out.headerMinHeight);
    out.projectHeaderMinHeight = Math.max(TOUCH_TARGET, out.projectHeaderMinHeight);
  }
  return out;
}
