/**
 * Mark as read and Mark as unread, through the app's own daemon client.
 *
 * Paseo's plugin kit (0.18.2) has no call for a workspace's or chat's unread state; stock's menu
 * reaches it through the app's host runtime store, which the app keeps as a singleton on
 * `globalThis.__paseoHostRuntimeStore`. This module is the only place that touches it. It checks
 * every step (the store, the host's client, the client's method) and never throws into the UI:
 * where a step is missing the item stays in the menu, dimmed, with the reason. Remove it once the
 * kit has a supported call. `tests/host-runtime-check.mjs` checks an installed Paseo bundle still
 * has what this needs.
 */

interface DaemonClient {
  markWorkspaceUnread?: (workspaceId: string) => Promise<void>;
  /** One workspace per call (the request carries a single `workspaceId`). */
  clearWorkspaceAttention?: (workspaceId: string) => Promise<void>;
  clearAgentAttention?: (agentId: string) => Promise<void>;
  renameProject?: (projectId: string, customName: string | null) => Promise<unknown>;
  removeProject?: (projectId: string) => Promise<unknown>;
}

export interface HostRuntimeStore {
  getClient?: (serverId: string) => DaemonClient | null;
}

type Action = () => Promise<void>;

/** What a Mark as read / unread item does: an action, or why it cannot be used right now. */
export type ReadItem = { label: string; icon: string } & (
  | { run: Action; reason?: undefined }
  | { run?: undefined; reason: string }
);

export const NOT_AVAILABLE = "Not available in this Paseo version";
export const HOST_OFFLINE = "Machine offline";

const appStore = () =>
  (globalThis as { __paseoHostRuntimeStore?: HostRuntimeStore }).__paseoHostRuntimeStore;

/**
 * The host's client, keyed as the plugin kit keys it (`hostId` is the app's server id). As stock,
 * this asks the store for the client and nothing else: a host whose client exists can take the
 * request. Missing store: "route"; no client for the host: "offline".
 */
export function clientFor(
  serverId: string,
  store: HostRuntimeStore | undefined = appStore(),
): DaemonClient | "route" | "offline" {
  try {
    if (!store || typeof store.getClient !== "function") return "route";
    return store.getClient(serverId) ?? "offline";
  } catch {
    return "route";
  }
}

type Method = "clearWorkspaceAttention" | "markWorkspaceUnread" | "clearAgentAttention";

/** One call per id on the host's client, or the reason it cannot be made. */
function route(serverId: string, method: Method, ids: readonly string[], store?: HostRuntimeStore) {
  const client = clientFor(serverId, store);
  if (client === "offline") return { reason: HOST_OFFLINE };
  if (client === "route" || typeof client[method] !== "function") return { reason: NOT_AVAILABLE };
  const call = client[method]!.bind(client);
  return { run: () => Promise.all(ids.map((id) => call(id))).then(() => undefined) };
}

/**
 * Rename a project on each of its hosts, as stock's project menu does (the kit has no call for
 * it). A blank name clears the custom name. Rejects with the reason when a host can't take it.
 */
export async function renameProject(
  projects: readonly { hostId: string; id: string }[],
  name: string,
): Promise<void> {
  const calls = projects.map((project) => {
    const client = clientFor(project.hostId);
    if (client === "offline") throw new Error(HOST_OFFLINE);
    if (client === "route" || typeof client.renameProject !== "function")
      throw new Error(NOT_AVAILABLE);
    return client.renameProject.bind(client, project.id, name.trim() || null);
  });
  await Promise.all(calls.map((call) => call()));
}

/**
 * Remove a project from each of its hosts, as stock's Remove project does: every host must take
 * the call and be connected before any is sent, then a failure on any host rejects.
 */
export async function removeProject(projects: readonly { hostId: string; id: string }[]): Promise<void> {
  const calls = projects.map((project) => {
    const client = clientFor(project.hostId);
    if (client === "offline") throw new Error(HOST_OFFLINE);
    if (client === "route" || typeof client.removeProject !== "function")
      throw new Error(NOT_AVAILABLE);
    return client.removeProject.bind(client, project.id);
  });
  const results = await Promise.allSettled(calls.map((call) => call()));
  if (results.some((result) => result.status === "rejected"))
    throw new Error("Failed to remove some workspaces");
}

/** Mark as read for workspaces on one host; null when the app offers no route or host is offline. */
export function markWorkspaceRead(serverId: string, workspaceIds: readonly string[]): Action | null {
  return route(serverId, "clearWorkspaceAttention", workspaceIds).run ?? null;
}

/**
 * Stock's rule (the 0.18.2 sidebar): a workspace that needs a look (attention) or failed can be
 * marked read; a finished one (done) can be marked unread; running or waiting ones neither.
 */
export function readState(status: string): "unread" | "read" | null {
  return status === "attention" || status === "failed" ? "unread" : status === "done" ? "read" : null;
}

const BUSY: Record<string, string> = {
  running: "Running",
  waiting: "Waiting",
  needs_input: "Waiting for you",
};

/**
 * A workspace's Mark as read / Mark as unread item, always present. `hasReadChat`: the workspace
 * has a finished chat the daemon can mark unread (its rule: a root, non-background chat that is
 * idle, closed or failed, with nothing waiting).
 */
export function workspaceReadItem(
  workspace: { hostId: string; id: string; status: string },
  hasReadChat: boolean,
  store?: HostRuntimeStore,
): ReadItem {
  const state = readState(workspace.status);
  if (state === "unread") {
    const to = route(workspace.hostId, "clearWorkspaceAttention", [workspace.id], store);
    return { label: "Mark as read", icon: "CircleCheck", ...to } as ReadItem;
  }
  const item = { label: "Mark as unread", icon: "CircleDot" };
  if (state === null) return { ...item, reason: BUSY[workspace.status] ?? "Running" };
  if (!hasReadChat) return { ...item, reason: "No finished chat yet" };
  return { ...item, ...route(workspace.hostId, "markWorkspaceUnread", [workspace.id], store) } as ReadItem;
}

/** A chat's Mark as read, always present; a chat cannot be marked unread on its own. */
export function chatReadItem(chat: { hostId: string; id: string; indicator: string }): ReadItem {
  const item = { label: "Mark as read", icon: "CircleCheck" };
  const state = readState(chat.indicator);
  if (state === "unread") return { ...item, ...route(chat.hostId, "clearAgentAttention", [chat.id]) } as ReadItem;
  return { ...item, reason: state === "read" ? "Already read" : (BUSY[chat.indicator] ?? "Running") };
}

/** The daemon's "read agent" rule for Mark as unread (server session, workspace.mark_unread). */
export function isReadChat(agent: {
  parentAgentId: string | null;
  background: boolean;
  status: string;
  requiresAttention: boolean;
}): boolean {
  return (
    !agent.parentAgentId &&
    !agent.background &&
    (agent.status === "idle" || agent.status === "closed" || agent.status === "error") &&
    !agent.requiresAttention
  );
}
