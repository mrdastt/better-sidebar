import type { PluginHookContext } from "@getpaseo/plugin/server";
import {
  AUTO_METADATA_KEY,
  desiredLabels,
  labelsRun,
  planLabels,
  readOurs,
  type AgentFacts,
  type AutoLabelFlags,
  type LabelRule,
} from "../shared/labels";

/**
 * Paseo's API, typed through the plugin SDK. An install without dev packages has no
 * `@getpaseo/client`, and Paseo does not build server code that imports even a type from it.
 */
export type PaseoApi = PluginHookContext["paseo"];

/** The settings the engine reads, or null when the layout document is unreadable. */
interface LabelSettings {
  rules: LabelRule[];
  flags: AutoLabelFlags;
}

const DEBOUNCE_MS = 2000;
const PAGE = 200;

/** Everything Paseo returns for one workspace that the plan needs. */
interface WorkspaceFacts {
  id: string;
  title: string;
  project: string;
  labels: string[];
  ours: string[];
}

async function allWorkspaces(paseo: PaseoApi): Promise<WorkspaceFacts[]> {
  const found: WorkspaceFacts[] = [];
  let cursor: string | undefined;
  for (;;) {
    const result = await paseo.workspaces.list({ page: { limit: PAGE, cursor } });
    for (const entry of result.entries) {
      if (entry.archivingAt) continue;
      found.push({
        id: entry.id,
        title: entry.title ?? entry.name,
        // No project: a "project contains" rule never matches.
        project: entry.projectDisplayName ?? "",
        labels: entry.labels ?? [],
        ours: readOurs(entry.metadata?.[AUTO_METADATA_KEY]),
      });
    }
    if (!result.pageInfo.hasMore || !result.pageInfo.nextCursor) return found;
    cursor = result.pageInfo.nextCursor;
  }
}

async function agentsByWorkspace(paseo: PaseoApi): Promise<Map<string, AgentFacts[]>> {
  const byWorkspace = new Map<string, AgentFacts[]>();
  let cursor: string | undefined;
  for (;;) {
    const result = await paseo.agents.list({ page: { limit: PAGE, cursor } });
    for (const { agent } of result.entries) {
      if (!agent.workspaceId || agent.archivedAt) continue;
      const list = byWorkspace.get(agent.workspaceId) ?? [];
      list.push({
        status: agent.status,
        requiresAttention: agent.requiresAttention ?? false,
        attentionReason: agent.attentionReason ?? null,
        pendingPermissions: agent.pendingPermissions.length,
        background: agent.background ?? false,
        labels: agent.labels,
        provider: agent.provider,
        model: agent.model,
        thinkingOptionId: agent.thinkingOptionId ?? null,
      });
      byWorkspace.set(agent.workspaceId, list);
    }
    if (!result.pageInfo.hasMore || !result.pageInfo.nextCursor) return byWorkspace;
    cursor = result.pageInfo.nextCursor;
  }
}

/**
 * Applies the plan to one workspace: sets and unsets Paseo labels, then records what it set.
 * The record is written first for additions, so a crash never leaves a label we cannot tell from
 * a hand-set one.
 */
async function apply(paseo: PaseoApi, workspace: WorkspaceFacts, desired: string[]) {
  const plan = planLabels(workspace.labels, workspace.ours, desired);
  const handle = paseo.workspaces.ref(workspace.id);
  const record = [...new Set([...workspace.ours, ...plan.ours])];
  if (plan.add.length > 0) await handle.setMetadata({ [AUTO_METADATA_KEY]: record });
  for (const name of plan.remove) await handle.setLabel(name, { assigned: false });
  for (const name of plan.add) await handle.setLabel(name, { assigned: true });
  const changed =
    plan.ours.length !== workspace.ours.length || plan.ours.some((n, i) => n !== workspace.ours[i]);
  if (changed || plan.add.length > 0) await handle.setMetadata({ [AUTO_METADATA_KEY]: plan.ours });
}

/**
 * Keeps workspace labels in line with the rules and automatic labels. Runs in the plugin server,
 * driven by lifecycle events and the settings page (no polling), and batches bursts into one pass
 * about two seconds after the last event.
 */
export function createLabelEngine(options: {
  settings: () => Promise<LabelSettings | null>;
  /**
   * The plugin's own connection (Paseo 0.23 and later), used for every pass: there, the one of an RPC
   * ends with its handler. Without it the last one seen is kept, which older hosts leave open.
   */
  own?: PaseoApi;
  onError?: (error: unknown) => void;
  /** Wait before a pass; about two seconds by default. */
  delayMs?: number;
}) {
  const delayMs = options.delayMs ?? DEBOUNCE_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let paseo = options.own;
  let clean = false;
  let running: Promise<void> = Promise.resolve();
  /** A whole pass with nothing switched on is done: no label of ours is left, so later ones have nothing to do. */
  let bare = false;

  async function pass(api: PaseoApi, removeAll: boolean) {
    const settings = await options.settings();
    if (!settings) return;
    const idle = !labelsRun(settings.rules, settings.flags);
    if (idle && bare && !removeAll) return;
    bare = false;
    let failed = false;
    const [workspaces, agents] = await Promise.all([
      allWorkspaces(api),
      removeAll ? Promise.resolve(new Map<string, AgentFacts[]>()) : agentsByWorkspace(api),
    ]);
    for (const workspace of workspaces) {
      if (removeAll && workspace.ours.length === 0) continue;
      const desired = removeAll
        ? []
        : desiredLabels({
            title: workspace.title,
            project: workspace.project,
            rules: settings.rules,
            flags: settings.flags,
            agents: agents.get(workspace.id) ?? [],
          });
      try {
        await apply(api, workspace, desired);
      } catch (error) {
        failed = true;
        options.onError?.(error);
      }
    }
    bare = idle && !failed;
  }

  function schedule(api: PaseoApi, removeAll: boolean, delay: number) {
    const used = (paseo = options.own ?? api);
    clean = clean || removeAll;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      const wipe = clean;
      clean = false;
      running = running.then(() => pass(used, wipe)).catch((error) => options.onError?.(error));
    }, delay);
  }

  return {
    /** Something changed on this host: work out the labels again soon. */
    touch(api: PaseoApi) {
      schedule(api, false, delayMs);
    },
    /** The settings page changed a rule or switch, or asked to remove the labels. */
    request(api: PaseoApi, removeAll: boolean) {
      schedule(api, removeAll, removeAll ? 0 : delayMs);
    },
    /** The API to use, so a settings change can run without an event of its own. */
    get api() {
      return paseo;
    },
    stop() {
      if (timer) clearTimeout(timer);
      timer = undefined;
    },
  };
}
