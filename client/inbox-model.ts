/**
 * The Inbox strip's pure parts: when it is stuck to the top of the list, and which rows are
 * still on their way out.
 */

/**
 * Where the strip sits and how far the list has scrolled. The strip is stuck once its top has
 * scrolled past the top of the list; listeners hear only when that flips. The list's height
 * sizes the expanded overlay.
 */
export class InboxPin {
  private top: number | null = null;
  private scrollY = 0;
  private listeners = new Set<() => void>();
  stuck = false;
  /** Scrolls the list by a wheel step; set by the sidebar (web only) so the bar over the list can pass wheel events on. */
  wheel: ((deltaY: number) => void) | null = null;
  height = 0;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  /** The strip's top in the list's content, or null while it is not drawn. */
  place(top: number | null) {
    this.top = top;
    this.update();
  }

  scroll(y: number) {
    this.scrollY = y;
    this.update();
  }

  measure(height: number) {
    if (height === this.height) return;
    this.height = height;
    this.emit();
  }

  private update() {
    const stuck = this.top !== null && this.scrollY > this.top;
    if (stuck === this.stuck) return;
    this.stuck = stuck;
    this.emit();
  }

  private emit() {
    for (const listener of this.listeners) listener();
  }
}

export interface Slot<T> {
  key: string;
  item: T;
  /** Gone from the list; drawn until its close finishes. */
  leaving: boolean;
}

/**
 * The next items in order, with the ones that just left kept in their old place (after the
 * item they followed) and marked leaving, so they can close where they were.
 */
export function presence<T>(
  previous: readonly Slot<T>[],
  next: readonly T[],
  keyOf: (item: T) => string,
): Slot<T>[] {
  const out: Slot<T>[] = next.map((item) => ({ key: keyOf(item), item, leaving: false }));
  const kept = new Set(out.map((slot) => slot.key));
  let anchor: string | null = null;
  for (const slot of previous) {
    if (kept.has(slot.key)) {
      anchor = slot.key;
      continue;
    }
    const at = anchor === null ? 0 : out.findIndex((other) => other.key === anchor) + 1;
    out.splice(at, 0, { ...slot, leaving: true });
    anchor = slot.key;
  }
  return out;
}

/** "1 needs you", "3 need you". */
export const needYou = (count: number) => `${count} ${count === 1 ? "needs" : "need"} you`;
