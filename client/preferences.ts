import { createElement, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSettings, useSubscription } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import {
  DEFAULT_LAYOUT,
  combine,
  deviceSettings,
  devicePart,
  layoutPart,
  layoutSettings,
  ownOnDevice,
  partOf,
  pickPart,
  type DeviceValues,
  type LayoutValues,
  type Part,
  type SidebarPreferences,
} from "../shared/preferences";
import { layoutChanged } from "../shared/rpc";
import {
  begin,
  emptyQueue,
  enqueue,
  land,
  parked,
  retry,
  settle,
  shown,
  type PatchFn,
  type QueueState,
} from "./save-queue";
import { useHosts } from "./source";

type Patch = Partial<SidebarPreferences>;

const DEFAULT_DEVICE: DeviceValues = deviceSettings.schema.parse({});

/** What Paseo stores for a document. */
const deviceText = (doc: DeviceValues) => JSON.stringify(deviceSettings.schema.parse(doc));
const layoutText = (doc: LayoutValues) => JSON.stringify(layoutSettings.schema.parse(doc));

/** When a failed read or save is tried again, from when a machine came back or it last failed. */
const RETRY_MS = [1_000, 5_000, 15_000] as const;

/** A save normally takes well under a second; after this long it is said. */
const LATE_MS = 4_000;
const UNSAVED =
  "Your last sidebar change isn't saved yet. It stays on screen and is saved when the machine is back.";

export interface Preferences {
  /** The stored documents have not been read yet; render nothing that writes them. */
  loading: boolean;
  values: SidebarPreferences;
  /** A patch, or a function of the latest values returning one. */
  update(patch: Patch | PatchFn<SidebarPreferences>): void;
  /** Set when the stored preferences cannot be read or saved; the view still works in memory. */
  error: string | null;
  /** A read or save failed: the wait before `SaveRetry` tries it again, null after the last try. */
  retryIn: number | null;
  stuck: boolean;
  /** Tries it now; `afresh` starts the count of tries over. */
  recover(afresh: boolean): void;
  /** This device keeps its own look, labels and groups. */
  deviceOnly: boolean;
  /** This device keeps its own order. */
  deviceOnlyOrder: boolean;
  setDeviceOnly(on: boolean, part?: Part): void;
}

/** The keys of `patch` that belong to one of `parts`. */
function partsOf(patch: Partial<LayoutValues>, parts: ReadonlySet<Part>): Partial<LayoutValues> {
  const kept: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) if (parts.has(partOf(key))) kept[key] = value;
  return kept as Partial<LayoutValues>;
}

/**
 * The sidebar's preferences: the shared layout (this machine's `layout.json`, the same on every
 * device) and this device's folds and filters. Each change goes to the document that owns
 * its keys; a part this device keeps its own copy of goes to that copy instead.
 */
export function usePreferences(): Preferences {
  const device = useStoredDoc(useSettings(deviceSettings), DEFAULT_DEVICE, deviceText);
  const shared = useStoredDoc(useSettings(layoutSettings), DEFAULT_LAYOUT, layoutText);
  const values = useMemo(() => combine(shared.values, device.values), [shared.values, device.values]);

  // Patches run later against the latest values of their own document; the refs give them the
  // other document's latest values.
  const latest = useRef({ shared: shared.values, device: device.values });
  latest.current = { shared: shared.values, device: device.values };

  const sharedUpdate = shared.update;
  const deviceUpdate = device.update;
  const update = useCallback(
    (patch: Patch | PatchFn<SidebarPreferences>) => {
      const fn: PatchFn<SidebarPreferences> = typeof patch === "function" ? patch : () => patch;
      const now = latest.current;
      const touched = fn(combine(now.shared, now.device));
      const parts = new Set(Object.keys(layoutPart(touched)).map(partOf));
      const toShared = new Set([...parts].filter((part) => !ownOnDevice(now.device, part)));
      const toOwn = new Set([...parts].filter((part) => ownOnDevice(now.device, part)));
      const toDevice = Object.keys(devicePart(touched)).length > 0;
      if (toShared.size > 0) {
        sharedUpdate((layout) => partsOf(layoutPart(fn(combine(layout, latest.current.device))), toShared));
      }
      if (toDevice || toOwn.size > 0) {
        deviceUpdate((current) => {
          const next = fn(combine(latest.current.shared, current));
          const part: Partial<DeviceValues> = devicePart(next);
          const changed = partsOf(layoutPart(next), new Set(PARTS_OWN(current)));
          if (Object.keys(changed).length > 0) part.local = { ...(current.local ?? latest.current.shared), ...changed };
          return part;
        });
      }
    },
    [sharedUpdate, deviceUpdate],
  );

  const setDeviceOnly = useCallback(
    (on: boolean, part: Part = "layout") =>
      deviceUpdate((current) => {
        const shared = latest.current.shared;
        // Start the part from the shared layout, so turning it on changes nothing you can see.
        const local = on ? { ...(current.local ?? shared), ...pickPart(shared, part) } : current.local;
        return part === "order"
          ? { deviceOnlyOrder: on, local }
          : // The order keeps what it was, also for a device that chose before the split.
            { deviceOnly: on, deviceOnlyOrder: ownOnDevice(current, "order"), local };
      }),
    [deviceUpdate],
  );

  const loading = device.loading || shared.loading;
  const error = shared.error ?? device.error;
  const stuck = shared.stuck || device.stuck;
  const recoverShared = shared.recover;
  const recoverDevice = device.recover;
  const [tries, setTries] = useState(0);
  const recover = useCallback(
    (afresh: boolean) => {
      setTries((count) => (afresh ? 1 : count + 1));
      recoverShared();
      recoverDevice();
    },
    [recoverShared, recoverDevice],
  );
  const settled = !stuck && !shared.unsaved && !device.unsaved;
  useEffect(() => {
    if (settled) setTries(0);
  }, [settled]);
  const retryIn = stuck ? (RETRY_MS[tries] ?? null) : null;
  const late = shared.late || device.late;
  const toast = useToast();
  const say = useRef(toast);
  say.current = toast;
  useEffect(() => {
    if (late) say.current.error(UNSAVED);
  }, [late]);
  const deviceOnly = ownOnDevice(device.values, "layout");
  const deviceOnlyOrder = ownOnDevice(device.values, "order");
  return useMemo(
    () => ({ loading, values, update, error, retryIn, stuck, recover, deviceOnly, deviceOnlyOrder, setDeviceOnly }),
    [loading, values, update, error, retryIn, stuck, recover, deviceOnly, deviceOnlyOrder, setDeviceOnly],
  );
}

/** The parts this device keeps its own copy of. */
const PARTS_OWN = (device: DeviceValues): Part[] =>
  (["order", "layout"] as const).filter((part) => ownOnDevice(device, part));

interface StoredDoc<T> {
  /** Not read yet; render nothing that writes it. */
  loading: boolean;
  values: T;
  update(patch: PatchFn<T>): void;
  /** Set when the document cannot be read or saved; the view still works in memory. */
  error: string | null;
  unsaved: boolean;
  /** A change has been waiting for longer than a save takes. */
  late: boolean;
  stuck: boolean;
  recover(): void;
}

/** What a stored document offers (Paseo's `useSettings`). */
type DocSource<T> = (
  | { status: "loading" }
  | { status: "error" | "invalid"; error: string }
  | { status: "ready"; values: T; revision: string }
) & {
  saveError: string | null;
  /** Saves the whole document over `revision`; false when it changed since (read it again). */
  save(values: T, revision: string): Promise<boolean>;
  reload(): Promise<void>;
};

/** One stored document with optimistic updates; client/save-queue.ts holds the rules. */
function useStoredDoc<T>(settings: DocSource<T>, defaults: T, text: (doc: T) => string): StoredDoc<T> {
  const ready = settings.status === "ready";
  const revision = ready ? settings.revision : null;
  // A later read that fails keeps what was read before: the defaults would redraw the sidebar as new.
  const last = useRef<{ values: T } | null>(null);
  if (settings.status === "ready") last.current = { values: settings.values };
  const stored: T = last.current ? last.current.values : defaults;
  const [state, setState] = useState<QueueState<T>>(emptyQueue);
  const latest = useRef({ revision, settings });
  latest.current = { revision, settings };

  // Sending a change and its save landing show the same values again: the same object then, or
  // every row would redraw for each.
  const next = useMemo(() => shown(state, stored), [state, stored]);
  const kept = useRef(next);
  const values = useMemo(
    () => (JSON.stringify(kept.current) === JSON.stringify(next) ? kept.current : next),
    [next],
  );
  kept.current = values;

  useEffect(() => {
    if (revision !== null) setState((current) => land(current, revision));
  }, [revision]);

  useEffect(() => {
    if (settings.status !== "ready") return;
    const started = begin(state, settings.values, settings.revision, text);
    if (!started) return;
    // Patches queued since this render stay queued behind the save.
    const sent = state.queue.length;
    setState((current) => ({ ...started.next, queue: current.queue.slice(sent) }));
    if (started.doc === null) return;
    void settings.save(started.doc, settings.revision).then((saved) => {
      setState((current) => settle(current, saved, latest.current.revision ?? ""));
      // Refused, most often because an agent tool changed the file since it was read: read it
      // again. The new revision lets the queued patches apply once more on top of it; when the
      // file did not change the queue stays parked, so this cannot loop.
      if (!saved) void settings.reload();
      return undefined;
    });
  }, [state, settings, text]);

  const update = useCallback((patch: PatchFn<T>) => {
    setState((current) => enqueue(current, patch));
  }, []);

  const failed = parked(state);
  const recover = useCallback(() => {
    if (!failed && latest.current.settings.status !== "error") return;
    void latest.current.settings.reload().then(() => setState(retry));
  }, [failed]);

  const unsaved = state.flight !== null || state.queue.length > 0;
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!unsaved) return setLate(false);
    const timer = setTimeout(() => setLate(true), LATE_MS);
    return () => clearTimeout(timer);
  }, [unsaved]);

  let error: string | null = late ? UNSAVED : null;
  if (settings.status === "error" || settings.status === "invalid") error ??= settings.error;
  const loading = settings.status === "loading" && !last.current;
  const stuck = failed || settings.status === "error";
  return useMemo(
    () => ({ loading, values, update, error, unsaved, late, stuck, recover }),
    [loading, values, update, error, unsaved, late, stuck, recover],
  );
}

/**
 * Tries what failed again: three times while the machines stay as they are, and three times more
 * when one comes back. Its own part, so machines coming and going redraw nothing else.
 */
export function SaveRetry({ preferences }: { preferences: Preferences }) {
  const { retryIn, stuck, recover } = preferences;
  const online = useHosts()
    .filter((host) => host.status === "online")
    .map((host) => host.serverId)
    .join(" ");
  const seen = useRef(online);
  const changed = useRef(false);
  useEffect(() => {
    changed.current = stuck && (changed.current || online !== seen.current);
    seen.current = online;
    const wait = changed.current ? RETRY_MS[0] : retryIn;
    if (!online || wait === null) return undefined;
    const timer = setTimeout(() => {
      const afresh = changed.current;
      changed.current = false;
      recover(afresh);
    }, wait);
    return () => clearTimeout(timer);
  }, [online, retryIn, stuck, recover]);
  return null;
}

const RESUBSCRIBE_MS = { first: 1_000, most: 30_000 };

/**
 * Re-reads the shared layout when this machine's server says it changed (an agent tool wrote
 * `layout.json`, or another device saved). Paseo closes a subscription for good when the plugin
 * stops, as on a restart, so this one is opened again. Renders nothing.
 */
export function LayoutRefresh() {
  const [round, setRound] = useState(0);
  const delay = useRef(RESUBSCRIBE_MS.first);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const [handlers] = useState(() => ({
    event: () => {
      delay.current = RESUBSCRIBE_MS.first;
    },
    closed: () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setRound((count) => count + 1), delay.current);
      delay.current = Math.min(delay.current * 2, RESUBSCRIBE_MS.most);
    },
  }));
  return createElement(LayoutListener, { key: round, onEvent: handlers.event, onClosed: handlers.closed });
}

function LayoutListener({ onEvent, onClosed }: { onEvent(): void; onClosed(): void }) {
  const settings = useSettings(layoutSettings);
  const { status } = useSubscription(layoutChanged, {}, () => {
    onEvent();
    void settings.reload();
  });
  const closed = status === "closed" || status === "error";
  useEffect(() => {
    if (closed) onClosed();
  }, [closed, onClosed]);
  return null;
}
