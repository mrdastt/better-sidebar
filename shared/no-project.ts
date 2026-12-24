/**
 * Workspaces that belong to no project (Paseo 0.22 and later: their `project*` fields are null).
 * They share one view key on every machine. Project keys are a repository, a path or a JSON pair,
 * so this one never meets a project's.
 */
export const NO_PROJECT = "better-sidebar:no-project";

/** What the group and its rows are called, as in Paseo's own sidebar. */
export const NO_PROJECT_NAME = "No project";
