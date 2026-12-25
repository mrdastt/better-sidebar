import { useCallback, useEffect, useMemo, useState } from "react";
import type { PluginAgentSnapshot } from "@getpaseo/plugin";
import type { ProjectRef, WorkspaceRef } from "@getpaseo/plugin/client";
import type { SidebarPreferences } from "../shared/preferences";
import { NO_PROJECT, NO_PROJECT_NAME } from "../shared/no-project";
import { chatKey, type ChatItem } from "./groups";
import type { ProjectFacts, ProjectInput } from "./layout";
import {
  chatState,
  raisedKey,
  raisedState,
  raisedUntil,
  strongerRaised,
  compareNames,
  comparePinned,
  compareStatusRows,
  compareWorkspaces,
  isOlder,
  isVisible,
  labelKey,
  workspaceState,
  type RaisedState,
  type SortFacts,
  type Workspace,
  type WorkspaceIndicator,
} from "./model";
import { useHour } from "./clock";
import { noProjectRef, type ProjectItem } from "./no-project";
import type { Ranks } from "./order";
import { useWaitingChats, type ProjectDirectory } from "./runtime";
import { useAgents, useProjects, useWorkspaces } from "./source";

/**
 * The adapter between Paseo's query hooks and the list model. Queries return refs only, so each
 * fact the model needs is one query; this turns them into plain data.
 */
export interface SidebarData {
  /** Visible pinned workspaces, most recently pinned first. */
  pinned: readonly WorkspaceRef[];
  /** Projects in name order, filtered by host; first, one entry per host with workspaces that have none. */
  projects: ProjectInput<ProjectItem>[];
  facts: ProjectFacts<WorkspaceRef>;
  /** Project view key of each pinned workspace, by ref key, for following the active space. */
  pinnedViewKeys: ReadonlyMap<string, string>;
  /**
   * Chats that are not archived or background helpers, with their status. A `closed` one counts:
   * the daemon has only not loaded it since it started.
   */
  chats: readonly ChatItem[];
  /** Visible unpinned workspaces in the chosen sort, for the flat view. */
  flat: readonly WorkspaceRef[];
  /** Visible unpinned workspaces by status, newest status change first. */
  statusGroups: readonly { key: string; title: string | null; items: readonly WorkspaceRef[] }[];
  multiHost: boolean;
  /** Workspaces (pinned too) by project view key, ignoring the quick filters, for what a Space holds. */
  known: ReadonlyMap<string, readonly WorkspaceRef[]>;
  /** Each chat's workspace, by chat ref key; absent when the filters hide the workspace. */
  homes: ReadonlyMap<string, WorkspaceRef & { viewKey: string }>;
  /** Where each visible workspace ranks by created time and by last activity, newest first. */
  ranks: Ranks;
  /** Open chats of each workspace, by workspace ref key, latest activity first. */
  chatsByWorkspace: ReadonlyMap<string, readonly ChatItem[]>;
  /** Tree: the parent workspace key of each workspace an agent made, by ref key. */
  parentOf: ReadonlyMap<string, string>;
  /** The chats waiting for a permission answer, by `chatKey`. */
  waiting: ReadonlySet<string>;
  /** The strongest raised state of each workspace's chats, by `raisedKey`; raises its status. */
  raised: ReadonlyMap<string, RaisedState>;
  /** Counts the times a raised state went stale, so rows that show one read it again. */
  raisedExpired: number;
  /** Each host's best rank by last activity, for sorting machines by Recent. */
  hostRecency: ReadonlyMap<string, number>;
  /** Every label in use, for the label filter. */
  labels: readonly { key: string; title: string }[];
  /** One project per view key, and "No project" when used, for the project filter. */
  projectOptions: readonly { viewKey: string; reference: ProjectItem }[];
  /**
   * Visible workspaces (pinned too) by status, ignoring the quick filters, for the status
   * chips; empty with them off.
   */
  counted: readonly { key: string; title: string | null; items: readonly WorkspaceRef[] }[];
  /** What needs you, latest first, for the Inbox strip; empty with it off. */
  inbox: { workspaces: readonly WorkspaceRef[]; chats: readonly ChatItem[] };
  /** Every list past all filters, for saving an order without losing the place of what they hide. */
  whole(): WholeSidebar;
}

export interface WholeSidebar {
  projects: readonly ProjectInput<ProjectItem>[];
  /** Workspaces, pinned too, by project view key. */
  rows: ReadonlyMap<string, readonly WorkspaceRef[]>;
  /** Most recently pinned first. */
  pinned: readonly WorkspaceRef[];
  ranks: Ranks;
}

/** Everything the filters see and hide, from the sort facts each workspace came grouped by. */
function wholeOf(
  groups: readonly { key: string; items: readonly WorkspaceRef[] }[],
): Omit<WholeSidebar, "projects"> {
  type Facts = SortFacts & { viewKey: string };
  const all = groups.flatMap((group) => {
    const facts = JSON.parse(group.key) as Facts;
    return group.items.map((ref) => ({ ...facts, hostId: ref.hostId, id: ref.id, ref }));
  });
  const ranked = (sort: "created" | "lastPrompt") => [...all].sort(compareWorkspaces(sort)).map(({ ref }) => ref);
  const newest = ranked("created");
  const viewKeyOf = new Map(all.map((row) => [row.ref.key, row.viewKey]));
  const rows = new Map<string, WorkspaceRef[]>();
  for (const ref of newest) {
    const viewKey = viewKeyOf.get(ref.key)!;
    rows.set(viewKey, [...(rows.get(viewKey) ?? []), ref]);
  }
  const rank = (refs: readonly WorkspaceRef[]) => new Map(refs.map((ref, index) => [ref.key, index]));
  return {
    rows,
    pinned: all.filter((row) => row.pinnedAt).sort(comparePinned).map(({ ref }) => ref),
    ranks: { newest: rank(newest), recent: rank(ranked("lastPrompt")) },
  };
}

const NONE_RAISED: ReadonlyMap<string, RaisedState> = new Map();

/**
 * The strongest raised state (`RAISED_KEY` in a chat's metadata) of each workspace's chats, by
 * workspace ref key. The same map while the marks are the same, so the queries that read it
 * re-run only when a mark changes. A mark nobody renews changes nothing in Paseo when it goes
 * stale, so a timer reads the marks again then; `expired` counts those.
 */
function useRaisedStates(): { raised: ReadonlyMap<string, RaisedState>; expired: number } {
  const [expired, setExpired] = useState(0);
  const groups = useAgents(
    useMemo(
      () => ({
        where: (agent: PluginAgentSnapshot) => !agent.background && raisedState(agent.metadata) !== null,
        groupBy: (agent: PluginAgentSnapshot) =>
          `${raisedUntil(agent.metadata) ?? ""} ${raisedState(agent.metadata)} ${raisedKey(agent.workspace)}`,
      }),
      // eslint-disable-next-line react-hooks/exhaustive-deps -- read the marks again once one is stale
      [expired],
    ),
  );
  const marked = groups.map((group) => {
    const space = group.key.indexOf(" ");
    return { until: Number(group.key.slice(0, space)) || Infinity, mark: group.key.slice(space + 1) };
  });
  const next = Math.min(...marked.map((entry) => entry.until));
  useEffect(() => {
    if (next === Infinity) return;
    // At most an hour: setTimeout fires at once past 24 days, and a writer's clock can be wrong.
    const wait = Math.min(Math.max(0, next - Date.now()) + 1000, 3_600_000);
    const timer = setTimeout(() => setExpired((count) => count + 1), wait);
    return () => clearTimeout(timer);
  }, [next, expired]);
  const signature = [...new Set(marked.map((entry) => entry.mark))].sort().join("\n");
  const raised = useMemo(() => {
    if (!signature) return NONE_RAISED;
    const marks = new Map<string, RaisedState>();
    for (const line of signature.split("\n")) {
      const space = line.indexOf(" ");
      const mark = line.slice(0, space) as RaisedState;
      const key = line.slice(space + 1);
      marks.set(key, strongerRaised(marks.get(key) ?? null, mark)!);
    }
    return marks;
  }, [signature]);
  return { raised, expired };
}

export function useSidebarData(
  values: SidebarPreferences,
  directory: ProjectDirectory,
): SidebarData {
  const { showBackground, hostFilter, projectFilter, labelFilter, quickFilter, sort } = values;
  // Depend on the filters alone, so folding a section does not re-run every query.
  const filters = useMemo(
    () => ({ showBackground, hostFilter, projectFilter, labelFilter, quickFilter }),
    [showBackground, hostFilter, projectFilter, labelFilter, quickFilter],
  );
  const viewKeyOf = useCallback(
    (workspace: Workspace) => directory.viewKey(workspace.hostId, workspace.projectId),
    [directory],
  );
  const { raised, expired: raisedExpired } = useRaisedStates();
  const raisedOf = useCallback((workspace: Workspace) => raised.get(raisedKey(workspace)) ?? null, [raised]);
  const visible = useCallback(
    (workspace: Workspace) => isVisible(workspace, filters, viewKeyOf(workspace), raisedOf(workspace)),
    [filters, viewKeyOf, raisedOf],
  );
  const listed = useCallback(
    (workspace: Workspace) => !workspace.pinnedAt && visible(workspace),
    [visible],
  );
  // The status chips and the Inbox strip see past the quick filters they sit next to.
  const unquick = useMemo(() => ({ ...filters, quickFilter: [] }), [filters]);
  const { inbox: inboxOn, statusChips: chipsOn, olderFold: olderOn } = values.features;
  const hour = useHour();
  const olderDays = values.olderDays;

  const pinned = useWorkspaces(
    useMemo(
      () => ({ where: (w: Workspace) => !!w.pinnedAt && visible(w), orderBy: comparePinned }),
      [visible],
    ),
  );
  const pinnedByProject = useWorkspaces(
    useMemo(
      () => ({ where: (w: Workspace) => !!w.pinnedAt && visible(w), groupBy: viewKeyOf }),
      [visible, viewKeyOf],
    ),
  );
  const waiting = useWaitingChats();
  const chatGroups = useAgents(
    useMemo(
      () => ({
        where: (agent: PluginAgentSnapshot) => !agent.background,
        groupBy: (agent: PluginAgentSnapshot) => chatState(agent, waiting.has(chatKey(agent.hostId, agent.id))).indicator,
      }),
      // eslint-disable-next-line react-hooks/exhaustive-deps -- a stale raised state changes the status
      [waiting, raisedExpired],
    ),
  );
  const chatsByWorkspaceGroups = useAgents(
    useMemo(
      () => ({
        where: (agent: PluginAgentSnapshot) => !agent.background && agent.status !== "closed",
        orderBy: (a: PluginAgentSnapshot, b: PluginAgentSnapshot) =>
          b.lastActivityAt.localeCompare(a.lastActivityAt) || a.id.localeCompare(b.id),
        groupBy: (agent: PluginAgentSnapshot) => agent.workspace.key,
      }),
      [],
    ),
  );
  const chatHomes = useAgents(
    useMemo(
      () => ({
        where: (agent: PluginAgentSnapshot) => !agent.background,
        groupBy: (agent: PluginAgentSnapshot) => agent.workspace.key,
      }),
      [],
    ),
  );
  const byProject = useWorkspaces(
    useMemo(
      () => ({ where: listed, orderBy: compareWorkspaces(sort), groupBy: viewKeyOf }),
      [listed, sort, viewKeyOf],
    ),
  );
  const flat = useWorkspaces(
    useMemo(() => ({ where: listed, orderBy: compareWorkspaces(sort) }), [listed, sort]),
  );
  // Pinned and the per-list sorts rank every visible workspace, pinned or not.
  const byCreated = useWorkspaces(
    useMemo(() => ({ where: visible, orderBy: compareWorkspaces("created") }), [visible]),
  );
  const byRecent = useWorkspaces(
    useMemo(() => ({ where: visible, orderBy: compareWorkspaces("lastPrompt") }), [visible]),
  );
  const statusGroups = useWorkspaces(
    useMemo(
      () => ({
        where: listed,
        orderBy: compareStatusRows(
          (w) => directory.info(w.hostId, w.projectId)?.customName ?? w.projectDisplayName ?? NO_PROJECT_NAME,
        ),
        groupBy: (w: Workspace) => {
          const indicator = workspaceState(w.indicator, raisedOf(w));
          // A raised status takes its own title; Paseo's label is for its own status.
          return { key: indicator, title: indicator === w.indicator ? (w.indicatorLabel ?? undefined) : undefined };
        },
      }),
      [listed, directory, raisedOf],
    ),
  );
  const hostGroups = useWorkspaces(
    useMemo(() => ({ where: visible, groupBy: (w: Workspace) => w.hostId }), [visible]),
  );
  const labelGroups = useWorkspaces(
    useMemo(
      () => ({
        groupBy: (w: Workspace) =>
          w.labels.map((label) => ({ key: labelKey(label), title: label })),
      }),
      [],
    ),
  );
  const counted = useWorkspaces(
    useMemo(
      () => ({
        where: (w: Workspace) =>
          (chipsOn || (inboxOn && workspaceState(w.indicator, raisedOf(w)) === "needs_input")) &&
          isVisible(w, unquick, viewKeyOf(w), raisedOf(w)),
        orderBy: compareWorkspaces("lastPrompt"),
        groupBy: (w: Workspace) => workspaceState(w.indicator, raisedOf(w)),
      }),
      [chipsOn, inboxOn, unquick, viewKeyOf, raisedOf],
    ),
  );
  const knownGroups = useWorkspaces(
    useMemo(
      () => ({
        where: (w: Workspace) => isVisible(w, unquick, viewKeyOf(w), raisedOf(w)),
        groupBy: viewKeyOf,
      }),
      [unquick, viewKeyOf, raisedOf],
    ),
  );
  const filtered = hostFilter.length + projectFilter.length + labelFilter.length + quickFilter.length > 0;
  const everyone = useWorkspaces(
    useMemo(
      () => ({
        where: (w: Workspace) => filtered && (showBackground || !w.background),
        groupBy: (w: Workspace) =>
          JSON.stringify({
            viewKey: viewKeyOf(w),
            createdAt: w.createdAt,
            lastPromptAt: w.lastPromptAt,
            pinnedAt: w.pinnedAt,
          }),
      }),
      [filtered, showBackground, viewKeyOf],
    ),
  );
  const treeOn = values.features.tree;
  const childGroups = useWorkspaces(
    useMemo(
      () => ({
        where: (w: Workspace) => treeOn && w.parentWorkspace !== null,
        groupBy: (w: Workspace) => w.parentWorkspace?.key ?? "",
      }),
      [treeOn],
    ),
  );
  const olderGroups = useWorkspaces(
    useMemo(
      () => ({
        where: (w: Workspace) =>
          olderOn && isOlder(w, hour * 3_600_000, olderDays, raisedOf(w)) && listed(w),
        groupBy: () => "older",
      }),
      [olderOn, hour, olderDays, listed, raisedOf],
    ),
  );
  // Read past the project filter, as projects are, so "No project" stays among its choices.
  const looseGroups = useWorkspaces(
    useMemo(
      () => ({
        where: (w: Workspace) =>
          w.projectId === null &&
          (showBackground || !w.background) &&
          (hostFilter.length === 0 || hostFilter.includes(w.hostId)),
        groupBy: (w: Workspace) => w.hostId,
      }),
      [showBackground, hostFilter],
    ),
  );
  const projectRefs = useProjects(
    useMemo(
      () => ({
        // Stock's order: by project key, which is host then folder for a local project, so each
        // machine's projects stay together in folder order.
        orderBy: (
          a: { displayName: string; hostId: string; ref: ProjectRef },
          b: { displayName: string; hostId: string; ref: ProjectRef },
        ) => {
          const left = directory.viewKey(a.hostId, a.ref.id);
          const right = directory.viewKey(b.hostId, b.ref.id);
          return left < right ? -1 : left > right ? 1 : compareNames(a.displayName, b.displayName);
        },
      }),
      [directory],
    ),
  );

  return useMemo(() => {
    const everyProject: ProjectInput<ProjectItem>[] = [
      ...looseGroups.map((group) => ({ ref: noProjectRef(group.key), viewKey: NO_PROJECT })),
      ...projectRefs.map((ref) => ({ ref, viewKey: directory.viewKey(ref.hostId, ref.id) })),
    ];
    const projects = everyProject.filter(({ ref }) => hostFilter.length === 0 || hostFilter.includes(ref.hostId));
    const indicators = new Map<string, WorkspaceIndicator>();
    for (const group of statusGroups)
      for (const item of group.items) indicators.set(item.key, group.key as WorkspaceIndicator);
    const firstByView = new Map<string, ProjectItem>();
    for (const { ref, viewKey } of projects)
      if (!firstByView.has(viewKey)) firstByView.set(viewKey, ref);
    const pinnedViewKeys = new Map<string, string>();
    for (const group of pinnedByProject)
      for (const item of group.items) pinnedViewKeys.set(item.key, group.key);
    const chats = chatGroups.flatMap((group) =>
      group.items.map((ref) => ({ ...ref, indicator: group.key as WorkspaceIndicator })),
    );
    const chatIndicator = new Map(chats.map((chat) => [chat.key, chat.indicator]));
    const chatsByWorkspace = new Map(
      chatsByWorkspaceGroups.map((group) => [
        group.key,
        group.items.map((ref) => ({ ...ref, indicator: chatIndicator.get(ref.key) ?? "done" })),
      ]),
    );
    const needing = new Set(
      counted.find((group) => group.key === "needs_input")?.items.map((ref) => ref.key) ?? [],
    );
    const inboxChats = inboxOn
      ? chatsByWorkspaceGroups.flatMap((group) =>
          needing.has(group.key)
            ? []
            : group.items
                .filter((ref) => chatIndicator.get(ref.key) === "needs_input")
                .map((ref) => ({ ...ref, indicator: "needs_input" as const })),
        )
      : [];
    const homeOf = new Map(
      knownGroups.flatMap((group) =>
        group.items.map((row) => [row.key, { ...row, viewKey: group.key }] as const),
      ),
    );
    const homes = new Map<string, WorkspaceRef & { viewKey: string }>();
    for (const group of chatHomes) {
      const home = homeOf.get(group.key);
      if (home) for (const chat of group.items) homes.set(chat.key, home);
    }
    const hostRecency = new Map<string, number>();
    byRecent.forEach((ref, index) => {
      if (!hostRecency.has(ref.hostId)) hostRecency.set(ref.hostId, index);
    });
    const parentOf = new Map<string, string>();
    for (const group of childGroups) for (const item of group.items) parentOf.set(item.key, group.key);
    const known = new Map(knownGroups.map((group) => [group.key, group.items]));
    const ranks = {
      newest: new Map(byCreated.map((ref, index) => [ref.key, index])),
      recent: new Map(byRecent.map((ref, index) => [ref.key, index])),
    };
    return {
      whole: () => ({
        projects: everyProject,
        ...(filtered ? wholeOf(everyone) : { rows: known, pinned, ranks }),
      }),
      pinned,
      pinnedViewKeys,
      parentOf,
      waiting,
      raised,
      raisedExpired,
      hostRecency,
      chatsByWorkspace,
      chats,
      flat,
      projects,
      facts: {
        rows: new Map(byProject.map((group) => [group.key, group.items])),
        indicators,
        older: olderOn
          ? new Set(olderGroups.flatMap((group) => group.items.map((ref) => ref.key)))
          : undefined,
      },
      statusGroups,
      ranks,
      known,
      homes,
      multiHost: hostGroups.length >= 2,
      labels: labelGroups
        .map((group) => ({ key: group.key, title: group.title ?? group.key }))
        .sort((a, b) => compareNames(a.title, b.title)),
      projectOptions: [...firstByView].map(([viewKey, reference]) => ({ viewKey, reference })),
      counted: chipsOn ? counted : [],
      inbox: {
        workspaces: inboxOn
          ? (counted.find((group) => group.key === "needs_input")?.items ?? [])
          : [],
        chats: inboxChats,
      },
    };
  }, [
    waiting,
    raised,
    raisedExpired,
    childGroups,
    knownGroups,
    counted,
    olderGroups,
    olderOn,
    chipsOn,
    inboxOn,
    looseGroups,
    projectRefs,
    hostFilter,
    filtered,
    everyone,
    directory,
    statusGroups,
    flat,
    pinned,
    pinnedByProject,
    chatGroups,
    chatsByWorkspaceGroups,
    chatHomes,
    byProject,
    byCreated,
    byRecent,
    hostGroups,
    labelGroups,
  ]);
}

const byName = (a: { displayName: string }, b: { displayName: string }) =>
  compareNames(a.displayName, b.displayName);

/** Every project once per view key, in name order: the order automatic colours spread over. */
export function useProjectOrder(directory: ProjectDirectory): readonly [string, ProjectRef][] {
  const refs = useProjects(useMemo(() => ({ orderBy: byName }), []));
  return useMemo(() => {
    const seen = new Map<string, ProjectRef>();
    for (const ref of refs) {
      const viewKey = directory.viewKey(ref.hostId, ref.id);
      if (!seen.has(viewKey)) seen.set(viewKey, ref);
    }
    return [...seen];
  }, [refs, directory]);
}
