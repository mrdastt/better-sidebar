/**
 * Where a dragged row goes, for the native app, which has no dnd-kit: the same rules as on the
 * web (nearest middle in its own list, the others slide aside), on measured places. Pure.
 */

export interface Rect {
  y: number;
  height: number;
}
export type Rects = ReadonlyMap<string, Rect>;

const bottom = (rect: Rect) => rect.y + rect.height;
const middle = (rect: Rect) => rect.y + rect.height / 2;

export const inside = (rect: Rect, y: number) => y >= rect.y && y <= bottom(rect);

/** The item whose middle is nearest to that of `active`, moved by `dy`; itself while it is home. */
export function nearestItem(rects: Rects, active: string, dy: number): string {
  const from = rects.get(active);
  if (!from) return active;
  const at = middle(from) + dy;
  let best = active;
  let least = Infinity;
  for (const [key, rect] of rects) {
    const away = Math.abs(middle(rect) - at);
    if (away < least) [best, least] = [key, away];
  }
  return best;
}

/** How far the others slide so the gap opens where `active` would land; an item not listed stays. */
export function slideOffsets(rects: Rects, active: string, over: string): Map<string, number> {
  const slides = new Map<string, number>();
  const rows = [...rects].sort((a, b) => a[1].y - b[1].y);
  const from = rows.findIndex(([key]) => key === active);
  const to = rows.findIndex(([key]) => key === over);
  if (from === -1 || to === -1 || from === to) return slides;
  const own = rows[from][1];
  const next = rows[from + 1]?.[1];
  const last = rows[from - 1]?.[1];
  // What it leaves behind: its height and the space to its neighbor.
  const room = own.height + Math.max(0, next ? next.y - bottom(own) : last ? own.y - bottom(last) : 0);
  rows.forEach(([key], index) => {
    if (index > from && index <= to) slides.set(key, -room);
    if (index < from && index >= to) slides.set(key, room);
  });
  return slides;
}

/** How far `active` ends up from where it started when it takes the place of `over`. */
export function landingOffset(rects: Rects, active: string, over: string): number {
  const from = rects.get(active);
  const to = rects.get(over);
  if (!from || !to) return 0;
  return to.y > from.y ? bottom(to) - bottom(from) : to.y - from.y;
}
