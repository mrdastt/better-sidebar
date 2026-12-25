import { NO_PROJECT } from "../shared/no-project";
import type { getPaseoClient, PluginHostSummary } from "@getpaseo/plugin/client";
import { chatKey } from "./groups";
import { sameUsage, usageOf, type ChatUsage } from "./model";
import { AwayMachines } from "./away";
import { WaitingAgents, type Timers } from "./waiting";

/**
 * Data the built-in sidebar shows but plugin snapshots leave out: project keys and custom names,
 * each workspace's pull request, checks and running service, and each chat's context use, cost,
 * last error and whether it waits for an answer. Read from each online host's raw Paseo API: one
 * project list, one owned workspace subscription and one owned agent subscription per host.
 */

type PaseoApi = ReturnType<typeof getPaseoClient>;
type WorkspaceList = Awaited<ReturnType<PaseoApi["workspaces"]["list"]>>;
type RawWorkspace = WorkspaceList["entries"][number];
type ProjectList = Awaited<ReturnType<PaseoApi["projects"]["list"]>>;
type RawProject = ProjectList["projects"][number];
type AgentList = Awaited<ReturnType<PaseoApi["agents"]["list"]>>;
type RawAgent = AgentList["entries"][number]["agent"];

export interface ProjectInfo {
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

export class RuntimeStore {
  private projects = new Map<string, ProjectInfo>();
  private workspaces = new Map<string, WorkspaceRuntime>();
  private usage = new Map<string, ChatUsage>();
  private waiting: WaitingAgents;
  private away: AwayMachines;
  private waitingChats: ReadonlySet<string> = new Set();
  /** Bumped when project info changes, so view keys are recomputed. */
  private projectRevision = 0;
  private duplicates = new Set<string>();
  private listeners = new Set<() => void>();

  constructor(timers?: Timers) {
    this.waiting = new WaitingAgents(() => {
      this.waitingChats = new Set(this.waiting.shown());
      this.emit();
    }, timers);
    this.away = new AwayMachines(() => this.emit(), timers);
  }

  /** The chats that wait for a permission answer, by `chatKey`: the same set until it changes. */
  getWaiting = () => this.waitingChats;

  /** Whether a machine has been offline long enough to look it (`AwayMachines`). */
  isAway(hostId: string): boolean {
    return this.away.has(hostId);
  }

  isOffline = (hostId: string): boolean => this.away.isOffline(hostId);

  setOffline(hostIds: readonly string[]) {
    this.away.sync(hostIds);
  }

  /** Stops what is still on a timer. */
  stop() {
    this.waiting.stop();
    this.away.stop();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit() {
    for (const listener of this.listeners) listener();
  }

  getProjectRevision = () => this.projectRevision;

  project(hostId: string, projectId: string | null): ProjectInfo | null {
    if (projectId === null) return null;
    return this.projects.get(entryKey(hostId, projectId)) ?? null;
  }

  /**
   * The built-in sidebar's project identity: the project key, which merges one repository across
   * hosts, unless it is missing or shared by two projects on one host. A workspace without a
   * project (null) has `NO_PROJECT`, the same on every host.
   */
  viewKey(hostId: string, projectId: string | null): string {
    if (projectId === null) return NO_PROJECT;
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
      this.waiting.sync(chatKey(hostId, agent.id), agent.pendingPermissions.map((request) => request.id));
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
    this.waiting.sync(chatKey(hostId, id), []);
    if (this.usage.delete(entryKey(hostId, id))) this.emit();
  }

  /** Forgets a host's chats that its complete list, just read, no longer has. */
  keepAgents(hostId: string, ids: ReadonlySet<string>) {
    const listed = new Set([...ids].map((id) => chatKey(hostId, id)));
    for (const key of this.waiting.known())
      if (key.startsWith(chatKey(hostId, "")) && !listed.has(key)) this.waiting.sync(key, []);
    if (this.keepOnly(this.usage, hostId, ids)) this.emit();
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

  /** Hosts whose complete workspace list arrived this session. */
  private listed = new Set<string>();

  /**
   * Whether the workspace of this ref key is gone: its host gave its complete list, which doesn't
   * have it. The key names its host and workspace ids; how is Paseo's own.
   */
  workspaceGone(refKey: string): boolean {
    const host = [...this.listed].find((id) => refKey.includes(id));
    if (host === undefined) return false;
    const prefix = `${host}:`;
    return ![...this.workspaces.keys()].some(
      (key) => key.startsWith(prefix) && refKey.includes(key.slice(prefix.length)),
    );
  }

  /** Forgets a host's workspaces that its complete list, just read, no longer has. */
  keepWorkspaces(hostId: string, ids: ReadonlySet<string>) {
    this.listed.add(hostId);
    if (this.keepOnly(this.workspaces, hostId, ids)) this.emit();
  }

  private keepOnly(map: Map<string, unknown>, hostId: string, ids: ReadonlySet<string>): boolean {
    const prefix = `${hostId}:`;
    let changed = false;
    for (const key of [...map.keys()])
      if (key.startsWith(prefix) && !ids.has(key.slice(prefix.length))) {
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

function reporter(hostId: string, stopped: () => boolean) {
  return (what: string) => (error: unknown) => {
    if (!stopped()) console.warn(`[workspace sidebar] ${what} failed on ${hostId}`, error);
  };
}

/** Project keys and custom names of one host, refreshed when its projects change. */
export function watchProjects(store: RuntimeStore, api: PaseoApi, hostId: string): () => void {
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

/**
 * Pull request, checks and service data of one host's workspaces, through an owned subscription.
 * It stays while the host is away, as the rows themselves do: a phone loses every connection when
 * it sleeps, and each row would otherwise redraw twice on every return. The host's next complete
 * list replaces it.
 */
export function watchWorkspaces(store: RuntimeStore, api: PaseoApi, hostId: string): () => void {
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
      const seen = new Set<string>();
      const read = (entries: readonly RawWorkspace[]) => {
        for (const entry of entries) seen.add(entry.id);
        store.setWorkspaces(hostId, entries);
      };
      read(result.entries);
      cleanups.push(
        subscription.subscribe({
          snapshot: (snapshot) => read(snapshot.entries),
          update: (message) => {
            if (message.type !== "workspace_update") return;
            const payload = message.payload;
            if (payload.kind === "upsert") read([payload.workspace]);
            else store.removeWorkspace(hostId, payload.id);
          },
        }),
      );
      // Later pages fill in hosts with more than one page of workspaces.
      let cursor = result.pageInfo.hasMore ? result.pageInfo.nextCursor : null;
      while (cursor && !stopped) {
        const page = await api.workspaces.list({ page: { limit: 200, cursor } });
        if (stopped) break;
        read(page.entries);
        cursor = page.pageInfo.hasMore ? page.pageInfo.nextCursor : null;
      }
      if (!stopped) store.keepWorkspaces(hostId, seen);
      return undefined;
    })
    .catch(report("Workspace subscription"));
  return () => {
    stopped = true;
    for (const cleanup of cleanups.splice(0)) cleanup();
  };
}

/** Context use, cost, last error and open questions of one host's chats, kept while it is away as above. */
export function watchAgents(store: RuntimeStore, api: PaseoApi, hostId: string): () => void {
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
      const seen = new Set<string>();
      const read = (agents: readonly RawAgent[]) => {
        for (const agent of agents) seen.add(agent.id);
        store.setAgents(hostId, agents);
      };
      read(result.entries.map((entry) => entry.agent));
      cleanups.push(
        subscription.subscribe({
          snapshot: (snapshot) => read(snapshot.entries.map((entry) => entry.agent)),
          update: (message) => {
            if (message.type !== "agent_update") return;
            const payload = message.payload;
            if (payload.kind === "upsert") read([payload.agent]);
            else store.removeAgent(hostId, payload.agentId);
          },
        }),
      );
      let cursor = result.pageInfo.hasMore ? result.pageInfo.nextCursor : null;
      while (cursor && !stopped) {
        const page = await api.agents.list({ page: { limit: 200, cursor } });
        if (stopped) break;
        read(page.entries.map((entry) => entry.agent));
        cursor = page.pageInfo.hasMore ? page.pageInfo.nextCursor : null;
      }
      if (!stopped) store.keepAgents(hostId, seen);
      return undefined;
    })
    .catch(report("Agent subscription"));
  return () => {
    stopped = true;
    for (const cleanup of cleanups.splice(0)) cleanup();
  };
}

/** A registered machine without what comes and goes: its status is `useOnline`. */
export type Machine = Pick<PluginHostSummary, "serverId" | "label">;

/** `next`, or `before` when it names the same machines. */
export function sameMachines(before: readonly Machine[], next: readonly Machine[]): readonly Machine[] {
  const same =
    before.length === next.length &&
    before.every((host, index) => host.serverId === next[index]!.serverId && host.label === next[index]!.label);
  return same ? before : next;
}
