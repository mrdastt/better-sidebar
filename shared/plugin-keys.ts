/** Keys any plugin can write to show its state in the sidebar; README.md documents them. */

/** Chat metadata: "needs-you" or "working" raises the chat's row (and its workspace's). */
export const RAISED_KEY = "better-sidebar.state";

/** Workspace metadata: the status line under the row, `{ text, state, step?, of? }`. */
export const STATUS_KEY = "better-sidebar.status";

/** Chat or workspace label that keeps "Pin new chats automatically" from pinning it. */
export function isPluginSkipMark(key: string): boolean {
  return key === "better-sidebar.skip-pin";
}
