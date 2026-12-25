import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Platform, View, useWindowDimensions, type ScrollView as NativeScrollView } from "react-native";
import { useSettings, type PluginSidebarViewProps } from "@getpaseo/plugin/client";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import { makeColors } from "./colors";
import { metricsFor } from "./ui/metrics";
import { useInterfaceSize } from "./ui/use-interface-size";
import { SidebarSkeleton } from "./ui/Skeleton";
import { phoneBarGap, phoneFloatingControls, phoneFloatingScrim } from "./ui/tokens";
import {
  LiveStore,
  makeHostDirectory,
  SidebarContextProvider,
  type LiveState,
  type SidebarContextValue,
  type WholeLists,
} from "./context";
import { DisplayMenu } from "./display-menu";
import { HoverLayer } from "./floating";
import { useInputModality } from "./ui/Menu";
import { SelectBar } from "./select-bar";
import { NavResizeGrip } from "./nav-resize";
import { DialogProvider } from "./dialogs";
import { OverlayHost } from "./ui/overlay";
import { DragProvider } from "./drag";
import { StatusChips, StickyBase } from "./extras";
import { InboxPinned, InboxStrip, inboxBarHeight } from "./inbox";
import { InboxPin } from "./inbox-model";
import { effective } from "./features";
import { useGroupActions } from "./group-actions";
import {
  allowedRowKeys,
  buildTree,
  chatKey,
  type ChatItem,
  currentSpace,
  hiddenBySpace,
  pinnedInSpace,
  rowsWithChats,
  spaceToShow,
  statusWithChats,
  treeDisclosures,
  treeIsEmpty,
  wholeList,
} from "./groups";
import {
  buildPinned,
  buildRowList,
  buildStatusGroups,
  statusDisclosures,
  toggleAll,
  type ListState,
} from "./layout";
import { useLocalHostId } from "./local-host";
import { listKeys, machineComparer, orderItems, PINNED_SORT, type OrderState } from "./order";
import { filterCount, quickMatches, WORKSPACE_LIMIT, type WorkspaceIndicator } from "./model";
import { makePalette } from "./palette";
import { autoPinTimes, lastWorkspaceSettings } from "../shared/preferences";
import { LayoutRefresh, SaveRetry, usePreferences, type Preferences } from "./preferences";
import { chatsInSpace, chatsUnder, inboxInSpace, placesOf } from "./places";
import { useProjectOrder, useSidebarData, type SidebarData } from "./queries";
import { AutoPinWatch } from "./auto-pin-watch";
import { RuntimeProvider, useMachines, useProjectDirectory } from "./runtime";
import {
  EmptyCard,
  PinnedSection,
  RowListView,
  StatusGroupView,
  WorkspacesHeading,
} from "./sections";
import { SpacesBar, SpacesBarMenu } from "./space-bar";
import { SpaceCommands } from "./space-commands";
import { HiddenBySpace, SpaceMenu } from "./space-switcher";
import { TreeView } from "./tree-views";
import { UiStateProvider, useExpanded, useMenu, useSelection } from "./ui-state";

/** Rows, headings and menus are not text: a press or right-click never selects them (web). */
const NO_SELECT = Platform.OS === "web" ? ({ userSelect: "none" } as object) : null;

/**
 * On web a row held at the bottom edge must not make the list longer, or it scrolls on for ever.
 * Not "hidden": the sticky headings would stick to the content instead of the list.
 */
const CLIPPED = Platform.OS === "web" ? ({ overflow: "clip", minHeight: "100%" } as object) : null;

/**
 * The registered sidebar view: queries → list model → renderers. Nothing renders until the
 * stored preferences are read, so nothing can save over them.
 */
export function WorkspaceSidebar(
  props: PluginSidebarViewProps & {
    openSettings?: (page?: "features" | "look") => void;
    readOnly?: boolean;
    /**
     * The settings page's own preferences, so the preview shows each change the moment it is
     * made instead of after the save comes back.
     */
    preferences?: Preferences;
  },
) {
  return props.preferences ? (
    <SidebarWith {...props} stored={props.preferences} />
  ) : (
    <OwnPreferences {...props} />
  );
}

function OwnPreferences(props: Parameters<typeof WorkspaceSidebar>[0]) {
  return <SidebarWith {...props} stored={usePreferences()} />;
}

function SidebarWith({
  openSettings,
  readOnly = false,
  stored: preferences,
  preferences: _shared,
  ...view
}: Parameters<typeof WorkspaceSidebar>[0] & { stored: Preferences }) {
  if (preferences.loading) return <SidebarSkeleton theme={view.theme} />;
  const autoPin = autoPinTimes(preferences.values);
  return (
    <RuntimeProvider watchAgents={!readOnly}>
      <UiStateProvider>
        {readOnly ? null : <LayoutRefresh />}
        {readOnly ? null : <SaveRetry preferences={preferences} />}
        {readOnly || !(autoPin.project || autoPin.noProject) ? null : <AutoPinWatch since={autoPin} />}
        <SidebarContent
          view={view}
          preferences={preferences}
          openSettings={openSettings}
          readOnly={readOnly}
        />
      </UiStateProvider>
    </RuntimeProvider>
  );
}

function SidebarContent({
  view,
  preferences,
  openSettings,
  readOnly,
}: {
  view: PluginSidebarViewProps;
  preferences: Preferences;
  openSettings?: (page?: "features" | "look") => void;
  readOnly: boolean;
}) {
  const values = preferences.values;
  useInputModality();
  const directory = useProjectDirectory();
  const localHostId = useLocalHostId();
  const hostList = useMachines();
  const data = useSidebarData(values, directory);
  const expanded = useExpanded();
  const displayOpen = useMenu("display").open;
  const spaceMenu = useMenu("space");
  const floating = displayOpen ? "display" : spaceMenu.open ? "space" : null;
  const closeMenu = spaceMenu.close;
  const root = useRef<View>(null);
  const hideHoverCard = useRef<(() => void) | null>(null);
  const [holding, setHolding] = useState(false);

  const palette = useMemo(() => makePalette(view.theme), [view.theme]);
  const { appearance, hostOverrides, projectColors, labelColors } = values;
  const projectOrder = useProjectOrder(directory);
  const colors = useMemo(
    () =>
      makeColors(
        { appearance, hostOverrides, projectColors, labelColors },
        palette.dark,
        projectOrder.map(([viewKey]) => viewKey),
      ),
    [appearance, hostOverrides, projectColors, labelColors, palette.dark, projectOrder],
  );
  const hosts = useMemo(
    () => makeHostDirectory(hostList, localHostId, hostOverrides, colors),
    [hostList, localHostId, hostOverrides, colors],
  );
  const pointer = view.layout.platform === "web" && !view.layout.compact;
  // Paseo 0.21's phone sidebar floats its controls over the list; an app that passes
  // `theme.fontSize` (new in 0.21) has them.
  const floatingControls = view.layout.compact && "fontSize" in view.theme;
  const spacesBar = values.features.spaces && values.spaces.length > 0 && values.spacesBar !== "off";
  const { selecting } = useSelection();
  // Bars at the list's foot (Spaces; Select on touch) sit just above the floating controls, and
  // the list then ends at the bars instead of running under the controls.
  const footBars = spacesBar || (selecting && !pointer);
  const shell = view.layout.platform === "web" ? "web" : "native";
  // Where the controls really sit: the part of this view that reaches into their band at the
  // window's bottom. Paseo 0.22's view already ends above them; 0.21's ran under them.
  const windowHeight = useWindowDimensions().height;
  const [viewBottom, setViewBottom] = useState<number | null>(null);
  const underControls =
    viewBottom === null
      ? phoneFloatingControls[shell]
      : Math.max(0, viewBottom - (windowHeight - phoneFloatingControls[shell]));
  const footClearance = floatingControls ? underControls + phoneBarGap : 0;
  const listEnd = floatingControls && !footBars && underControls > 0 ? underControls + phoneFloatingScrim : 16;
  const uiSize = useInterfaceSize(view.theme.fontSize?.base);
  const metrics = useMemo(
    () => metricsFor(!pointer, appearance.rowStyle === "compact", appearance.size, uiSize),
    [pointer, appearance.rowStyle, appearance.size, uiSize],
  );
  const on = useMemo(() => effective(values, data.multiHost), [values, data.multiHost]);
  // Rows read what changes often from the live store, so the context below stays put.
  const viewRef = useRef(view);
  viewRef.current = view;
  const [navigation] = useState<PluginSidebarViewProps["navigation"]>(() => ({
    openWorkspace: (ref) => viewRef.current.navigation.openWorkspace(ref),
    openAgent: (ref) => viewRef.current.navigation.openAgent(ref),
    openTerminal: (ref) => viewRef.current.navigation.openTerminal(ref),
    openProject: (ref) => viewRef.current.navigation.openProject(ref),
  }));
  // Set further down, once the lists are known.
  const listsRef = useRef<WholeLists>({ all: () => [], gone: () => false });
  const [lists] = useState<WholeLists>(() => ({
    all: (listKey) => listsRef.current.all(listKey),
    gone: (key) => listsRef.current.gone(key),
  }));
  const space = currentSpace(values.spaces, on.activeSpace);
  const places = useMemo(() => placesOf(values.spaces, values.groups), [values.spaces, values.groups]);
  // Tree: a chat moved to another space, or listed by itself in this one, leaves its workspace's list.
  const chatsByWorkspace = useMemo(
    () =>
      space
        ? new Map(
            [...data.chatsByWorkspace].map(([key, chats]) => [
              key,
              chatsUnder(space, places, chats, chats[0] && data.homes.get(chats[0].key)),
            ]),
          )
        : data.chatsByWorkspace,
    [space, places, data.chatsByWorkspace, data.homes],
  );
  const liveState = useLiveState(view, { ...data, chatsByWorkspace });
  const [live] = useState(() => new LiveStore(liveState));
  useLayoutEffect(() => live.set(liveState), [live, liveState]);
  const context = useMemo<SidebarContextValue>(
    () => ({
      navigation,
      live,
      lists,
      theme: view.theme,
      palette,
      touch: !pointer,
      pointer,
      preferences,
      directory,
      hosts,
      colors,
      metrics,
      on,
      openSettings,
      readOnly,
    }),
    [
      navigation,
      live,
      lists,
      on,
      view.theme,
      palette,
      pointer,
      preferences,
      directory,
      hosts,
      colors,
      metrics,
      openSettings,
      readOnly,
    ],
  );

  const activeKey = view.active.workspace?.key ?? null;
  const compareHosts = useMemo(
    () => machineComparer(values.machineOrder, hosts, data.hostRecency),
    [values.machineOrder, hosts, data.hostRecency],
  );
  const state = useMemo<ListState>(
    () => ({
      // Default is Paseo's own structure: no machine headings, a machine tag on rows instead.
      groupHosts: values.view !== "default" && on.headings,
      compareHosts,
      collapsed: new Set(values.collapsed),
      expanded,
      activeKey,
      spacing: { project: metrics.projectSpacing, headerMargin: metrics.headerMargin },
    }),
    [values.view, on.headings, values.collapsed, compareHosts, expanded, activeKey, metrics],
  );
  const treeMode = values.view === "machine" || values.view === "default";
  const allowed = useMemo(() => allowedRowKeys(space, places, data.facts), [space, places, data.facts]);
  // The Inbox strip and the status chips also see pinned rows and past the quick filters.
  const allowedKnown = useMemo(
    () => allowedRowKeys(space, places, { rows: data.known }),
    [space, places, data.known],
  );
  const singleChats = useMemo(
    () => chatsInSpace(space, places, data.chats, data.homes),
    [space, places, data.chats, data.homes],
  );
  const quickFilter = values.quickFilter;
  const spaceChats = useMemo(
    () =>
      quickFilter.length === 0
        ? singleChats
        : singleChats.filter((chat) => quickFilter.some((quick) => quickMatches(quick, chat.indicator))),
    [singleChats, quickFilter],
  );
  const inbox = useMemo(
    () =>
      space && on.inbox
        ? inboxInSpace(space, places, allowedKnown, data.inbox.workspaces, data.chats, data.homes)
        : data.inbox,
    [space, places, on.inbox, allowedKnown, data.inbox, data.chats, data.homes],
  );
  const statusCounts = useMemo(
    () =>
      new Map(
        statusWithChats(data.counted, allowedKnown, on.statusChips ? singleChats : []).map((group) => [
          group.key as WorkspaceIndicator,
          group.items.length,
        ]),
      ),
    [data.counted, allowedKnown, singleChats, on.statusChips],
  );
  const ordering = useMemo<OrderState>(
    () => ({
      order: values.order,
      sorts: values.sorts,
      globalSort: values.sort,
      ranks: data.ranks,
    }),
    [values.order, values.sorts, values.sort, data.ranks],
  );
  // Pinned follows the active space, and has its own grouping and sort; it defaults to recent.
  const pinnedShown = useMemo(
    () =>
      pinnedInSpace(
        space,
        places,
        data.pinned,
        (ref) => data.pinnedViewKeys.get(ref.key) ?? "",
      ),
    [space, places, data.pinned, data.pinnedViewKeys],
  );
  const pinned = useMemo(
    () =>
      buildPinned(
        orderItems(pinnedShown, listKeys.pinned, ordering, {
          keyOf: (ref) => ref.key,
          rowKeysOf: (ref) => [ref.key],
          fallback: PINNED_SORT,
        }),
        { ...state, groupHosts: values.pinnedGrouping === "machine" && on.headings },
      ),
    [pinnedShown, on.headings, ordering, state, values.pinnedGrouping],
  );
  const treeInput = useMemo(
    () => ({
      projects: data.projects,
      facts: data.facts,
      groups: values.groups,
      spaces: values.spaces,
      activeSpace: on.activeSpace,
      view: values.view === "machine" ? ("machine" as const) : ("default" as const),
      nesting: values.nesting,
      showGroups: on.groups,
      singleRows: on.singleRows,
      machineOrder: values.machineOrder,
      groupedItems: values.groupedItems,
      multiHost: data.multiHost,
      ordering,
      chats: data.chats,
      spaceChats,
      subProjects: values.subProjects,
    }),
    [data.projects, data.facts, data.multiHost, data.chats, spaceChats, values, on, ordering],
  );
  const tree = useMemo(() => buildTree(treeInput, state), [treeInput, state]);
  listsRef.current = {
    all: (listKey) => {
      const { rows, ranks, projects, pinned: everyPinned } = data.whole();
      const whole = {
        ...treeInput,
        projects,
        facts: { ...data.facts, rows },
        ordering: { ...ordering, ranks },
      };
      return wholeList(listKey, whole, everyPinned, state);
    },
    gone: directory.workspaceGone,
  };
  const statuses = useMemo(
    () =>
      buildStatusGroups(statusWithChats(data.statusGroups, allowed, spaceChats), state),
    [data.statusGroups, allowed, spaceChats, state],
  );
  const flat = useMemo(
    () =>
      buildRowList(
        "flat",
        rowsWithChats(data.flat, allowed, spaceChats, data.homes),
        { ...state, groupHosts: false },
        // Flat is meant to be one long list, so it folds far later than a project does.
        { limit: WORKSPACE_LIMIT * 5 },
      ),
    [data.flat, data.homes, allowed, spaceChats, state],
  );

  const hidden = useMemo(
    () =>
      hiddenBySpace(data.facts, allowed, { all: data.pinned.length, shown: pinnedShown.length }),
    [data.facts, allowed, data.pinned, pinnedShown],
  );
  const filters = filterCount(values);
  const filtered = filters > 0;
  const listEmpty = treeMode
    ? treeIsEmpty(tree)
    : values.view === "status"
      ? statuses.length === 0
      : flat.rows.length === 0;
  const disclosures = treeMode
    ? treeDisclosures(tree)
    : values.view === "status"
      ? statusDisclosures(statuses)
      : [];
  const anyOpen = disclosures.some((key) => !state.collapsed.has(key));
  const foldAll = () =>
    preferences.update((current) => ({ collapsed: toggleAll(current.collapsed, disclosures) }));
  const clearFilters = () =>
    preferences.update({ hostFilter: [], projectFilter: [], labelFilter: [], quickFilter: [] });
  const groupActions = useGroupActions(preferences);

  // A status chip shortens the list, which pulls the scroll offset up; clearing the chips
  // puts the list back where it was before the first chip was pressed.
  const scroller = useRef<NativeScrollView>(null);
  const scrollY = useRef(0);
  const [inboxPin] = useState(() => new InboxPin());
  inboxPin.wheel = (deltaY) => scroller.current?.scrollTo({ y: Math.max(0, scrollY.current + deltaY), animated: false });
  const inboxShown = on.inbox && inbox.workspaces.length + inbox.chats.length > 0;
  const beforeChips = useRef<number | null>(null);
  const chipsOn = values.quickFilter.length > 0;
  const chipsWereOn = useRef(chipsOn);
  useLayoutEffect(() => {
    if (chipsOn === chipsWereOn.current) return;
    chipsWereOn.current = chipsOn;
    if (!chipsOn && beforeChips.current !== null) {
      const y = beforeChips.current;
      beforeChips.current = null;
      requestAnimationFrame(() => scroller.current?.scrollTo({ y, animated: false }));
    }
  }, [chipsOn]);
  const saveScrollForChips = () => {
    if (!chipsWereOn.current) beforeChips.current = scrollY.current;
  };

  // Opening a workspace that the current Space hides switches to a Space that shows it. Only a
  // change of the open workspace counts, so picking a Space by hand is never undone; the app
  // opening the last workspace again after a reload is no change.
  const last = useSettings(lastWorkspaceSettings);
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (readOnly || !activeKey || handled.current === activeKey || last.status === "loading") return;
    // An unknown workspace may still load: look again when more is known.
    const known = [...data.known.values()].some((rows) =>
      rows.some((r) => r.key === activeKey),
    );
    if (!known) return;
    const restored = handled.current === null && last.status === "ready" && last.values.key === activeKey;
    handled.current = activeKey;
    if (restored) return;
    if (last.status === "ready") void last.save({ key: activeKey }, last.revision);
    const chats = data.chatsByWorkspace.get(activeKey);
    const target = spaceToShow(values.spaces, places, data.known, on.activeSpace, activeKey, chats);
    if (target !== undefined) groupActions.setActiveSpace(target);
  }, [readOnly, activeKey, values.spaces, places, on.activeSpace, data.known, data.chatsByWorkspace, groupActions, last]);

  return (
    <SidebarContextProvider value={context}>
      <DialogProvider>
        <OverlayHost>
          <DragProvider enabled={!readOnly} onActive={setHolding}>
            <View
              ref={root}
              style={[{ flex: 1 }, NO_SELECT]}
              onLayout={() =>
                floatingControls &&
                root.current?.measureInWindow((_x, y, _width, height) => setViewBottom(Math.round(y + height)))
              }
            >
                {pointer && !readOnly ? <NavResizeGrip /> : null}
                <HoverLayer root={root} hideRef={hideHoverCard}>
                  {pointer ? <SelectBar /> : null}
                  <View
                    style={{ flex: 1 }}
                    onLayout={(event) => inboxPin.measure(event.nativeEvent.layout.height)}
                  >
                    <StickyBase.Provider value={inboxShown ? inboxBarHeight(!pointer) : 0}>
                      <ScrollView
                        ref={scroller}
                        // A row held for a native drag keeps the list still under the finger.
                        scrollEnabled={!holding}
                        onScroll={(event) => {
                          scrollY.current = event.nativeEvent.contentOffset.y;
                          inboxPin.scroll(scrollY.current);
                          hideHoverCard.current?.();
                          if (floating) closeMenu();
                        }}
                        // Often enough that the pinned Inbox bar meets the strip as it leaves.
                        scrollEventThrottle={16}
                        style={{ flex: 1 }}
                        contentContainerStyle={{ paddingHorizontal: 8, paddingTop: 2, paddingBottom: listEnd, ...CLIPPED }}
                        showsVerticalScrollIndicator={false}
                        keyboardShouldPersistTaps="handled"
                      >
                        {readOnly ? null : <SpaceCommands />}
                        {on.inbox ? (
                          <InboxStrip workspaces={inbox.workspaces} chats={inbox.chats} pin={inboxPin} />
                        ) : null}
                        <PinnedSection list={pinned} />
                        {!treeMode || !listEmpty || filtered || data.projects.length > 0 ? (
                          <WorkspacesHeading
                            space={on.spaces ? (space?.name ?? "All") : undefined}
                            filters={filters}
                            // Stock's phone heading has no Collapse all; the Paseo preset leaves it out there.
                            fold={
                              disclosures.length > 0 && (pointer || values.layoutPreset !== "paseo")
                                ? { open: anyOpen, onPress: foldAll }
                                : null
                            }
                            chips={
                              on.statusChips ? (
                                <StatusChips counts={statusCounts} onBeforeFilter={saveScrollForChips} />
                              ) : null
                            }
                          />
                        ) : null}
                        {treeMode ? (
                          <TreeView tree={tree} />
                        ) : values.view === "status" ? (
                          statuses.map((section) => (
                            <StatusGroupView key={section.indicator} section={section} />
                          ))
                        ) : (
                          <RowListView list={flat} variant="pinned" />
                        )}
                        {listEmpty && filtered ? (
                          <EmptyCard
                            title="No workspaces match"
                            description="Change or clear the sidebar filters to see workspaces."
                            action={{ label: "Clear filters", onPress: clearFilters }}
                          />
                        ) : null}
                        {listEmpty && !filtered && space && pinnedShown.length === 0 ? (
                          <EmptyCard
                            title="Nothing in this space"
                            description={
                              pointer
                                ? "Right-click a chat, workspace or project and choose Move to space."
                                : "Open a chat, workspace or project's menu and choose Move to space."
                            }
                            action={{ label: "Show all", onPress: () => groupActions.setActiveSpace(null) }}
                          />
                        ) : null}
                        {listEmpty && !filtered && !space && treeMode && data.projects.length === 0 ? (
                          <EmptyCard title="No projects yet" description="Add a project to get started" />
                        ) : null}
                        {listEmpty &&
                        !filtered &&
                        !space &&
                        data.projects.length > 0 &&
                        data.pinned.length === 0 ? (
                          <EmptyCard
                            title="No workspaces yet"
                            description="Start one with New workspace. Projects without workspaces stay hidden."
                          />
                        ) : null}
                        {space && hidden > 0 && on.spaces ? (
                          <HiddenBySpace count={hidden} onPress={() => groupActions.setActiveSpace(null)} />
                        ) : null}
                        <View style={{ height: 1 }} />
                      </ScrollView>
                    </StickyBase.Provider>
                    {on.inbox ? (
                      <InboxPinned workspaces={inbox.workspaces} chats={inbox.chats} pin={inboxPin} />
                    ) : null}
                  </View>
                  <View style={footBars ? { marginBottom: footClearance } : null}>
                    {spacesBar ? <SpacesBar mode={values.spacesBar} /> : null}
                    {/* On touch the Select bar sits at the bottom, under the thumb. */}
                    {pointer ? null : <SelectBar />}
                  </View>
                </HoverLayer>
              {floating === "display" ? (
                <DisplayMenu data={data} close={closeMenu} />
              ) : floating === "space" ? (
                <SpaceMenu data={data} close={closeMenu} />
              ) : null}
              {spacesBar ? <SpacesBarMenu close={closeMenu} /> : null}
            </View>
          </DragProvider>
        </OverlayHost>
      </DialogProvider>
    </SidebarContextProvider>
  );
}

const sameChats = (a: readonly ChatItem[] | undefined, b: readonly ChatItem[]) =>
  !!a &&
  a.length === b.length &&
  a.every((chat, index) => chat.key === b[index].key && chat.indicator === b[index].indicator);

/**
 * The live state, sharing every part that did not change with the last one: a workspace whose
 * chats are the same keeps the same list, so only rows whose own part changed re-render.
 */
function useLiveState(
  view: PluginSidebarViewProps,
  data: Pick<SidebarData, "chats" | "chatsByWorkspace" | "parentOf" | "waiting" | "raised" | "raisedExpired">,
): LiveState {
  const last = useRef<LiveState | null>(null);
  const activeWorkspace = view.active.workspace?.key ?? null;
  const activeAgent = view.active.agent?.key ?? null;
  const activeHost = view.active.workspace?.hostId ?? null;
  const next = useMemo(() => {
    const before = last.current;
    const chats = new Map<string, readonly ChatItem[]>();
    let chatsChanged = before?.chats.size !== data.chatsByWorkspace.size;
    for (const [key, list] of data.chatsByWorkspace) {
      const old = before?.chats.get(key);
      const same = sameChats(old, list);
      chats.set(key, same && old ? old : list);
      if (!same) chatsChanged = true;
    }
    const parentSame =
      !!before &&
      before.parentOf.size === data.parentOf.size &&
      [...data.parentOf].every(([key, parent]) => before.parentOf.get(key) === parent);
    const liveChats = new Set(data.chats.map((chat) => chatKey(chat.hostId, chat.id)));
    const liveSame =
      !!before &&
      before.liveChats.size === liveChats.size &&
      [...liveChats].every((key) => before.liveChats.has(key));
    const state: LiveState = {
      activeWorkspace,
      activeAgent,
      activeHost,
      chats: !chatsChanged && before ? before.chats : chats,
      parentOf: parentSame && before ? before.parentOf : data.parentOf,
      liveChats: liveSame && before ? before.liveChats : liveChats,
      waiting: data.waiting,
      raised: data.raised,
      raisedExpired: data.raisedExpired,
    };
    const unchanged =
      before &&
      state.chats === before.chats &&
      state.parentOf === before.parentOf &&
      state.liveChats === before.liveChats &&
      state.waiting === before.waiting &&
      state.raised === before.raised &&
      state.raisedExpired === before.raisedExpired &&
      activeWorkspace === before.activeWorkspace &&
      activeAgent === before.activeAgent &&
      activeHost === before.activeHost;
    return unchanged ? before : state;
  }, [
    data.chats,
    data.chatsByWorkspace,
    data.parentOf,
    data.waiting,
    data.raised,
    data.raisedExpired,
    activeWorkspace,
    activeAgent,
    activeHost,
  ]);
  last.current = next;
  return next;
}
