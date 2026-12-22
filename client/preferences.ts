import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSettings, useSubscription } from "@getpaseo/plugin/client";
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
  settle,
  shown,
  type PatchFn,
  type QueueState,
} from "./save-queue";

type Patch = Partial<SidebarPreferences>;

const DEFAULT_DEVICE: DeviceValues = deviceSettings.schema.parse({});

export interface Preferences {
  /** The stored documents have not been read yet; render nothing that writes them. */
  loading: boolean;
  values: SidebarPreferences;
  /** A patch, or a function of the latest values returning one. */
  update(patch: Patch | PatchFn<SidebarPreferences>): void;
  /** Set when the stored preferences cannot be read or saved; the view still works in memory. */
  error: string | null;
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
  const device = useStoredDoc(useSettings(deviceSettings), DEFAULT_DEVICE);
  const shared = useStoredDoc(useSettings(layoutSettings), DEFAULT_LAYOUT);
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
  const deviceOnly = ownOnDevice(device.values, "layout");
  const deviceOnlyOrder = ownOnDevice(device.values, "order");
  return useMemo(
    () => ({ loading, values, update, error, deviceOnly, deviceOnlyOrder, setDeviceOnly }),
    [loading, values, update, error, deviceOnly, deviceOnlyOrder, setDeviceOnly],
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
}

/** What a stored document offers (Paseo's `useSettings`). */
export type DocSource<T> = (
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
function useStoredDoc<T>(settings: DocSource<T>, defaults: T): StoredDoc<T> {
  const ready = settings.status === "ready";
  const revision = ready ? settings.revision : null;
  const stored: T = ready ? settings.values : defaults;
  const [state, setState] = useState<QueueState<T>>(emptyQueue);
  const latestRevision = useRef(revision);
  latestRevision.current = revision;

  const values = useMemo(() => shown(state, stored), [state, stored]);

  useEffect(() => {
    if (revision !== null) setState((current) => land(current, revision));
  }, [revision]);

  useEffect(() => {
    if (settings.status !== "ready") return;
    const started = begin(state, settings.values, settings.revision);
    if (!started) return;
    // Patches queued since this render stay queued behind the save.
    const sent = state.queue.length;
    setState((current) => ({ ...started.next, queue: current.queue.slice(sent) }));
    void settings.save(started.doc, settings.revision).then((saved) => {
      setState((current) => settle(current, saved, latestRevision.current ?? ""));
      // Refused, most often because an agent tool changed the file since it was read: read it
      // again. The new revision lets the queued patches apply once more on top of it; when the
      // file did not change the queue stays parked, so this cannot loop.
      if (!saved) void settings.reload();
      return undefined;
    });
  }, [state, settings]);

  const update = useCallback((patch: PatchFn<T>) => {
    setState((current) => enqueue(current, patch));
  }, []);

  let error: string | null = settings.saveError;
  if (settings.status === "error" || settings.status === "invalid") error = settings.error;
  const loading = settings.status === "loading";
  return useMemo(() => ({ loading, values, update, error }), [loading, values, update, error]);
}

/**
 * Re-reads the shared layout when this machine's server says it changed (an agent tool wrote
 * `layout.json`, or another device saved). Renders nothing.
 */
export function LayoutRefresh() {
  const settings = useSettings(layoutSettings);
  useSubscription(layoutChanged, {}, () => void settings.reload());
  return null;
}
