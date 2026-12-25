import { memo, useCallback, type ReactNode } from "react";
import type { WorkspaceIndicator } from "./model";
import { Pressable, Text, View } from "react-native";
import type { WorkspaceRef } from "@getpaseo/plugin/client";
import { NO_PROJECT, NO_PROJECT_NAME } from "../shared/no-project";
import { Icon } from "@getpaseo/plugin/client/ui";
import { disclosureLabel, fill, useHover, useLive, useSidebar } from "./context";
import { BrokenRow, CountBadge, Guided, IconButton } from "./controls";
import { DragItem, DragList, useDragHandle } from "./drag";
import { hostHeadingHeight, OlderFold, useStickyStyle } from "./extras";
import { Chevron, Fold, hoverTransition } from "./motion";
import { AwayScope, IndicatorGlyph, LeadingSlot, ProjectStatusVisual, ProjectTile } from "./indicators";
import { keys, nestRows, type ProjectBlock, type RowList, type StatusSection } from "./layout";
import { STATUS_LABEL, toggled } from "./model";
import { isProject, type ProjectItem } from "./no-project";
import { listKeys } from "./order";
import { RowBoundary } from "./row-boundary";
import { PinnedMenu, ProjectMenu } from "./row-menu";
import { useMenu, useToggleExpanded } from "./ui-state";
import { ChatRow } from "./chat-row";
import type { ChatItem } from "./groups";
import { WorkspaceRow, type RowVariant } from "./workspace-row";
import { useOnline } from "./runtime";
import { useProjectName } from "./source";
import { radius } from "./ui/tokens";

/** Renderers for the list model in client/layout.ts. They draw; they do not decide. */

function useCollapseToggle(key: string): () => void {
  const { preferences } = useSidebar();
  return useCallback(
    () => preferences.update((values) => ({ collapsed: toggled(values.collapsed, key) })),
    [preferences, key],
  );
}

/**
 * The Workspaces heading. With Spaces on its title is the open space's name and opens the space
 * menu; the sliders button opens the sidebar menu and carries the number of active filters.
 * Fold all shows while the heading is hovered (always on touch).
 */
export function WorkspacesHeading({
  space,
  filters,
  fold,
  chips,
}: {
  /** The open space's name ("All" for none); undefined with Spaces off. */
  space?: string;
  filters: number;
  chips?: ReactNode;
  fold: { open: boolean; onPress: () => void } | null;
}) {
  const { theme, palette, touch, pointer, metrics, readOnly } = useSidebar();
  const hover = useHover();
  const titleHover = useHover();
  const button = metrics.paseo ? 28 : 24;
  const spaceMenu = useMenu("space");
  const menu = useMenu("display");
  const title = {
    color: theme.colors.foregroundMuted,
    fontSize: metrics.font.head,
    fontWeight: metrics.paseo ? ("400" as const) : ("500" as const),
  };
  return (
    <View
      onPointerEnter={hover.onHoverIn}
      onPointerLeave={hover.onHoverOut}
      style={{
        minHeight: metrics.headerMinHeight,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingLeft: 8,
        paddingRight: 4,
        gap: 8,
      }}
    >
      {space === undefined ? (
        <Text style={title}>Workspaces</Text>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Space: ${space}`}
          accessibilityState={{ expanded: spaceMenu.open }}
          disabled={readOnly}
          onPress={spaceMenu.toggle}
          onHoverIn={titleHover.onHoverIn}
          onHoverOut={titleHover.onHoverOut}
          style={{
            alignSelf: "stretch",
            flexShrink: 1,
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
            marginLeft: -6,
            paddingHorizontal: 6,
            borderRadius: radius.chip,
            backgroundColor: titleHover.hovered || spaceMenu.open ? palette.hover : "transparent",
          }}
        >
          <Text
            numberOfLines={1}
            style={{
              ...title,
              color:
                titleHover.hovered || spaceMenu.open
                  ? theme.colors.foreground
                  : metrics.paseo
                    ? theme.colors.foregroundMuted
                    : palette.text2,
            }}
          >
            {space}
          </Text>
          <Icon
            name="ChevronDown"
            size={touch ? 14 : 12}
            color={metrics.paseo ? theme.colors.foregroundMuted : palette.extraMuted}
          />
        </Pressable>
      )}
      {readOnly ? (
        chips
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          {/* Left of the chips, so showing it on hover moves nothing under the pointer. */}
          {fold && (hover.hovered || !pointer) ? (
            <IconButton
              icon={fold.open ? "ChevronsDownUp" : "ChevronsUpDown"}
              label={fold.open ? "Collapse all" : "Expand all"}
              onPress={fold.onPress}
              size={button}
              iconSize={14}
              hoverFill={palette.hover}
            />
          ) : null}
          {chips}
          <View>
            <IconButton
              icon="SlidersHorizontal"
              label={filters > 0 ? `Sidebar menu, ${filters} ${filters === 1 ? "filter" : "filters"} on` : "Sidebar menu"}
              onPress={menu.toggle}
              active={menu.open}
              size={button}
              iconSize={14}
              hoverFill={palette.hover}
            />
            {filters > 0 ? (
              <View pointerEvents="none" style={{ position: "absolute", top: -4, right: -4 }}>
                <CountBadge count={filters} ring={theme.colors.surface0} />
              </View>
            ) : null}
          </View>
        </View>
      )}
    </View>
  );
}

/** A heading's menu, from useMenu: right-click and long press open it. */
interface HeadingMenu {
  toggle: (event?: unknown) => void;
  contextMenu: object;
  /** Lights the heading while its menu is open. */
  open?: boolean;
}

/** "Pinned" and "Workspaces": a muted 12px title, optionally collapsible, with trailing actions. */
export function SectionHeader({
  title,
  collapseKey,
  collapsed = false,
  actions,
  hoverActions = false,
  menu,
}: {
  title: string;
  /** Set for a header that folds its section. */
  collapseKey?: string;
  collapsed?: boolean;
  actions?: ReactNode;
  /** Show the actions only while the pointer is over the header (always on touch). */
  hoverActions?: boolean;
  menu?: HeadingMenu;
}) {
  const { theme, touch, pointer, metrics } = useSidebar();
  const hover = useHover();
  const rowHover = useHover();
  const toggle = useCollapseToggle(collapseKey ?? "");
  const label = (
    <Text
      style={{
        color: theme.colors.foregroundMuted,
        fontSize: metrics.font.head,
        fontWeight: metrics.paseo ? "400" : "500",
      }}
    >
      {title}
    </Text>
  );
  const showActions = !hoverActions || !pointer || rowHover.hovered;
  return (
    <View
      onPointerEnter={rowHover.onPointerEnter}
      onPointerLeave={rowHover.onPointerLeave}
      style={{
        minHeight: metrics.headerMinHeight,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingLeft: 8,
        paddingRight: 4,
        gap: 8,
      }}
    >
      {collapseKey ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={disclosureLabel(collapsed, title)}
          accessibilityState={{ expanded: !collapsed }}
          onPress={toggle}
          {...menu?.contextMenu}
          onHoverIn={hover.onHoverIn}
          onHoverOut={hover.onHoverOut}
          style={{
            alignSelf: "stretch",
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
            marginLeft: -8,
            paddingHorizontal: 8,
          }}
        >
          {label}
          {hover.hovered || !pointer ? (
            <Icon
              name={collapsed ? "ChevronRight" : "ChevronDown"}
              size={touch ? 14 : 12}
              color={theme.colors.foregroundMuted}
            />
          ) : null}
        </Pressable>
      ) : (
        label
      )}
      {actions && showActions ? <View style={{ flexDirection: "row", gap: 4 }}>{actions}</View> : null}
    </View>
  );
}

/**
 * A full-width disclosure row: project, group, folder and status group headers. In the Default
 * view it is Paseo's own (the leading visual turns into a chevron on hover). The other views
 * draw this row: a chevron that always shows and turns, the tile or icon, the name, and
 * while folded the most urgent status and the count. `actions` show on hover (always on touch).
 */
export function DisclosureRow({
  label,
  bold,
  leading,
  tile,
  collapseKey,
  collapsed,
  actions,
  compact,
  tag,
  aggregate,
  count,
  menu,
  sticky,
}: {
  label: string;
  /** Sticky headers: the offset from the top it sticks at. */
  sticky?: number;
  /** The machine's name after the label, for headers no machine heading sits above. */
  tag?: ReactNode;
  bold?: boolean;
  /** Project headers: a shorter row with less space below, on pointer layouts. */
  compact?: boolean;
  /** Default view: the leading visual, which turns into a chevron on hover. */
  leading: ReactNode;
  /** Other views: the tile or icon after the chevron. */
  tile?: ReactNode;
  collapseKey: string;
  collapsed: boolean;
  actions?: ReactNode;
  /** Most urgent status below, shown while folded (other views). */
  aggregate?: WorkspaceIndicator | null;
  /** Items below, shown while folded (other views). */
  count?: number;
  /** The heading's menu: right-click opens it at the pointer, a long press on touch too. */
  menu?: HeadingMenu;
}) {
  const { theme, palette, pointer, metrics } = useSidebar();
  const hover = useHover();
  const toggle = useCollapseToggle(collapseKey);
  const handle = useDragHandle();
  const stickyStyle = useStickyStyle();
  const showActions = hover.hovered || !pointer;
  const v2 = !metrics.paseo;
  // Hover is tracked on a wrapping View so the actions do not end it: see useHover.
  return (
    <View
      onPointerEnter={hover.onPointerEnter}
      onPointerLeave={hover.onPointerLeave}
      style={sticky === undefined ? undefined : stickyStyle(sticky, palette.backdrop, 2)}
      {...handle}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={disclosureLabel(collapsed, label)}
        accessibilityState={{ expanded: !collapsed }}
        onPress={toggle}
        {...menu?.contextMenu}
        style={({ pressed }) => ({
          minHeight: compact ? metrics.projectHeaderMinHeight : metrics.headerMinHeight,
          paddingVertical: compact ? metrics.projectHeaderPaddingY : metrics.headerPaddingY,
          paddingHorizontal: 8,
          borderRadius: metrics.rowRadius,
          marginBottom: compact ? metrics.headerMargin : v2 ? 0 : 4,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          backgroundColor: fill(palette, pressed, hover.hovered || !!menu?.open),
          ...hoverTransition,
        })}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
          {v2 ? (
            <>
              <LeadingSlot>
                <Chevron open={!collapsed} color={palette.extraMuted} />
              </LeadingSlot>
              {tile ?? leading}
            </>
          ) : hover.hovered ? (
            <LeadingSlot>
              <Icon
                name={collapsed ? "ChevronRight" : "ChevronDown"}
                size={14}
                color={palette.chevron}
              />
            </LeadingSlot>
          ) : (
            leading
          )}
          <Text
            numberOfLines={1}
            style={
              v2
                ? {
                    // Fills the row so a machine tag after it sits at the right edge, at the
                    // same x on every heading.
                    flex: 1,
                    minWidth: 0,
                    color: theme.colors.foreground,
                    fontSize: metrics.font.row,
                    lineHeight: metrics.line.row,
                    fontWeight: "500",
                  }
                : {
                    flex: 1,
                    color: theme.colors.foregroundMuted,
                    fontSize: metrics.font.row,
                    lineHeight: bold ? metrics.line.row : metrics.line.meta,
                    fontWeight: bold ? "600" : "400",
                  }
            }
          >
            {label}
          </Text>
          {tag}
        </View>
        {v2 && collapsed && !(actions && showActions) ? (
          <FoldedCount aggregate={aggregate ?? null} count={count} />
        ) : null}
        {actions ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 2,
              marginRight: -6,
              opacity: showActions ? 1 : 0,
              ...(v2 && !showActions ? { position: "absolute" as const, right: 8 } : null),
            }}
            pointerEvents={showActions ? "auto" : "none"}
          >
            {actions}
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

/** A folded row's right end: its most urgent status mark, then its count. */
function FoldedCount({
  aggregate,
  count,
}: {
  aggregate: WorkspaceIndicator | null;
  count?: number;
}) {
  const { palette, metrics } = useSidebar();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      {aggregate && aggregate !== "done" ? <IndicatorGlyph indicator={aggregate} /> : null}
      {count !== undefined ? (
        <Text
          style={{
            color: palette.extraMuted,
            fontSize: metrics.font.meta,
            fontWeight: "500",
            fontVariant: ["tabular-nums"],
          }}
        >
          {count}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * A machine heading and what belongs to it; pressing it folds the machine. Label style (the
 * default) is a quiet section heading: the name in small capitals, an online mark and the count,
 * with the machine's rows flush below. Badge style puts the name beside an icon badge in the
 * machine's color and indents the rows on a guide line. Folded, the most urgent status shows
 * before the count; on hover the count gives way to the menu button.
 */
export function HostGroup({
  hostId,
  section = false,
  collapseKey,
  collapsed,
  count,
  aggregate,
  menu,
  children,
}: {
  hostId: string;
  /** The heading above a whole machine, rather than one inside Pinned or a status group. */
  section?: boolean;
  collapseKey: string;
  collapsed: boolean;
  count: number;
  /** Most urgent status below, shown while folded. */
  aggregate?: WorkspaceIndicator;
  /** The machine's menu: its ⋯ button shows on hover, and the card opens under the heading. */
  menu?: HeadingMenu & { open: boolean; card: ReactNode };
  children: ReactNode;
}) {
  const { theme, palette, pointer, touch, hosts, preferences, readOnly, metrics, on } =
    useSidebar();
  const handle = useDragHandle();
  const stickyStyle = useStickyStyle();
  const hover = useHover();
  const toggle = useCollapseToggle(collapseKey);
  const badge = preferences.values.headingStyle === "badge";
  const label = hosts.label(hostId);
  const showMenu = !!menu && !readOnly && (hover.hovered || menu.open || !pointer);
  const color = hosts.color(hostId);
  return (
    <View>
      <View
        onPointerEnter={hover.onPointerEnter}
        onPointerLeave={hover.onPointerLeave}
        style={{
          flexDirection: "row",
          alignItems: "center",
          marginTop: section ? (badge ? 6 : 8) : 4,
          ...(section && on.stickyHeaders ? stickyStyle(0, palette.backdrop, 3) : null),
        }}
        {...handle}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={disclosureLabel(collapsed, label)}
          accessibilityState={{ expanded: !collapsed }}
          onPress={toggle}
          {...(readOnly ? {} : menu?.contextMenu)}
          style={({ pressed }) => ({
            flex: 1,
            minWidth: 0,
            minHeight: badge ? metrics.rowMinHeight : touch ? 38 : 28,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingLeft: 8,
            paddingRight: 8,
            borderRadius: metrics.rowRadius,
            backgroundColor: fill(palette, pressed, hover.hovered || !!menu?.open),
            ...hoverTransition,
          })}
        >
          <LeadingSlot>
            <Chevron open={!collapsed} color={palette.extraMuted} />
          </LeadingSlot>
          {badge ? (
            <View
              style={{
                width: 18,
                height: 18,
                borderRadius: radius.badge,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: color.fill,
              }}
            >
              <Icon name={hosts.icon(hostId)} size={11} color={color.ink} />
            </View>
          ) : null}
          <Text
            numberOfLines={1}
            style={
              badge
                ? {
                    flexShrink: 1,
                    color: theme.colors.foreground,
                    fontSize: metrics.font.chat,
                    fontWeight: "600",
                  }
                : {
                    flexShrink: 1,
                    // Sentence case, as Paseo's own Pinned and Workspaces headings.
                    color: theme.colors.foregroundMuted,
                    fontSize: metrics.font.head,
                    fontWeight: "500",
                  }
            }
          >
            {label}
          </Text>
          {badge ? null : <OnlineMark hostId={hostId} />}
          <View style={{ flex: 1 }} />
          {collapsed && aggregate && aggregate !== "done" ? (
            <AwayScope hosts={[hostId]}>
              <IndicatorGlyph indicator={aggregate} />
            </AwayScope>
          ) : null}
          {showMenu ? null : (
            <Text
              style={{
                color: palette.extraMuted,
                fontSize: metrics.font.micro,
                fontWeight: badge ? "600" : "500",
                fontVariant: ["tabular-nums"],
              }}
            >
              {count}
            </Text>
          )}
        </Pressable>
        {showMenu && menu ? (
          <View style={{ position: "absolute", right: 2 }}>
            <IconButton
              icon="MoreHorizontal"
              label={`More actions for ${label}`}
              onPress={menu.toggle}
              active={menu.open}
              size={24}
              iconSize={15}
              hoverFill={palette.hover}
            />
          </View>
        ) : null}
      </View>
      {menu?.open ? menu.card : null}
      <Fold open={!collapsed}>{badge ? <Guided>{children}</Guided> : children}</Fold>
    </View>
  );
}

/**
 * The machine a project or row is on, where no heading says it: a neutral pill
 * with the machine's icon and name.
 */
export function MachineTag({ hostId }: { hostId: string }) {
  const { hosts, palette, metrics } = useSidebar();
  const color = palette.tagText;
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        height: metrics.line.meta + 2,
        paddingHorizontal: 6,
        borderRadius: radius.badge,
        backgroundColor: palette.tagFill,
        flexShrink: 1,
        minWidth: 0,
      }}
    >
      <Icon name={hosts.icon(hostId)} size={11} color={color} />
      <Text numberOfLines={1} style={{ color, fontSize: metrics.font.micro, fontWeight: "500", flexShrink: 1 }}>
        {hosts.label(hostId)}
      </Text>
    </View>
  );
}

/** A machine's online mark: a small green dot, or a faint ring while it is away. */
function OnlineMark({ hostId }: { hostId: string }) {
  const { palette } = useSidebar();
  const online = useOnline(hostId);
  return (
    <View
      accessibilityLabel={online ? "Online" : "Offline"}
      style={{
        width: 5,
        height: 5,
        borderRadius: 3,
        backgroundColor: online ? palette.dot.success : "transparent",
        opacity: online ? 0.8 : 1,
        borderWidth: online ? 0 : 1,
        borderColor: palette.extraMuted,
      }}
    />
  );
}

function ShowMoreRow({
  listKey,
  hidden,
  expanded,
  indent,
}: {
  listKey: string;
  hidden: number;
  expanded: boolean;
  indent: number;
}) {
  const { theme, palette, touch, metrics } = useSidebar();
  const hover = useHover();
  const toggleExpanded = useToggleExpanded();
  const color = hover.hovered ? theme.colors.foreground : theme.colors.foregroundMuted;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={expanded ? "Show less" : `Show ${hidden} more`}
      onPress={() => toggleExpanded(listKey)}
      onHoverIn={hover.onHoverIn}
      onHoverOut={hover.onHoverOut}
      style={({ pressed }) => ({
        minHeight: touch ? 36 : 28,
        marginBottom: 2,
        paddingVertical: 4,
        paddingLeft: indent,
        paddingRight: 12,
        borderRadius: radius.r2,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        backgroundColor: fill(palette, pressed, hover.hovered),
      })}
    >
      <LeadingSlot>
        <Icon name={expanded ? "ChevronUp" : "ChevronDown"} size={12} color={color} />
      </LeadingSlot>
      <Text style={{ color, fontSize: metrics.font.meta, lineHeight: metrics.line.meta }}>
        {expanded ? "Show less" : `Show more (${hidden})`}
      </Text>
    </Pressable>
  );
}

/** A section's rows: flat, or under host headings; then "Show more" when it hides rows. */
export const RowListView = memo(function RowListView({
  list,
  variant,
  underHost = false,
  projectIcon = false,
  dragKey,
}: {
  list: RowList<WorkspaceRef | ChatItem>;
  variant: RowVariant;
  projectIcon?: boolean;
  /** The whole list already sits under a host heading. */
  underHost?: boolean;
  /** The order list key of these rows, for lists that drag. */
  dragKey?: string;
}) {
  const { on, hosts } = useSidebar();
  // A Space's single chats sit between the workspaces in Status and Flat.
  const rowOf = (reference: WorkspaceRef | ChatItem, underHost: boolean) =>
    "indicator" in reference ? (
      <ChatRow
        key={`chat:${reference.key}`}
        chat={reference}
        tagHost={!underHost && hosts.list.length > 1}
      />
    ) : (
      <WorkspaceRow
        key={reference.key}
        reference={reference}
        variant={variant}
        underHost={underHost}
        projectIcon={projectIcon}
      />
    );
  const parentOf = useLive((state) => state.parentOf);
  /** Rows as one drag list; a project's rows can also drop onto a group. */
  const rowsOf = (all: readonly (WorkspaceRef | ChatItem)[], underHost: boolean) => {
    // Tree: workspaces an agent made sit under their parent, and move with it.
    const { top: rows, children } = on.tree
      ? nestRows(all, parentOf)
      : { top: all, children: new Map<string, (WorkspaceRef | ChatItem)[]>() };
    const row = (reference: WorkspaceRef | ChatItem, underHost: boolean) => {
      const kids = children.get(reference.key);
      const own = rowOf(reference, underHost);
      if (!kids) return own;
      return (
        <View key={reference.key}>
          {own}
          <Guided>{kids.map((kid) => rowOf(kid, underHost))}</Guided>
        </View>
      );
    };
    return dragKey ? (
      <DragList listKey={dragKey} keys={rows.map((reference) => reference.key)} hoisted={list.hoisted}>
        {rows.map((reference) => (
          <DragItem
            key={reference.key}
            itemKey={reference.key}
            kind="workspace"
            moveRefs={
              variant === "project"
                ? [{ kind: "workspace", hostId: reference.hostId, workspaceId: reference.id }]
                : undefined
            }
          >
            {row(reference, underHost)}
          </DragItem>
        ))}
      </DragList>
    ) : (
      rows.map((reference) => row(reference, underHost))
    );
  };
  return (
    <>
      {list.hosts
        ? list.hosts.map((host) => (
            <HostGroup
              key={host.hostId}
              hostId={host.hostId}
              collapseKey={host.collapseKey}
              collapsed={host.collapsed}
              count={host.total}
            >
              {rowsOf(host.rows, true)}
            </HostGroup>
          ))
        : rowsOf(list.rows, underHost)}
      {list.more ? (
        <ShowMoreRow
          listKey={list.key}
          hidden={list.more.hidden}
          expanded={list.more.expanded}
          indent={variant === "status" ? 16 : 8}
        />
      ) : null}
      {list.older ? (
        <OlderFold older={list.older} row={(reference) => rowOf(reference, underHost)} />
      ) : null}
    </>
  );
});

export const PinnedSection = memo(function PinnedSection({ list }: { list: RowList<WorkspaceRef> }) {
  const { preferences, palette, readOnly, theme, pointer } = useSidebar();
  const menu = useMenu("pinned");
  // Stock's Pinned heading has no button; under the Paseo preset the phone shows none either.
  const stock = !pointer && preferences.values.layoutPreset === "paseo";
  if (list.rows.length === 0 && !list.hosts?.length) return null;
  const { collapsed: folded, pinnedDivider, pinnedIcon } = preferences.values;
  const collapsed = folded.includes(keys.pinned);
  return (
    <View>
      <SectionHeader
        title="Pinned"
        collapseKey={keys.pinned}
        collapsed={collapsed}
        hoverActions={!menu.open}
        menu={readOnly ? undefined : menu}
        actions={
          readOnly || stock ? null : (
            <IconButton
              icon="MoreHorizontal"
              label="More actions for Pinned"
              onPress={menu.toggle}
              active={menu.open}
              size={28}
              iconSize={14}
              hoverFill={palette.hover}
            />
          )
        }
      />
      {menu.open ? <PinnedMenu close={menu.close} /> : null}
      <Fold open={!collapsed}>
        <RowListView
          list={list}
          variant="pinned"
          projectIcon={pinnedIcon}
          dragKey={listKeys.pinned}
        />
      </Fold>
      {pinnedDivider === "line" ? (
        <View
          style={{ height: 1, margin: 8, marginBottom: 4, backgroundColor: theme.colors.border }}
        />
      ) : (
        <View style={{ height: pinnedDivider === "space" ? 14 : 4 }} />
      )}
    </View>
  );
});

interface ProjectBlockProps {
  block: ProjectBlock<ProjectItem, WorkspaceRef>;
  underHost: boolean;
  /** Name the machine after the project, as no heading above does. */
  tagHost?: boolean;
}

/** One project's heading and rows, or the "No project" one. */
export function ProjectBlockView(props: ProjectBlockProps) {
  const { block } = props;
  const [first] = block.projects;
  const loose = block.viewKey === NO_PROJECT;
  const known = useProjectName(isProject(first) ? first : null);
  const name = loose ? NO_PROJECT_NAME : (known ?? "");
  const Body = loose ? NoProjectBlock : ProjectBody;
  return (
    <RowBoundary data={block} fallback={<BrokenRow name={name} />}>
      <AwayScope hosts={block.projects.map((project) => project.hostId)}>
        <Body {...props} name={name} />
      </AwayScope>
    </RowBoundary>
  );
}

/** Sticky headers: where a project heading sticks, below its machine's; undefined when off. */
function useHeadingOffset(underHost: boolean): number | undefined {
  const { on, preferences, metrics, touch } = useSidebar();
  if (!on.stickyHeaders) return undefined;
  return underHost
    ? hostHeadingHeight(preferences.values.headingStyle === "badge", metrics.rowMinHeight, touch)
    : 0;
}

/**
 * Workspaces without a project, as one group. It is no project: no menu, and no "+", since the
 * SDK's `openProject` needs one.
 */
function NoProjectBlock({ block, underHost, tagHost = false, name }: ProjectBlockProps & { name: string }) {
  const { palette, preferences, metrics } = useSidebar();
  return (
    <View style={{ paddingBottom: block.spacing }}>
      <DisclosureRow
        label={name}
        compact
        sticky={useHeadingOffset(underHost)}
        tag={
          // A merged group is on several machines, so it names none.
          tagHost && block.projects.length === 1 && preferences.values.rowItems.host === "off" ? (
            <MachineTag hostId={block.hostId} />
          ) : undefined
        }
        collapseKey={block.collapseKey}
        collapsed={block.collapsed}
        leading={
          <ProjectStatusVisual
            viewKey={block.viewKey}
            name={name}
            indicator={block.collapsed ? block.aggregate : null}
            backdrop={palette.backdrop}
          />
        }
        tile={<ProjectTile viewKey={block.viewKey} name={name} size={metrics.tile} />}
        aggregate={block.aggregate}
        count={block.rows.total}
      />
      <BlockRows block={block} underHost={underHost} />
    </View>
  );
}

function ProjectBody({ block, underHost, tagHost = false, name }: ProjectBlockProps & { name: string }) {
  const { navigation, palette, readOnly, touch, preferences, metrics } = useSidebar();
  const menu = useMenu(`project:${block.key}`);
  const projects = block.projects.filter(isProject);
  // New workspaces start on the active workspace's host when the project lives there.
  const activeHost = useLive((state) =>
    projects.length > 1 ? state.activeHost : null,
  );
  const target =
    projects.find((project) => project.hostId === activeHost) ?? projects[0];
  const newWorkspace = useCallback(() => navigation.openProject(target), [navigation, target]);
  return (
    <View style={{ paddingBottom: block.spacing }}>
      <DisclosureRow
        label={name}
        compact
        sticky={useHeadingOffset(underHost)}
        tag={
          // Only when rows don't name their machine themselves (Machine on rows: Off).
          tagHost && block.hostId !== null && preferences.values.rowItems.host === "off" ? (
            <MachineTag hostId={block.hostId} />
          ) : undefined
        }
        collapseKey={block.collapseKey}
        collapsed={block.collapsed}
        leading={
          <ProjectStatusVisual
            viewKey={block.viewKey}
            name={name}
            indicator={block.collapsed ? block.aggregate : null}
            backdrop={palette.backdrop}
          />
        }
        tile={<ProjectTile viewKey={block.viewKey} name={name} size={metrics.tile} />}
        aggregate={block.aggregate}
        count={block.rows.total}
        menu={readOnly ? undefined : menu}
        actions={
          readOnly ? undefined : (
            <>
              <IconButton
                icon="Plus"
                label={`New workspace in ${name}`}
                onPress={newWorkspace}
                size={24}
                iconSize={15}
                hoverFill={palette.hover}
              />
              <IconButton
                icon={touch ? "MoreVertical" : "MoreHorizontal"}
                label={`More actions for ${name}`}
                onPress={menu.toggle}
                active={menu.open}
                size={24}
                iconSize={15}
                hoverFill={palette.hover}
              />
            </>
          )
        }
      />
      {menu.open ? (
        <ProjectMenu
          hostId={block.hostId}
          viewKey={block.viewKey}
          projects={projects}
          name={name}
          close={menu.close}
        />
      ) : null}
      <BlockRows block={block} underHost={underHost} />
    </View>
  );
}

function BlockRows({ block, underHost }: Pick<ProjectBlockProps, "block" | "underHost">) {
  const { preferences } = useSidebar();
  return (
    <Fold open={!block.collapsed}>
      <ProjectRows indent={preferences.values.view !== "default"}>
        <RowListView
          list={block.rows}
          variant="project"
          underHost={underHost}
          dragKey={listKeys.rows(block.viewKey)}
        />
      </ProjectRows>
    </Fold>
  );
}

/**
 * A project's rows. Default keeps Paseo's own unindented rows; the other views indent them on a
 * guide line from the project's tile, like every other level of the tree.
 */
function ProjectRows({ indent, children }: { indent: boolean; children: ReactNode }) {
  return indent ? <Guided>{children}</Guided> : <>{children}</>;
}

export const StatusGroupView = memo(function StatusGroupView({ section }: { section: StatusSection<WorkspaceRef | ChatItem> }) {
  const { metrics } = useSidebar();
  const glyph = (
    <LeadingSlot>
      <IndicatorGlyph indicator={section.indicator} />
    </LeadingSlot>
  );
  return (
    <View style={{ paddingBottom: section.collapsed ? 0 : metrics.statusSpacing }}>
      <DisclosureRow
        label={section.title ?? STATUS_LABEL[section.indicator] ?? section.indicator}
        collapseKey={section.collapseKey}
        collapsed={section.collapsed}
        leading={glyph}
        tile={glyph}
        count={section.rows.total}
      />
      <Fold open={!section.collapsed}>
        <RowListView list={section.rows} variant="status" />
      </Fold>
    </View>
  );
});

export function EmptyCard({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: { label: string; onPress: () => void };
}) {
  const { theme, metrics } = useSidebar();
  return (
    <View
      style={{
        marginTop: 12,
        padding: 16,
        borderWidth: 1,
        borderColor: theme.colors.border,
        borderRadius: radius.r2,
        gap: 4,
      }}
    >
      <Text style={{ color: theme.colors.foreground, fontSize: metrics.font.meta }}>{title}</Text>
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: metrics.font.meta }}>{description}</Text>
      {action ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 16 }}>
          <Pressable
            accessibilityRole="button"
            onPress={action.onPress}
            style={({ pressed }) => ({
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: radius.chip,
              backgroundColor: pressed ? theme.colors.border : theme.colors.surface2,
            })}
          >
            <Text style={{ color: theme.colors.foreground, fontSize: metrics.font.meta }}>{action.label}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}
