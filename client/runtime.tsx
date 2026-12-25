import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { getPaseoClient, useSettings } from "@getpaseo/plugin/client";
import { projectKeySettings } from "../shared/preferences";
import type { ChatUsage } from "./model";
import {
  RuntimeStore,
  sameMachines,
  watchAgents,
  watchProjects,
  watchWorkspaces,
  type Machine,
  type ProjectInfo,
  type WorkspaceRuntime,
} from "./runtime-store";
import { useHosts, useSample } from "./source";

export type { ChatUsage };
export type { CheckSummary, GitHint, Machine, PullRequestState, WorkspaceRuntime } from "./runtime-store";

const RuntimeContext = createContext<RuntimeStore | null>(null);

/**
 * Watches one online host. One per host, so a host coming or going leaves the others' data,
 * and the view keys derived from it, untouched.
 */
function HostWatcher({
  store,
  hostId,
  workspaces,
  agents,
}: {
  store: RuntimeStore;
  hostId: string;
  workspaces: boolean;
  agents: boolean;
}) {
  const api = useMemo(() => {
    try {
      return getPaseoClient(hostId);
    } catch (error) {
      // A host without a usable client leaves its rows without PR and project data.
      console.warn(`[workspace sidebar] Cannot watch ${hostId}`, error);
      return null;
    }
  }, [hostId]);
  useEffect(() => (api ? watchProjects(store, api, hostId) : undefined), [store, api, hostId]);
  useEffect(
    () => (api && workspaces ? watchWorkspaces(store, api, hostId) : undefined),
    [store, api, hostId, workspaces],
  );
  useEffect(
    () => (api && agents ? watchAgents(store, api, hostId) : undefined),
    [store, api, hostId, agents],
  );
  return null;
}

export function RuntimeProvider({
  watchWorkspaces: workspaces = true,
  watchAgents: agents = false,
  children,
}: {
  /** On in the sidebar (archive and the hover card read git state on every row); off in previews. */
  watchWorkspaces?: boolean;
  /** Chats waiting for an answer, and chat usage for the hover card; on in the sidebar, off in previews. */
  watchAgents?: boolean;
  children: ReactNode;
}) {
  const store = useMemo(() => new RuntimeStore(), []);
  useEffect(() => () => store.stop(), [store]);
  // The settings preview's sample hosts have no API to watch.
  const sample = useSample();
  const hosts = useHosts();
  const known = useRef<readonly Machine[]>([]);
  const machines = (known.current = sameMachines(known.current, hosts));
  const registered = hosts.map((host) => host.serverId);
  useRememberedProjects(store, !sample, sample ? [] : registered);
  const online = hosts.filter((host) => host.status === "online" && !sample);
  const offline = sample ? "[]" : JSON.stringify(hosts.filter((host) => host.status !== "online").map((host) => host.serverId));
  useEffect(() => store.setOffline(JSON.parse(offline) as string[]), [store, offline]);
  return (
    <RuntimeContext.Provider value={store}>
      {online.map((host) => (
        <HostWatcher
          key={host.serverId}
          store={store}
          hostId={host.serverId}
          workspaces={workspaces}
          agents={agents}
        />
      ))}
      <MachinesContext.Provider value={machines}>{children}</MachinesContext.Provider>
    </RuntimeContext.Provider>
  );
}

const MachinesContext = createContext<readonly Machine[]>([]);

/**
 * The registered machines; the same list while their names are the same. A phone drops every
 * connection when it sleeps, so each machine changes status several times on every return to the
 * app: read through `useHosts`, each of those would redraw the whole list.
 */
export const useMachines = () => useContext(MachinesContext);

export function useOnline(hostId: string): boolean {
  return useHosts().some((host) => host.serverId === hostId && host.status === "online");
}

/**
 * Whether these machines have all been offline for ten seconds: what the list draws, so a short
 * drop redraws nothing. What a press can do right now is `useOnline`.
 */
export function useAway(hostIds: readonly string[]): boolean {
  const store = useStore();
  const away = () => hostIds.length > 0 && hostIds.every((hostId) => store.isAway(hostId));
  return useSyncExternalStore(store.subscribe, away, away);
}

/** Asks at a press whether a machine is offline, without a redraw when that changes. */
export const useIsOffline = () => useStore().isOffline;

function useStore(): RuntimeStore {
  const store = useContext(RuntimeContext);
  if (!store) throw new Error("RuntimeProvider is missing");
  return store;
}

export function useWorkspaceRuntime(hostId: string, id: string): WorkspaceRuntime {
  const store = useStore();
  return useSyncExternalStore(
    store.subscribe,
    () => store.workspace(hostId, id),
    () => store.workspace(hostId, id),
  );
}

/** The chats that wait for a permission answer, on every machine, by `chatKey`. */
export function useWaitingChats(): ReadonlySet<string> {
  const store = useStore();
  return useSyncExternalStore(store.subscribe, store.getWaiting, store.getWaiting);
}

/** A chat's context use, cost and last error; null when its host sent none (or in previews). */
export function useChatUsage(hostId: string, agentId: string): ChatUsage | null {
  const store = useStore();
  return useSyncExternalStore(
    store.subscribe,
    () => store.chatUsage(hostId, agentId),
    () => store.chatUsage(hostId, agentId),
  );
}

/**
 * Project info and view keys. The returned object changes identity whenever project info
 * changes, so memoized view keys recompute.
 */
export interface ProjectDirectory {
  info(hostId: string, projectId: string | null): ProjectInfo | null;
  /** `NO_PROJECT` for a workspace without a project. */
  viewKey(hostId: string, projectId: string | null): string;
  /** Whether a workspace, by its ref key, is no longer on its machine; false while that is not known. */
  workspaceGone(refKey: string): boolean;
}

export function useProjectDirectory(): ProjectDirectory {
  const store = useStore();
  const revision = useSyncExternalStore(
    store.subscribe,
    store.getProjectRevision,
    store.getProjectRevision,
  );
  return useMemo(
    () => ({
      info: (hostId: string, projectId: string | null) => store.project(hostId, projectId),
      viewKey: (hostId: string, projectId: string | null) => store.viewKey(hostId, projectId),
      workspaceGone: (refKey: string) => store.workspaceGone(refKey),
    }),
    // The revision is the change signal for the store's contents.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store, revision],
  );
}

/** How long project keys settle before this device saves them. */
const REMEMBER_MS = 2_000;

/**
 * Keeps the project keys this device has seen in its own settings, and gives them to `store` on
 * start. Without them a host that is offline when the app starts has no project keys, so its rows
 * fall to the end of every hand-ordered list and change colour until it is back.
 */
function useRememberedProjects(store: RuntimeStore, on: boolean, hosts: readonly string[]) {
  const saved = useSettings(projectKeySettings);
  const ready = saved.status === "ready" ? saved : null;
  const latest = useRef(ready);
  latest.current = ready;
  const hostList = useRef(hosts);
  hostList.current = hosts;
  useEffect(() => {
    if (on && ready) store.remember(ready.values.keys);
  }, [on, ready, store]);
  useEffect(() => {
    if (!on) return undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const stop = store.subscribe(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const current = latest.current;
        if (!current) return;
        const keys = store.projectKeys(current.values.keys, hostList.current);
        if (JSON.stringify(keys) !== JSON.stringify(current.values.keys))
          void current.save({ keys }, current.revision);
      }, REMEMBER_MS);
    });
    return () => {
      if (timer) clearTimeout(timer);
      stop();
    };
  }, [on, store]);
}
