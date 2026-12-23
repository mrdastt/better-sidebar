/** Keys any plugin can write to show its state in the sidebar; the README's "For plugin authors" documents them. */

/** Chat metadata: "needs-you" or "working" raises the chat's row (and its workspace's). */
export const RAISED_KEY = "better-sidebar.state";

/**
 * Chat metadata, optional: when `RAISED_KEY` was last written (ISO time). A writer that sets it renews
 * it while the work goes on; a mark older than `RAISED_FRESH_MS` was left behind and counts as none.
 */
export const RAISED_AT_KEY = "better-sidebar.stateAt";
export const RAISED_FRESH_MS = 5 * 60_000;

/** Workspace metadata: the status line under the row, `{ text, state, step?, of? }`. The first readable one shows. */
export const STATUS_KEYS = ["better-sidebar.status", "plaza.status"] as const;

/** Chat or workspace label that keeps "Pin new chats automatically" from pinning it. */
export const SKIP_PIN_LABEL = "better-sidebar.skip-pin";
