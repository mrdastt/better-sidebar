/**
 * Nesting projects: under a parent project the user picked (sub-projects, one level), or under
 * the folders they share (nest by folder). Pure functions from plain data.
 */

/**
 * Moves each child project under its parent when both are in the list. A child whose parent is
 * not in the list (another group, a filter, another space) stays where it is. Children keep
 * their list order. `keyOf` gives a project entry's view key (null for anything else) and
 * `adopt` returns the parent with its children.
 */
export function nestSubProjects<E>(
  entries: readonly E[],
  subProjects: Readonly<Record<string, string>>,
  keyOf: (entry: E) => string | null,
  adopt: (parent: E, children: E[]) => E,
): E[] {
  const present = new Set<string>();
  for (const entry of entries) {
    const key = keyOf(entry);
    if (key !== null) present.add(key);
  }
  const parentOf = (entry: E): string | null => {
    const key = keyOf(entry);
    const parent = key === null ? undefined : subProjects[key];
    // One level only: a parent that is itself a child never takes children.
    return parent !== undefined && present.has(parent) && subProjects[parent] === undefined
      ? parent
      : null;
  };
  const children = new Map<string, E[]>();
  for (const entry of entries) {
    const parent = parentOf(entry);
    if (parent !== null) children.set(parent, [...(children.get(parent) ?? []), entry]);
  }
  return entries
    .filter((entry) => parentOf(entry) === null)
    .map((entry) => {
      const key = keyOf(entry);
      const own = key === null ? undefined : children.get(key);
      return own ? adopt(entry, own) : entry;
    });
}

/** The projects a project can become a sub-project of: others, and not already children. */
export function parentChoices(
  viewKey: string,
  all: readonly string[],
  subProjects: Readonly<Record<string, string>>,
): string[] {
  // A project that has children cannot become a child: one level only.
  if (Object.values(subProjects).includes(viewKey)) return [];
  return all.filter((key) => key !== viewKey && subProjects[key] === undefined);
}

// By folder -----------------------------------------------------------------------------------

export type FolderNode<T> =
  | { type: "leaf"; item: T }
  | { type: "folder"; key: string; name: string; children: FolderNode<T>[] };

const HOME = /^(\/home\/[^/]+|\/Users\/[^/]+|\/root|[A-Za-z]:\\Users\\[^\\]+)(?=[/\\]|$)/;

const segments = (path: string) => path.split(/[/\\]+/).filter(Boolean);

/** A project at `/`, a drive root or a home folder has no folder above it worth showing. */
export function isHomeOrRoot(path: string): boolean {
  const parts = segments(path);
  if (parts.length === 0) return true;
  const home = path.match(HOME);
  return home !== null && segments(home[1]).length === parts.length;
}

/** The folders above a project, below its home folder, outermost first. */
function parentFolders(path: string): string[] {
  const home = path.match(HOME);
  const parts = segments(home ? path.slice(home[1].length) : path);
  return parts.slice(0, -1);
}

interface Trie<T> {
  folders: Map<string, Trie<T>>;
  /** Items and folders in the order they first appeared. */
  order: Array<{ leaf: T } | { folder: string }>;
}

const total = <T>(trie: Trie<T>): number =>
  trie.order.reduce(
    (sum, entry) => sum + ("leaf" in entry ? 1 : total(trie.folders.get(entry.folder) as Trie<T>)),
    0,
  );

/**
 * Groups items under the folders they share: a folder shows only when two or more items live
 * below it, and a chain of folders with nothing else in them reads as one ("work/clients").
 * Items at `/` or in a home folder, or with no known path, stay at the top. The input order is
 * kept inside every folder; a folder sits where its first item was.
 */
export function nestByFolder<T>(
  items: readonly T[],
  pathOf: (item: T) => string | null,
  scope = "",
): FolderNode<T>[] {
  const root: Trie<T> = { folders: new Map(), order: [] };
  for (const item of items) {
    const path = pathOf(item);
    let at = root;
    if (path !== null && !isHomeOrRoot(path)) {
      for (const folder of parentFolders(path)) {
        let next = at.folders.get(folder);
        if (!next) {
          next = { folders: new Map(), order: [] };
          at.folders.set(folder, next);
          at.order.push({ folder });
        }
        at = next;
      }
    }
    at.order.push({ leaf: item });
  }

  const build = (trie: Trie<T>, prefix: string): FolderNode<T>[] => {
    const nodes: FolderNode<T>[] = [];
    for (const entry of trie.order) {
      if ("leaf" in entry) {
        nodes.push({ type: "leaf", item: entry.leaf });
        continue;
      }
      // Fold a chain of folders that hold only the next folder into one name.
      let name = entry.folder;
      let inner = trie.folders.get(entry.folder) as Trie<T>;
      while (inner.order.length === 1 && "folder" in inner.order[0]) {
        name = `${name}/${inner.order[0].folder}`;
        inner = inner.folders.get(inner.order[0].folder) as Trie<T>;
      }
      const key = `${prefix}/${name}`;
      const children = build(inner, key);
      if (total(inner) < 2) nodes.push(...children);
      else nodes.push({ type: "folder", key: `${scope}${key}`, name, children });
    }
    return nodes;
  };
  return build(root, "");
}
