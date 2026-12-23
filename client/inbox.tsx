import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import type { WorkspaceRef } from "@getpaseo/plugin/client";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { ChatRow } from "./chat-row";
import { SidebarContextProvider, useHover, useSidebar, type SidebarContextValue } from "./context";
import { Count } from "./extras";
import type { ChatItem } from "./groups";
import { IndicatorGlyph, ProjectTile } from "./indicators";
import { needYou, presence, type InboxPin, type Slot } from "./inbox-model";
import { FadeIn, Fold, hoverTransition } from "./motion";
import { mixHex, withAlpha } from "./palette";
import { useAgent, useWorkspace } from "./source";
import { duration, easing, inboxBar, stuckShadow } from "./ui/tokens";
import { prefersReducedMotion, webDocument } from "./web";
import { WorkspaceRow } from "./workspace-row";

/**
 * "Needs you": every visible workspace waiting on you, and every chat waiting whose workspace is
 * not listed already, in a faint amber card above Pinned. Once the card scrolls out of view a
 * one-line bar stays pinned at the top of the list; pressing it opens the full list over the rows.
 */

const web = Platform.OS === "web";
const still = prefersReducedMotion();
/** The card's space above, where the strip counts as starting. */
const STRIP_MARGIN = 4;

type InboxItem =
  | { key: string; workspace: WorkspaceRef; chat?: undefined }
  | { key: string; chat: ChatItem; workspace?: undefined };

function useItems(workspaces: readonly WorkspaceRef[], chats: readonly ChatItem[]): InboxItem[] {
  return useMemo(
    () => [
      ...workspaces.map((workspace) => ({ key: workspace.key, workspace })),
      ...chats.map((chat) => ({ key: `chat:${chat.key}`, chat })),
    ],
    [workspaces, chats],
  );
}

/** The pinned bar's full height: the bar and the backdrop inset round it. */
export function inboxBarHeight(touch: boolean): number {
  return (touch ? inboxBar.touchHeight : inboxBar.height) + inboxBar.inset * 2;
}

/** The strip in its own place in the list. It tells `pin` where it starts. */
export const InboxStrip = memo(function InboxStrip({
  workspaces,
  chats,
  pin,
}: {
  workspaces: readonly WorkspaceRef[];
  chats: readonly ChatItem[];
  pin: InboxPin;
}) {
  const { palette, metrics } = useSidebar();
  const items = useItems(workspaces, chats);
  useEffect(() => () => pin.place(null), [pin]);
  return (
    <View onLayout={(event) => pin.place(event.nativeEvent.layout.y + STRIP_MARGIN)}>
      <Fold open={items.length > 0}>
        <Card style={{ marginTop: STRIP_MARGIN, marginBottom: 6, paddingTop: 1, paddingBottom: 3 }}>
          <View
            accessibilityRole="header"
            style={{ height: 26, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 7 }}
          >
            <Icon name="Inbox" size={12} color={palette.text2} />
            <Text
              style={{
                flex: 1,
                color: palette.text2,
                fontSize: metrics.font.head,
                fontWeight: metrics.paseo ? "400" : "500",
              }}
            >
              Needs you
            </Text>
            <Count value={items.length} />
          </View>
          <Rows items={items} scope="inbox:" />
        </Card>
      </Fold>
    </View>
  );
});

/** The faint amber card; `solid` paints it over the backdrop so rows under it do not show. */
function Card({ style, solid, children }: { style?: object; solid?: boolean; children: ReactNode }) {
  const { palette, metrics } = useSidebar();
  const tone = palette.dot.warning;
  return (
    <View
      style={{
        borderRadius: metrics.rowRadius + 2,
        borderWidth: 1,
        borderColor: withAlpha(tone, 0.14),
        backgroundColor: solid ? mixHex(palette.backdrop, tone, 0.06) : withAlpha(tone, 0.06),
        ...style,
      }}
    >
      {children}
    </View>
  );
}

/** The waiting rows. Rows that arrive open in, rows that leave close where they were. */
function Rows({ items, scope }: { items: readonly InboxItem[]; scope: string }) {
  const slots = usePresence(items);
  // Rows drawn with the strip are simply there; later ones open in.
  const ready = useRef(false);
  useEffect(() => void (ready.current = true), []);
  return slots.map((slot) => (
    <Entering key={slot.key} open={!slot.leaving} appear={ready.current}>
      {slot.item.workspace ? (
        <WorkspaceRow reference={slot.item.workspace} variant="pinned" projectIcon scope={scope} />
      ) : (
        <ChatRow chat={slot.item.chat} tagHost={false} inbox={scope} />
      )}
    </Entering>
  ));
}

const keyOf = (item: InboxItem) => item.key;

function usePresence(items: readonly InboxItem[]): Slot<InboxItem>[] {
  const [state, setState] = useState(() => ({ items, slots: presence([], items, keyOf) }));
  let slots = state.slots;
  if (state.items !== items) {
    slots = presence(state.slots, items, keyOf);
    setState({ items, slots });
  }
  const leaving = slots.some((slot) => slot.leaving);
  useEffect(() => {
    if (!leaving) return;
    // After the close (Fold unmounts the row itself), forget it.
    const timer = setTimeout(
      () => setState((current) => ({ ...current, slots: current.slots.filter((slot) => !slot.leaving) })),
      duration.quick + 80,
    );
    return () => clearTimeout(timer);
  }, [leaving, state.slots]);
  return slots;
}

function Entering({ open, appear, children }: { open: boolean; appear: boolean; children: ReactNode }) {
  // Mounted closed for one render, so Fold animates the open.
  const [shown, setShown] = useState(!appear);
  useEffect(() => setShown(true), []);
  return <Fold open={shown && open}>{children}</Fold>;
}

/**
 * The strip pinned to the top of the list, drawn over the list (not in it) so it never moves a
 * row. It fades and drops in once the strip's own top scrolls away, and out when it comes back.
 * Pressing it opens the full list over the rows; Escape, a press outside or opening a row closes
 * it.
 */
export function InboxPinned({
  workspaces,
  chats,
  pin,
}: {
  workspaces: readonly WorkspaceRef[];
  chats: readonly ChatItem[];
  pin: InboxPin;
}) {
  const sidebar = useSidebar();
  const { palette, theme, touch, metrics } = sidebar;
  const items = useItems(workspaces, chats);
  const count = items.length;
  const stuck = useSyncExternalStore(pin.subscribe, () => pin.stuck, () => pin.stuck);
  const listHeight = useSyncExternalStore(pin.subscribe, () => pin.height, () => pin.height);
  const [expanded, setExpanded] = useState(false);
  const open = expanded && count > 0;
  const shown = count > 0 && (stuck || open);
  const hover = useHover();

  useEffect(() => {
    if (count === 0) setExpanded(false);
  }, [count]);
  useEffect(() => {
    if (!open || !webDocument) return;
    // An open row menu takes Escape first (its own listener).
    const doc = webDocument as typeof webDocument & { querySelector?: (selector: string) => unknown };
    const onKey = (event: { key?: string }) => {
      if (event.key === "Escape" && !doc.querySelector?.('[role="menu"]')) setExpanded(false);
    };
    webDocument.addEventListener("keydown", onKey, true);
    return () => webDocument?.removeEventListener("keydown", onKey, true);
  }, [open]);

  // Rows in the overlay close it as they open their workspace or chat.
  const closing = useMemo<SidebarContextValue>(() => {
    const close = <A extends unknown[]>(go: (...args: A) => void) => (...args: A) => {
      setExpanded(false);
      go(...args);
    };
    const { navigation } = sidebar;
    return {
      ...sidebar,
      navigation: {
        openWorkspace: close(navigation.openWorkspace),
        openAgent: close(navigation.openAgent),
        openTerminal: close(navigation.openTerminal),
        openProject: close(navigation.openProject),
      },
    };
  }, [sidebar]);

  if (count === 0 && !stuck) return null;
  const barHeight = touch ? inboxBar.touchHeight : inboxBar.height;
  const tiles = items.slice(0, inboxBar.tiles);
  const more = count - tiles.length;
  return (
    <View
      pointerEvents="box-none"
      style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: open ? 0 : undefined, zIndex: 4 }}
    >
      {open ? (
        <Pressable
          accessibilityLabel="Close Needs you"
          onPress={() => setExpanded(false)}
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
        />
      ) : null}
      <View
        aria-hidden={!shown}
        pointerEvents={shown ? "auto" : "none"}
        style={{
          paddingHorizontal: 8,
          paddingVertical: inboxBar.inset,
          backgroundColor: palette.backdrop,
          opacity: shown ? 1 : 0,
          transform: [{ translateY: shown ? 0 : -4 }],
          ...stuckShadow(palette.dark),
          ...(web && !still
            ? ({
                transitionProperty: "opacity, transform",
                transitionDuration: `${duration.quick}ms`,
                transitionTimingFunction: easing.out,
              } as object)
            : null),
        }}
      >
        <Card solid>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${needYou(count)}, ${open ? "hide" : "show"} the list`}
            accessibilityState={{ expanded: open }}
            onPress={() => setExpanded((was) => !was)}
            onHoverIn={hover.onHoverIn}
            onHoverOut={hover.onHoverOut}
            // The bar sits over the list's scroller, so the wheel would stop here; pass it on.
            {...(web ? ({ onWheel: (event: { deltaY: number }) => pin.wheel?.(event.deltaY) } as object) : null)}
            style={{
              height: barHeight - 2,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 7,
              borderRadius: metrics.rowRadius + 1,
              backgroundColor: hover.hovered ? withAlpha(palette.dot.warning, 0.08) : "transparent",
              ...hoverTransition,
            }}
          >
            <View style={{ width: 12, alignItems: "center", justifyContent: "center" }}>
              <IndicatorGlyph indicator="needs_input" />
            </View>
            <FadeIn key={count}>
              <Text
                numberOfLines={1}
                style={{
                  color: theme.colors.foreground,
                  fontSize: metrics.font.head,
                  fontWeight: metrics.paseo ? "400" : "500",
                  fontVariant: ["tabular-nums"],
                }}
              >
                {needYou(count)}
              </Text>
            </FadeIn>
            <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 3, overflow: "hidden" }}>
              {tiles.map((item) => (
                <FadeIn key={item.key}>
                  {item.workspace ? <WorkspaceTile reference={item.workspace} /> : <ChatTile chat={item.chat} />}
                </FadeIn>
              ))}
              {more > 0 ? (
                <Text style={{ color: palette.extraMuted, fontSize: metrics.font.meta, fontVariant: ["tabular-nums"] }}>
                  +{more}
                </Text>
              ) : null}
            </View>
            <View
              style={{
                transform: [{ rotate: open ? "180deg" : "0deg" }],
                ...(web && !still
                  ? ({
                      transitionProperty: "transform",
                      transitionDuration: `${duration.quick}ms`,
                      transitionTimingFunction: easing.out,
                    } as object)
                  : null),
              }}
            >
              <Icon name="ChevronDown" size={12} color={palette.chevron} />
            </View>
          </Pressable>
          <Fold open={open}>
            <ScrollView
              style={{ maxHeight: Math.max(120, listHeight * inboxBar.overlayShare - barHeight) }}
              contentContainerStyle={{ paddingBottom: 3 }}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <SidebarContextProvider value={closing}>
                <Rows items={items} scope="inbox-pin:" />
              </SidebarContextProvider>
            </ScrollView>
          </Fold>
        </Card>
      </View>
    </View>
  );
}

const tileSize = (metrics: { paseo: boolean; tile: number }) => (metrics.paseo ? 14 : metrics.tile);
const sameRef = (a: WorkspaceRef | null, b: WorkspaceRef | null) => a?.key === b?.key;

/** A waiting workspace's project tile; the amber mark until its project is known. */
function WorkspaceTile({ reference }: { reference: WorkspaceRef }) {
  const { directory, metrics } = useSidebar();
  const projectId = useWorkspace(reference, (workspace) => workspace.projectId);
  const name = useWorkspace(reference, (workspace) => workspace.projectDisplayName);
  if (!projectId) return <IndicatorGlyph indicator="needs_input" small />;
  return (
    <ProjectTile
      viewKey={directory.viewKey(reference.hostId, projectId)}
      name={name ?? ""}
      size={tileSize(metrics)}
    />
  );
}

function ChatTile({ chat }: { chat: ChatItem }) {
  const workspace = useAgent(chat, (agent) => agent.workspace, sameRef);
  return workspace ? <WorkspaceTile reference={workspace} /> : <IndicatorGlyph indicator="needs_input" small />;
}
