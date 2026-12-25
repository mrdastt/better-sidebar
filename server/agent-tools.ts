import { defineAgentTool, type AgentToolResult } from "@getpaseo/plugin/server";
import type { z } from "zod";
import type { AgentAction, AgentPermissions, LayoutValues } from "../shared/preferences";
import { DISPLAY_NAME } from "../shared/name";
import { NO_PROJECT, NO_PROJECT_NAME } from "../shared/no-project";
import type { PaseoApi } from "./labels";
import { layoutPath, paseoHome, readHostId, writeLayout } from "./layout-file";
import {
  addItems,
  blocked,
  createGroup,
  deleteGroup,
  describeSidebar,
  findWorkspace,
  inputs,
  moveItems,
  renameGroup,
  reorder,
  type Facts,
  type Outcome,
  type ProjectFact,
} from "./sidebar-ops";

/** What the tools need from the settings store: a read that gives the revision. */
export interface LayoutReader {
  read(): Promise<
    { status: "ready"; revision: string; values: LayoutValues } | { status: "invalid"; error: string }
  >;
}

/** Each tool's switch on the Agents page. */
const TOOL_ACTIONS: Record<string, AgentAction> = {
  sidebar_list: "list",
  sidebar_group_create: "add",
  sidebar_group_rename: "rename",
  sidebar_group_delete: "delete",
  sidebar_add: "add",
  sidebar_move: "move",
  sidebar_reorder: "reorder",
  sidebar_label: "label",
  sidebar_pin: "pin",
};
/** The tools that work on groups, which show only with Groups on. */
const groupTool = (name: string) => !["sidebar_list", "sidebar_label", "sidebar_pin"].includes(name);

/** The tools a chat gets when it opens: every tool costs tokens in every chat, so only those that would work. */
export function offeredTools<T extends { name: string }>(
  tools: readonly T[],
  layout: Pick<LayoutValues, "agentPermissions" | "features">,
): T[] {
  return tools.filter(
    ({ name }) =>
      layout.agentPermissions[TOOL_ACTIONS[name]!] && (layout.features.groups || !groupTool(name)),
  );
}

const PAGE = 200;
const text = (message: string): AgentToolResult => ({ text: message });
const error = (message: string): AgentToolResult => ({ text: message, isError: true });

/** This machine's projects and workspaces, with the keys the sidebar uses for them. */
export async function readFacts(paseo: PaseoApi, hostId: string): Promise<Facts> {
  const { projects: listed } = await paseo.projects.list();
  const counts = new Map<string, number>();
  for (const project of listed)
    if (project.projectKey) counts.set(project.projectKey, (counts.get(project.projectKey) ?? 0) + 1);
  const byId = new Map<string, ProjectFact>();
  for (const project of listed) {
    const unique = project.projectKey && counts.get(project.projectKey) === 1;
    byId.set(project.projectId, {
      projectId: project.projectId,
      viewKey: unique ? (project.projectKey as string) : JSON.stringify([hostId, project.projectId]),
      name: project.projectCustomName ?? project.projectDisplayName,
      workspaces: [],
    });
  }
  const loose: ProjectFact = { projectId: null, viewKey: NO_PROJECT, name: NO_PROJECT_NAME, workspaces: [] };
  let cursor: string | undefined;
  for (;;) {
    const page = await paseo.workspaces.list({ page: { limit: PAGE, cursor } });
    for (const entry of page.entries) {
      if (entry.archivingAt || entry.internal) continue;
      const project = entry.projectId === null ? loose : byId.get(entry.projectId);
      project?.workspaces.push({
        id: entry.id,
        name: entry.title ?? entry.name,
        pinned: Boolean(entry.pinnedAt),
        labels: entry.labels ?? [],
      });
    }
    if (!page.pageInfo.hasMore || !page.pageInfo.nextCursor) break;
    cursor = page.pageInfo.nextCursor;
  }
  return { hostId, projects: [...(loose.workspaces.length > 0 ? [loose] : []), ...byId.values()] };
}

const GROUPS_OFF = `Groups is off. Ask the user to turn it on in ${DISPLAY_NAME} settings, Features.`;

/**
 * Reads the layout, applies `edit`, writes it with the revision. A write that lost a race is read
 * and applied once more.
 */
export async function changeLayout<T extends object>(
  settings: LayoutReader,
  file: string,
  action: AgentAction,
  edit: (layout: LayoutValues) => Outcome<T>,
): Promise<AgentToolResult & { result?: Outcome<T> }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const state = await settings.read();
    if (state.status !== "ready") return error(`The sidebar settings are unreadable: ${state.error}`);
    const stop = blocked(state.values.agentPermissions, action);
    if (stop) return error(stop);
    if (!state.values.features.groups) return error(GROUPS_OFF);
    const result = edit(state.values);
    if (!result.ok) return error(result.error);
    if (await writeLayout(file, state.revision, result.layout)) return { result };
  }
  return error("The sidebar changed while saving. Try again.");
}

/** Everything the tools share: settings, the file they write, and this machine's id. */
interface ToolEnvironment {
  settings: LayoutReader;
  file?: string;
  hostId?: () => Promise<string | null>;
  /** Called after a tool saved the layout, so open sidebars can re-read it. */
  onWrite?: () => void;
}

export function createSidebarTools(environment: ToolEnvironment) {
  const file = environment.file ?? layoutPath(paseoHome());
  const hostOf = environment.hostId ?? (() => readHostId(paseoHome()));

  async function facts(paseo: PaseoApi): Promise<Facts | string> {
    const hostId = await hostOf();
    return hostId ? readFacts(paseo, hostId) : "This machine's id is unknown, so the sidebar cannot be edited.";
  }

  /** Runs a layout edit that needs this machine's facts. */
  async function edit<T extends object>(
    paseo: PaseoApi,
    action: AgentAction,
    make: (layout: LayoutValues, known: Facts) => Outcome<T>,
    done: (result: T) => AgentToolResult,
  ): Promise<AgentToolResult> {
    const known = await facts(paseo);
    if (typeof known === "string") return error(known);
    const changed = await changeLayout(environment.settings, file, action, (layout) => make(layout, known));
    if (changed.result?.ok) environment.onWrite?.();
    return changed.result?.ok ? done(changed.result) : changed;
  }

  /** The workspace handle for a tool that changes Paseo itself, after the permission check. */
  async function onWorkspace(
    paseo: PaseoApi,
    action: AgentAction,
    query: string,
    run: (handle: ReturnType<PaseoApi["workspaces"]["ref"]>) => Promise<AgentToolResult>,
  ): Promise<AgentToolResult> {
    const state = await environment.settings.read();
    if (state.status !== "ready") return error(`The sidebar settings are unreadable: ${state.error}`);
    const stop = blocked(state.values.agentPermissions, action);
    if (stop) return error(stop);
    const known = await facts(paseo);
    if (typeof known === "string") return error(known);
    const found = findWorkspace(known, query);
    if (!found) return error(`No workspace "${query}" on this machine. Call sidebar_list.`);
    return run(paseo.workspaces.ref(found.workspace.id));
  }

  const ok = (message: string, data: object): AgentToolResult => ({ text: message, structuredContent: data });

  return [
    defineAgentTool({
      name: "sidebar_list",
      description:
        "List the sidebar's groups, Spaces and this machine's projects and workspaces, with the refs the other sidebar tools take.",
      input: inputs.list,
      async execute(_input, { paseo }) {
        const state = await environment.settings.read();
        if (state.status !== "ready") return error(`The sidebar settings are unreadable: ${state.error}`);
        const stop = blocked(state.values.agentPermissions, "list");
        if (stop) return error(stop);
        const known = await facts(paseo);
        if (typeof known === "string") return error(known);
        return { text: "Sidebar listed.", structuredContent: describeSidebar(state.values, known) };
      },
    }),
    defineAgentTool({
      name: "sidebar_group_create",
      description:
        "Create a sidebar group, optionally holding items (refs from sidebar_list). Groups only organize the sidebar; they change no files.",
      input: inputs.create,
      execute: (input: z.output<typeof inputs.create>, { paseo }) =>
        edit(paseo, "add", (layout, known) => createGroup(layout, input, known), (r) =>
          ok(`Created group ${r.id}.`, { id: r.id }),
        ),
    }),
    defineAgentTool({
      name: "sidebar_group_rename",
      description: "Rename a sidebar group (id or exact name).",
      input: inputs.rename,
      execute: (input, { paseo }) =>
        edit(paseo, "rename", (layout) => renameGroup(layout, input), () => text("Renamed.")),
    }),
    defineAgentTool({
      name: "sidebar_group_delete",
      description: "Delete a sidebar group. Its items go back to Ungrouped; nothing else is deleted.",
      input: inputs.remove,
      execute: (input, { paseo }) =>
        edit(paseo, "delete", (layout) => deleteGroup(layout, input), () => text("Deleted.")),
    }),
    defineAgentTool({
      name: "sidebar_add",
      description:
        "Add projects, workspaces or chats (refs from sidebar_list) to a group. Items already in a group are skipped; use sidebar_move for those.",
      input: inputs.add,
      execute: (input, { paseo }) =>
        edit(paseo, "add", (layout, known) => addItems(layout, input, known), (r) =>
          ok(
            `Added ${r.added}.${r.skipped.length > 0 ? ` Already in a group: ${r.skipped.join(", ")}.` : ""}`,
            { added: r.added, skipped: r.skipped },
          ),
        ),
    }),
    defineAgentTool({
      name: "sidebar_move",
      description: "Move items (refs) to another group, or out of every group with group set to null.",
      input: inputs.move,
      execute: (input, { paseo }) =>
        edit(paseo, "move", (layout, known) => moveItems(layout, input, known), (r) =>
          text(`Moved ${r.moved}.`),
        ),
    }),
    defineAgentTool({
      name: "sidebar_reorder",
      description:
        "Set the order of the groups (no group given, order is group ids or names) or of one group's items (group given, order is refs). Unlisted ones follow.",
      input: inputs.reorder,
      execute: (input, { paseo }) =>
        edit(paseo, "reorder", (layout, known) => reorder(layout, input, known), () => text("Reordered.")),
    }),
    defineAgentTool({
      name: "sidebar_label",
      description: "Add or remove a Paseo label on a workspace on this machine.",
      input: inputs.label,
      execute: (input, { paseo }) =>
        onWorkspace(paseo, "label", input.workspace, async (handle) => {
          const result = await handle.setLabel(input.label, { assigned: input.assigned });
          return ok(`Labels: ${result.labels.join(", ") || "none"}.`, { labels: result.labels });
        }),
    }),
    defineAgentTool({
      name: "sidebar_pin",
      description: "Pin or unpin a workspace on this machine in the sidebar's Pinned section.",
      input: inputs.pin,
      execute: (input, { paseo }) =>
        onWorkspace(paseo, "pin", input.workspace, async (handle) => {
          const result = await handle.setPinned(input.pinned);
          return ok(result.pinnedAt ? "Pinned." : "Unpinned.", { pinned: Boolean(result.pinnedAt) });
        }),
    }),
  ];
}

export type { AgentPermissions };
