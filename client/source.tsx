import { createContext, useContext, useMemo } from "react";
import * as sdk from "@getpaseo/plugin/client";
import type { Sample } from "./sample";
import { runQuery } from "./sample";

/**
 * The sidebar's data hooks. They read the host's state, or the built-in sample inside the
 * settings preview: the SDK keeps its own state provider private to the host. Inside the
 * preview no SDK state hook runs, so it needs no host state at all. A component is always either
 * inside the preview or not, so each one keeps the same hook order for its whole life.
 */

const SampleContext = createContext<Sample | null>(null);
export const SampleProvider = SampleContext.Provider;
export const useSample = () => useContext(SampleContext);

type Keyed = { ref: { key: string; id: string } };
const find = <T extends Keyed>(list: readonly T[], ref: string | { key: string }) =>
  list.find((item) => (typeof ref === "string" ? item.ref.id === ref : item.ref.key === ref.key)) ??
  null;

function collection<Hook extends (query?: never) => unknown>(
  hook: Hook,
  read: (sample: Sample) => readonly { hostId: string; ref: unknown }[],
): Hook {
  return ((query?: Parameters<typeof runQuery>[1]) => {
    const sample = useSample();
    const projected = useMemo(
      () => (sample ? runQuery(read(sample), query) : null),
      [sample, query],
    );
    return projected ?? (hook as unknown as (query?: unknown) => unknown)(query);
  }) as unknown as Hook;
}

function entity<Hook extends (ref: never, selector?: never, equals?: never) => unknown>(
  hook: Hook,
  read: (sample: Sample) => readonly Keyed[],
): Hook {
  return ((
    ref: string | { key: string },
    selector?: (item: unknown) => unknown,
    equals?: unknown,
  ) => {
    const sample = useSample();
    if (!sample) return (hook as unknown as (...args: unknown[]) => unknown)(ref, selector, equals);
    const item = find(read(sample), ref);
    return item && selector ? selector(item) : item;
  }) as unknown as Hook;
}

export const useWorkspaces = collection(sdk.useWorkspaces, (sample) => sample.workspaces);
export const useAgents = collection(sdk.useAgents, (sample) => sample.agents);
export const useProjects = collection(sdk.useProjects, (sample) => sample.projects);
export const useWorkspace = entity(sdk.useWorkspace, (sample) => sample.workspaces);
export const useAgent = entity(sdk.useAgent, (sample) => sample.agents);
export const useProject = entity(sdk.useProject, (sample) => sample.projects);

/** The SDK's hook reads the ref it is given; this one names no project, so it finds none. */
const NOWHERE: sdk.ProjectRef = { kind: "project", key: "", hostId: "", id: "" };

/** A project's name as shown; null without a project, or while it is not known. */
export function useProjectName(reference: sdk.ProjectRef | null): string | null {
  return useProject(reference ?? NOWHERE, (project) => project.displayName);
}

export function useHosts(): readonly sdk.PluginHostSummary[] {
  const sample = useSample();
  return sample ? sample.hosts : sdk.useHosts();
}
