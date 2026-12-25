import { memo, useMemo } from "react";
import { Text, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { WorkspaceRef } from "@getpaseo/plugin/client";
import { NO_PROJECT_NAME } from "../shared/no-project";
import type { Group } from "../shared/preferences";
import { ChatRow } from "./chat-row";
import { OnSurface, useSidebar } from "./context";
import { Guided, IconButton } from "./controls";
import { hostHeadingHeight, useStickyStyle } from "./extras";
import { DragItem, DragList, GroupDropZone, NoGrip } from "./drag";
import { entryHosts, isNoProject, projectRefs, type Entry, type GroupNode, type MachineNode, type Tree, type UngroupedNode } from "./groups";
import { AwayScope, ProjectStatusVisual, ProjectTile, Tile } from "./indicators";
import { isProject, type ProjectItem } from "./no-project";
import { useProjectName, useWorkspace } from "./source";
import { mixHex } from "./palette";
import { projectInitial } from "./model";
import { isIconName } from "../shared/icons";
import { nestByFolder, type FolderNode } from "./nesting";
import { keys } from "./layout";
import { listKeys } from "./order";
import { GroupMenu, MachineMenu } from "./row-menu";
import { DisclosureRow, HostGroup, ProjectBlockView, SectionHeader } from "./sections";
import { Fold } from "./motion";
import { useMenu } from "./ui-state";
import { WorkspaceRow } from "./workspace-row";
import { radius } from "./ui/tokens";

/** Renderers for the machine and group trees of client/groups.ts. They draw; they do not decide. */

type TreeEntry = Entry<ProjectItem, WorkspaceRef>;

/** A group's tile: its color, with a lucide icon, an emoji or the name's initial. */
function GroupTile({ group, size }: { group: Group; size: number }) {
  const { colors } = useSidebar();
  return (
    <Tile
      color={colors.group(group.id, group.color)}
      icon={group.icon}
      initial={projectInitial(group.name)}
      size={size}
    />
  );
}

/** One project of a group's stack, from a project entry or a workspace row. */
type StackMember =
  | { kind: "project"; ref: ProjectItem; viewKey: string }
  | { kind: "row"; ref: WorkspaceRef };

function stackMembers(entries: readonly TreeEntry[]): StackMember[] {
  const members: StackMember[] = [];
  for (const entry of entries) {
    if (entry.type === "project") members.push({ kind: "project", ref: entry.block.projects[0]!, viewKey: entry.block.viewKey });
    else if (entry.type === "row") members.push({ kind: "row", ref: entry.row });
    if (members.length === 3) break;
  }
  return members;
}

function StackProject({ member, size }: { member: StackMember; size: number }) {
  return member.kind === "project" ? (
    <StackFromProject projectRef={member.ref} viewKey={member.viewKey} size={size} />
  ) : (
    <StackFromRow workspaceRef={member.ref} size={size} />
  );
}

// Selectors return one string so the store's equality check stays cheap and stable.
const SEP = "\u0000";

function StackTile({ found, size }: { found: string | null; size: number }) {
  const { directory } = useSidebar();
  if (!found) return null;
  const [hostId = "", id = "", name = ""] = found.split(SEP);
  return <ProjectTile viewKey={directory.viewKey(hostId, id || null)} name={name || NO_PROJECT_NAME} size={size} />;
}

function StackFromProject({
  projectRef,
  viewKey,
  size,
}: {
  projectRef: ProjectItem;
  viewKey: string;
  size: number;
}) {
  const name = useProjectName(isProject(projectRef) ? projectRef : null);
  return <ProjectTile viewKey={viewKey} name={name ?? ""} size={size} />;
}

function StackFromRow({ workspaceRef, size }: { workspaceRef: WorkspaceRef; size: number }) {
  const found = useWorkspace(workspaceRef, (value) =>
    [value.hostId, value.projectId, value.projectDisplayName].join(SEP),
  );
  return <StackTile found={found as string | null} size={size} />;
}

/**
 * Group tile Stack: up to three of the group's project tiles overlapped, like a group chat's
 * avatar, each with a thin ring in the backdrop colour. An empty group shows its own tile.
 */
function GroupStack({ group, entries, size }: { group: Group; entries: readonly TreeEntry[]; size: number }) {
  const { palette } = useSidebar();
  const members = stackMembers(entries);
  if (members.length < 2) return <GroupTile group={group} size={size} />;
  const small = Math.round(size * 0.78);
  const step = Math.round((size - small) / (members.length - 1) * 2) / 2;
  return (
    <View style={{ width: size + 2, height: size }}>
      {members.map((member, index) => (
        <View
          key={index}
          style={{
            position: "absolute",
            left: index * step * 1.6,
            top: index * step,
            borderRadius: Math.round(small * 0.3),
            borderWidth: 1,
            borderColor: palette.backdrop,
          }}
        >
          <StackProject member={member} size={small - 2} />
        </View>
      ))}
    </View>
  );
}

/**
 * A group's mark in the other views: its icon drawn as a stroke in the group's
 * colour, an emoji, or a tile with the initial when it has no icon.
 */
function GroupIcon({ group }: { group: Group }) {
  const { colors, metrics } = useSidebar();
  const color = colors.group(group.id, group.color);
  if (group.icon && isIconName(group.icon))
    return (
      <View style={{ width: metrics.tile, alignItems: "center" }}>
        <Icon name={group.icon} size={metrics.tile} color={color.text} />
      </View>
    );
  return <GroupTile group={group} size={metrics.tile} />;
}

/** An entry and, under it and indented, its sub-projects. */
function EntryView({ entry, underHost }: { entry: TreeEntry; underHost: boolean }) {
  const children = entry.type === "project" ? (entry.children ?? []) : [];
  if (children.length === 0) return <EntryBody entry={entry} underHost={underHost} />;
  return (
    <View>
      <EntryBody entry={entry} underHost={underHost} />
      <Guided>
        {children.map((child) => (
          <EntryBody
            key={child.type === "project" ? child.block.key : child.key}
            entry={child}
            underHost={underHost}
          />
        ))}
      </Guided>
    </View>
  );
}

function EntryBody({ entry, underHost }: { entry: TreeEntry; underHost: boolean }) {
  if (entry.type === "chat") return <ChatRow chat={entry.chat} tagHost={entry.tagHost} />;
  if (entry.type === "row")
    return <WorkspaceRow reference={entry.row} variant="pinned" underHost={underHost} />;
  if (entry.single)
    return (
      <WorkspaceRow
        reference={entry.single}
        variant="single"
        underHost={underHost}
      />
    );
  return <ProjectBlockView block={entry.block} underHost={underHost} tagHost={entry.tagHost} />;
}

/** One folder heading and what is in it, for projects nested by folder. */
function FolderView({
  node,
  underHost,
}: {
  node: Extract<FolderNode<TreeEntry>, { type: "folder" }>;
  underHost: boolean;
}) {
  const { theme, palette, metrics, preferences } = useSidebar();
  const collapsed = preferences.values.collapsed.includes(node.key);
  return (
    <View style={{ paddingBottom: collapsed ? 0 : metrics.projectSpacing }}>
      <DisclosureRow
        label={node.name}
        bold
        compact
        collapseKey={node.key}
        collapsed={collapsed}
        leading={<Icon name="Folder" size={16} color={theme.colors.foregroundMuted} />}
        tile={<Icon name="Folder" size={metrics.tile} color={theme.colors.foregroundMuted} />}
        count={node.children.length}
        tag={
          metrics.paseo ? (
            <Text style={{ color: palette.extraMuted, fontSize: metrics.font.meta }}>
              {String(node.children.length)}
            </Text>
          ) : undefined
        }
      />
      <Fold open={!collapsed}>
        <Guided>
          <FolderNodes nodes={node.children} underHost={underHost} />
        </Guided>
      </Fold>
    </View>
  );
}

function FolderNodes({
  nodes,
  underHost,
}: {
  nodes: readonly FolderNode<TreeEntry>[];
  underHost: boolean;
}) {
  return (
    <>
      {nodes.map((node) =>
        node.type === "folder" ? (
          <FolderView key={node.key} node={node} underHost={underHost} />
        ) : (
          <EntryView
            key={node.item.type === "project" ? node.item.block.key : node.item.key}
            entry={node.item}
            underHost={underHost}
          />
        ),
      )}
    </>
  );
}

/** The folder a project entry lives in, for nesting; null when unknown. */
function useFolderNodes(entries: readonly TreeEntry[], listKey: string, enabled: boolean) {
  const { directory } = useSidebar();
  return useMemo(
    () =>
      enabled
        ? nestByFolder(
            entries,
            (entry) => {
              if (entry.type !== "project") return null;
              const ref = entry.block.projects[0];
              return ref && isProject(ref) ? (directory.info(ref.hostId, ref.id)?.rootPath ?? null) : null;
            },
            keys.folder(listKey, ""),
          )
        : null,
    [entries, listKey, enabled, directory],
  );
}

/** Entries in order: "No project", which stays on top and does not drag, then the drag list. */
function Entries(props: Parameters<typeof EntryList>[0]) {
  const loose = props.entries.filter(isNoProject);
  if (loose.length === 0) return <EntryList {...props} />;
  return (
    <>
      <NoGrip>
        {loose.map((entry) => (
          <EntryBody key={entry.orderKey} entry={entry} underHost={props.underHost} />
        ))}
      </NoGrip>
      <EntryList {...props} entries={props.entries.filter((entry) => !isNoProject(entry))} />
    </>
  );
}

/** Entries as one drag list. Projects and workspaces can also drop onto a group header. */
function EntryList({
  entries,
  underHost,
  listKey,
  groupId,
}: {
  entries: readonly TreeEntry[];
  underHost: boolean;
  /** The order list these entries belong to. */
  listKey: string;
  /** Set when the entries are a group's items. */
  groupId?: string;
}) {
  const { preferences } = useSidebar();
  const folders = useFolderNodes(entries, listKey, preferences.values.nestByFolder);
  // Nested by folder, the list is not dragged: its order follows the list it came from.
  if (folders) return <FolderNodes nodes={folders} underHost={underHost} />;
  return (
    <DragList
      listKey={listKey}
      groupId={groupId}
      keys={entries.map((entry) => entry.orderKey)}
    >
      {entries.map((entry) => (
        <DragItem
          key={entry.type === "project" ? entry.block.key : entry.key}
          itemKey={entry.orderKey}
          kind={entry.type === "project" ? "project" : entry.type === "row" ? "workspace" : "chat"}
          moveRefs={
            entry.type === "chat"
              ? [{ kind: "chat", hostId: entry.chat.hostId, agentId: entry.chat.id }]
              : entry.type === "row"
                ? [{ kind: "workspace", hostId: entry.row.hostId, workspaceId: entry.row.id }]
                : projectRefs(entry.block)
          }
        >
          <EntryView entry={entry} underHost={underHost} />
        </DragItem>
      ))}
    </DragList>
  );
}

type GroupNodes = readonly GroupNode<ProjectItem, WorkspaceRef>[];

/** Groups as one drag list. */
function Groups({ nodes, underHost }: { nodes: GroupNodes; underHost: boolean }) {
  return (
    <DragList listKey={listKeys.groups} keys={nodes.map((node) => node.group.id)}>
      {nodes.map((node) => (
        <DragItem key={node.collapseKey} itemKey={node.group.id} kind="group">
          <GroupView node={node} underHost={underHost} />
        </DragItem>
      ))}
    </DragList>
  );
}

/** A group's heading and what is in it. */
function GroupView({
  node,
  underHost,
}: {
  node: GroupNode<ProjectItem, WorkspaceRef>;
  underHost: boolean;
}) {
  const { theme, palette, metrics, readOnly, touch, on, preferences } = useSidebar();
  const menu = useMenu(`group:${node.collapseKey}`);
  const stickyStyle = useStickyStyle();
  const size = touch ? 20 : 16;
  const appearance = preferences.values.appearance;
  const stack = appearance.groupTile === "stack";
  const groupTile = stack ? (
    <GroupStack group={node.group} entries={node.entries} size={metrics.paseo ? size : metrics.tile} />
  ) : (
    <GroupTile group={node.group} size={size} />
  );
  // Group card: a faint rounded card behind the heading and its rows.
  // Half way to the hover colour, so a hovered row still shows inside the card.
  const cardFill = mixHex(palette.backdrop, palette.hover, 0.5);
  const surface = appearance.groupCard ? cardFill : palette.backdrop;
  const card = appearance.groupCard
    ? { backgroundColor: cardFill, borderRadius: 10, marginBottom: metrics.paseo ? 6 : 4, paddingBottom: 2 }
    : null;
  // Sticky like a project header; set on the drop zone, whose parent holds the group's rows.
  const sticky = on.stickyHeaders
    ? stickyStyle(
        underHost
          ? hostHeadingHeight(preferences.values.headingStyle === "badge", metrics.rowMinHeight, touch)
          : 0,
        surface,
        2,
      )
    : null;
  return (
    <OnSurface color={surface}>
      <GroupDropZone
        groupId={node.group.id}
        part="all"
        style={{ paddingBottom: node.collapsed || card ? 0 : metrics.projectSpacing, ...card }}
      >
        <GroupDropZone groupId={node.group.id} part="header" style={{ borderRadius: radius.r2, ...sticky }}>
          <AwayScope hosts={entryHosts(node.entries)}>
            <DisclosureRow
              label={node.group.name}
              bold
              compact
              collapseKey={node.collapseKey}
              collapsed={node.collapsed}
              leading={
                <ProjectStatusVisual
                  viewKey={node.group.id}
                  name={node.group.name}
                  indicator={node.collapsed ? node.aggregate : null}
                  backdrop={surface}
                  tile={groupTile}
                />
              }
              tile={stack ? groupTile : <GroupIcon group={node.group} />}
              aggregate={node.aggregate}
              count={node.count}
              menu={readOnly ? undefined : menu}
              tag={
                metrics.paseo ? (
                  <Text style={{ color: palette.extraMuted, fontSize: metrics.font.meta }}>{String(node.count)}</Text>
                ) : undefined
              }
              actions={
                readOnly ? undefined : (
                  <IconButton
                    icon={touch ? "MoreVertical" : "MoreHorizontal"}
                    label={`More actions for ${node.group.name}`}
                    onPress={menu.toggle}
                    active={menu.open}
                    size={24}
                    iconSize={15}
                    hoverFill={palette.hover}
                  />
                )
              }
            />
          </AwayScope>
        </GroupDropZone>
        {menu.open ? <GroupMenu group={node.group} close={menu.close} /> : null}
        <Fold open={!node.collapsed}>
          {node.entries.length === 0 ? (
          <Text
            style={{
              color: theme.colors.foregroundMuted,
              fontSize: metrics.font.meta,
              paddingLeft: 32,
              paddingVertical: 4,
            }}
          >
            Empty
          </Text>
        ) : (
          <Guided>
            <Entries
              entries={node.entries}
              underHost={underHost}
              listKey={listKeys.groupItems(node.group.id)}
              groupId={node.group.id}
            />
          </Guided>
          )}
        </Fold>
      </GroupDropZone>
    </OnSurface>
  );
}

function MachineView({ node }: { node: MachineNode<ProjectItem, WorkspaceRef> }) {
  const menu = useMenu(`machine:${node.collapseKey}`);
  const inside = (
    <>
      <Groups nodes={node.groups} underHost={node.hostId !== null} />
      <Entries
        entries={node.entries}
        underHost={node.hostId !== null}
        listKey={listKeys.projects(node.hostId)}
      />
    </>
  );
  if (node.hostId === null) return inside;
  return (
    <HostGroup
      hostId={node.hostId}
      section
      collapseKey={node.collapseKey}
      collapsed={node.collapsed}
      count={node.count}
      aggregate={node.aggregate}
      menu={{
        open: menu.open,
        toggle: menu.toggle,
        contextMenu: menu.contextMenu,
        card: <MachineMenu hostId={node.hostId} close={menu.close} />,
      }}
    >
      {inside}
    </HostGroup>
  );
}

function UngroupedView({ node }: { node: UngroupedNode<ProjectItem, WorkspaceRef> }) {
  return (
    <View>
      <SectionHeader title="Ungrouped" collapseKey={node.collapseKey} collapsed={node.collapsed} />
      <Fold open={!node.collapsed}>
        <Entries entries={node.entries} underHost={false} listKey={listKeys.projects(null)} />
      </Fold>
    </View>
  );
}

export const TreeView = memo(function TreeView({ tree }: { tree: Tree<ProjectItem, WorkspaceRef> }) {
  const named = tree.machines.filter((node) => node.hostId !== null);
  return (
    <>
      <Groups nodes={tree.groups} underHost={false} />
      {named.length === tree.machines.length ? (
        <DragList
          listKey={listKeys.machines}
              keys={named.map((node) => node.hostId as string)}
        >
          {named.map((node) => (
            <DragItem key={node.collapseKey} itemKey={node.hostId as string} kind="machine">
              <MachineView node={node} />
            </DragItem>
          ))}
        </DragList>
      ) : (
        tree.machines.map((node) => <MachineView key="all" node={node} />)
      )}
      {tree.ungrouped ? <UngroupedView node={tree.ungrouped} /> : null}
    </>
  );
});
