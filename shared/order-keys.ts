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

/** What `writeOrder` knows of a list beyond the keys on screen. */
export interface WholeList {
  /** Every key of the list in its order at the drop, also what a space, a filter or a fold hides. */
  all?: readonly string[];
  /**
   * Whether a saved key that is not in `all` can go: its machine answered and has that workspace no
   * more. Asked only in lists of workspaces; the keys of a project, chat or machine say nothing to it.
   */
  gone?(key: string): boolean;
  /** The key that was dragged; without it, `visible` is the new order as it stands. */
  moved?: string;
  /** Set when `moved` was drawn away from its place: the others stay put. */
  away?: boolean;
  /** Set when the list had a sort: `all` is its order then, and what was saved by hand is not. */
  sorted?: boolean;
}

/** `keys` with `moved` put where `dropped` has it: before the first key after it that is still there. */
export function repeatMove(keys: readonly string[], dropped: readonly string[], moved: string): string[] {
  const rest = keys.filter((key) => key !== moved);
  const next = dropped.slice(dropped.indexOf(moved) + 1).find((key) => rest.includes(key));
  rest.splice(next === undefined ? rest.length : rest.indexOf(next), 0, moved);
  return rest;
}

/**
 * `base` with the places its `visible` keys hold filled again after `moved` was dropped. The others
 * keep the order `base` has them in, which may be newer than what was on screen.
 */
export function refill(base: readonly string[], visible: readonly string[], moved?: string): string[] {
  const shown = new Set(visible);
  const now = base.filter((key) => shown.has(key));
  const queue = moved === undefined ? [...visible] : repeatMove(now, visible, moved);
  return base.map((key) => (shown.has(key) ? (queue.shift() as string) : key));
}

/**
 * The saved order after a list shows `visible` in a new order. The keys on screen refill the
 * places they held in the whole list, so what is hidden keeps its place. A drag can be saved much
 * later than it was made: it moves its one key within the order that is saved by then.
 */
export function writeOrder(
  order: Readonly<Record<string, readonly string[]>>,
  listKey: string,
  visible: readonly string[],
  { all = [], gone: workspaceGone, moved, away, sorted }: WholeList = {},
): Record<string, string[]> {
  const ofWorkspaces = listKey === listKeys.pinned || listKey.startsWith(listKeys.rows(""));
  const gone = ofWorkspaces ? workspaceGone : undefined;
  const next: Record<string, string[]> = {};
  for (const [key, keys] of Object.entries(order)) next[key] = [...keys];
  const list = [...new Set([...all, ...visible])];
  const saved = [...new Set(order[listKey] ?? [])].filter((key) => list.includes(key) || !gone?.(key));
  // What only one of the two has, such as rows of a machine that is away or a row nobody dragged
  // yet, goes behind the key it followed there.
  const [base, extra] = sorted ? [list, saved] : [saved, list];
  let after = -1;
  for (const key of extra) {
    const at = base.indexOf(key);
    if (at === -1) base.splice(++after, 0, key);
    else after = at;
  }
  if (moved === undefined || !away) {
    next[listKey] = refill(base, visible, moved);
    return next;
  }
  const rest = base.filter((key) => key !== moved);
  const at = visible.indexOf(moved);
  const before = visible[at + 1];
  rest.splice(before === undefined ? rest.indexOf(visible[at - 1]!) + 1 : rest.indexOf(before), 0, moved);
  next[listKey] = rest;
  return next;
}
