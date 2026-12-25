import { useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { usePaseo, type AgentRef, type ProjectRef, type WorkspaceRef } from "@getpaseo/plugin/client";
import type { PluginAgentSnapshot } from "@getpaseo/plugin";
import { copyText, useToast } from "@getpaseo/plugin/client/ui";
import { useSidebar } from "./context";
import { ProjectTile } from "./indicators";
import { font, space } from "./ui/tokens";
import { MenuBack, MenuCard, MenuDot, MenuItem, MenuNote, MenuSeparator } from "./controls";
import { NO_PROJECT_NAME } from "../shared/no-project";
import {
  LIST_SORTS,
  PINNED_GROUPINGS,
  PROJECT_COLOR_NAMES,
  type Group,
  type GroupRef,
  type ListSort,
  type PinnedGrouping,
} from "../shared/preferences";
import { DeleteConfirm } from "./delete-confirm";
import { useAskName } from "./dialogs";
import { autoHostColorName, hostColor, labelColor } from "./colors";
import type { ChatItem } from "./groups";
import { errorText } from "./error-text";
import { ColorPage, IconPage, LabelStylePage } from "./look-menus";
import { useLookActions } from "./look-actions";
import { listKeys, PINNED_SORT, resolveSort, SORT_LABEL } from "./order";
import { useOrderActions } from "./order-actions";
import { useGroupActions } from "./group-actions";
import { MoveToSpaceItem, SpacePicker } from "./space-picker";
import { groupOf, heldByGroup, projectRefs } from "./groups";
import { parentChoices } from "./nesting";
import { compareNames, labelKey, normalizeBranch, type Workspace } from "./model";
import { useAgent, useAgents, useWorkspaces } from "./source";
import { useOnline, useProjectDirectory } from "./runtime";
import {
  chatReadItem,
  HOST_OFFLINE,
  isReadChat,
  removeProject,
  renameProject,
  workspaceReadItem,
  type ReadItem,
} from "./host-runtime";

/** The inline menus a workspace row opens: its actions, and the worktree archive check. */

/**
 * Mark as read / Mark as unread, always in its slot: dimmed with the reason when the state or the
 * app does not allow it (client/host-runtime.ts).
 */
function ReadMenuItem({ item, close }: { item: ReadItem; close: () => void }) {
  const toast = useToast();
  const { run } = item;
  return (
    <MenuItem
      icon={item.icon}
      label={item.label}
      unavailable={item.reason}
      onPress={() => {
        if (!run) return;
        close();
        run().catch((failure: unknown) => toast.error(errorText(failure)));
      }}
    />
  );
}

/** Whether the workspace has a finished chat the daemon can mark unread. */
function useHasReadChat(reference: WorkspaceRef): boolean {
  const chats = useAgents(
    useMemo(
      () => ({ where: (agent: PluginAgentSnapshot) => agent.workspace.key === reference.key && isReadChat(agent) }),
      [reference.key],
    ),
  );
  return chats.length > 0;
}

/** A list's sort: its own choice, else the fallback, else the Display menu's Sort. */
function useListSort(listKey: string, fallback?: ListSort): ListSort {
  const { preferences } = useSidebar();
  const { sorts, sort } = preferences.values;
  return resolveSort({ sorts, globalSort: sort }, listKey, fallback);
}

function SortRow({
  listKey,
  fallback,
  onPress,
}: {
  listKey: string;
  fallback?: ListSort;
  onPress: () => void;
}) {
  const current = useListSort(listKey, fallback);
  return (
    <MenuItem
      icon="ArrowUpDown"
      label="Sort"
      value={SORT_LABEL[current]}
      submenu
      onPress={onPress}
    />
  );
}

function SortPage({
  listKey,
  fallback,
  back,
  close,
}: {
  listKey: string;
  fallback?: ListSort;
  back: () => void;
  close: () => void;
}) {
  const { preferences } = useSidebar();
  const actions = useOrderActions(preferences);
  const current = useListSort(listKey, fallback);
  return (
    <MenuCard>
      <MenuBack title="Sort" onPress={back} />
      {LIST_SORTS.map((sort) => (
        <MenuItem
          key={sort}
          label={SORT_LABEL[sort]}
          checked={current === sort}
          onPress={() => {
            actions.setSort(listKey, sort);
            close();
          }}
        />
      ))}
    </MenuCard>
  );
}

export function WorkspaceMenu({
  workspace,
  reference,
  onArchive,
  onRename,
  onSelect,
  close,
}: {
  workspace: Workspace;
  reference: WorkspaceRef;
  onArchive: () => void;
  onRename: () => void;
  /** Select mode (several rows at once); absent where rows cannot be selected. */
  onSelect?: () => void;
  close: () => void;
}) {
  const paseo = usePaseo();
  const toast = useToast();
  const [page, setPage] = useState<"root" | "labels" | "group" | "space" | "chats" | "more">("root");
  const { touch, preferences } = useSidebar();
  const { features } = preferences.values;
  const [error, setError] = useState<string | null>(null);
  const branch = normalizeBranch(workspace.branch);
  const unavailable = useOnline(workspace.hostId) ? undefined : HOST_OFFLINE;
  const read = workspaceReadItem(workspace, useHasReadChat(reference));

  const copy = (text: string, what: string) => {
    close();
    copyText(text)
      .then(() => toast.show(`Copied ${what}`))
      .catch((failure: unknown) => toast.error(errorText(failure)));
  };
  const togglePin = () => {
    paseo.workspaces
      .ref(reference)
      .setPinned(!workspace.pinnedAt)
      .then(close)
      .catch((failure: unknown) => setError(errorText(failure)));
  };
  const heading = <WorkspaceHeading workspace={workspace} />;
  const title = workspace.title ?? workspace.name;

  if (page === "group")
    return (
      <MenuCard heading={heading} title={title}>
        <MenuBack title="Add to group" onPress={() => setPage("root")} />
        <GroupPicker
          items={[{ kind: "workspace", hostId: workspace.hostId, workspaceId: workspace.id }]}
          close={close}
        />
      </MenuCard>
    );
  if (page === "space")
    return (
      <MenuCard heading={heading} title={title}>
        <MenuBack title="Move to space" onPress={() => setPage("root")} />
        <SpacePicker
          items={[
            {
              item: { kind: "workspace", hostId: workspace.hostId, workspaceId: workspace.id },
              workspace: reference,
            },
          ]}
          close={close}
        />
      </MenuCard>
    );
  if (page === "chats")
    return <ChatsPage heading={heading} title={title} reference={reference} back={() => setPage("root")} close={close} />;
  if (page === "labels")
    return (
      <MenuCard heading={heading} title={title}>
        <MenuBack title="Labels" onPress={() => setPage("root")} />
        <LabelPicker workspace={workspace} reference={reference} close={close} />
      </MenuCard>
    );

  // Copy, select and chats: their own part on desktop, behind "More" on the phone.
  const more = (
    <>
      <MenuItem icon="Copy" label="Copy path" onPress={() => copy(workspace.directory, "path")} />
      {(workspace.projectKind ?? "git") === "git" && branch ? (
        <MenuItem
          icon="GitBranch"
          label="Copy branch name"
          onPress={() => copy(branch, "branch name")}
        />
      ) : null}
      {onSelect ? (
        <MenuItem
          icon="SquareCheck"
          label="Select several"
          onPress={() => {
            close();
            onSelect();
          }}
        />
      ) : null}
      {features.groups || features.spaces ? (
        <MenuItem icon="MessageSquare" label="Chats..." submenu onPress={() => setPage("chats")} />
      ) : null}
    </>
  );
  if (page === "more")
    return (
      <MenuCard heading={heading} title={title}>
        <MenuBack title="More" onPress={() => setPage("root")} />
        {more}
      </MenuCard>
    );

  // What you change, then what you copy or start, then Archive last in red.
  return (
    <MenuCard heading={heading} title={title}>
      <MenuItem
        icon={workspace.pinnedAt ? "PinOff" : "Pin"}
        label={workspace.pinnedAt ? "Unpin" : "Pin"}
        unavailable={unavailable}
        onPress={togglePin}
      />
      <ReadMenuItem item={read} close={close} />
      <MenuItem
        icon="Pencil"
        label="Rename"
        unavailable={unavailable}
        onPress={() => {
          close();
          onRename();
        }}
      />
      <MenuItem icon="Tag" label="Labels" submenu unavailable={unavailable} onPress={() => setPage("labels")} />
      {features.groups ? (
        <MenuItem icon="FolderInput" label="Add to group" submenu onPress={() => setPage("group")} />
      ) : null}
      <MoveToSpaceItem onPress={() => setPage("space")} />
      {touch ? (
        <MenuItem icon="MoreHorizontal" label="More" submenu onPress={() => setPage("more")} />
      ) : (
        <>
          <MenuSeparator />
          {more}
        </>
      )}
      <MenuSeparator />
      <MenuItem icon="Archive" label="Archive" destructive unavailable={unavailable} onPress={onArchive} />
      {error ? <MenuNote text={error} error /> : null}
    </MenuCard>
  );
}

/** What a workspace menu is about: its tile, title, and project and machine. */
function WorkspaceHeading({ workspace }: { workspace: Workspace }) {
  const { theme, hosts } = useSidebar();
  const directory = useProjectDirectory();
  const project = workspace.projectDisplayName ?? NO_PROJECT_NAME;
  const line = [project, hosts.label(workspace.hostId)].filter(Boolean).join(" · ");
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: space.s2,
        paddingHorizontal: space.s3,
        paddingTop: space.s1,
        paddingBottom: space.s2,
        marginBottom: space.s1,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.border,
      }}
    >
      <ProjectTile viewKey={directory.viewKey(workspace.hostId, workspace.projectId)} name={project} size={20} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ ...font("label"), color: theme.colors.foreground }}>
          {workspace.title ?? workspace.name}
        </Text>
        <Text numberOfLines={1} style={{ ...font("meta"), color: theme.colors.foregroundMuted }}>
          {line}
        </Text>
      </View>
    </View>
  );
}

/** The workspace's chats; opening one shows what can be done with it: Add to group, Move to space. */
function ChatsPage({
  heading,
  title,
  reference,
  back,
  close,
}: {
  heading: ReactNode;
  title: string;
  reference: WorkspaceRef;
  back: () => void;
  close: () => void;
}) {
  const [chat, setChat] = useState<AgentRef | null>(null);
  const [page, setPage] = useState<"root" | "group" | "space">("root");
  const { on } = useSidebar();
  const chats = useAgents(
    useMemo(
      () => ({
        where: (agent: PluginAgentSnapshot) =>
          agent.workspace.key === reference.key && !agent.background,
        orderBy: (a: PluginAgentSnapshot, b: PluginAgentSnapshot) =>
          b.lastActivityAt.localeCompare(a.lastActivityAt),
      }),
      [reference.key],
    ),
  );
  if (chat) {
    // With one of the two features on, its page opens at once.
    const both = on.groups && on.spaces;
    const shown = both ? page : on.groups ? "group" : "space";
    const item: GroupRef = { kind: "chat", hostId: chat.hostId, agentId: chat.id };
    const up = () => (both ? setPage("root") : setChat(null));
    return (
      <MenuCard heading={heading} title={title}>
        {shown === "root" ? (
          <>
            <ChatBack chat={chat} onPress={() => setChat(null)} />
            <MenuItem icon="FolderInput" label="Add to group" submenu onPress={() => setPage("group")} />
            <MoveToSpaceItem onPress={() => setPage("space")} />
          </>
        ) : shown === "group" ? (
          <>
            <MenuBack title="Add to group" onPress={up} />
            <GroupPicker items={[item]} close={close} />
          </>
        ) : (
          <>
            <MenuBack title="Move to space" onPress={up} />
            <SpacePicker items={[{ item, workspace: reference }]} close={close} />
          </>
        )}
      </MenuCard>
    );
  }
  return (
    <MenuCard heading={heading} title={title}>
      <MenuBack title="Chats" onPress={back} />
      {chats.length === 0 ? <MenuNote text="No chats" /> : null}
      {chats.map((ref) => (
        <ChatPickRow key={ref.key} chat={ref} onPress={() => setChat(ref)} />
      ))}
    </MenuCard>
  );
}

function ChatBack({ chat, onPress }: { chat: AgentRef; onPress: () => void }) {
  const title = useAgent(chat, (agent) => agent.title?.trim() || agent.provider) ?? "Chat";
  return <MenuBack title={title} onPress={onPress} />;
}

function ChatPickRow({ chat, onPress }: { chat: AgentRef; onPress: () => void }) {
  const title = useAgent(chat, (agent) => agent.title?.trim() || agent.provider) ?? "Chat";
  return <MenuItem icon="MessageSquare" label={title} submenu onPress={onPress} />;
}

/** A chat row's menu: mark as read, its group and its space. */
export function ChatMenu({
  chat,
  workspace,
  title,
  close,
}: {
  chat: ChatItem;
  workspace: WorkspaceRef;
  title: string;
  close: () => void;
}) {
  const [page, setPage] = useState<"root" | "group" | "space">("root");
  const { features } = useSidebar().preferences.values;
  const item: GroupRef = { kind: "chat", hostId: chat.hostId, agentId: chat.id };
  const heading = <MenuNote text={title} />;
  if (page === "group")
    return (
      <MenuCard heading={heading} title={title}>
        <MenuBack title="Add to group" onPress={() => setPage("root")} />
        <GroupPicker items={[item]} close={close} />
      </MenuCard>
    );
  if (page === "space")
    return (
      <MenuCard heading={heading} title={title}>
        <MenuBack title="Move to space" onPress={() => setPage("root")} />
        <SpacePicker items={[{ item, workspace }]} close={close} />
      </MenuCard>
    );
  return (
    <MenuCard heading={heading} title={title}>
      <ReadMenuItem item={chatReadItem(chat)} close={close} />
      {features.groups ? (
        <MenuItem icon="FolderInput" label="Add to group" submenu onPress={() => setPage("group")} />
      ) : null}
      <MoveToSpaceItem onPress={() => setPage("space")} />
    </MenuCard>
  );
}

/**
 * The workspace's labels and "Add label..." with the names already used on this host. Labels are
 * Paseo's own, so they show everywhere Paseo shows them. With the Labels feature each one opens
 * its style, color and icon; without it a press removes it, as in Paseo's own menu.
 */
function LabelPicker({
  workspace,
  reference,
  close,
}: {
  workspace: Workspace;
  reference: WorkspaceRef;
  close: () => void;
}) {
  const { colors, palette, preferences, on } = useSidebar();
  const paseo = usePaseo();
  const ask = useAskName();
  const look = useLookActions(preferences);
  const [open, setOpen] = useState<{
    name: string;
    page: "label" | "color" | "style" | "icon";
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const groups = useWorkspaces(
    useMemo(
      () => ({
        hosts: [workspace.hostId],
        groupBy: (item: Workspace) =>
          item.labels.map((label) => ({ key: labelKey(label), title: label })),
      }),
      [workspace.hostId],
    ),
  );
  const used = useMemo(
    () => groups.map((group) => group.title ?? group.key).sort(compareNames),
    [groups],
  );

  const setLabel = (name: string, assigned: boolean) => {
    setError(null);
    paseo.workspaces
      .ref(reference)
      .setLabel(name, { assigned })
      .catch((failure: unknown) => setError(errorText(failure)));
  };

  if (open) {
    const key = labelKey(open.name);
    if (open.page === "color")
      return (
        <ColorPage
          choices={PROJECT_COLOR_NAMES}
          current={preferences.values.labelColors[key] ?? "auto"}
          autoLabel="None"
          fillOf={(choice) =>
            choice === "auto" ? palette.extraMuted : labelColor(choice, palette.dark).fill
          }
          onPick={(choice) => look.setLabelColor(key, choice)}
          back={() => setOpen({ name: open.name, page: "label" })}
          close={close}
        />
      );
    const own = preferences.values.labelStyles[key];
    if (open.page === "style")
      return (
        <LabelStylePage
          current={own?.style ?? "default"}
          defaultStyle={preferences.values.appearance.tagStyle}
          onPick={(style) => look.setLabelLook(key, { style })}
          back={() => setOpen({ name: open.name, page: "label" })}
          close={close}
        />
      );
    if (open.page === "icon")
      return (
        <IconPage
          current={own?.icon}
          onPick={(icon) => look.setLabelLook(key, { icon })}
          back={() => setOpen({ name: open.name, page: "label" })}
          close={close}
        />
      );
    return (
      <>
        <MenuBack title={open.name} onPress={() => setOpen(null)} />
        <MenuItem
          icon="Type"
          label="Style"
          submenu
          value={own && own.style !== "default" ? own.style : "Default"}
          onPress={() => setOpen({ ...open, page: "style" })}
        />
        <MenuItem
          icon="Palette"
          label="Color"
          submenu
          onPress={() => setOpen({ ...open, page: "color" })}
        />
        <MenuItem
          icon="Smile"
          label="Icon"
          submenu
          onPress={() => setOpen({ ...open, page: "icon" })}
        />
        <MenuItem
          icon="X"
          label="Remove"
          destructive
          onPress={() => {
            setLabel(open.name, false);
            setOpen(null);
          }}
        />
      </>
    );
  }
  return (
    <>
      {workspace.labels.map((name) =>
        on.labels ? (
          <MenuItem
            key={name}
            label={name}
            submenu
            leading={<MenuDot color={colors.label(labelKey(name))?.fill ?? palette.extraMuted} />}
            onPress={() => setOpen({ name, page: "label" })}
          />
        ) : (
          <MenuItem key={name} label={name} checked onPress={() => setLabel(name, false)} />
        ),
      )}
      {workspace.labels.length > 0 ? <MenuSeparator /> : null}
      <MenuItem
        icon="Plus"
        label="Add label..."
        onPress={() => {
          close();
          ask({
            title: "Add label",
            placeholder: "Label",
            action: "Add",
            suggestions: used.filter(
              (name) => !workspace.labels.some((own) => labelKey(own) === labelKey(name)),
            ),
            onSubmit: (name) => setLabel(name, true),
          });
        }}
      />
      {error ? <MenuNote text={error} error /> : null}
    </>
  );
}

/**
 * Asks before archiving: with Paseo's own `warnings` when it refused because of them, else, for a
 * worktree plugins cannot check for unsaved work, with a sentence of our own.
 */
export function ArchiveConfirm({
  name,
  warnings,
  onConfirm,
  close,
}: {
  name: string;
  warnings: readonly string[];
  onConfirm: () => void;
  close: () => void;
}) {
  return (
    <MenuCard>
      <MenuNote
        text={`Archive "${name}"? ${
          warnings.length > 0
            ? warnings.join(" ")
            : "Uncommitted changes and unpushed commits in this worktree may be lost."
        }`}
      />
      <MenuItem icon="Archive" label="Archive" destructive onPress={onConfirm} />
      <MenuItem icon="X" label="Cancel" onPress={close} />
    </MenuCard>
  );
}

/**
 * The groups to file items in, with a check on the one they share, then "Remove from group" when
 * any is in one, and "New group..." last.
 */
export function GroupPicker({ items, close }: { items: readonly GroupRef[]; close: () => void }) {
  const { preferences, colors } = useSidebar();
  const actions = useGroupActions(preferences);
  const ask = useAskName();
  const { groups } = preferences.values;
  const current = items.map((item) => groupOf(groups, item)?.id ?? null);
  const shared = current.every((id) => id === current[0]) ? current[0] : null;
  return (
    <>
      {groups.map((group) => (
        <MenuItem
          key={group.id}
          label={group.name}
          checked={shared === group.id}
          leading={<MenuDot color={colors.group(group.id, group.color).fill} />}
          onPress={() => {
            actions.moveTo(items, group.id);
            close();
          }}
        />
      ))}
      {groups.length > 0 ? <MenuSeparator /> : null}
      {current.some((id) => id !== null) ? (
        <MenuItem
          icon="FolderOutput"
          label="Remove from group"
          onPress={() => {
            actions.moveTo(items, null);
            close();
          }}
        />
      ) : null}
      <MenuItem
        icon="FolderPlus"
        label="New group..."
        onPress={() => {
          close();
          ask({
            title: "New group",
            action: "Create",
            onSubmit: (name) => actions.createGroup(name, items),
          });
        }}
      />
    </>
  );
}

/** The projects on this machine a project can become a sub-project of, and "Remove from parent". */
function ParentPicker({
  hostId,
  viewKey,
  close,
}: {
  hostId: string;
  viewKey: string;
  close: () => void;
}) {
  const { preferences, directory } = useSidebar();
  const { subProjects } = preferences.values;
  // Projects with no workspace do not show in the sidebar, so they are not offered.
  const listed = useWorkspaces(
    useMemo(
      () => ({
        where: (workspace: Workspace) => workspace.hostId === hostId,
        groupBy: (workspace: Workspace) =>
          workspace.projectId === null
            ? []
            : { key: workspace.projectId, title: workspace.projectDisplayName ?? undefined },
      }),
      [hostId],
    ),
  );
  const options = useMemo(() => {
    const named = new Map<string, string>();
    for (const group of listed) {
      named.set(
        directory.viewKey(hostId, group.key),
        directory.info(hostId, group.key)?.customName ?? group.title ?? group.key,
      );
    }
    return parentChoices(viewKey, [...named.keys()], subProjects)
      .map((key) => ({ key, name: named.get(key) as string }))
      .sort((a, b) => compareNames(a.name, b.name));
  }, [listed, directory, hostId, viewKey, subProjects]);
  const parent = subProjects[viewKey];
  const set = (next: string | undefined) => {
    preferences.update((current) => {
      const { [viewKey]: _old, ...rest } = current.subProjects;
      return { subProjects: next === undefined ? rest : { ...rest, [viewKey]: next } };
    });
    close();
  };
  return (
    <>
      {options.map((option) => (
        <MenuItem
          key={option.key}
          label={option.name}
          checked={parent === option.key}
          onPress={() => set(option.key)}
        />
      ))}
      {options.length === 0 && parent === undefined ? <MenuNote text="No other project" /> : null}
      {parent !== undefined ? (
        <MenuItem icon="CornerLeftUp" label="Remove from parent" onPress={() => set(undefined)} />
      ) : null}
    </>
  );
}

/** A project header's menu: rename, color, icon, move, the sort of its workspaces, and Remove project. */
export function ProjectMenu({
  hostId,
  viewKey,
  projects,
  name,
  close,
}: {
  hostId: string;
  viewKey: string;
  /** One ref per host the header covers; Rename and Add to group take each. */
  projects: readonly ProjectRef[];
  name: string;
  close: () => void;
}) {
  const { preferences, colors } = useSidebar();
  const ask = useAskName();
  const toast = useToast();
  const rename = () => {
    close();
    ask({
      title: "Rename project",
      initial: name,
      action: "Rename",
      onSubmit: (next) =>
        void renameProject(projects, next).catch((failure: unknown) => toast.error(errorText(failure))),
    });
  };
  const look = useLookActions(preferences);
  const [page, setPage] = useState<
    "root" | "group" | "space" | "parent" | "sort" | "color" | "icon" | "remove"
  >("root");
  const back = () => setPage("root");
  const { projectColors, projectIcons, subProjects } = preferences.values;
  if (page === "remove")
    return (
      <MenuCard>
        <MenuNote text={`Remove "${name}" from the sidebar? Files on disk will not be changed.`} />
        <MenuItem
          icon="Trash2"
          label="Remove"
          destructive
          onPress={() => {
            close();
            removeProject(projects).catch((failure: unknown) => toast.error(errorText(failure)));
          }}
        />
        <MenuItem icon="X" label="Cancel" onPress={back} />
      </MenuCard>
    );
  if (page === "group")
    return (
      <MenuCard>
        <MenuBack title="Add to group" onPress={back} />
        <GroupPicker items={projectRefs({ viewKey, projects })} close={close} />
      </MenuCard>
    );
  if (page === "space")
    return (
      <MenuCard>
        <MenuBack title="Move to space" onPress={back} />
        <SpacePicker
          items={projects.map((project) => ({
            item: { kind: "project", hostId: project.hostId, viewKey },
          }))}
          close={close}
        />
      </MenuCard>
    );
  if (page === "parent")
    return (
      <MenuCard>
        <MenuBack title="Make sub-project of" onPress={back} />
        <ParentPicker hostId={hostId} viewKey={viewKey} close={close} />
      </MenuCard>
    );
  if (page === "sort")
    return <SortPage listKey={listKeys.rows(viewKey)} back={back} close={close} />;
  if (page === "color")
    return (
      <ColorPage
        choices={PROJECT_COLOR_NAMES}
        current={projectColors[viewKey] ?? "auto"}
        fillOf={(choice) =>
          choice === "auto"
            ? colors.named(colors.projectAuto(viewKey)).fill
            : colors.named(choice).fill
        }
        onPick={(choice) => look.setProjectColor(viewKey, choice)}
        back={back}
        close={close}
      />
    );
  if (page === "icon")
    return (
      <IconPage
        current={projectIcons[viewKey]}
        onPick={(icon) => look.setProjectIcon(viewKey, icon)}
        back={back}
        close={close}
      />
    );
  return (
    <MenuCard>
      <MenuItem icon="Pencil" label="Rename" onPress={rename} />
      <MenuItem icon="Palette" label="Color" submenu onPress={() => setPage("color")} />
      <MenuItem icon="Smile" label="Icon" submenu onPress={() => setPage("icon")} />
      <SortRow listKey={listKeys.rows(viewKey)} onPress={() => setPage("sort")} />
      {preferences.values.features.groups ? (
        <MenuItem
          icon="FolderInput"
          label="Add to group"
          submenu
          onPress={() => setPage("group")}
        />
      ) : null}
      <MoveToSpaceItem onPress={() => setPage("space")} />
      <MenuItem
        icon="CornerDownRight"
        label={subProjects[viewKey] === undefined ? "Make sub-project of..." : "Parent project..."}
        submenu
        onPress={() => setPage("parent")}
      />
      <MenuSeparator />
      <MenuItem icon="Trash2" label="Remove project" destructive onPress={() => setPage("remove")} />
    </MenuCard>
  );
}

/** A machine heading's menu: color, move, and the sort of its projects. */
export function MachineMenu({ hostId, close }: { hostId: string; close: () => void }) {
  const { preferences, palette } = useSidebar();
  const look = useLookActions(preferences);
  const [page, setPage] = useState<"root" | "sort" | "color">("root");
  const listKey = listKeys.projects(hostId);
  if (page === "sort")
    return (
      <SortPage listKey={listKey} fallback="manual" back={() => setPage("root")} close={close} />
    );
  if (page === "color")
    return (
      <ColorPage
        choices={PROJECT_COLOR_NAMES}
        current={preferences.values.hostOverrides[hostId]?.color ?? "auto"}
        fillOf={(choice) =>
          choice === "auto"
            ? hostColor(autoHostColorName(hostId), preferences.values.appearance.preset, palette.dark).fill
            : hostColor(choice, preferences.values.appearance.preset, palette.dark).fill
        }
        onPick={(choice) => look.setHostColor(hostId, choice)}
        back={() => setPage("root")}
        close={close}
      />
    );
  return (
    <MenuCard>
      <MenuItem icon="Palette" label="Color" submenu onPress={() => setPage("color")} />
      <SortRow listKey={listKey} fallback="manual" onPress={() => setPage("sort")} />
    </MenuCard>
  );
}

const GROUPING_LABEL: Record<PinnedGrouping, string> = { flat: "Flat", machine: "By machine" };

/** The Pinned header's menu: its own grouping and sort, apart from the main list. */
export function PinnedMenu({ close }: { close: () => void }) {
  const { preferences } = useSidebar();
  const actions = useOrderActions(preferences);
  const [page, setPage] = useState<"root" | "group" | "sort">("root");
  const grouping = preferences.values.pinnedGrouping;
  if (page === "sort")
    return (
      <SortPage
        listKey={listKeys.pinned}
        fallback={PINNED_SORT}
        back={() => setPage("root")}
        close={close}
      />
    );
  if (page === "group")
    return (
      <MenuCard>
        <MenuBack title="Group" onPress={() => setPage("root")} />
        {PINNED_GROUPINGS.map((option) => (
          <MenuItem
            key={option}
            label={GROUPING_LABEL[option]}
            checked={grouping === option}
            onPress={() => {
              actions.setPinnedGrouping(option);
              close();
            }}
          />
        ))}
      </MenuCard>
    );
  return (
    <MenuCard>
      <MenuItem
        icon="Rows3"
        label="Group"
        value={GROUPING_LABEL[grouping]}
        submenu
        onPress={() => setPage("group")}
      />
      <SortRow listKey={listKeys.pinned} fallback={PINNED_SORT} onPress={() => setPage("sort")} />
    </MenuCard>
  );
}

/** A group header's menu: rename, look, sort, its space, delete. Deleting keeps the items, and asks first when there are any. */
export function GroupMenu({ group, close }: { group: Group; close: () => void }) {
  const { preferences, colors } = useSidebar();
  const actions = useGroupActions(preferences);
  const ask = useAskName();
  const [page, setPage] = useState<"root" | "color" | "icon" | "sort" | "space" | "delete">("root");
  const held = heldByGroup(group);
  const remove = () => {
    close();
    actions.deleteGroup(group.id);
  };
  const listKey = listKeys.groupItems(group.id);
  if (page === "delete")
    return <DeleteConfirm name={group.name} held={held} onDelete={remove} back={() => setPage("root")} />;
  if (page === "sort")
    return (
      <SortPage listKey={listKey} fallback="manual" back={() => setPage("root")} close={close} />
    );
  if (page === "space")
    return (
      <MenuCard>
        <MenuBack title="Move to space" onPress={() => setPage("root")} />
        <SpacePicker items={[{ item: { kind: "group", groupId: group.id } }]} close={close} />
      </MenuCard>
    );
  if (page === "color")
    return (
      <ColorPage
        choices={PROJECT_COLOR_NAMES}
        current={group.color}
        fillOf={(choice) => colors.group(group.id, choice).fill}
        onPick={(choice) => actions.setGroupColor(group.id, choice)}
        back={() => setPage("root")}
        close={close}
      />
    );
  if (page === "icon")
    return (
      <IconPage
        current={group.icon}
        onPick={(icon) => actions.setGroupIcon(group.id, icon)}
        back={() => setPage("root")}
        close={close}
      />
    );
  return (
    <MenuCard>
      <MenuItem
        icon="Pencil"
        label="Rename"
        onPress={() => {
          close();
          ask({
            title: "Rename group",
            initial: group.name,
            action: "Rename",
            onSubmit: (name) => actions.renameGroup(group.id, name),
          });
        }}
      />
      <MenuItem icon="Palette" label="Color" submenu onPress={() => setPage("color")} />
      <MenuItem icon="Smile" label="Icon" submenu onPress={() => setPage("icon")} />
      <SortRow listKey={listKey} fallback="manual" onPress={() => setPage("sort")} />
      <MoveToSpaceItem onPress={() => setPage("space")} />
      <MenuSeparator />
      <MenuItem
        icon="Trash2"
        label="Delete"
        destructive
        onPress={held.length > 0 ? () => setPage("delete") : remove}
      />
    </MenuCard>
  );
}
