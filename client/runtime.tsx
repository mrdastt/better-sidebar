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
import { sameUsage, usageOf, type ChatUsage } from "./model";

export type { ChatUsage };
import { useHosts, useSample } from "./source";

/**
 * Data the built-in sidebar shows but plugin snapshots leave out: project keys and custom names,
 * each workspace's pull request, checks and running service, and each chat's context use, cost and
 * last error. Read from each online host's raw Paseo API: one project list and one owned workspace
 * subscription per host, plus one owned agent subscription while hover cards are on.
 */

type PaseoApi = ReturnType<typeof getPaseoClient>;
type WorkspaceList = Awaited<ReturnType<PaseoApi["workspaces"]["list"]>>;
type RawWorkspace = WorkspaceList["entries"][number];
type ProjectList = Awaited<ReturnType<PaseoApi["projects"]["list"]>>;
type RawProject = ProjectList["projects"][number];
type AgentList = Awaited<ReturnType<PaseoApi["agents"]["list"]>>;
type RawAgent = AgentList["entries"][number]["agent"];

interface ProjectInfo {
  projectKey: string | null;
  customName: string | null;
  /** The project's folder on its machine, for nesting by folder. */
  rootPath: string | null;
}

export type PullRequestState = "open" | "merged" | "closed";

interface PullRequestHint {
  url: string;
  number: number | null;
  state: PullRequestState;
}

export interface CheckSummary {
  state: "passed" | "failed" | "running";
  completed: number;
  total: number;
}

interface ServiceHint {
  name: string;
  healthy: boolean;
}

export interface WorkspaceRuntime {
  pullRequest: PullRequestHint | null;
  checks: CheckSummary | null;
  service: ServiceHint | null;
  /**
   * Uncommitted changes or unpushed commits, as the daemon last saw them; null when it doesn't
   * know (no git data yet). Stock archives a clean worktree at once and asks only otherwise.
   */
  unsaved: boolean | null;
  git: GitHint | null;
}

/**
 * The checkout's git state for the hover card. `origin`: ahead and behind count against the
 * branch's upstream (to push, to pull); otherwise against the base branch (worktrees have no
 * upstream until pushed).
 */
export interface GitHint {
  dirty: boolean | null;
  ahead: number | null;
  behind: number | null;
  against: "origin" | "base";
}

const EMPTY: WorkspaceRuntime = {
  pullRequest: null,
  checks: null,
  service: null,
  unsaved: null,
  git: null,
};

function pullRequestOf(workspace: RawWorkspace): PullRequestHint | null {
  const pr = workspace.githubRuntime?.pullRequest;
  if (!pr) return null;
  const parsed = /\/(?:pull|pulls|merge_requests)\/(\d+)/.exec(pr.url);
  const number = pr.number ?? (parsed ? Number(parsed[1]) : null);
  const state: PullRequestState = pr.isMerged
    ? "merged"
    : pr.state.toLowerCase() === "open"
      ? "open"
      : "closed";
  return { url: pr.url, number, state };
}

function checksOf(workspace: RawWorkspace): CheckSummary | null {
  const pr = workspace.githubRuntime?.pullRequest;
  if (!pr) return null;
  if (pr.checks && pr.checks.length > 0) {
    let completed = 0;
    let failed = false;
    for (const check of pr.checks) {
      if (check.status === "failure" || check.status === "cancelled") failed = true;
      if (check.status !== "pending") completed += 1;
    }
    const total = pr.checks.length;
    if (failed) return { state: "failed", completed: total, total };
    if (completed === total) return { state: "passed", completed, total };
    return { state: "running", completed, total };
  }
  switch (pr.checksStatus) {
    case "success":
      return { state: "passed", completed: 1, total: 1 };
    case "failure":
      return { state: "failed", completed: 1, total: 1 };
    case "pending":
      return { state: "running", completed: 0, total: 1 };
    default:
      return null;
  }
}

function serviceOf(workspace: RawWorkspace): ServiceHint | null {
  const running = (workspace.scripts ?? []).filter(
    (script) => script.lifecycle === "running" && (script.type ?? "service") === "service",
  );
  const pick = running.find((script) => script.health === "unhealthy") ?? running[0];
  return pick ? { name: pick.scriptName, healthy: pick.health !== "unhealthy" } : null;
}

function gitOf(workspace: RawWorkspace): GitHint | null {
  const git = workspace.gitRuntime;
  if (!git) return null;
  const origin = typeof git.aheadOfOrigin === "number";
  return {
    dirty: typeof git.isDirty === "boolean" ? git.isDirty : null,
    ahead: origin ? git.aheadOfOrigin! : (git.aheadBehind?.ahead ?? null),
    behind: origin ? (git.behindOfOrigin ?? null) : (git.aheadBehind?.behind ?? null),
    against: origin ? "origin" : "base",
  };
}

/** Worktrees often have no upstream, so commits ahead of their base count as unpushed then. */
function unsavedOf(git: GitHint | null): boolean | null {
  if (!git || git.dirty === null) return null;
  if (git.dirty) return true;
  return git.ahead === null ? null : git.ahead > 0;
}

function runtimeOf(workspace: RawWorkspace): WorkspaceRuntime {
  const git = gitOf(workspace);
  return {
    pullRequest: pullRequestOf(workspace),
    checks: checksOf(workspace),
    service: serviceOf(workspace),
    unsaved: unsavedOf(git),
    git,
  };
}

function sameRuntime(a: WorkspaceRuntime, b: WorkspaceRuntime): boolean {
  return (
    a.pullRequest?.url === b.pullRequest?.url &&
    a.pullRequest?.state === b.pullRequest?.state &&
    a.pullRequest?.number === b.pullRequest?.number &&
    a.checks?.state === b.checks?.state &&
    a.checks?.completed === b.checks?.completed &&
    a.checks?.total === b.checks?.total &&
    a.service?.name === b.service?.name &&
    a.service?.healthy === b.service?.healthy &&
    a.unsaved === b.unsaved &&
    a.git?.dirty === b.git?.dirty &&
    a.git?.ahead === b.git?.ahead &&
    a.git?.behind === b.git?.behind &&
    a.git?.against === b.git?.against
  );
}

const entryKey = (hostId: string, id: string) => `${hostId}:${id}`;

class RuntimeStore {
  private projects = new Map<string, ProjectInfo>();
  private workspaces = new Map<string, WorkspaceRuntime>();
  private usage = new Map<string, ChatUsage>();
  /** Bumped when project info changes, so view keys are recomputed. */
  private projectRevision = 0;
  private duplicates = new Set<string>();
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit() {
    for (const listener of this.listeners) listener();
  }

  getProjectRevision = () => this.projectRevision;

  project(hostId: string, projectId: string): ProjectInfo | null {
    return this.projects.get(entryKey(hostId, projectId)) ?? null;
  }

  /**
   * The built-in sidebar's project identity: the project key, which merges one repository across
   * hosts, unless it is missing or shared by two projects on one host.
   */
  viewKey(hostId: string, projectId: string): string {
    const projectKey = this.project(hostId, projectId)?.projectKey;
    if (projectKey && !this.duplicates.has(entryKey(hostId, projectKey))) return projectKey;
    return JSON.stringify([hostId, projectId]);
  }

  private recountDuplicates() {
    const counts = new Map<string, number>();
    for (const [key, info] of this.projects) {
      if (!info.projectKey) continue;
      const hostId = key.slice(0, key.indexOf(":"));
      const id = entryKey(hostId, info.projectKey);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    this.duplicates = new Set([...counts].filter(([, count]) => count > 1).map(([id]) => id));
  }

  workspace(hostId: string, id: string): WorkspaceRuntime {
    return this.workspaces.get(entryKey(hostId, id)) ?? EMPTY;
  }

  chatUsage(hostId: string, agentId: string): ChatUsage | null {
    return this.usage.get(entryKey(hostId, agentId)) ?? null;
  }

  setAgents(hostId: string, agents: readonly RawAgent[]) {
    let changed = false;
    for (const agent of agents) {
      const key = entryKey(hostId, agent.id);
      const current = this.usage.get(key) ?? null;
      const next = usageOf(agent, current);
      if (sameUsage(current, next)) continue;
      if (next) this.usage.set(key, next);
      else this.usage.delete(key);
      changed = true;
    }
    if (changed) this.emit();
  }

  removeAgent(hostId: string, id: string) {
    if (this.usage.delete(entryKey(hostId, id))) this.emit();
  }

  /** Forgets a host's chat usage: the host went away or hover cards were turned off. */
  dropAgents(hostId: string) {
    if (this.dropPrefix(this.usage, hostId)) this.emit();
  }

  setProjects(hostId: string, projects: readonly RawProject[]) {
    const prefix = `${hostId}:`;
    if (!this.answered.has(hostId)) {
      this.answered.add(hostId);
      this.emit();
    }
    let changed = false;
    const seen = new Set<string>();
    for (const project of projects) {
      const key = entryKey(hostId, project.projectId);
      seen.add(key);
      const next: ProjectInfo = {
        projectKey: project.projectKey ?? null,
        customName: project.projectCustomName ?? null,
        rootPath: project.projectRootPath ?? null,
      };
      const current = this.projects.get(key);
      if (
        current?.projectKey === next.projectKey &&
        current.customName === next.customName &&
        current.rootPath === next.rootPath
      )
        continue;
      this.projects.set(key, next);
      changed = true;
    }
    for (const key of [...this.projects.keys()])
      if (key.startsWith(prefix) && !seen.has(key)) {
        this.projects.delete(key);
        changed = true;
      }
    if (changed) {
      this.recountDuplicates();
      this.projectRevision += 1;
      this.emit();
    }
  }

  setWorkspaces(hostId: string, workspaces: readonly RawWorkspace[]) {
    let changed = false;
    for (const workspace of workspaces)
      changed = this.put(entryKey(hostId, workspace.id), runtimeOf(workspace)) || changed;
    if (changed) this.emit();
  }

  removeWorkspace(hostId: string, id: string) {
    if (this.workspaces.delete(entryKey(hostId, id))) this.emit();
  }

  /**
   * Project keys this device saw before (`projectKeys`, by `host:project id`), for hosts not read
   * yet: a host that is offline keeps its projects' keys, so its rows keep their order and colours.
   * A host's own list replaces them once it answers.
   */
  remember(saved: Readonly<Record<string, string>>) {
    let changed = false;
    for (const [key, projectKey] of Object.entries(saved)) {
      if (this.projects.has(key)) continue;
      this.projects.set(key, { projectKey, customName: null, rootPath: null });
      changed = true;
    }
    if (changed) {
      this.recountDuplicates();
      this.projectRevision += 1;
      this.emit();
    }
  }

  /** Hosts whose own project list arrived this session: their remembered keys are replaced by it. */
  private answered = new Set<string>();

  /**
   * The keys to remember from `saved`: a host that answered gives its own list (projects it no
   * longer has drop out), a host no longer registered drops out (only when `hosts` is known),
   * the rest keep what was saved.
   */
  projectKeys(saved: Readonly<Record<string, string>>, hosts: readonly string[]): Record<string, string> {
    const registered = new Set(hosts);
    const keys: Record<string, string> = {};
    for (const [key, projectKey] of Object.entries(saved)) {
      const host = key.slice(0, key.indexOf(":"));
      if (this.answered.has(host) || (registered.size > 0 && !registered.has(host))) continue;
      keys[key] = projectKey;
    }
    for (const [key, info] of this.projects) {
      const host = key.slice(0, key.indexOf(":"));
      if (this.answered.has(host) && info.projectKey) keys[key] = info.projectKey;
    }
    return keys;
  }

  /** Forgets a host's workspace runtime: the host went away or nothing reads it any more. */
  dropWorkspaces(hostId: string) {
    if (this.dropPrefix(this.workspaces, hostId)) this.emit();
  }

  private dropPrefix(map: Map<string, unknown>, hostId: string): boolean {
    const prefix = `${hostId}:`;
    let changed = false;
    for (const key of [...map.keys()])
      if (key.startsWith(prefix)) {
        map.delete(key);
        changed = true;
      }
    return changed;
  }

  private put(key: string, next: WorkspaceRuntime): boolean {
    const current = this.workspaces.get(key);
    if (current && sameRuntime(current, next)) return false;
    this.workspaces.set(key, next);
    return true;
  }
}

const RuntimeContext = createContext<RuntimeStore | null>(null);

function reporter(hostId: string, stopped: () => boolean) {
  return (what: string) => (error: unknown) => {
    if (!stopped()) console.warn(`[workspace sidebar] ${what} failed on ${hostId}`, error);
  };
}

/** Project keys and custom names of one host, refreshed when its projects change. */
function watchProjects(store: RuntimeStore, api: PaseoApi, hostId: string): () => void {
  let stopped = false;
  const report = reporter(hostId, () => stopped);
  let timer: ReturnType<typeof setTimeout> | null = null;
  const load = () => {
    api.projects
      .list()
      .then((result) => {
        if (!stopped) store.setProjects(hostId, result.projects);
        return undefined;
      })
      .catch(report("Project list"));
  };
  load();
  const unsubscribe = api.projects.subscribe(() => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(load, 250);
  });
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    unsubscribe();
    // The host's project keys stay while it is away: its rows keep their order and colours.
  };
}

/** Pull request, checks and service data of one host's workspaces, through an owned subscription. */
function watchWorkspaces(store: RuntimeStore, api: PaseoApi, hostId: string): () => void {
  let stopped = false;
  const report = reporter(hostId, () => stopped);
  const cleanups: (() => void)[] = [];
  api.workspaces
    .list({ subscribe: {}, page: { limit: 200 } })
    .then(async (result) => {
      const subscription = result.subscription;
      const release = () =>
        void subscription.release().catch(report("Workspace subscription release"));
      if (stopped) return release();
      cleanups.push(release);
      store.setWorkspaces(hostId, result.entries);
      cleanups.push(
        subscription.subscribe({
          snapshot: (snapshot) => store.setWorkspaces(hostId, snapshot.entries),
          update: (message) => {
            if (message.type !== "workspace_update") return;
            const payload = message.payload;
            if (payload.kind === "upsert") store.setWorkspaces(hostId, [payload.workspace]);
            else store.removeWorkspace(hostId, payload.id);
          },
        }),
      );
      // Later pages fill in hosts with more than one page of workspaces.
      let cursor = result.pageInfo.hasMore ? result.pageInfo.nextCursor : null;
      while (cursor && !stopped) {
        const page = await api.workspaces.list({ page: { limit: 200, cursor } });
        if (stopped) break;
        store.setWorkspaces(hostId, page.entries);
        cursor = page.pageInfo.hasMore ? page.pageInfo.nextCursor : null;
      }
      return undefined;
    })
    .catch(report("Workspace subscription"));
  return () => {
    stopped = true;
    for (const cleanup of cleanups.splice(0)) cleanup();
    store.dropWorkspaces(hostId);
  };
}

/** Context use, cost and last error of one host's chats, through an owned subscription. */
function watchAgents(store: RuntimeStore, api: PaseoApi, hostId: string): () => void {
  let stopped = false;
  const report = reporter(hostId, () => stopped);
  const cleanups: (() => void)[] = [];
  api.agents
    .list({ subscribe: {}, page: { limit: 200 } })
    .then(async (result) => {
      const subscription = result.subscription;
      const release = () => void subscription.release().catch(report("Agent subscription release"));
      if (stopped) return release();
      cleanups.push(release);
      store.setAgents(hostId, result.entries.map((entry) => entry.agent));
      cleanups.push(
        subscription.subscribe({
          snapshot: (snapshot) => store.setAgents(hostId, snapshot.entries.map((entry) => entry.agent)),
          update: (message) => {
            if (message.type !== "agent_update") return;
            const payload = message.payload;
            if (payload.kind === "upsert") store.setAgents(hostId, [payload.agent]);
            else store.removeAgent(hostId, payload.agentId);
          },
        }),
      );
      let cursor = result.pageInfo.hasMore ? result.pageInfo.nextCursor : null;
      while (cursor && !stopped) {
        const page = await api.agents.list({ page: { limit: 200, cursor } });
        if (stopped) break;
        store.setAgents(hostId, page.entries.map((entry) => entry.agent));
        cursor = page.pageInfo.hasMore ? page.pageInfo.nextCursor : null;
      }
      return undefined;
    })
    .catch(report("Agent subscription"));
  return () => {
    stopped = true;
    for (const cleanup of cleanups.splice(0)) cleanup();
    store.dropAgents(hostId);
  };
}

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
  /** Chat usage, read only by the hover card: on while hover cards are. */
  watchAgents?: boolean;
  children: ReactNode;
}) {
  const store = useMemo(() => new RuntimeStore(), []);
  // The settings preview's sample hosts have no API to watch.
  const sample = useSample();
  const registered = useHosts().map((host) => host.serverId);
  useRememberedProjects(store, !sample, sample ? [] : registered);
  const online = useHosts().filter((host) => host.status === "online" && !sample);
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
      {children}
    </RuntimeContext.Provider>
  );
}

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
  info(hostId: string, projectId: string): ProjectInfo | null;
  viewKey(hostId: string, projectId: string): string;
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
      info: (hostId: string, projectId: string) => store.project(hostId, projectId),
      viewKey: (hostId: string, projectId: string) => store.viewKey(hostId, projectId),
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
