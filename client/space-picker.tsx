import { useMemo } from "react";
import { Text } from "react-native";
import type { WorkspaceRef } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { SpaceItem } from "../shared/group-ops";
import { isIconName } from "../shared/icons";
import { NO_PROJECT_NAME } from "../shared/no-project";
import type { Space } from "../shared/preferences";
import { useSidebar } from "./context";
import { MenuDot, MenuItem, MenuSeparator } from "./controls";
import { useAskName } from "./dialogs";
import { useGroupActions } from "./group-actions";
import type { Workspace } from "./model";
import { placesOf } from "./places";
import { useWorkspaces } from "./source";

/** What a menu can move to a Space: the item, and the workspace it is (or, for a chat, lives in). */
export interface MoveItem {
  item: SpaceItem;
  workspace?: WorkspaceRef;
}

/** A space's emoji or icon in a menu's icon column; its coloured dot when it has none. */
export function SpaceMark({ space }: { space: Space }) {
  const { colors, theme, touch } = useSidebar();
  if (!space.icon) return <MenuDot color={colors.group(space.id, space.color).fill} />;
  if (isIconName(space.icon))
    return <Icon name={space.icon} size={touch ? 14 : 15} color={theme.colors.foregroundMuted} />;
  return <Text style={{ fontSize: 13, lineHeight: 18 }}>{space.icon}</Text>;
}

interface Facts {
  viewKey: string;
  project: string;
  title: string;
}

/** Each workspace's project and names, by ref key. */
function useFacts(items: readonly MoveItem[]): ReadonlyMap<string, Facts> {
  const { directory } = useSidebar();
  const joined = [...new Set(items.flatMap((item) => item.workspace?.key ?? []))].join("\u0000");
  const groups = useWorkspaces(
    useMemo(() => {
      const keys = new Set(joined.split("\u0000"));
      return {
        where: (workspace: Workspace) => keys.has(workspace.ref.key),
        groupBy: (workspace: Workspace) =>
          JSON.stringify({
            viewKey: directory.viewKey(workspace.hostId, workspace.projectId),
            project:
              directory.info(workspace.hostId, workspace.projectId)?.customName ??
              workspace.projectDisplayName ??
              NO_PROJECT_NAME,
            title: workspace.title ?? workspace.name,
          } satisfies Facts),
      };
    }, [joined, directory]),
  );
  return useMemo(
    () =>
      new Map(
        groups.flatMap((group) =>
          group.items.map((ref) => [ref.key, JSON.parse(group.key) as Facts] as const),
        ),
      ),
    [groups],
  );
}

/**
 * Pick the one Space that holds the items: a press moves them there and closes. The check is on
 * the Space all of them are in; an item that is only there with its group, project or workspace
 * says so beside it.
 */
export function SpacePicker({ items, close }: { items: readonly MoveItem[]; close: () => void }) {
  const { preferences } = useSidebar();
  const actions = useGroupActions(preferences);
  const ask = useAskName();
  const facts = useFacts(items);
  const { spaces, groups } = preferences.values;
  const places = placesOf(spaces, groups);
  const placed = items.map(({ item, workspace }) => {
    const known = workspace && facts.get(workspace.key);
    const home = workspace && {
      hostId: workspace.hostId,
      id: workspace.id,
      viewKey: known?.viewKey ?? "",
    };
    const placement =
      item.kind === "group"
        ? places.group(item.groupId)
        : item.kind === "project"
          ? places.project(item.hostId, item.viewKey)
          : item.kind === "workspace"
            ? places.workspace({ hostId: item.hostId, id: item.workspaceId, viewKey: home?.viewKey ?? "" })
            : places.chat({ hostId: item.hostId, id: item.agentId }, home);
    const { via } = placement;
    const holder =
      via?.kind === "group"
        ? via.name
        : via?.kind === "project"
          ? known?.project
          : via?.kind === "workspace"
            ? known?.title
            : undefined;
    return { spaceIds: placement.spaceIds, own: via?.kind === "self", holder };
  });
  const refs = items.map(({ item }) => item);
  const holder = placed[0]?.holder;
  const shared = holder && placed.every((entry) => entry.holder === holder) ? holder : undefined;
  return (
    <>
      {spaces.map((space) => {
        const checked =
          placed.length > 0 && placed.every((entry) => entry.spaceIds.includes(space.id));
        return (
          <MenuItem
            key={space.id}
            label={space.name}
            checked={checked}
            value={checked && shared ? `with ${shared}` : undefined}
            leading={<SpaceMark space={space} />}
            onPress={() => {
              actions.moveToSpace(refs, space.id);
              close();
            }}
          />
        );
      })}
      {spaces.length > 0 ? <MenuSeparator /> : null}
      {placed.some((entry) => entry.own) ? (
        <MenuItem
          icon="FolderOutput"
          label="Remove from space"
          onPress={() => {
            actions.leaveSpace(refs);
            close();
          }}
        />
      ) : null}
      <MenuItem
        icon="Plus"
        label="New space..."
        onPress={() => {
          close();
          ask({
            title: "New space",
            action: "Create",
            onSubmit: (name) => actions.createSpace(name, refs),
          });
        }}
      />
    </>
  );
}

/** The "Move to space" row of a menu; nothing while Spaces is off. */
export function MoveToSpaceItem({ onPress }: { onPress: () => void }) {
  const { on } = useSidebar();
  return on.spaces ? (
    <MenuItem icon="Layers" label="Move to space" submenu onPress={onPress} />
  ) : null;
}
