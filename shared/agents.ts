import type { AgentAction } from "./preferences";

/** Short names of the agent switches, shown on the Agents page and in a blocked call's error. */
export const AGENT_ACTION_LABELS: Record<AgentAction, string> = {
  list: "See the sidebar",
  add: "Add items and create groups",
  label: "Set labels",
  pin: "Pin workspaces",
  rename: "Rename groups",
  reorder: "Reorder",
  move: "Move items between groups",
  delete: "Delete groups",
};
