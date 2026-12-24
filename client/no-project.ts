import type { ProjectRef } from "@getpaseo/plugin/client";

/** Stands where a project's ref would for one machine's workspaces without a project. */
export interface NoProjectRef {
  readonly kind: "no-project";
  readonly key: string;
  readonly hostId: string;
}

/** What a heading in the project views stands for. */
export type ProjectItem = ProjectRef | NoProjectRef;

export const noProjectRef = (hostId: string): NoProjectRef => ({
  kind: "no-project",
  key: `no-project:${hostId}`,
  hostId,
});

export const isProject = (item: ProjectItem): item is ProjectRef => item.kind === "project";
