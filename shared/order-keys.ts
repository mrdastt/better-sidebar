/** Keys of the lists that can be ordered. Hand order lives in `order`, the sort in `sorts`. */
export const listKeys = {
  machines: "machines",
  /** Top-level and per-machine group order. */
  groups: "groups",
  pinned: "pinned",
  /** Projects directly under a machine, or under Ungrouped (null). */
  projects: (hostId: string | null) => `projects:${hostId ?? ""}`,
  /** A project's workspaces. */
  rows: (viewKey: string) => `rows:${viewKey}`,
  /** A group's items; their hand order is the group's own `items`. */
  groupItems: (groupId: string) => `items:${groupId}`,
};

/**
 * The saved order after a list shows `visible` in a new order. A whole list replaces the saved
 * one, which also drops keys of items that no longer exist. A `partial` list (some items are
 * hidden by a filter or a space) refills only the places its items held, so the hidden ones keep
 * theirs.
 */
export function writeOrder(
  order: Readonly<Record<string, readonly string[]>>,
  listKey: string,
  visible: readonly string[],
  partial = false,
): Record<string, string[]> {
  const next: Record<string, string[]> = {};
  for (const [key, keys] of Object.entries(order)) next[key] = [...keys];
  if (!partial) {
    next[listKey] = [...visible];
    return next;
  }
  const saved = order[listKey] ?? [];
  const base = [...saved, ...visible.filter((key) => !saved.includes(key))];
  const shown = new Set(visible);
  const queue = [...visible];
  next[listKey] = base.map((key) => (shown.has(key) ? (queue.shift() as string) : key));
  return next;
}
