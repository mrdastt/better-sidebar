import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { parseIcon } from "../shared/icons";
import { PROJECT_COLOR_NAMES, refKey, type Space } from "../shared/preferences";
import type { SpaceItem } from "../shared/group-ops";
import { useHover, useSidebar } from "./context";
import { MenuBack, MenuCard, MenuDot, MenuItem, MenuSeparator } from "./controls";
import type { PluginAgentSnapshot } from "@getpaseo/plugin";
import { ProjectFilterItem } from "./display-menu";
import { DeleteConfirm } from "./delete-confirm";
import { useAskName } from "./dialogs";
import { useGroupActions } from "./group-actions";
import { currentSpace, heldBySpace } from "./groups";
import type { Workspace } from "./model";
import { placesOf, type Placement } from "./places";
import { useAgents, useWorkspaces } from "./source";
import { SpaceMark } from "./space-picker";
import type { SidebarData } from "./queries";
import { ColorPage } from "./look-menus";
import { SPACE_EMOJI } from "./space-bar-model";
import { takeSpacePage } from "./space-commands";
import { TYPE, radius, space as gap } from "./ui/tokens";

type Page = "root" | "manage" | { space: string };

/** The muted line at the end of the list while a space hides some workspaces. */
export function HiddenBySpace({ count, onPress }: { count: number; onPress: () => void }) {
  const { theme, palette, touch, readOnly } = useSidebar();
  const hover = useHover();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Hidden by space: ${count}. Show all`}
      disabled={readOnly}
      onPress={onPress}
      onHoverIn={hover.onHoverIn}
      onHoverOut={hover.onHoverOut}
      style={({ pressed }) => ({
        minHeight: touch ? 36 : 26,
        marginTop: 4,
        paddingHorizontal: 8,
        borderRadius: radius.r2,
        justifyContent: "center",
        backgroundColor: pressed || hover.hovered ? palette.hover : "transparent",
      })}
    >
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: TYPE.meta.size }}>
        {`Hidden by space: ${count}`}
      </Text>
    </Pressable>
  );
}

/** The space menu: from the Workspaces heading, or a page of the sidebar menu with `back`. */
export function SpaceMenu({
  data,
  close,
  back,
}: {
  data: Pick<SidebarData, "projectOptions">;
  close: () => void;
  back?: () => void;
}) {
  const { preferences, colors } = useSidebar();
  const actions = useGroupActions(preferences);
  const ask = useAskName();
  const [page, setPage] = useState<Page>(takeSpacePage);
  const { spaces, activeSpace } = preferences.values;
  const active = currentSpace(spaces, activeSpace);
  const newSpace = () => {
    close();
    ask({ title: "New space", action: "Create", onSubmit: actions.createSpace });
  };

  if (typeof page === "object") {
    const space = spaces.find((item) => item.id === page.space);
    if (!space) return null;
    return <SpaceEditor space={space} data={data} back={() => setPage("manage")} close={close} />;
  }
  if (page === "manage")
    return (
      <MenuCard>
        <MenuBack title="Manage" onPress={() => setPage("root")} />
        {spaces.map((space) => (
          <MenuItem
            key={space.id}
            label={space.name}
            submenu
            leading={<SpaceMark space={space} />}
            onPress={() => setPage({ space: space.id })}
          />
        ))}
      </MenuCard>
    );
  return (
    <MenuCard>
      {back ? <MenuBack title="Spaces" onPress={back} /> : null}
      <MenuItem
        label="All"
        icon="Layers"
        checked={!active}
        onPress={() => {
          actions.setActiveSpace(null);
          close();
        }}
      />
      {spaces.map((space) => (
        <MenuItem
          key={space.id}
          label={space.name}
          checked={active?.id === space.id}
          leading={<SpaceMark space={space} />}
          onPress={() => {
            actions.setActiveSpace(space.id);
            close();
          }}
        />
      ))}
      <MenuSeparator />
      <MenuItem icon="Plus" label="New space..." onPress={newSpace} />
      <MenuItem icon="Settings2" label="Manage" submenu onPress={() => setPage("manage")} />
    </MenuCard>
  );
}

type SingleItem = Space["items"][number];

/** The names of the workspaces and chats that spaces hold by themselves, by ref key. */
function useSingleNames(items: readonly SingleItem[]): ReadonlyMap<string, string> {
  const joined = items.map(refKey).join("\u0000");
  const wanted = useMemo(() => new Set(joined.split("\u0000")), [joined]);
  const workspaces = useWorkspaces(
    useMemo(() => {
      const keyOf = (w: Workspace) => refKey({ kind: "workspace", hostId: w.hostId, workspaceId: w.ref.id });
      return {
        where: (w: Workspace) => wanted.has(keyOf(w)),
        groupBy: (w: Workspace) => ({ key: keyOf(w), title: w.title ?? w.name }),
      };
    }, [wanted]),
  );
  const chats = useAgents(
    useMemo(() => {
      const keyOf = (a: PluginAgentSnapshot) => refKey({ kind: "chat", hostId: a.hostId, agentId: a.id });
      return {
        where: (a: PluginAgentSnapshot) => wanted.has(keyOf(a)),
        groupBy: (a: PluginAgentSnapshot) => ({ key: keyOf(a), title: a.title?.trim() || a.provider }),
      };
    }, [wanted]),
  );
  return useMemo(
    () => new Map([...workspaces, ...chats].map((group) => [group.key, group.title ?? group.key])),
    [workspaces, chats],
  );
}

/**
 * One space: its look, what it holds, and delete. Ticking something that is in another space moves
 * it here; the row names the space it is in now.
 */
function SpaceEditor({
  space,
  data,
  back,
  close,
}: {
  space: Space;
  data: Pick<SidebarData, "projectOptions">;
  back: () => void;
  close: () => void;
}) {
  const { preferences, colors } = useSidebar();
  const actions = useGroupActions(preferences);
  const { groups, spaces } = preferences.values;
  const places = placesOf(spaces, groups);
  // Single items: this space's first, then the other spaces'. One taken out stays listed while
  // the page is open, so the press can be undone.
  const [seen] = useState(() => new Map<string, SingleItem>());
  for (const item of [space, ...spaces].flatMap((entry) => entry.items))
    if (!seen.has(refKey(item))) seen.set(refKey(item), item);
  const names = useSingleNames([...seen.values()]);
  const singles = [...seen.values()].filter(
    (item) => names.has(refKey(item)) || space.items.some((held) => refKey(held) === refKey(item)),
  );
  /** The check, the note and the press of one row. */
  const pick = (item: SpaceItem, { spaceIds, via }: Placement) => {
    const here = spaceIds.includes(space.id);
    const holder = via?.kind === "group" ? via.name : undefined;
    const other = spaces.find((entry) => spaceIds.includes(entry.id));
    return {
      checked: here,
      value: here ? (holder && `with ${holder}`) : other && `in ${other.name}`,
      onPress: () =>
        here && via?.kind === "self"
          ? actions.leaveSpace([item], space.id)
          : actions.moveToSpace([item], space.id),
    };
  };
  const [page, setPage] = useState<"root" | "icon" | "color">("root");
  const deleting = useDeleteSpace(space, close);
  if (deleting.page) return deleting.page;
  if (page !== "root")
    return <SpaceLookPage page={page} space={space} back={() => setPage("root")} close={close} />;
  return (
    <MenuCard>
      <MenuBack title={space.name} onPress={back} />
      <RenameSpaceItem space={space} close={close} />
      <MenuItem icon="Smile" label="Icon" submenu onPress={() => setPage("icon")} />
      <MenuItem icon="Palette" label="Color" submenu onPress={() => setPage("color")} />
      {groups.length > 0 ? <MenuSeparator /> : null}
      {groups.map((group) => (
        <MenuItem
          key={group.id}
          label={group.name}
          leading={<MenuDot color={colors.group(group.id, group.color).fill} />}
          {...pick({ kind: "group", groupId: group.id }, places.group(group.id))}
        />
      ))}
      {data.projectOptions.length > 0 ? <MenuSeparator /> : null}
      {data.projectOptions.map((option) => (
        <ProjectFilterItem
          key={option.viewKey}
          option={option}
          {...pick(
            { kind: "project", hostId: option.reference.hostId, viewKey: option.viewKey },
            places.project(option.reference.hostId, option.viewKey),
          )}
        />
      ))}
      {singles.length > 0 ? <MenuSeparator /> : null}
      {singles.map((item) => {
        const key = refKey(item);
        const spaceIds = spaces
          .filter((entry) => entry.items.some((held) => refKey(held) === key))
          .map((entry) => entry.id);
        const chat = item.kind === "chat";
        return (
          <MenuItem
            key={key}
            icon={chat ? "MessageSquare" : "GitBranch"}
            label={names.get(key) ?? (chat ? "Chat not available" : "Workspace not available")}
            {...pick(item, { spaceIds, via: spaceIds.length > 0 ? { kind: "self" } : null })}
          />
        );
      })}
      <MenuSeparator />
      <MenuItem icon="Trash2" label="Delete" destructive onPress={deleting.start} />
    </MenuCard>
  );
}

/** Deleting a space: at once when it is empty, else after the page that asks. */
function useDeleteSpace(space: Space, close: () => void) {
  const { preferences } = useSidebar();
  const actions = useGroupActions(preferences);
  const [asks, setAsks] = useState(false);
  const held = heldBySpace(space);
  const remove = () => {
    close();
    actions.deleteSpace(space.id);
  };
  return {
    start: held.length > 0 ? () => setAsks(true) : remove,
    page: asks ? (
      <DeleteConfirm name={space.name} held={held} onDelete={remove} back={() => setAsks(false)} />
    ) : null,
  };
}

function RenameSpaceItem({ space, close }: { space: Space; close: () => void }) {
  const { preferences } = useSidebar();
  const actions = useGroupActions(preferences);
  const ask = useAskName();
  return (
    <MenuItem
      icon="Pencil"
      label="Rename"
      onPress={() => {
        close();
        ask({
          title: "Rename space",
          initial: space.name,
          action: "Rename",
          onSubmit: (name) => actions.renameSpace(space.id, name),
        });
      }}
    />
  );
}

/** A space's Icon or Color page, shared by Manage and the Spaces bar's menu. */
function SpaceLookPage({
  page,
  space,
  back,
  close,
}: {
  page: "icon" | "color";
  space: Space;
  back: () => void;
  close: () => void;
}) {
  const { preferences, colors } = useSidebar();
  const actions = useGroupActions(preferences);
  if (page === "color")
    return (
      <ColorPage
        choices={PROJECT_COLOR_NAMES}
        current={space.color}
        fillOf={(choice) => colors.group(space.id, choice).fill}
        onPick={(choice) => actions.setSpaceColor(space.id, choice)}
        back={back}
        close={close}
      />
    );
  return (
    <SpaceIconPage
      current={space.icon}
      onPick={(icon) => actions.setSpaceIcon(space.id, icon)}
      back={back}
      close={close}
    />
  );
}

/** A grid of common emoji, "Type an emoji…" and "No icon". Picking closes the menu. */
function SpaceIconPage({
  current,
  onPick,
  back,
  close,
}: {
  current: string | undefined;
  onPick: (icon: string | undefined) => void;
  back: () => void;
  close: () => void;
}) {
  const { theme, palette, touch } = useSidebar();
  const ask = useAskName();
  const cell = touch ? 40 : 28;
  const pick = (icon: string | undefined) => {
    onPick(icon);
    close();
  };
  const typed = current !== undefined && !(SPACE_EMOJI as readonly string[]).includes(current);
  return (
    <MenuCard>
      <MenuBack title="Icon" onPress={back} />
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="Emoji"
        style={{ flexDirection: "row", flexWrap: "wrap", gap: 2, padding: gap.s2 }}
      >
        {SPACE_EMOJI.map((emoji) => {
          const selected = current === emoji;
          return (
            <Pressable
              key={emoji}
              accessibilityRole="radio"
              accessibilityLabel={emoji}
              accessibilityState={{ selected }}
              onPress={() => pick(emoji)}
              style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
                width: cell,
                height: cell,
                borderRadius: radius.r2,
                borderWidth: 2,
                borderColor: selected ? theme.colors.foreground : "transparent",
                backgroundColor: pressed || hovered ? palette.hover : "transparent",
                alignItems: "center",
                justifyContent: "center",
              })}
            >
              <Text style={{ fontSize: touch ? 20 : 15 }}>{emoji}</Text>
            </Pressable>
          );
        })}
      </View>
      <MenuItem
        icon="Smile"
        label="Type an emoji…"
        checked={typed}
        value={typed ? current : undefined}
        onPress={() => {
          close();
          ask({
            title: "Space icon",
            placeholder: "One emoji",
            action: "Set",
            initial: typed ? current : "",
            validate: parseIcon,
            onSubmit: onPick,
          });
        }}
      />
      <MenuItem icon="X" label="No icon" checked={current === undefined} onPress={() => pick(undefined)} />
    </MenuCard>
  );
}

/** The Spaces bar's menu on a space (right-click or long-press): Rename, Icon, Color, Delete. */
export function SpaceEditMenu({ space, close }: { space: Space; close: () => void }) {
  const deleting = useDeleteSpace(space, close);
  const [page, setPage] = useState<"root" | "icon" | "color">("root");
  if (deleting.page) return deleting.page;
  if (page !== "root")
    return <SpaceLookPage page={page} space={space} back={() => setPage("root")} close={close} />;
  return (
    <MenuCard title={space.name}>
      <RenameSpaceItem space={space} close={close} />
      <MenuItem icon="Smile" label="Icon" submenu onPress={() => setPage("icon")} />
      <MenuItem icon="Palette" label="Color" submenu onPress={() => setPage("color")} />
      <MenuSeparator />
      <MenuItem icon="Trash2" label="Delete" destructive onPress={deleting.start} />
    </MenuCard>
  );
}
