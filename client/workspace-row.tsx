import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Pressable, Text, View, type GestureResponderEvent } from "react-native";
import { usePaseo, type WorkspaceRef } from "@getpaseo/plugin/client";
import { Icon, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { NO_PROJECT_NAME } from "../shared/no-project";
import { archiveWorkspace } from "./archive";
import { ChatRow } from "./chat-row";
import { BrokenRow, Guided } from "./controls";
import type { ChatItem } from "./groups";
import { errorText } from "./error-text";
import { useNow } from "./clock";
import { useHover, useLive, useSidebar } from "./context";
import { useDragHandle } from "./drag";
import { IconButton } from "./controls";
import {
  AwayScope,
  LeadingSlot,
  ProjectStatusVisual,
  ProjectTile,
  StatusIndicator,
  StatusWordText,
} from "./indicators";
import {
  chatChildren,
  compactNumber,
  displayTitle,
  formatTime,
  sameSnapshot,
  toggled,
  type Workspace,
  statusInset,
  shownStatus,
  statusText,
  rowLabel,
} from "./model";
import { Fold, hoverTransition } from "./motion";
import { RowBoundary } from "./row-boundary";
import { RowLabels } from "./label-chip";
import { MetaRow } from "./row-items";
import { useHoverCards } from "./floating";
import { RowCard, useShownWorkspace } from "./row-card";
import { useAutoFocus } from "./ui/auto-focus";
import { AWAY_OPACITY } from "./ui/tokens";
import { HOST_OFFLINE } from "./host-runtime";
import { ArchiveConfirm, WorkspaceMenu } from "./row-menu";
import { useAway, useIsOffline, useWorkspaceRuntime } from "./runtime";
import { useExpanded, useMenu, useRenaming, useSelection, useToggleExpanded } from "./ui-state";
import { useProjectName, useWorkspace } from "./source";

/**
 * Where a row sits. The leading slot shows only what the row's context does not already say,
 * and the project tag on the second line names the project wherever no header does:
 * `project`: under a project header; the slot shows the status.
 * `pinned`: in the Pinned section; the slot shows the status.
 * `status`: inside a status group, whose header gives the status; no slot, so the title and
 * project tag start at the row's edge. A ring shows only while the row archives.
 */
export type RowVariant = "project" | "pinned" | "status" | "single";

/** A workspace row; memoised, so a list that re-renders leaves unchanged rows alone. */
export const WorkspaceRow = memo(function WorkspaceRow(props: WorkspaceRowProps) {
  const snapshot = useWorkspace(props.reference, undefined, sameSnapshot);
  if (!snapshot) return null;
  return (
    <RowBoundary data={snapshot} fallback={<BrokenRow name={snapshot.name} />}>
      <WorkspaceEntry {...props} />
    </RowBoundary>
  );
});

interface WorkspaceRowProps {
  reference: WorkspaceRef;
  variant: RowVariant;
  /** Under a host heading, which names the host and indents the row. */
  underHost?: boolean;
  /** The project tile in front of the title, as on pinned rows. */
  projectIcon?: boolean;
  /** Keeps the menus of a row shown twice apart, such as in the Inbox strip and its list. */
  scope?: string;
}

/** The row and, with the Tree feature, its chats under it. */
function WorkspaceEntry({
  reference,
  variant,
  underHost = false,
  projectIcon = false,
  scope = "",
}: WorkspaceRowProps) {
  const workspace = useShownWorkspace(reference);
  const { on, preferences } = useSidebar();
  const chats = useLive((state) => (on.tree && state.chats.get(reference.key)) || NO_CHATS);
  const foldKey = `chats:${reference.key}`;
  const folded = preferences.values.collapsed.includes(foldKey);
  const update = preferences.update;
  const toggleFold = useCallback(
    () => update((values) => ({ collapsed: toggled(values.collapsed, foldKey) })),
    [update, foldKey],
  );
  if (!workspace) return null;
  const row = (
    <Row
      workspace={workspace}
      reference={reference}
      variant={variant}
      underHost={underHost}
      projectIcon={projectIcon}
      scope={scope}
      fold={chats.length > 1 && !scope ? { folded, toggle: toggleFold } : null}
    />
  );
  if (scope || chats.length <= 1) return row;
  return (
    <View>
      {row}
      <Fold open={!folded}>
        <TreeChats rowKey={reference.key} chats={chats} />
      </Fold>
    </View>
  );
}

const NO_CHATS: readonly ChatItem[] = [];

/**
 * A workspace's chats under it, on a guide line from its status slot: Active only lists the
 * running and waiting ones and "+N more" opens the rest for this session.
 */
function TreeChats({ rowKey, chats }: { rowKey: string; chats: readonly ChatItem[] }) {
  const { theme, palette, preferences, metrics } = useSidebar();
  const expandedKey = `chats:${rowKey}`;
  const expanded = useExpanded().has(expandedKey);
  const toggleExpanded = useToggleExpanded();
  const hover = useHover();
  const children = chatChildren(chats, preferences.values.treeChats, expanded);
  if (children.shown.length === 0 && children.hidden === 0) return null;
  return (
    <Guided>
      {children.shown.map((chat) => (
        <ChatRow key={chat.key} chat={chat} tagHost={false} nested />
      ))}
      {children.hidden > 0 || expanded ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={expanded ? "Show less" : `Show ${children.hidden} more ${children.hidden === 1 ? "chat" : "chats"}`}
          onPress={() => toggleExpanded(expandedKey)}
          onHoverIn={hover.onHoverIn}
          onHoverOut={hover.onHoverOut}
          style={{
            minHeight: metrics.moreMinHeight,
            justifyContent: "center",
            paddingLeft: 8 + metrics.slot + 8,
            borderRadius: metrics.rowRadius,
            backgroundColor: hover.hovered ? palette.hover : "transparent",
          }}
        >
          <Text
            style={{
              fontSize: metrics.font.meta,
              color: hover.hovered ? theme.colors.foregroundMuted : palette.extraMuted,
            }}
          >
            {expanded ? "Show less" : `+${children.hidden} more`}
          </Text>
        </Pressable>
      ) : null}
    </Guided>
  );
}

function Row({
  workspace,
  reference,
  variant,
  underHost,
  projectIcon,
  scope,
  fold,
}: {
  workspace: Workspace;
  reference: WorkspaceRef;
  variant: RowVariant;
  underHost: boolean;
  projectIcon: boolean;
  scope: string;
  /** The row has chats under it (the Tree feature): on hover its status turns into a chevron. */
  fold: { folded: boolean; toggle: () => void } | null;
}) {
  const { navigation, theme, palette, touch, pointer, preferences, directory, metrics, readOnly, hosts } =
    useSidebar();
  const paseo = usePaseo();
  const toast = useToast();
  const hover = useHover();
  const handle = useDragHandle();
  const [pressed, setPressed] = useState(false);
  const runtime = useWorkspaceRuntime(workspace.hostId, workspace.id);
  const projectName =
    useProjectName(workspace.project) ?? workspace.projectDisplayName ?? NO_PROJECT_NAME;
  const viewKey = directory.viewKey(workspace.hostId, workspace.projectId);
  const menu = useMenu(`${scope}workspace:${reference.key}`);
  const confirm = useMenu(`${scope}archive:${reference.key}`);
  const rename = useRenaming(`${scope}${reference.key}`);
  const selected = useLive((state) => state.activeWorkspace === reference.key);
  const selection = useSelection(reference.key);
  SELECTABLE.set(reference.key, reference);
  const isOffline = useIsOffline();
  const away = useAway([workspace.hostId]);
  const archiving = !!workspace.archivingAt;
  // An open menu keeps the row highlighted and its buttons shown, so ⋯ can close it again.
  const hovered = pointer && !rename.renaming && (hover.hovered || menu.open);
  const backdrop = pressed
    ? palette.pressed
    : selected
      ? palette.selected
      : hovered
        ? palette.hover
        : palette.backdrop;
  const values = preferences.values;
  // Pinned and Inbox rows (with the project tile) keep labels off; a status line still shows.
  const showLabels =
    values.rowItems.labels &&
    !projectIcon &&
    workspace.labels.length > 0;
  const labelsRight = values.appearance.tagPlace === "right";
  // Paseo style: a row with the project icon leads with the tile, its status as a corner badge,
  // as stock's pinned rows do.
  const tileLead = projectIcon && metrics.paseo;
  const cards = useHoverCards();
  const rowRef = useRef<View>(null);
  // A press closes the card until the pointer leaves the row.
  const cardBlocked = useRef(false);
  const renderCard = useCallback(
    () => <RowCard reference={reference} workspace={workspace} projectName={projectName} viewKey={viewKey} />,
    [reference, workspace, projectName, viewKey],
  );
  // The hover callout opens once the pointer has rested on the row for the full delay with no
  // button held (so never while dragging). Leaving, moving to another row, scrolling or pressing
  // closes it immediately. Pointer layouts only.
  const cardOn = pointer && !readOnly && values.appearance.hoverCard && !!cards;
  useEffect(() => () => cards?.leave(reference.key), [cards, reference.key]);
  type PointerEvent = { nativeEvent: { buttons?: number; clientX?: number } };
  const rest = (event: PointerEvent) => {
    if (!cards || cardBlocked.current) return;
    if (event.nativeEvent.buttons) return cards.hide();
    cards.enter(reference.key, rowRef.current, event.nativeEvent.clientX ?? 0, renderCard);
  };
  const cardHover = cardOn
    ? {
        onPointerEnter: (event: PointerEvent) => {
          hover.onPointerEnter();
          rest(event);
        },
        onPointerMove: rest,
        onPointerLeave: () => {
          hover.onPointerLeave();
          cardBlocked.current = false;
          cards?.leave(reference.key);
        },
      }
    : { onPointerEnter: hover.onPointerEnter, onPointerLeave: hover.onPointerLeave };

  const open = useCallback(() => {
    menu.close();
    navigation.openWorkspace(reference);
  }, [menu, navigation, reference]);
  // What Paseo says archiving would destroy, once it refused because of it.
  const [warnings, setWarnings] = useState<readonly string[]>([]);
  const archive = (confirmed: boolean) => {
    menu.close();
    confirm.close();
    archiveWorkspace(paseo.workspaces.ref(reference), confirmed)
      .then((found) => {
        setWarnings(found);
        if (found.length > 0) confirm.show({ currentTarget: rowRef.current });
        return undefined;
      })
      .catch((error: unknown) => toast.error(errorText(error)));
  };
  // Select mode: a press picks the row; Shift picks every row from the last pick to this one.
  const pick = (event: GestureResponderEvent) => {
    const last = selection.last();
    const shift = (event.nativeEvent as { shiftKey?: boolean }).shiftKey;
    selection.toggle(reference, shift && last ? rowRange(last, reference.key) : null);
  };
  // As stock: a worktree archives at once unless it has (or may have) unsaved work; then ask,
  // with the check opening where Archive was pressed. Whatever else Paseo warns about, such as the
  // files of a workspace without a project, is asked in its words before anything is lost.
  const requestArchive = (event?: unknown) => {
    if (isOffline(workspace.hostId)) return toast.error(HOST_OFFLINE);
    setWarnings([]);
    if (workspace.kind === "worktree" && runtime.unsaved !== false) confirm.show(event);
    else archive(false);
  };

  return (
    <AwayScope hosts={[workspace.hostId]}>
      <View>
        {/* Hover is tracked here, not on the Pressable: see useHover. */}
        <View
          ref={rowRef}
          {...(readOnly ? {} : handle)}
          {...cardHover}
          onPointerDown={(event) => {
            if (!readOnly) handle.onPointerDown?.(event);
            if (cardOn) {
              cardBlocked.current = true;
              cards?.hide();
            }
          }}
        >
          <Pressable
            accessibilityRole={selection.selecting ? "checkbox" : "button"}
            accessibilityLabel={rowLabel(workspace, away)}
            accessibilityState={{ selected: selection.selecting ? undefined : selected, disabled: archiving }}
            // The browser gets this one only by its own name.
            aria-checked={selection.selecting ? selection.selected : undefined}
            disabled={archiving}
            onPress={readOnly ? undefined : selection.selecting ? pick : open}
            {...(readOnly || selection.selecting ? {} : menu.contextMenu)}
            {...({ dataSet: { bsRow: reference.key } } as object)}
            onPressIn={() => setPressed(true)}
            onPressOut={() => setPressed(false)}
            unstable_pressDelay={touch ? 130 : undefined}
            style={{
              minHeight: metrics.rowMinHeight,
              marginBottom: metrics.rowGap,
              // Project rows sit under a header already; keep them tighter on pointer layouts.
              paddingVertical:
                variant === "project" ? metrics.projectRowPaddingY : metrics.rowPaddingY,
              paddingLeft: variant === "status" && !underHost ? 16 : 8,
              paddingRight: metrics.paseo ? 12 : 8,
              borderRadius: metrics.rowRadius,
              // Stock's two lines touch: 8 + 20 + 16 + 8.
              gap: metrics.paseo ? 0 : 4,
              opacity: away ? AWAY_OPACITY : 1,
              justifyContent: variant === "status" ? "flex-start" : "center",
              // The row stays lit while its menu or archive check is open.
              backgroundColor: pressed || selected || hovered || menu.open || confirm.open ? backdrop : "transparent",
              ...hoverTransition,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
              {selection.selecting ? (
                <LeadingSlot>
                  <Icon
                    name={selection.selected ? "SquareCheck" : "Square"}
                    size={14}
                    color={selection.selected ? theme.colors.accent : palette.chevron}
                  />
                </LeadingSlot>
              ) : fold && (hovered || (touch && fold.folded)) && !archiving ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${fold.folded ? "Show" : "Hide"} chats of ${workspace.name}`}
                  accessibilityState={{ expanded: !fold.folded }}
                  onPress={fold.toggle}
                  hitSlop={4}
                >
                  <LeadingSlot>
                    <Icon
                      name={fold.folded ? "ChevronRight" : "ChevronDown"}
                      size={14}
                      color={palette.chevron}
                    />
                  </LeadingSlot>
                </Pressable>
              ) : variant === "status" && !archiving ? null : (variant === "single" || tileLead) &&
                !archiving ? (
                <ProjectStatusVisual
                  viewKey={viewKey}
                  name={projectName}
                  indicator={workspace.indicator}
                  backdrop={backdrop}
                />
              ) : (
                <StatusIndicator
                  indicator={workspace.indicator}
                  loading={archiving}
                  onPress={readOnly ? undefined : open}
                />
              )}
              {projectIcon && !tileLead ? (
                <View style={{ height: metrics.line.row, justifyContent: "center" }}>
                  <ProjectTile viewKey={viewKey} name={projectName} size={metrics.paseo ? 14 : metrics.tile} />
                </View>
              ) : null}
              {rename.renaming ? (
                <RenameInput
                  reference={reference}
                  initial={workspace.title ?? workspace.name}
                  done={rename.stop}
                />
              ) : (
                <Text
                  numberOfLines={1}
                  style={
                    metrics.paseo
                      ? {
                          flex: 1,
                          minWidth: 0,
                          color: theme.colors.foreground,
                          fontSize: metrics.font.row,
                          lineHeight: metrics.line.row,
                          opacity: hovered ? 1 : 0.76,
                        }
                      : {
                          flex: 1,
                          minWidth: 72,
                          color: selected ? theme.colors.foreground : palette.text2,
                          fontSize: metrics.font.row,
                          lineHeight: metrics.line.row,
                        }
                  }
                >
                  {displayTitle(workspace, preferences.values.titleSource)}
                </Text>
              )}
              {showLabels && labelsRight ? (
                <RowLabels names={workspace.labels} inline />
              ) : null}
              <Trailing
                workspace={workspace}
                showActions={hovered && !archiving && !readOnly}
                besideLabels={showLabels && labelsRight}
                menuOpen={menu.open}
                backdrop={backdrop}
                onArchive={requestArchive}
                onMenu={menu.toggle}
              />
            </View>
            {metrics.paseo ? (
              <MetaRow
                workspace={workspace}
                runtime={runtime}
                projectName={projectName}
                viewKey={viewKey}
                // A single row or a row with the project tile already shows its project, unless
                // stock's Project item is on.
                underProject={
                  variant === "project" || variant === "single" || (projectIcon && !values.rowItems.project)
                }
                // As stock: the machine shows wherever no machine heading names it.
                hostLabel={underHost ? undefined : hosts.label(workspace.hostId)}
                variant={variant}
                inset={variant === "status" ? 0 : metrics.slot + 8}
                labels={
                  showLabels && !labelsRight ? (
                    <RowLabels names={workspace.labels} />
                  ) : undefined
                }
              />
            ) : null}
            <WorkspaceStatusLine
              workspace={workspace}
              away={away}
              selected={selected}
              inset={statusInset(variant, projectIcon, metrics)}
            />
          </Pressable>
        </View>
        {menu.open ? (
          <WorkspaceMenu
            workspace={workspace}
            reference={reference}
            onArchive={requestArchive}
            onRename={rename.start}
            onSelect={() => selection.start(reference)}
            close={menu.close}
          />
        ) : null}
        {confirm.open ? (
          <ArchiveConfirm
            name={workspace.name}
            warnings={warnings}
            onConfirm={() => archive(warnings.length > 0)}
            close={confirm.close}
          />
        ) : null}
      </View>
    </AwayScope>
  );
}

const STATUS_ICON = { working: "Activity", waiting: "Clock", done: "Check", stopped: "CirclePause" } as const;

/**
 * What a chat in the workspace is doing, when a plugin wrote it into the workspace's metadata
 * (`STATUS_KEYS`), drawn as Paseo draws a badge under a row. The row's own label reads it out.
 * Nothing when there is no status.
 */
function WorkspaceStatusLine({
  workspace,
  away,
  selected,
  inset,
}: {
  workspace: Workspace;
  away: boolean;
  selected: boolean;
  inset: number;
}) {
  const { theme, palette, metrics, preferences } = useSidebar();
  const status = shownStatus(workspace.metadata, away);
  if (!status) return null;
  const color =
    status.state === "working"
      ? palette.line.running
      : status.state === "done"
        ? palette.line.success
        : theme.colors.foregroundMuted;
  const gray = selected ? palette.mutedOnSelected : theme.colors.foregroundMuted;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 3, minWidth: 0, paddingLeft: inset }}>
      {/* A box of its own: beside a long text the icon would shrink. */}
      <View style={{ width: 12, flexShrink: 0 }}>
        <Icon name={STATUS_ICON[status.state]} size={12} color={color} />
      </View>
      <Text
        numberOfLines={1}
        style={{
          flexShrink: 1,
          color: preferences.values.appearance.statusLine === "all" ? color : gray,
          fontSize: metrics.font.meta,
          lineHeight: metrics.line.meta,
          fontVariant: ["tabular-nums"],
        }}
      >
        {statusText(status)}
      </Text>
    </View>
  );
}

/** The right of line 1: the time or diff, under hover buttons on desktop; ⋯ on touch. */
function Trailing({
  workspace,
  showActions,
  besideLabels,
  menuOpen,
  backdrop,
  onArchive,
  onMenu,
}: {
  workspace: Workspace;
  showActions: boolean;
  /**
   * Labels sit just left of the time: the slot keeps the buttons' width and their fade is short,
   * so hovering covers no label and moves none.
   */
  besideLabels: boolean;
  /** Draws ⋯ pressed in while its menu is open. */
  menuOpen: boolean;
  backdrop: string;
  onArchive: () => void;
  onMenu: () => void;
}) {
  const { touch, readOnly, metrics } = useSidebar();
  const more = `More actions for ${workspace.name}`;

  if (touch && !readOnly)
    return (
      <View style={{ minHeight: metrics.line.row, minWidth: 18, alignItems: "flex-end" }}>
        <IconButton
          icon="MoreVertical"
          label={more}
          onPress={onMenu}
          active={menuOpen}
          size={32}
          iconSize={18}
          // The button overhangs the title line so it adds no height, as stock's.
          style={{ marginTop: -6, marginBottom: -6, marginRight: -14 }}
        />
      </View>
    );

  return (
    <View
      style={{
        position: "relative",
        minHeight: metrics.line.row,
        minWidth: besideLabels ? ACTIONS_WIDTH : undefined,
        alignItems: "flex-end",
        flexShrink: 0,
      }}
    >
      <TrailingValue workspace={workspace} />
      {showActions ? (
        <View style={{ position: "absolute", top: 0, right: 0, height: metrics.line.row, flexDirection: "row" }}>
          <Scrim color={backdrop} width={besideLabels ? 6 : 26} />
          <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: backdrop }}>
            <IconButton
              icon="Archive"
              label={`Archive ${workspace.name}`}
              onPress={onArchive}
              size={18}
              iconSize={14}
              style={{ marginRight: 8 }}
            />
            <IconButton
              icon="MoreVertical"
              label={more}
              onPress={onMenu}
              active={menuOpen}
              size={18}
              iconSize={14}
              style={{ marginRight: -7 }}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

/**
 * The time since the last status change, or the diff stats; the status word instead while the
 * status shows as a word and is worth one. Reads the shared clock.
 */
function TrailingValue({ workspace }: { workspace: Workspace }) {
  const { theme, palette, preferences, metrics } = useSidebar();
  const now = useNow();
  const trailing = preferences.values.trailing;
  const text = { fontSize: metrics.font.meta, lineHeight: metrics.line.row, height: metrics.line.row };
  if (preferences.values.statusDisplay !== "dot" && workspace.indicator !== "done")
    return <StatusWordText indicator={workspace.indicator} />;
  if (trailing === "timestamp") {
    const age = formatTime(
      workspace.statusEnteredAt,
      now,
      preferences.values.appearance.timeFormat,
    );
    return age ? (
      <Text
        style={{
          ...text,
          color: palette.extraMuted,
          minWidth: 18,
          textAlign: "right",
          fontVariant: ["tabular-nums"],
          ...(metrics.paseo ? null : { fontWeight: "500" as const }),
        }}
      >
        {age}
      </Text>
    ) : null;
  }
  if (trailing === "diff" && workspace.diffStat)
    return (
      <View
        style={{ flexDirection: "row", gap: 4, height: metrics.line.row, alignItems: "center", minWidth: 18 }}
      >
        <Text style={{ ...text, color: theme.colors.statusSuccess }}>
          {`+${compactNumber(workspace.diffStat.additions)}`}
        </Text>
        <Text style={{ ...text, color: theme.colors.statusDanger }}>
          {`-${compactNumber(workspace.diffStat.deletions)}`}
        </Text>
      </View>
    );
  return null;
}

/** Archive and ⋮ with their margins. */
const ACTIONS_WIDTH = 37;

/** A left-to-right fade into the row backdrop, so hover buttons cover the title end cleanly. */
function Scrim({ color, width }: { color: string; width: number }) {
  const { metrics } = useSidebar();
  const steps = [0.15, 0.35, 0.55, 0.75, 0.9, 1];
  return (
    <View style={{ flexDirection: "row", width, height: metrics.line.row }} pointerEvents="none">
      {steps.map((opacity) => (
        <View key={opacity} style={{ flex: 1, backgroundColor: color, opacity }} />
      ))}
    </View>
  );
}

function RenameInput({
  reference,
  initial,
  done,
}: {
  reference: WorkspaceRef;
  initial: string;
  done: () => void;
}) {
  const { theme, metrics } = useSidebar();
  const paseo = usePaseo();
  const toast = useToast();
  const isOffline = useIsOffline();
  const focus = useAutoFocus();
  const [draft, setDraft] = useState(initial);
  // A ref, not state: Escape is followed at once by a blur, which must not save.
  const finished = useRef(false);
  const finish = (save: boolean) => {
    if (finished.current) return;
    finished.current = true;
    done();
    const next = draft.trim();
    if (!save || next === initial) return;
    if (isOffline(reference.hostId)) {
      toast.error(HOST_OFFLINE);
      return;
    }
    paseo.workspaces
      .ref(reference)
      .setTitle(next.length > 0 ? next : null)
      .catch((error: unknown) => toast.error(errorText(error)));
  };
  return (
    <TextInput
      accessibilityLabel="Workspace title"
      value={draft}
      onChangeText={setDraft}
      onSubmitEditing={() => finish(true)}
      onBlur={() => finish(true)}
      onKeyPress={(event) => {
        if (event.nativeEvent.key === "Escape") finish(false);
      }}
      {...focus}
      selectTextOnFocus
      style={{
        flex: 1,
        minWidth: 0,
        height: metrics.line.row,
        padding: 0,
        color: theme.colors.foreground,
        fontSize: metrics.font.row,
        lineHeight: metrics.line.row,
      }}
    />
  );
}

/** Every rendered workspace row's ref by key, so a Shift range can name rows it did not touch. */
const SELECTABLE = new Map<string, WorkspaceRef>();

/** The rows from `from` to `to` in the order they show (web: the page's order of row elements). */
function rowRange(from: string, to: string): WorkspaceRef[] | null {
  const doc = (globalThis as { document?: { querySelectorAll(selector: string): ArrayLike<{ getAttribute(name: string): string | null }> } }).document;
  if (!doc) return null;
  const keys = Array.from(doc.querySelectorAll("[data-bs-row]"), (node) => node.getAttribute("data-bs-row") ?? "");
  const [a, b] = [keys.indexOf(from), keys.indexOf(to)];
  if (a < 0 || b < 0) return null;
  return keys
    .slice(Math.min(a, b), Math.max(a, b) + 1)
    .flatMap((key) => (SELECTABLE.has(key) ? [SELECTABLE.get(key)!] : []));
}
