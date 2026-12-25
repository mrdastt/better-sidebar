import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Platform, type LayoutRectangle } from "react-native";
import type { WorkspaceRef } from "@getpaseo/plugin/client";

/**
 * Transient view state: the one open inline menu, the workspace being renamed, and expanded
 * "Show more" lists. Rows subscribe to their own slice, so opening a menu re-renders only the
 * rows whose answer changed, not the whole list.
 */
interface UiSnapshot {
  menu: string | null;
  /** Where the open menu came from: its trigger, or the pointer (zero size) for a right-click. */
  anchor: LayoutRectangle | null;
  renaming: string | null;
  expanded: ReadonlySet<string>;
  /** Select mode: the selected workspaces by key (with their refs), null when off. */
  selection: { refs: ReadonlyMap<string, WorkspaceRef>; last: string | null } | null;
}

class UiStore {
  private snapshot: UiSnapshot = { menu: null, anchor: null, renaming: null, expanded: new Set(), selection: null };
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  get = () => this.snapshot;

  private set(patch: Partial<UiSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener();
  }

  /** The row or button a menu opened from: focus goes back to it when the menu closes. */
  private returnTo: Focusable | null = null;

  setMenu = (menu: string | null, anchor: LayoutRectangle | null = null, from?: unknown) => {
    if (menu && from !== undefined) this.returnTo = focusable(from);
    const closing = !menu && !!this.snapshot.menu;
    this.set({ menu, anchor });
    if (closing) this.restoreFocus();
  };

  /** After the menu is gone, unless something else (a rename field, a dialog) took the focus. */
  private restoreFocus() {
    const target = this.returnTo;
    this.returnTo = null;
    if (!target) return;
    setTimeout(() => {
      const active = (globalThis as { document?: { activeElement?: unknown; body?: unknown } }).document;
      // Another menu opened meanwhile (a right-click on another row), or something took the focus.
      if (this.snapshot.menu) return;
      if (active && active.activeElement && active.activeElement !== active.body) return;
      target.focus({ preventScroll: true });
    }, 0);
  }

  /** The menu a press outside just closed: the same press landing on its trigger must not reopen it. */
  private dismissed: { key: string; at: number } | null = null;

  dismissMenu = (byPress: boolean) => {
    if (!this.snapshot.menu) return;
    this.dismissed = byPress ? { key: this.snapshot.menu, at: Date.now() } : null;
    this.setMenu(null);
  };

  toggleMenu = (key: string, anchor: LayoutRectangle | null, from?: unknown) => {
    const justClosed = this.dismissed?.key === key && Date.now() - this.dismissed.at < 500;
    this.dismissed = null;
    if (!justClosed) this.setMenu(this.snapshot.menu === key ? null : key, anchor, from);
  };
  setRenaming = (renaming: string | null) => this.set({ renaming });

  /** Starts select mode with `ref` selected, or ends it (null). */
  setSelection = (ref: WorkspaceRef | null) =>
    this.set({ selection: ref ? { refs: new Map([[ref.key, ref]]), last: ref.key } : null });

  /** Toggles one row, or with `range` (the keys from the last pick to this one) adds them all. */
  toggleSelected = (ref: WorkspaceRef, range: readonly WorkspaceRef[] | null) => {
    const refs = new Map(this.snapshot.selection?.refs ?? []);
    if (range) for (const item of range) refs.set(item.key, item);
    else if (!refs.delete(ref.key)) refs.set(ref.key, ref);
    this.set({ selection: { refs, last: ref.key } });
  };
  /** Leaves only these selected. */
  keepSelected = (refs: readonly WorkspaceRef[]) =>
    this.set({ selection: { refs: new Map(refs.map((ref) => [ref.key, ref])), last: null } });
  toggleExpanded = (key: string) => {
    const expanded = new Set(this.snapshot.expanded);
    if (!expanded.delete(key)) expanded.add(key);
    this.set({ expanded });
  };
}

const UiContext = createContext<UiStore | null>(null);

export function UiStateProvider({ children }: { children: ReactNode }) {
  const store = useMemo(() => new UiStore(), []);
  return <UiContext.Provider value={store}>{children}</UiContext.Provider>;
}

function useStore(): UiStore {
  const store = useContext(UiContext);
  if (!store) throw new Error("UiStateProvider is missing");
  return store;
}

function useSlice<T>(select: (snapshot: UiSnapshot) => T): T {
  const store = useStore();
  return useSyncExternalStore(
    store.subscribe,
    () => select(store.get()),
    () => select(store.get()),
  );
}

type Focusable = { focus: (options?: { preventScroll?: boolean }) => void };

/** The element to focus again: the event's own element, or the row around it (web only). */
function focusable(target: unknown): Focusable | null {
  const node = target as (Focusable & { closest?: (selector: string) => unknown }) | null;
  if (!node || typeof node.focus !== "function") return null;
  return (node.closest?.("[data-bs-row]") as Focusable | null) ?? node;
}

type PressLike = {
  currentTarget?: unknown;
  nativeEvent?: { pageX?: number; pageY?: number; clientX?: number; clientY?: number };
};

/** The window rectangle of the pressed element (web), else the press point. */
function anchorOf(event?: PressLike | null): LayoutRectangle | null {
  if (!event) return null;
  const target = event.currentTarget as { getBoundingClientRect?: () => { left: number; top: number; width: number; height: number } } | undefined;
  const box = target?.getBoundingClientRect?.();
  if (box && box.width > 0) return { x: box.left, y: box.top, width: box.width, height: box.height };
  const x = event.nativeEvent?.clientX ?? event.nativeEvent?.pageX;
  const y = event.nativeEvent?.clientY ?? event.nativeEvent?.pageY;
  return x === undefined || y === undefined ? null : { x, y, width: 0, height: 0 };
}

/**
 * A menu identified by `key`; opening it closes any other. `toggle` opens at the pressed element
 * (the ⋯ button, a long-pressed row); `contextMenu` is spread on a row or heading so a right-click
 * opens it at the pointer (web).
 */
export function useMenu(key: string) {
  const store = useStore();
  const open = useSlice((snapshot) => snapshot.menu === key);
  const toggle = useCallback(
    (event?: unknown) => store.toggleMenu(key, anchorOf(event as PressLike), (event as PressLike | undefined)?.currentTarget ?? null),
    [store, key],
  );
  // A follow-up card (an archive confirm) opens at the pressed element, else where the menu that
  // asked for it was.
  const show = useCallback(
    (event?: unknown) =>
      store.setMenu(key, anchorOf(event as PressLike) ?? store.get().anchor),
    [store, key],
  );
  const contextMenu = useMemo(
    () =>
      Platform.OS === "web"
        ? {
            onContextMenu: (event: PressLike & { preventDefault?: () => void }) => {
              event.preventDefault?.();
              const x = event.nativeEvent?.clientX ?? 0;
              const y = event.nativeEvent?.clientY ?? 0;
              store.setMenu(key, { x, y, width: 0, height: 0 }, event.currentTarget ?? null);
            },
          }
        : {},
    [store, key],
  );
  return { open, toggle, show, contextMenu, close: useCloseMenu() };
}

/** The rest of the open menu's key when it starts with `prefix`, else null. */
export function useOpenMenuSuffix(prefix: string): string | null {
  return useSlice((snapshot) =>
    snapshot.menu?.startsWith(prefix) ? snapshot.menu.slice(prefix.length) : null,
  );
}

/** The open menu's anchor and its close, for the card that draws it. */
export function useOpenMenu() {
  const store = useContext(UiContext);
  const anchor = useSyncExternalStore(
    store?.subscribe ?? (() => () => undefined),
    () => store?.get().anchor ?? null,
    () => store?.get().anchor ?? null,
  );
  return {
    anchor,
    /** A press outside: the same press landing on the trigger must not reopen it. */
    dismiss: (byPress: boolean) => store?.dismissMenu(byPress),
  };
}

function useCloseMenu() {
  const store = useStore();
  return useCallback(() => store.setMenu(null), [store]);
}

export function useRenaming(key: string) {
  const store = useStore();
  const renaming = useSlice((snapshot) => snapshot.renaming === key);
  const start = useCallback(() => store.setRenaming(key), [store, key]);
  const stop = useCallback(() => store.setRenaming(null), [store]);
  return { renaming, start, stop };
}

/** Select mode: whether it is on, whether `key` is selected, and the store's actions. */
export function useSelection(key?: string) {
  const store = useStore();
  const selecting = useSlice((snapshot) => snapshot.selection !== null);
  const selected = useSlice((snapshot) => (key ? !!snapshot.selection?.refs.has(key) : false));
  return {
    selecting,
    selected,
    start: store.setSelection,
    toggle: store.toggleSelected,
    keep: store.keepSelected,
    end: useCallback(() => store.setSelection(null), [store]),
    /** The last row picked, for Shift-click ranges. */
    last: () => store.get().selection?.last ?? null,
  };
}

/** The selected workspaces, for the select bar. */
export function useSelectedRefs(): readonly WorkspaceRef[] {
  const refs = useSlice((snapshot) => snapshot.selection?.refs);
  return useMemo(() => [...(refs?.values() ?? [])], [refs]);
}

/** Expanded show-more lists, for the list model. */
export function useExpanded(): ReadonlySet<string> {
  return useSlice((snapshot) => snapshot.expanded);
}

export function useToggleExpanded(): (key: string) => void {
  return useStore().toggleExpanded;
}
