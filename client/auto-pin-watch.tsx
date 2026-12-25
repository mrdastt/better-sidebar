import { useEffect, useMemo, useRef } from "react";
import type { PluginAgentSnapshot, PluginWorkspaceSnapshot } from "@getpaseo/plugin";
import { usePaseo, type WorkspaceRef } from "@getpaseo/plugin/client";
import { autoPinPicks, chatStartedByProgram, workspaceMarkedSkip, type PinCandidate, type PinChat } from "./auto-pin";
import type { AutoPinTimes } from "../shared/preferences";
import { useAgents, useWorkspaces } from "./source";

const after = (at: string | null, start: number) => !!at && Date.parse(at) >= start;

/**
 * Pins each new workspace once, as its first chat shows (rules in client/auto-pin.ts). Mounted
 * only on a live sidebar with one of the two automatic pin switches on; `since` is when each was.
 */
export function AutoPinWatch({ since }: { since: AutoPinTimes }) {
  const paseo = usePaseo();
  const { project, noProject } = since;
  // The earlier of the two; the rules look at each workspace's own switch.
  const start = Math.min(...[project, noProject].flatMap((at) => (at ? [Date.parse(at)] : [])));
  // Queries hand out refs, so the facts the rules need ride in the group keys.
  const workspaceGroups = useWorkspaces(
    useMemo(
      () => ({
        where: (w: PluginWorkspaceSnapshot) => after(w.createdAt, start),
        groupBy: (w: PluginWorkspaceSnapshot) =>
          JSON.stringify([
            w.createdAt,
            !!w.pinnedAt,
            w.background,
            workspaceMarkedSkip(w.labels),
            !!(w.parentAgent || w.parentWorkspace),
            !w.project,
          ]),
      }),
      [start],
    ),
  );
  const chatGroups = useAgents(
    useMemo(
      () => ({
        where: (agent: PluginAgentSnapshot) => after(agent.createdAt, start),
        groupBy: (agent: PluginAgentSnapshot) =>
          JSON.stringify([
            agent.workspace.key,
            agent.background,
            chatStartedByProgram(agent.labels),
            !!(agent.parentAgent || agent.parentAgentId),
          ]),
      }),
      [start],
    ),
  );
  const seen = useRef(new Set<string>());
  useEffect(() => {
    const refs = new Map<string, WorkspaceRef>();
    const workspaces: PinCandidate[] = [];
    for (const group of workspaceGroups) {
      const [createdAt, pinned, background, skip, child, loose] = JSON.parse(group.key) as [
        string,
        boolean,
        boolean,
        boolean,
        boolean,
        boolean,
      ];
      for (const ref of group.items) {
        refs.set(ref.key, ref);
        workspaces.push({ key: ref.key, createdAt, pinned, background, skip, child, noProject: loose });
      }
    }
    const chats: PinChat[] = chatGroups.map((group) => {
      const [workspaceKey, background, skip, child] = JSON.parse(group.key) as [string, boolean, boolean, boolean];
      return { workspaceKey, background, skip, child };
    });
    // Not a loop: in the phone apps every failed pin would name the last key.
    autoPinPicks(workspaces, chats, { project, noProject }, Date.now(), seen.current).forEach((key) => {
      const ref = refs.get(key);
      if (ref) void paseo.workspaces.ref(ref).setPinned(true).catch(() => seen.current.delete(key));
    });
  }, [workspaceGroups, chatGroups, project, noProject, paseo]);
  return null;
}
