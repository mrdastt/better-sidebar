/**
 * Label rules and automatic labels, as pure functions. The plugin server applies them to Paseo's
 * workspace labels; the Labels page edits the settings they read.
 */

export const RULE_MATCHES = ["title", "project"] as const;
export type RuleMatch = (typeof RULE_MATCHES)[number];

export interface LabelRule {
  id: string;
  match: RuleMatch;
  contains: string;
  label: string;
  enabled: boolean;
}

export const AUTO_LABELS = ["status", "reply", "you", "model"] as const;
export type AutoLabel = (typeof AUTO_LABELS)[number];
export type AutoLabelFlags = Record<AutoLabel, boolean>;

/** The workspace key a plugin stores the labels it set under, in the workspace's metadata. */
export const AUTO_METADATA_KEY = "better-sidebar.auto";

const PARENT_AGENT_LABEL = "paseo.parent-agent-id";

/** What the server needs of an agent. */
export interface AgentFacts {
  status: string;
  requiresAttention: boolean;
  attentionReason: string | null;
  pendingPermissions: number;
  background: boolean;
  labels: Readonly<Record<string, string>>;
  provider: string;
  model: string | null;
  thinkingOptionId: string | null;
}

export const labelKey = (label: string) => label.trim().toLowerCase();

/** Rules whose text is found, ignoring case, in the workspace title or the project name. */
export function ruleLabels(
  rules: readonly LabelRule[],
  target: { title: string; project: string },
): string[] {
  const found: string[] = [];
  for (const rule of rules) {
    if (!rule.enabled) continue;
    const needle = rule.contains.trim().toLowerCase();
    const label = rule.label.trim();
    if (!needle || !label) continue;
    const text = rule.match === "title" ? target.title : target.project;
    if (text.toLowerCase().includes(needle)) found.push(label);
  }
  return found;
}

const visible = (agents: readonly AgentFacts[]) =>
  agents.filter((agent) => !agent.background && agent.status !== "closed");

/**
 * One status for a workspace, worst first: Blocked (an agent failed), Running, Waiting (it
 * finished or asks for permission and you have not looked), Idle. Null with no live chat.
 */
export function statusLabel(agents: readonly AgentFacts[]): string | null {
  const live = visible(agents);
  if (live.length === 0) return null;
  if (live.some((agent) => agent.status === "error")) return "Blocked";
  if (live.some((agent) => agent.status === "running")) return "Running";
  if (live.some((agent) => agent.requiresAttention || agent.pendingPermissions > 0))
    return "Waiting";
  return "Idle";
}

/** `provider · model · effort`, leaving out what the agent does not report. */
export function modelLabel(agent: AgentFacts): string {
  return [agent.provider, agent.model, agent.thinkingOptionId]
    .filter((part): part is string => !!part && part !== "default")
    .join(" · ");
}

/** A chat a person started: no parent agent and not a background helper. */
const startedByPerson = (agent: AgentFacts) =>
  !agent.background && !agent.labels[PARENT_AGENT_LABEL];

/** The automatic labels a workspace's agents call for. */
export function autoLabels(agents: readonly AgentFacts[], flags: AutoLabelFlags): string[] {
  const found: string[] = [];
  const live = visible(agents);
  if (flags.status) {
    const status = statusLabel(agents);
    if (status) found.push(status);
  }
  if (
    flags.reply &&
    live.some((a) => a.pendingPermissions > 0 || a.attentionReason === "permission")
  )
    found.push("Reply");
  if (flags.you && live.some(startedByPerson)) found.push("You");
  if (flags.model) {
    for (const agent of live) {
      const label = modelLabel(agent);
      if (label) found.push(label);
    }
  }
  return found;
}

/** Whether any rule or automatic label is on. */
export const labelsRun = (rules: readonly LabelRule[], flags: AutoLabelFlags): boolean =>
  rules.some((rule) => rule.enabled) || AUTO_LABELS.some((name) => flags[name]);

/** Every name the plugin wants on a workspace: rules first, then automatic labels, no repeats. */
export function desiredLabels(input: {
  title: string;
  project: string;
  rules: readonly LabelRule[];
  flags: AutoLabelFlags;
  agents: readonly AgentFacts[];
}): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const label of [
    ...ruleLabels(input.rules, input),
    ...autoLabels(input.agents, input.flags),
  ]) {
    if (seen.has(labelKey(label))) continue;
    seen.add(labelKey(label));
    kept.push(label);
  }
  return kept;
}

interface LabelPlan {
  add: string[];
  remove: string[];
  /** The names the plugin owns on the workspace afterwards. */
  ours: string[];
}

/**
 * What to change on one workspace. `current` is what Paseo reports, `ours` what this plugin set
 * earlier, `desired` what it wants now. A label already there that we did not set was set by hand:
 * it is never added, removed or claimed. One of ours that is gone from `current` was removed by
 * hand and is dropped from `ours` (and added again only if it is still wanted).
 */
export function planLabels(
  current: readonly string[],
  ours: readonly string[],
  desired: readonly string[],
): LabelPlan {
  const present = new Map(current.map((label) => [labelKey(label), label]));
  const ownKeys = new Set(ours.map(labelKey));
  const wanted = new Map(desired.map((label) => [labelKey(label), label]));
  const remove: string[] = [];
  const add: string[] = [];
  const kept: string[] = [];
  for (const [key, name] of present) {
    if (!ownKeys.has(key)) continue;
    if (wanted.has(key)) kept.push(name);
    else remove.push(name);
  }
  for (const [key, name] of wanted) {
    if (present.has(key)) continue;
    add.push(name);
    kept.push(name);
  }
  return { add, remove, ours: kept };
}

/** Parses the stored `ours` list; anything else is no list. */
export function readOurs(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}
