import { labelKey } from "../shared/labels";
import { RAISED_AT_KEY, RAISED_FRESH_MS, RAISED_KEY, STATUS_KEYS } from "../shared/plugin-keys";
import { menu } from "./ui/tokens";
import type {
  PluginWorkspaceSnapshot,
  WorkspaceIndicator as SdkWorkspaceIndicator,
} from "@getpaseo/plugin";
import type {
  QuickFilter,
  SidebarPreferences,
  Sort,
  TimeFormat,
  TitleSource,
} from "../shared/preferences";

/** Pure workspace rules: ordering, visibility and formatting. No React. */

/**
 * A workspace status. Paseo 0.21 adds `waiting` (no turn runs, but an agent waits on background
 * work or subagents it started); older pairs send `running` instead.
 */
export type WorkspaceIndicator = SdkWorkspaceIndicator;

export type Workspace = Omit<PluginWorkspaceSnapshot, "indicator" | "status"> & {
  readonly indicator: WorkspaceIndicator;
  readonly status: WorkspaceIndicator;
};

/** The Status view's order, as stock's: what you must act on, then what still moves on its own. */
const STATUS_ORDER: readonly WorkspaceIndicator[] = [
  "needs_input",
  "failed",
  "attention",
  "running",
  "waiting",
  "done",
];

export const STATUS_LABEL: Record<WorkspaceIndicator, string> = {
  needs_input: "Needs you",
  failed: "Failed",
  attention: "Done",
  running: "Running",
  waiting: "Waiting",
  done: "Done",
};

/**
 * A status this version knows. One a newer Paseo invents shows as Running, the way Paseo itself
 * shows `waiting` to clients that predate it, so it never draws as nothing.
 */
export function knownIndicator(indicator: string): WorkspaceIndicator {
  return Object.hasOwn(STATUS_LABEL, indicator) ? (indicator as WorkspaceIndicator) : "running";
}

export type StatusWord = "Running" | "Waiting" | "Needs you" | "Failed" | "Done" | "Idle";

/** A workspace's status word: finished and unseen is Done, nothing happening is Idle. */
export const INDICATOR_WORD: Record<WorkspaceIndicator, StatusWord> = {
  running: "Running",
  waiting: "Waiting",
  needs_input: "Needs you",
  failed: "Failed",
  attention: "Done",
  done: "Idle",
};

/** What a chat looks like in the sidebar: its status glyph and word. */
interface ChatState {
  indicator: WorkspaceIndicator;
  word: StatusWord;
}

interface ChatStatusFacts {
  status: "initializing" | "idle" | "running" | "error" | "closed";
  requiresAttention: boolean;
  attentionReason: "finished" | "error" | "permission" | null;
  /** Plugin data on the chat; `RAISED_KEY` says what work led from it is doing. */
  metadata?: Readonly<Record<string, unknown>>;
}

/**
 * What a plugin says the work led from a chat is doing: waiting on your answer, or working. The
 * plugin removes it when the work ends.
 */
export type RaisedState = "needs-you" | "working";

/** When the chat's raised state stops counting unless it is written again; null without a readable time. */
export function raisedUntil(metadata: Readonly<Record<string, unknown>> | undefined): number | null {
  const at = metadata?.[RAISED_AT_KEY];
  const time = typeof at === "string" ? Date.parse(at) : NaN;
  return Number.isNaN(time) ? null : time + RAISED_FRESH_MS;
}

/** The chat's raised state; a missing, unknown or left-behind value is none. */
export function raisedState(metadata: Readonly<Record<string, unknown>> | undefined, now = Date.now()): RaisedState | null {
  const value = metadata?.[RAISED_KEY];
  if (value !== "needs-you" && value !== "working") return null;
  const until = raisedUntil(metadata);
  return until !== null && now > until ? null : value;
}

/** What a chat in a workspace says it is doing, written by a plugin. */
interface StatusLine {
  text: string;
  step: number | null;
  of: number | null;
  /** Waiting: its turn ended and it waits for work it started, such as a worker chat. */
  state: "working" | "waiting" | "done" | "stopped";
}

const STATUS_STATES = new Set(["working", "done", "stopped"]);

/** The workspace's status line: the first of `STATUS_KEYS` with one. */
export function statusLine(metadata: Readonly<Record<string, unknown>> | undefined): StatusLine | null {
  for (const key of STATUS_KEYS) {
    const status = readStatus(metadata?.[key]);
    if (status) return status;
  }
  return null;
}

/** One written status; a missing or malformed value is none. */
function readStatus(written: unknown): StatusLine | null {
  const value = written as Partial<Record<string, unknown>> | null | undefined;
  if (!value || typeof value !== "object" || typeof value.text !== "string" || !value.text.trim()) return null;
  if (!STATUS_STATES.has(value.state as string)) return null;
  const count = (n: unknown) => (typeof n === "number" && Number.isInteger(n) && n > 0 ? n : null);
  const waiting = value.state === "working" && count(value.waitingOn) !== null;
  const state = waiting ? "waiting" : (value.state as StatusLine["state"]);
  return { text: value.text.trim(), step: count(value.step), of: count(value.of), state };
}

/** The line as drawn: "3/5 Running tests" while it works through counted steps. */
export function statusText({ state, text, step, of }: StatusLine): string {
  if (state === "waiting") return `Waiting · ${text}`;
  return state === "working" && step && of ? `${Math.min(step, of)}/${of} ${text}` : text;
}

const STATUS_STATE_WORD = { working: "Working", waiting: "Waiting", done: "Done", stopped: "Stopped" } as const;

/** The line as read out: "Working: Running tests, step 3 of 5". */
function statusSpoken({ state, text, step, of }: StatusLine): string {
  const steps = state === "working" && step && of ? `, step ${Math.min(step, of)} of ${of}` : "";
  return `${STATUS_STATE_WORD[state]}: ${text}${steps}`;
}

/** The status line a row shows: nobody knows whether a machine that is away still works. */
export function shownStatus(metadata: Workspace["metadata"], away: boolean): StatusLine | null {
  const status = statusLine(metadata);
  return away && status?.state === "working" ? null : status;
}

/** What a row is called: its name, its status word and its status line. */
export function rowLabel(workspace: Pick<Workspace, "name" | "indicator" | "metadata">, away = false): string {
  const status = shownStatus(workspace.metadata, away);
  return [
    workspace.name,
    INDICATOR_WORD[knownIndicator(workspace.indicator)],
    ...(status ? [statusSpoken(status)] : []),
    ...(away ? ["machine offline"] : []),
  ].join(", ");
}

/**
 * How far the status line sits in from the row's edge, so it starts under the title: none
 * in a status group, one leading slot (status or the pinned tile with its badge) elsewhere, and
 * the slot plus the tile on a pinned row of a layout that draws both apart.
 */
export function statusInset(
  variant: "project" | "pinned" | "status" | "single",
  projectIcon: boolean,
  metrics: { paseo: boolean; slot: number; tile: number },
): number {
  if (variant === "status") return 0;
  return metrics.slot + 8 + (projectIcon && !metrics.paseo ? metrics.tile + 8 : 0);
}

/** A workspace's key in the raised states map. */
export const raisedKey = (workspace: { hostId: string; id: string }) => `${workspace.hostId}:${workspace.id}`;

/** The stronger of two raised states: needs you over working. */
export function strongerRaised(a: RaisedState | null, b: RaisedState | null): RaisedState | null {
  return a === "needs-you" || b === "needs-you" ? "needs-you" : (a ?? b);
}

/**
 * A workspace's status: Paseo's own, raised only by its chats' raised states. One waiting
 * on you makes it needing input; otherwise Paseo's failed or needing input stays; otherwise a
 * working one makes it running. A chat's own turn or failure is already in Paseo's status.
 */
export function workspaceState(indicator: WorkspaceIndicator, raised: RaisedState | null): WorkspaceIndicator {
  if (raised === "needs-you") return "needs_input";
  if (indicator === "failed" || indicator === "needs_input") return indicator;
  if (raised === "working") return "running";
  return indicator;
}

/**
 * A chat's status. A permission request (`waiting`, which the plugin server reports, or one
 * Paseo flags) is needing input, an error is failed, a running turn is
 * running, a finished turn nobody looked at is done, and a chat still starting is waiting.
 * A raised state counts too: needing you when the work led from the chat waits on an answer,
 * running while it works. The chat's own needing you and failure still come first.
 */
export function chatState(agent: ChatStatusFacts, waiting = false): ChatState {
  const raised = raisedState(agent.metadata);
  if (
    waiting ||
    (agent.requiresAttention && agent.attentionReason === "permission") ||
    raised === "needs-you"
  )
    return { indicator: "needs_input", word: "Needs you" };
  if (agent.status === "error" || (agent.requiresAttention && agent.attentionReason === "error"))
    return { indicator: "failed", word: "Failed" };
  if (agent.status === "running" || raised === "working") return { indicator: "running", word: "Running" };
  if (agent.status === "initializing") return { indicator: "done", word: "Waiting" };
  if (agent.requiresAttention) return { indicator: "attention", word: "Done" };
  return { indicator: "done", word: "Idle" };
}

/** Position of a status group; statuses a newer host invents sort last. */
export function statusRank(indicator: string): number {
  const index = STATUS_ORDER.indexOf(indicator as WorkspaceIndicator);
  return index === -1 ? STATUS_ORDER.length : index;
}

/**
 * Aggregate priority for a collapsed project's badge, as stock's: running and waiting outrank
 * an unseen finish, so a busy project keeps its busy mark. `done` shows nothing.
 */
const AGGREGATE_ORDER: readonly WorkspaceIndicator[] = [
  "needs_input",
  "failed",
  "running",
  "waiting",
  "attention",
  "done",
];

export function aggregateIndicator(indicators: Iterable<WorkspaceIndicator>): WorkspaceIndicator {
  let best = AGGREGATE_ORDER.length - 1;
  for (const indicator of indicators) best = Math.min(best, AGGREGATE_ORDER.indexOf(knownIndicator(indicator)));
  return AGGREGATE_ORDER[best];
}

export const WORKSPACE_LIMIT = 7;
export const PINNED_LIMIT = 20;

/** Trimmed branch name; blank and detached `HEAD` read as no branch. */
export function normalizeBranch(branch: string | null): string | null {
  const value = branch?.trim();
  return value && value !== "HEAD" ? value : null;
}

export function displayTitle(workspace: Workspace, source: TitleSource): string {
  if (source === "branch") return normalizeBranch(workspace.branch) ?? workspace.name;
  return workspace.name;
}

/** What sorting a workspace reads. */
export type SortFacts = Pick<Workspace, "hostId" | "id" | "createdAt" | "lastPromptAt" | "pinnedAt">;

const workspaceKey = (workspace: SortFacts) => `${workspace.hostId}:${workspace.id}`;
const time = (value: string | null) => (value ? Date.parse(value) || 0 : 0);
const byKey = (a: SortFacts, b: SortFacts) => workspaceKey(a).localeCompare(workspaceKey(b));

/** "violet" reads "Violet". */
export const capitalize = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

export const compareNames = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

/**
 * Workspaces inside a project. Missing times sort as zero, so they land last. Manual starts
 * from created, like Paseo's own list, until rows are dragged.
 */
export function compareWorkspaces(sort: Sort) {
  if (sort === "lastPrompt")
    return (a: SortFacts, b: SortFacts) =>
      time(b.lastPromptAt ?? b.createdAt) - time(a.lastPromptAt ?? a.createdAt) || byKey(a, b);
  return (a: SortFacts, b: SortFacts) => time(b.createdAt) - time(a.createdAt) || byKey(a, b);
}

export const comparePinned = (a: SortFacts, b: SortFacts) =>
  (b.pinnedAt ?? "").localeCompare(a.pinnedAt ?? "") || byKey(a, b);

/** Rows inside a status group: most recent status change first. */
export function compareStatusRows(projectName: (workspace: Workspace) => string) {
  return (a: Workspace, b: Workspace) => {
    const at = time(a.statusEnteredAt);
    const bt = time(b.statusEnteredAt);
    if (at !== bt) {
      if (!a.statusEnteredAt) return 1;
      if (!b.statusEnteredAt) return -1;
      return bt - at;
    }
    return (
      compareNames(projectName(a), projectName(b)) || compareNames(a.name, b.name) || byKey(a, b)
    );
  };
}

const DAY_MS = 86_400_000;

/**
 * Whether a workspace folds behind "Older": idle (done) and last changed more than `days` ago.
 * Its time is when it entered its status, else its last prompt, else its creation; with no time
 * at all it stays out.
 */
export function isOlder(
  workspace: Pick<Workspace, "indicator" | "statusEnteredAt" | "lastPromptAt" | "createdAt">,
  now: number,
  days: number,
  raised: RaisedState | null = null,
): boolean {
  // A workspace raised to needing you or running is never old.
  if (workspaceState(workspace.indicator, raised) !== "done") return false;
  const at = workspace.statusEnteredAt ?? workspace.lastPromptAt ?? workspace.createdAt;
  if (!at) return false;
  const time = Date.parse(at);
  return Number.isFinite(time) && now - time > days * DAY_MS;
}

export const QUICK_INDICATOR: Record<QuickFilter, WorkspaceIndicator> = {
  needs: "needs_input",
  running: "running",
  failed: "failed",
};

/** Whether a status passes a quick filter: Running also keeps waiting workspaces, as older Paseo pairs show them. */
export function quickMatches(quick: QuickFilter, indicator: string): boolean {
  const known = knownIndicator(indicator);
  return QUICK_INDICATOR[quick] === known || (quick === "running" && known === "waiting");
}

/** A quick filter's count from per-status counts. */
export function quickCount(quick: QuickFilter, counts: ReadonlyMap<string, number>): number {
  let total = 0;
  for (const [indicator, count] of counts) if (quickMatches(quick, indicator)) total += count;
  return total;
}
export { labelKey };

/** Whether a workspace passes the visibility filters; `viewKey` is its project's view key. */
type VisibilityFilters = Pick<
  SidebarPreferences,
  "showBackground" | "hostFilter" | "projectFilter" | "labelFilter" | "quickFilter"
>;

export function isVisible(
  workspace: Workspace,
  preferences: VisibilityFilters,
  viewKey: string,
  /** The raised state of the workspace's chats: quick filters judge the status the row shows. */
  raised: RaisedState | null = null,
): boolean {
  if (!preferences.showBackground && workspace.background) return false;
  if (preferences.hostFilter.length > 0 && !preferences.hostFilter.includes(workspace.hostId))
    return false;
  if (preferences.projectFilter.length > 0 && !preferences.projectFilter.includes(viewKey))
    return false;
  if (
    preferences.quickFilter.length > 0 &&
    !preferences.quickFilter.some((quick) => quickMatches(quick, workspaceState(workspace.indicator, raised)))
  )
    return false;
  if (preferences.labelFilter.length > 0) {
    const labels = workspace.labels.length > 0 ? workspace.labels.map(labelKey) : [""];
    if (!labels.some((label) => preferences.labelFilter.includes(label))) return false;
  }
  return true;
}

/** How many filters are on: each machine, project and label picked, and each quick filter. */
export function filterCount(preferences: Omit<VisibilityFilters, "showBackground">): number {
  return (
    preferences.hostFilter.length +
    preferences.projectFilter.length +
    preferences.labelFilter.length +
    preferences.quickFilter.length
  );
}

/**
 * Stable partition by host in `compareHosts` order. Order inside a host is kept, so the
 * section's own sort still applies within each host.
 */
export function clusterByHost<T extends { hostId: string }>(
  items: readonly T[],
  compareHosts: (a: string, b: string) => number,
): T[] {
  const order = [...new Set(items.map((item) => item.hostId))].sort(compareHosts);
  return order.flatMap((hostId) => items.filter((item) => item.hostId === hostId));
}

/** `now`, `5m`, `3h`, `2d`, then `Jan 15`. */
export function formatAge(at: string | null, now: number): string | null {
  if (!at) return null;
  const then = Date.parse(at);
  if (Number.isNaN(then)) return null;
  const minutes = Math.floor(Math.max(0, now - then) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  const date = new Date(then);
  return `${MONTHS[date.getMonth()]} ${date.getDate()}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * The row's time: relative (`5m`, `3h`, `Nov 8`), or absolute in local time: `14:32` for the
 * same calendar day, otherwise `Nov 8`.
 */
export function formatTime(at: string | null, now: number, format: TimeFormat): string | null {
  if (format === "relative") return formatAge(at, now);
  if (!at) return null;
  const then = new Date(at);
  if (Number.isNaN(then.getTime())) return null;
  const today = new Date(now);
  const sameDay =
    then.getFullYear() === today.getFullYear() &&
    then.getMonth() === today.getMonth() &&
    then.getDate() === today.getDate();
  if (!sameDay) return `${MONTHS[then.getMonth()]} ${then.getDate()}`;
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(then.getHours())}:${pad(then.getMinutes())}`;
}

/**
 * A chat's usage for the hover card, from the raw agent snapshot (`lastUsage`, `lastError`).
 * Providers send partial usage: mid-turn updates carry only the context window, so a field that
 * an update leaves out keeps its last value.
 */
export interface ChatUsage {
  /** Tokens in the context window now, and the window's size. */
  contextUsed: number | null;
  contextMax: number | null;
  /** The chat's cost so far, in US dollars. */
  costUsd: number | null;
  error: string | null;
}

const finite = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);

/** The usage of `agent`, filling what its snapshot leaves out from `before`. */
export function usageOf(
  agent: {
    lastUsage?: { contextWindowUsedTokens?: number; contextWindowMaxTokens?: number; totalCostUsd?: number } | null;
    lastError?: string | null;
  },
  before: ChatUsage | null,
): ChatUsage | null {
  const usage = agent.lastUsage;
  const next: ChatUsage = {
    contextUsed: finite(usage?.contextWindowUsedTokens) ?? before?.contextUsed ?? null,
    contextMax: finite(usage?.contextWindowMaxTokens) ?? before?.contextMax ?? null,
    costUsd: finite(usage?.totalCostUsd) ?? before?.costUsd ?? null,
    error: agent.lastError?.trim() || null,
  };
  return next.contextUsed === null && next.costUsd === null && !next.error ? null : next;
}

export const sameUsage = (a: ChatUsage | null, b: ChatUsage | null) =>
  a === b ||
  (!!a &&
    !!b &&
    a.contextUsed === b.contextUsed &&
    a.contextMax === b.contextMax &&
    a.costUsd === b.costUsd &&
    a.error === b.error);

/** A chat's cost, short: "<$0.01", "$6.08", "$42.5", "$229". */
export function formatCost(usd: number): string {
  if (usd < 0.01) return "<$0.01";
  if (usd < 10) return `$${usd.toFixed(2)}`;
  if (usd < 100) return `$${Math.round(usd * 10) / 10}`;
  return `$${Math.round(usd)}`;
}

export function compactNumber(value: number): string {
  const units = [
    [1e9, "b"],
    [1e6, "m"],
    [1e3, "k"],
  ] as const;
  for (const [size, suffix] of units) {
    if (Math.abs(value) >= size) return `${Math.round((value / size) * 10) / 10}${suffix}`;
  }
  return String(value);
}

export function toggled<T>(list: readonly T[], item: T): T[] {
  return list.includes(item) ? list.filter((entry) => entry !== item) : [...list, item];
}

/** The first character of the last path segment, uppercased. */
export function projectInitial(name: string): string {
  const segment = name.split("/").filter(Boolean).pop() ?? name;
  return (segment.trim()[0] ?? "?").toUpperCase();
}

/**
 * Where a menu of `size` goes in a window of `view`. A zero-size anchor is the
 * pointer: the menu's corner sits on it, flipping left or up when there is no room. Any other
 * anchor is a trigger: below it (above when there is more room there), its end edge lined up with
 * the trigger's. Both stay `menu.margin` inside the window; a menu taller than the room scrolls.
 * `originX`/`originY` are where it grows from, relative to itself.
 */
export function placeMenu(
  anchor: { x: number; y: number; width: number; height: number },
  size: { width: number; height: number },
  view: { width: number; height: number },
) {
  const pointer = anchor.width === 0 && anchor.height === 0;
  const m = menu.margin;
  const below = pointer ? anchor.y : anchor.y + anchor.height + menu.gap;
  const above = pointer ? anchor.y : anchor.y - menu.gap;
  const roomBelow = view.height - m - below;
  const roomAbove = above - m;
  // Room on neither side but in the window: shift it over the anchor so it shows whole, as
  // native menus do, rather than scroll it.
  const shift = size.height > roomBelow && size.height > roomAbove && size.height <= view.height - 2 * m;
  const up = !shift && size.height > roomBelow && roomAbove > roomBelow;
  const maxHeight = shift ? view.height - 2 * m : Math.max(120, up ? roomAbove : roomBelow);
  const height = Math.min(size.height, maxHeight);
  const top = up ? Math.max(m, above - height) : Math.min(below, Math.max(m, view.height - m - height));
  const clampX = (x: number) => Math.min(Math.max(m, view.width - m - size.width), Math.max(m, x));
  const flippedX = pointer && anchor.x + size.width > view.width - m && anchor.x - size.width >= m;
  const left = clampX(pointer ? (flippedX ? anchor.x - size.width : anchor.x) : anchor.x + anchor.width - size.width);
  const pointX = pointer ? anchor.x : anchor.x + anchor.width / 2;
  const pointY = pointer ? anchor.y : up ? anchor.y : anchor.y + anchor.height;
  return {
    left,
    top,
    maxHeight,
    /** Opened upward: its bottom edge is the one tied to the anchor. */
    up,
    originX: Math.min(size.width, Math.max(0, pointX - left)),
    originY: Math.min(height, Math.max(0, pointY - top)),
  };
}

/** The chats listed under a workspace by the Tree feature, and how many wait behind "+N more". */
interface ChatChildren<T> {
  shown: T[];
  hidden: number;
}

/** Chats that are worth a row of their own in Active only: running or waiting for you. */
const ACTIVE: ReadonlySet<WorkspaceIndicator> = new Set(["running", "waiting", "needs_input"]);

/**
 * Chats under one workspace, newest first as given. A workspace with one chat lists none: the
 * workspace row already is that chat. Active only lists the running and waiting ones and counts
 * the rest; All, or a list expanded with "+N more", lists every chat.
 */
export function chatChildren<T extends { indicator: WorkspaceIndicator }>(
  chats: readonly T[],
  mode: "active" | "all",
  expanded: boolean,
): ChatChildren<T> {
  if (chats.length <= 1) return { shown: [], hidden: 0 };
  if (mode === "all" || expanded) return { shown: [...chats], hidden: 0 };
  const shown = chats.filter((chat) => ACTIVE.has(chat.indicator));
  return { shown, hidden: chats.length - shown.length };
}

const sameValue = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((item, index) => Object.is(item, b[index]));
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  const left = Object.entries(a);
  return (
    left.length === Object.keys(b).length &&
    left.every(([key, value]) => Object.is(value, (b as Record<string, unknown>)[key]))
  );
};

/**
 * Whether two snapshots say the same, two levels deep. Paseo hands out a new snapshot of every
 * workspace and chat on each host update; rows compare with this so only a changed one re-renders.
 */
export function sameSnapshot<T>(a: T | null, b: T | null): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b) return false;
  const left = Object.entries(a as object);
  return (
    left.length === Object.keys(b as object).length &&
    left.every(([key, value]) => sameValue(value, (b as Record<string, unknown>)[key]))
  );
}
