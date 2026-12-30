import type {
  PluginAgentSnapshot,
  PluginProjectSnapshot,
} from "@getpaseo/plugin";
import type { Group, PluginHostSummary, Query } from "@getpaseo/plugin/client";
import type { ProjectColor, SidebarPreferences } from "../shared/preferences";
import { desiredLabels, labelKey } from "../shared/labels";
import type { Workspace, WorkspaceIndicator } from "./model";

/**
 * Built-in sample data for the settings preview: three machines (one
 * offline), grouped projects, workspaces in every status, old idle ones, labels and chats,
 * so each option shows on an empty install too. Pure: the
 * preview's hooks (client/source.tsx) read it instead of the host's state.
 */

export interface Sample {
  hosts: readonly PluginHostSummary[];
  workspaces: readonly Workspace[];
  agents: readonly PluginAgentSnapshot[];
  projects: readonly PluginProjectSnapshot[];
}

type Kind = "workspace" | "agent" | "project";
const ref = <K extends Kind>(kind: K, hostId: string, id: string) =>
  Object.freeze({ kind, key: JSON.stringify([hostId, id]), hostId, id });

const WORKSTATION = "sample-workstation";
const LAPTOP = "sample-laptop";
const SERVER = "sample-server";

/** Project: host, id, name, colour. */
const PROJECTS: [host: string, id: string, name: string, color: ProjectColor][] = [
  [WORKSTATION, "storefront", "Storefront", "emerald"],
  [WORKSTATION, "api", "API", "violet"],
  [WORKSTATION, "mobile", "Mobile app", "sky"],
  [WORKSTATION, "design", "Design system", "pink"],
  [WORKSTATION, "docs", "Docs site", "teal"],
  [WORKSTATION, "blog", "Blog", "amber"],
  [LAPTOP, "blog", "Blog", "amber"],
  [LAPTOP, "dotfiles", "Dotfiles", "slate"],
  [LAPTOP, "notes", "Notes", "indigo"],
  [SERVER, "monitor", "Monitoring", "orange"],
];

const DAY = 1440;

/**
 * Workspace: host, id, project, title, status, minutes since its status changed, label indexes
 * (into the sample's labels: review, urgent, idea, blocked), minutes since it was pinned.
 */
const WORKSPACES: [string, string, string, string, WorkspaceIndicator, number, number[], number?][] = [
  [WORKSTATION, "w1", "storefront", "Checkout redesign", "running", 1, [0]],
  [WORKSTATION, "w2", "storefront", "Search filters", "attention", 180, []],
  [WORKSTATION, "w23", "storefront", "Address form", "done", 25, []],
  [WORKSTATION, "w3", "storefront", "Gift cards", "done", 21 * DAY, []],
  [WORKSTATION, "w4", "storefront", "Old login flow", "done", 34 * DAY, []],
  [WORKSTATION, "w5", "storefront", "Try tRPC", "done", 40 * DAY, []],
  [WORKSTATION, "w6", "storefront", "Size guide", "done", 52 * DAY, []],
  [WORKSTATION, "w7", "api", "Rate limits", "done", DAY, [2]],
  [WORKSTATION, "w8", "mobile", "Push notifications", "needs_input", 14, [1], 10],
  [WORKSTATION, "w9", "mobile", "Login fix", "done", 2 * DAY, [3]],
  [WORKSTATION, "w10", "design", "Button states", "done", 3 * DAY, []],
  [WORKSTATION, "w11", "design", "Color tokens", "done", 4 * DAY, []],
  [WORKSTATION, "w12", "docs", "Upgrade guide", "running", 2, [], 5],
  [WORKSTATION, "w13", "docs", "Broken links", "waiting", 40, [3]],
  [WORKSTATION, "w14", "blog", "Image sizes", "done", 3 * DAY, [2]],
  [LAPTOP, "w15", "blog", "RSS feed", "failed", 360, []],
  [LAPTOP, "w16", "dotfiles", "Shell prompt", "done", DAY, []],
  [LAPTOP, "w17", "dotfiles", "Zsh plugins", "done", 3 * DAY, []],
  [LAPTOP, "w18", "notes", "Sync fix", "attention", 120, []],
  [LAPTOP, "w19", "notes", "Export to PDF", "done", 5 * DAY, []],
  [LAPTOP, "w20", "notes", "Search", "done", 8 * DAY, []],
  [SERVER, "w21", "monitor", "Disk space alerts", "done", 2 * DAY, []],
  [SERVER, "w22", "monitor", "Uptime alerts", "done", 9 * DAY, []],
];

/** Workspaces an agent made, by id: their parent workspace (Paseo 0.18's parentWorkspace). */
const PARENTS: Record<string, string> = { w23: "w1" };

/** Chat: workspace, id, title, status, minutes since activity. */
const CHATS: [string, string, string, "running" | "needs" | "idle", number][] = [
  ["w1", "c1", "Payment step", "running", 0],
  ["w1", "c2", "Address lookup", "needs", 4],
  ["w1", "c3", "Write tests", "idle", 40],
  ["w1", "c4", "Tidy styles", "idle", 90],
];

const SAMPLE_LABELS = ["review", "urgent", "idea", "blocked"];
/** Label colours, for sample labels the user has not coloured. */
const LABEL_COLORS: Record<string, ProjectColor> = { urgent: "red", blocked: "red", idea: "amber" };

/** The sample, with times relative to `now`. */
export function makeSample(now: number): Sample {
  const labels = SAMPLE_LABELS;
  const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
  const projectOf = new Map(PROJECTS.map(([host, id, name]) => [id, { host, name }]));
  const projects = PROJECTS.map(([hostId, id, name]): PluginProjectSnapshot => ({
    ref: ref("project", hostId, id),
    hostId,
    displayName: name,
    rootPath: `/home/you/${name}`,
    kind: "git",
    iconRevision: null,
  }));
  const workspaces = WORKSPACES.map(
    ([hostId, id, projectId, title, indicator, minutes, labelIndexes, pinned], index) => {
      const project = projectOf.get(projectId) ?? { host: hostId, name: projectId };
      return {
        ref: ref("workspace", hostId, id),
        hostId,
        project: ref("project", hostId, projectId),
        pinnedAt: pinned === undefined ? null : ago(pinned),
        labels: labelIndexes.map((i) => labels[i]),
        background: false,
        branch: title.toLowerCase().replace(/ /g, "-"),
        createdAt: ago(minutes + 60 * (index + 1)),
        lastPromptAt: ago(minutes),
        parentAgent: null,
        parentWorkspace: PARENTS[id] ? ref("workspace", hostId, PARENTS[id]) : null,
        metadata: {},
        indicator,
        indicatorLabel: null,
        id,
        projectId,
        projectDisplayName: project.name,
        projectRootPath: `/home/you/${project.name}`,
        directory: `/home/you/${project.name}`,
        projectKind: "git",
        kind: "worktree",
        name: title,
        title,
        status: indicator,
        statusEnteredAt: ago(minutes),
        archivingAt: null,
        diffStat: index % 2 === 0 ? { additions: 12 * (index + 1), deletions: 3 * index } : null,
      } satisfies Workspace;
    },
  );
  const SAMPLE_PROVIDERS = ["claude", "codex", "opencode", "copilot"];
  const hostOf = new Map(WORKSPACES.map(([host, id]) => [id, host]));
  const agents = CHATS.map(([workspaceId, id, title, state, minutes], index): PluginAgentSnapshot => {
    const hostId = hostOf.get(workspaceId) ?? WORKSTATION;
    return {
      ref: ref("agent", hostId, id),
      hostId,
      workspace: ref("workspace", hostId, workspaceId),
      parentAgent: null,
      id,
      workspaceId,
      // Varied, so the Chat rows icons show in the preview.
      provider: SAMPLE_PROVIDERS[index % SAMPLE_PROVIDERS.length]!,
      status: state === "running" ? "running" : "idle",
      backgroundWork: { count: 0 },
      background: false,
      createdAt: ago(minutes + 5),
      updatedAt: ago(minutes),
      lastActivityAt: ago(minutes),
      title,
      cwd: "/home/you",
      model: null,
      currentModeId: null,
      thinkingOptionId: null,
      requiresAttention: state === "needs",
      attentionReason: state === "needs" ? "permission" : null,
      parentAgentId: null,
      labels: {},
      metadata: {},
      lastUsage: null,
      sessionMetrics: [],
      pendingPermissions: [],
    };
  });
  return {
    hosts: [
      { serverId: WORKSTATION, label: "Workstation", status: "online" },
      { serverId: LAPTOP, label: "Laptop", status: "online" },
      { serverId: SERVER, label: "Home server", status: "offline" },
    ],
    workspaces,
    agents,
    projects,
  };
}

/**
 * The user's preferences fitted to the sample: sample groups instead of the user's (which hold
 * real projects), sample project colours, label colours where the user has none, every
 * filter cleared, no space picked, and only the sample's own folds.
 */
export function previewValues(values: SidebarPreferences): SidebarPreferences {
  const project = (hostId: string, id: string) => ({
    kind: "project" as const,
    hostId,
    viewKey: JSON.stringify([hostId, id]),
  });
  return {
    ...values,
    groups: [
      {
        id: "sample-shop",
        icon: "Globe",
        name: "Shop",
        color: "auto",
        items: [project(WORKSTATION, "storefront"), project(WORKSTATION, "api")],
      },
      {
        id: "sample-work",
        icon: "Briefcase",
        name: "Work",
        color: "auto",
        items: [project(WORKSTATION, "mobile"), project(WORKSTATION, "design")],
      },
      {
        id: "sample-personal",
        icon: "House",
        name: "Personal",
        color: "auto",
        items: [project(WORKSTATION, "docs"), project(WORKSTATION, "blog")],
      },
    ],
    projectColors: Object.fromEntries(
      PROJECTS.map(([hostId, id, , color]) => [JSON.stringify([hostId, id]), color]),
    ),
    projectIcons: {},
    hostOverrides: {
      // No colours chosen, as most users leave them: machines read muted, as in stock.
      [WORKSTATION]: { color: "auto", icon: "desktop" },
      [LAPTOP]: { color: "auto", icon: "laptop" },
      [SERVER]: { color: "auto", icon: "server" },
    },
    labelColors: { ...LABEL_COLORS, ...values.labelColors },
    // Workstation, Laptop, Home server: the order of their last activity.
    machineOrder: "recent",
    activeSpace: null,
    hostFilter: [],
    projectFilter: [],
    labelFilter: [],
    quickFilter: [],
    // Design system and the two other machines start folded, as drawn.
    collapsed: [
      `project:${JSON.stringify([WORKSTATION, "design"])}`,
      `host:${LAPTOP}`,
      `host:${SERVER}`,
    ],
  };
}

function compareValues(left: unknown, right: unknown, direction: number): number {
  if (Object.is(left, right)) return 0;
  if (left === null || left === undefined) return 1;
  if (right === null || right === undefined) return -1;
  if (typeof left === "number" && typeof right === "number") return (left - right) * direction;
  return String(left).localeCompare(String(right)) * direction;
}

/** The SDK's collection query (filter, order, group) over sample snapshots. */
export function runQuery<Snapshot extends { hostId: string; ref: unknown }>(
  snapshots: readonly Snapshot[],
  query: Query<Snapshot> = {},
): readonly Snapshot["ref"][] | readonly Group<Snapshot["ref"]>[] {
  const items = snapshots.filter(
    (item) =>
      (!query.hosts || query.hosts.includes(item.hostId)) && (!query.where || query.where(item)),
  );
  const order = query.orderBy;
  if (typeof order === "function") items.sort(order);
  else if (order !== undefined) {
    const field = typeof order === "object" ? order[0] : order;
    const direction = typeof order === "object" && order[1] === "desc" ? -1 : 1;
    items.sort((a, b) => compareValues(a[field], b[field], direction));
  }
  if (!query.groupBy) return items.map((item) => item.ref);
  const groups = new Map<
    string,
    { key: string; title: string | null; color: string | null; items: Snapshot["ref"][] }
  >();
  for (const item of items) {
    const value = query.groupBy(item);
    const keys = typeof value === "string" || "key" in value ? [value] : value;
    const seen = new Set<string>();
    for (const entry of keys) {
      const descriptor = typeof entry === "string" ? { key: entry } : entry;
      if (seen.has(descriptor.key)) continue;
      seen.add(descriptor.key);
      let group = groups.get(descriptor.key);
      if (!group) {
        group = {
          key: descriptor.key,
          title: descriptor.title ?? null,
          color: descriptor.color ?? null,
          items: [],
        };
        groups.set(descriptor.key, group);
      }
      group.items.push(item.ref);
    }
  }
  return [...groups.values()];
}

/**
 * The sample with the user's label rules and automatic labels applied, the way the plugin
 * server applies them to real workspaces: a rule or automatic label that is on shows its label
 * on matching sample rows.
 */
export function withSampleLabels(sample: Sample, values: SidebarPreferences): Sample {
  if (!values.features.labels) return sample;
  const names = new Map(sample.projects.map((project) => [project.ref.key, project.displayName]));
  const agentsOf = new Map<string, Sample["agents"][number][]>();
  for (const agent of sample.agents) {
    const list = agentsOf.get(agent.workspace.key) ?? [];
    list.push(agent);
    agentsOf.set(agent.workspace.key, list);
  }
  const workspaces = sample.workspaces.map((workspace) => {
    const added = desiredLabels({
      title: workspace.title ?? workspace.name,
      project: (workspace.project && names.get(workspace.project.key)) ?? "",
      rules: values.labelRules,
      flags: values.autoLabels,
      agents: (agentsOf.get(workspace.ref.key) ?? []).map((agent) => ({
        status: agent.status,
        requiresAttention: agent.requiresAttention,
        attentionReason: agent.attentionReason,
        pendingPermissions: 0,
        background: agent.background,
        labels: agent.labels,
        provider: agent.provider,
        model: agent.model,
        thinkingOptionId: agent.thinkingOptionId,
      })),
    });
    if (added.length === 0) return workspace;
    const have = new Set(workspace.labels.map(labelKey));
    return { ...workspace, labels: [...workspace.labels, ...added.filter((name) => !have.has(labelKey(name)))] };
  });
  return { ...sample, workspaces };
}
