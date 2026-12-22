/**
 * "Pin new chats automatically": which workspaces to pin as they appear. Pure, so the rules are
 * tested apart from the hook that feeds them (client/auto-pin-watch.tsx).
 */

import { isPluginSkipMark } from "../shared/plugin-keys";

/** A workspace is new for this long after it was created; later it is left alone. */
export const AUTO_PIN_WINDOW_MS = 2 * 60_000;

/**
 * Marks of chats you did not start: Paseo's schedule runs, and chats another plugin runs
 * (shared/plugin-keys.ts).
 */
const SKIP_KEYS = new Set(["paseo.schedule-id", "paseo.schedule-run"]);

export function isSkipMark(key: string): boolean {
  return SKIP_KEYS.has(key) || isPluginSkipMark(key);
}

/**
 * Whether labels (a workspace's label names, or a chat's label map) carry a skip mark. Labels
 * only: plugin metadata, such as a raised state, also lands on chats you started yourself.
 */
export function hasSkipMark(labels: readonly string[] | Readonly<Record<string, unknown>>): boolean {
  return (Array.isArray(labels) ? labels : Object.keys(labels)).some(isSkipMark);
}

export interface PinCandidate {
  key: string;
  createdAt: string | null;
  pinned: boolean;
  background: boolean;
  skip: boolean;
  /** Made by an agent: the workspace has a parent agent or parent workspace. */
  child: boolean;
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
 * was created after the switch turned on, within the window, not pinned already, not a
 * background workspace, not made by an agent, and its chats not started by an agent, a schedule
 * or another plugin. Every decided key goes into `seen`, so a
 * workspace unpinned later is never pinned again. One with no chat yet waits for it.
 */
export function autoPinPicks(
  workspaces: readonly PinCandidate[],
  chats: readonly PinChat[],
  since: string | null,
  now: number,
  seen: Set<string>,
): string[] {
  const start = since ? Date.parse(since) : NaN;
  if (Number.isNaN(start)) return [];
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
    if (Number.isNaN(created) || created < start || now - created > AUTO_PIN_WINDOW_MS) {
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
