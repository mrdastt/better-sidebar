import { z } from "zod";
import { moveToGroup, newId, withoutGroup } from "../shared/group-ops";
import { listKeys, writeOrder } from "../shared/order-keys";
import { DISPLAY_NAME } from "../shared/name";
import { AGENT_ACTION_LABELS } from "../shared/agents";
import {
  refKey,
  type AgentAction,
  type Group,
  type GroupRef,
  type LayoutValues,
} from "../shared/preferences";

/**
 * What the agent tools do to the shared layout. Pure functions from the layout and the facts of
 * this machine to a new layout or a short error; `agent-tools.ts` only does the reading and writing.
 */

/** A workspace of this machine as the tools see it. */
interface WorkspaceFact {
  id: string;
  name: string;
  pinned: boolean;
  labels: string[];
}

/** A project of this machine and the workspaces under it, or (null) the workspaces without one. */
export interface ProjectFact {
  projectId: string | null;
  /** The key the sidebar uses for the project; see `client/runtime.tsx`. */
  viewKey: string;
  name: string;
  workspaces: WorkspaceFact[];
}

export interface Facts {
  hostId: string;
  projects: ProjectFact[];
}

export type Outcome<T = object> = ({ ok: true; layout: LayoutValues } & T) | { ok: false; error: string };

const fail = (error: string) => ({ ok: false as const, error });

/** The error for a blocked action, naming the switch. */
export function blocked(permissions: Record<AgentAction, boolean>, action: AgentAction) {
  return permissions[action]
    ? null
    : `Not allowed: the "${AGENT_ACTION_LABELS[action]}" switch is off. Ask the user to turn it on in ${DISPLAY_NAME} settings, Agents.`;
}

// Input ---------------------------------------------------------------------------------------

const name = z.string().trim().min(1).max(80);
/** `project:<id>`, `workspace:<id>` or `chat:<id>`, as `sidebar_list` shows them. */
const ref = z.string().regex(/^(project|workspace|chat):.+$/, "Use project:<id>, workspace:<id> or chat:<id>");
const group = z.string().trim().min(1).describe("Group id or exact name");

export const inputs = {
  list: z.object({}).strict(),
  create: z.object({ name, items: z.array(ref).max(50).optional() }).strict(),
  rename: z.object({ group, name }).strict(),
  remove: z.object({ group }).strict(),
  add: z.object({ group, items: z.array(ref).min(1).max(50) }).strict(),
  move: z
    .object({ items: z.array(ref).min(1).max(50), group: group.nullable() })
    .strict(),
  reorder: z.object({ group: group.optional(), order: z.array(z.string().min(1)).min(1).max(200) }).strict(),
  label: z.object({ workspace: z.string().min(1), label: name, assigned: z.boolean().default(true) }).strict(),
  pin: z.object({ workspace: z.string().min(1), pinned: z.boolean().default(true) }).strict(),
};

// Lookups -------------------------------------------------------------------------------------

function findGroup(groups: readonly Group[], query: string): Group | string {
  const byId = groups.find((item) => item.id === query);
  if (byId) return byId;
  const lower = query.toLowerCase();
  const named = groups.filter((item) => item.name.toLowerCase() === lower);
  if (named.length === 1) return named[0];
  return named.length > 1
    ? `Several groups are named "${query}"; use the id.`
    : `No group "${query}". Call sidebar_list to see the groups.`;
}

/** The workspace with this id on this machine. */
export function findWorkspace(facts: Facts, id: string) {
  const bare = id.startsWith("workspace:") ? id.slice("workspace:".length) : id;
  for (const project of facts.projects) {
    const workspace = project.workspaces.find((item) => item.id === bare);
    if (workspace) return { project, workspace };
  }
  return null;
}

/** The group ref a `kind:id` string stands for on this machine, or an error. */
function resolveRef(facts: Facts, text: string): GroupRef | string {
  const at = text.indexOf(":");
  const kind = text.slice(0, at);
  const id = text.slice(at + 1);
  if (kind === "workspace")
    return findWorkspace(facts, id)
      ? { kind: "workspace", hostId: facts.hostId, workspaceId: id }
      : `No workspace "${id}" on this machine.`;
  if (kind === "project") {
    const found = facts.projects.find((item) => item.projectId === id);
    return found
      ? { kind: "project", hostId: facts.hostId, viewKey: found.viewKey }
      : `No project "${id}" on this machine.`;
  }
  return { kind: "chat", hostId: facts.hostId, agentId: id };
}

function resolveRefs(facts: Facts, texts: readonly string[]): GroupRef[] | string {
  const refs: GroupRef[] = [];
  for (const text of texts) {
    const resolved = resolveRef(facts, text);
    if (typeof resolved === "string") return resolved;
    if (!refs.some((item) => refKey(item) === refKey(resolved))) refs.push(resolved);
  }
  return refs;
}

/** The `kind:id` string for a ref held by a group; null when it is not on this machine. */
function refText(facts: Facts, item: GroupRef): { text: string; name: string } | null {
  if (item.hostId !== facts.hostId) return null;
  if (item.kind === "chat") return { text: `chat:${item.agentId}`, name: item.agentId };
  if (item.kind === "workspace") {
    const found = findWorkspace(facts, item.workspaceId);
    return found
      ? { text: `workspace:${item.workspaceId}`, name: `${found.project.name} / ${found.workspace.name}` }
      : null;
  }
  const found = facts.projects.find((project) => project.viewKey === item.viewKey);
  return found && found.projectId !== null ? { text: `project:${found.projectId}`, name: found.name } : null;
}

// List ----------------------------------------------------------------------------------------

/** The sidebar as the list tool shows it. */
export function describeSidebar(layout: LayoutValues, facts: Facts) {
  const named = (item: GroupRef) =>
    refText(facts, item) ?? { text: `${item.kind}:${refKey(item)}`, name: "(other machine)" };
  return {
    groups: layout.groups.map((item) => ({
      id: item.id,
      name: item.name,
      items: item.items.map((entry) => named(entry)),
    })),
    spaces: layout.spaces.map((space) => ({
      id: space.id,
      name: space.name,
      groups: space.groupIds,
      projects: space.projectKeys,
    })),
    projects: facts.projects.map((project) => ({
      // "No project" is no item: only its workspaces can be moved.
      ref: project.projectId === null ? null : `project:${project.projectId}`,
      name: project.name,
      workspaces: project.workspaces.map((workspace) => ({
        ref: `workspace:${workspace.id}`,
        name: workspace.name,
        pinned: workspace.pinned,
        labels: workspace.labels,
      })),
    })),
  };
}

// Edits ---------------------------------------------------------------------------------------

type Create = z.output<(typeof inputs)["create"]>;

export function createGroup(layout: LayoutValues, input: Create, facts: Facts): Outcome<{ id: string }> {
  const refs = resolveRefs(facts, input.items ?? []);
  if (typeof refs === "string") return fail(refs);
  const id = newId(layout.groups, "g");
  let groups: Group[] = [...layout.groups, { id, name: input.name, color: "auto", items: [] }];
  for (const item of refs) groups = moveToGroup(groups, item, id);
  return { ok: true, layout: { ...layout, groups }, id };
}

export function renameGroup(layout: LayoutValues, input: z.output<(typeof inputs)["rename"]>): Outcome {
  const found = findGroup(layout.groups, input.group);
  if (typeof found === "string") return fail(found);
  const groups = layout.groups.map((item) => (item.id === found.id ? { ...item, name: input.name } : item));
  return { ok: true, layout: { ...layout, groups } };
}

export function deleteGroup(layout: LayoutValues, input: z.output<(typeof inputs)["remove"]>): Outcome {
  const found = findGroup(layout.groups, input.group);
  if (typeof found === "string") return fail(found);
  const { [listKeys.groupItems(found.id)]: _sort, ...sorts } = layout.sorts;
  return {
    ok: true,
    layout: {
      ...layout,
      ...withoutGroup(layout.groups, layout.spaces, found.id),
      order: {
        ...layout.order,
        [listKeys.groups]: (layout.order[listKeys.groups] ?? []).filter((key) => key !== found.id),
      },
      sorts,
    },
  };
}

/** Adds items that sit in no group yet; the rest are named so the agent can use move. */
export function addItems(
  layout: LayoutValues,
  input: z.output<(typeof inputs)["add"]>,
  facts: Facts,
): Outcome<{ added: number; skipped: string[] }> {
  const found = findGroup(layout.groups, input.group);
  if (typeof found === "string") return fail(found);
  const refs = resolveRefs(facts, input.items);
  if (typeof refs === "string") return fail(refs);
  const held = new Set(layout.groups.flatMap((item) => item.items.map(refKey)));
  const skipped: string[] = [];
  let groups = layout.groups;
  let added = 0;
  refs.forEach((item, index) => {
    if (held.has(refKey(item))) {
      skipped.push(input.items[index]);
      return;
    }
    groups = moveToGroup(groups, item, found.id);
    added += 1;
  });
  return { ok: true, layout: { ...layout, groups }, added, skipped };
}

/** Moves items into a group, or out of every group when `group` is null. */
export function moveItems(
  layout: LayoutValues,
  input: z.output<(typeof inputs)["move"]>,
  facts: Facts,
): Outcome<{ moved: number }> {
  let target: string | null = null;
  if (input.group !== null) {
    const found = findGroup(layout.groups, input.group);
    if (typeof found === "string") return fail(found);
    target = found.id;
  }
  const refs = resolveRefs(facts, input.items);
  if (typeof refs === "string") return fail(refs);
  let groups = layout.groups;
  for (const item of refs) groups = moveToGroup(groups, item, target);
  return { ok: true, layout: { ...layout, groups }, moved: refs.length };
}

/**
 * Puts the listed groups, or the items of one group, in this order. Anything not listed keeps its
 * place after them. The list turns manual, as a drag does.
 */
export function reorder(
  layout: LayoutValues,
  input: z.output<(typeof inputs)["reorder"]>,
  facts: Facts,
): Outcome {
  if (input.group === undefined) {
    const ids: string[] = [];
    for (const query of input.order) {
      const found = findGroup(layout.groups, query);
      if (typeof found === "string") return fail(found);
      if (!ids.includes(found.id)) ids.push(found.id);
    }
    const rest = (layout.order[listKeys.groups] ?? layout.groups.map((item) => item.id)).filter(
      (id) => !ids.includes(id),
    );
    const everyone = layout.groups.map((item) => item.id).filter((id) => !ids.includes(id) && !rest.includes(id));
    return {
      ok: true,
      layout: { ...layout, order: writeOrder(layout.order, listKeys.groups, [...ids, ...rest, ...everyone]) },
    };
  }
  const found = findGroup(layout.groups, input.group);
  if (typeof found === "string") return fail(found);
  const refs = resolveRefs(facts, input.order);
  if (typeof refs === "string") return fail(refs);
  const keys = refs.map(refKey);
  const inGroup = new Set(found.items.map(refKey));
  const stranger = keys.find((key) => !inGroup.has(key));
  if (stranger) return fail(`"${stranger}" is not in group "${found.name}".`);
  const mentioned = new Set(keys);
  const byKey = new Map(found.items.map((item) => [refKey(item), item]));
  const items = [
    ...keys.map((key) => byKey.get(key) as GroupRef),
    ...found.items.filter((item) => !mentioned.has(refKey(item))),
  ];
  return {
    ok: true,
    layout: {
      ...layout,
      groups: layout.groups.map((item) => (item.id === found.id ? { ...item, items } : item)),
      sorts: { ...layout.sorts, [listKeys.groupItems(found.id)]: "manual" },
    },
  };
}
