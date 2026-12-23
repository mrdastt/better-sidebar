import { useEffect, useMemo, useRef } from "react";
import type { PluginAgentSnapshot, PluginWorkspaceSnapshot } from "@getpaseo/plugin";
import { usePaseo, type WorkspaceRef } from "@getpaseo/plugin/client";
import { autoPinPicks, chatStartedByProgram, workspaceMarkedSkip, type PinCandidate, type PinChat } from "./auto-pin";
import { useAgents, useWorkspaces } from "./source";

const after = (at: string | null, start: number) => !!at && Date.parse(at) >= start;

/**
 * Pins each new workspace once, as its first chat shows (rules in client/auto-pin.ts). Mounted
 * only on a live sidebar with "Pin new chats automatically" on; `since` is when it was turned on.
 */
export function AutoPinWatch({ since }: { since: string }) {
  const paseo = usePaseo();
  const start = Date.parse(since);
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
      const [createdAt, pinned, background, skip, child] = JSON.parse(group.key) as [
        string,
        boolean,
        boolean,
        boolean,
        boolean,
      ];
      for (const ref of group.items) {
        refs.set(ref.key, ref);
        workspaces.push({ key: ref.key, createdAt, pinned, background, skip, child });
      }
    }
    const chats: PinChat[] = chatGroups.map((group) => {
      const [workspaceKey, background, skip, child] = JSON.parse(group.key) as [string, boolean, boolean, boolean];
      return { workspaceKey, background, skip, child };
    });
    for (const key of autoPinPicks(workspaces, chats, since, Date.now(), seen.current)) {
      const ref = refs.get(key);
      if (ref) void paseo.workspaces.ref(ref).setPinned(true).catch(() => seen.current.delete(key));
    }
  }, [workspaceGroups, chatGroups, since, paseo]);
  return null;
}
