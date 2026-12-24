/**
 * "Pin new chats automatically" and "Pin new chats with no project": which workspaces to pin as they appear. Pure, so the rules are
 * tested apart from the hook that feeds them (client/auto-pin-watch.tsx).
 */

import type { AutoPinTimes } from "../shared/preferences";
import { SKIP_PIN_LABEL } from "../shared/plugin-keys";

/** A workspace is new for this long after it was created; later it is left alone. */
export const AUTO_PIN_WINDOW_MS = 2 * 60_000;

/** Explicit marks: Paseo's schedule runs, and the label that asks not to be pinned. */
const SKIP_KEYS = new Set(["paseo.schedule-id", "paseo.schedule-run", SKIP_PIN_LABEL]);

/**
 * Whether a workspace's label names carry an explicit mark. Any other name says nothing about
 * who made it: you can label a workspace with anything.
 */
export function workspaceMarkedSkip(names: readonly string[]): boolean {
  return names.some((name) => SKIP_KEYS.has(name));
}

/**
 * Whether a chat's label map shows that a program started it. Paseo puts no labels on a chat you
 * start in the app; only the CLI, the API and plugins write them, so any key counts. Paseo's own
 * `paseo.*` keys (such as the app's tab state) say nothing, except a schedule's.
 * Labels only: plugin metadata, such as a raised state, also lands on chats you started yourself.
 */
export function chatStartedByProgram(labels: Readonly<Record<string, unknown>>): boolean {
  return Object.keys(labels).some((key) => SKIP_KEYS.has(key) || !key.startsWith("paseo."));
}

export interface PinCandidate {
  key: string;
  createdAt: string | null;
  pinned: boolean;
  background: boolean;
  skip: boolean;
  /** Made by an agent: the workspace has a parent agent or parent workspace. */
  child: boolean;
  /** Belongs to no project, so the second switch decides. */
  noProject: boolean;
}

export interface PinChat {
  workspaceKey: string;
  background: boolean;
  skip: boolean;
  /** Started by another agent (a subagent or worker). */
  child: boolean;
}

/**
 * The workspaces to pin now. A workspace is decided once, when its first chat shows: pinned if it
 * was created after its switch (in a project, or in none) turned on, within the window, not pinned already, not a
 * background workspace, not made by an agent, and its chats not started by an agent, a schedule,
 * a script or another plugin. Every decided key goes into `seen`, so a workspace unpinned later
 * is never pinned again. One with no chat yet waits for it.
 */
export function autoPinPicks(
  workspaces: readonly PinCandidate[],
  chats: readonly PinChat[],
  since: AutoPinTimes,
  now: number,
  seen: Set<string>,
): string[] {
  const startOf = (at: string | null) => (at ? Date.parse(at) : NaN);
  const starts = { project: startOf(since.project), noProject: startOf(since.noProject) };
  if (Number.isNaN(starts.project) && Number.isNaN(starts.noProject)) return [];
  const byWorkspace = new Map<string, PinChat[]>();
  for (const chat of chats) {
    if (chat.background) continue;
    const list = byWorkspace.get(chat.workspaceKey) ?? [];
    list.push(chat);
    byWorkspace.set(chat.workspaceKey, list);
  }
  const picks: string[] = [];
  for (const workspace of workspaces) {
    if (seen.has(workspace.key)) continue;
    const created = workspace.createdAt ? Date.parse(workspace.createdAt) : NaN;
    const start = workspace.noProject ? starts.noProject : starts.project;
    // An unset time is NaN, which no comparison passes.
    if (!(created >= start) || now - created > AUTO_PIN_WINDOW_MS) {
      seen.add(workspace.key);
      continue;
    }
    if (workspace.pinned || workspace.background || workspace.skip || workspace.child) {
      seen.add(workspace.key);
      continue;
    }
    const own = byWorkspace.get(workspace.key);
    if (!own) continue;
    seen.add(workspace.key);
    if (!own.some((chat) => chat.skip || chat.child)) picks.push(workspace.key);
  }
  return picks;
}
