import { createContext, useCallback, useContext, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import type { PluginSidebarViewProps } from "@getpaseo/plugin/client";
import type { Effective } from "./features";
import type { ChatItem } from "./groups";
import type { CompareHosts } from "./layout";
import { compareNames, type RaisedState } from "./model";
import type { Colors } from "./colors";
import type { Metrics } from "./ui/metrics";
import type { HostIcon, SidebarPreferences } from "../shared/preferences";
import type { IdentityColor, SidebarPalette } from "./palette";
import type { Preferences } from "./preferences";
import type { Machine, ProjectDirectory } from "./runtime";

interface HostDirectory {
  /** Without their status: a part that shows it reads `useOnline`, so the rows can stay as they are. */
  list: readonly Machine[];
  label(hostId: string): string;
  isLocal(hostId: string): boolean;
  color(hostId: string): IdentityColor;
  /** Lucide icon name: the chosen icon, else a monitor for this device and a server elsewhere. */
  icon(hostId: string): string;
  compare: CompareHosts;
}

const HOST_ICON: Record<Exclude<HostIcon, "auto">, string> = {
  laptop: "Laptop",
  desktop: "Monitor",
  server: "Server",
  gpu: "Cpu",
  cloud: "Cloud",
};

/** Lucide name for a host icon choice: auto is a monitor for this device, a server elsewhere. */
export function hostIconName(icon: HostIcon, local: boolean): string {
  if (icon !== "auto") return HOST_ICON[icon];
  return local ? "Monitor" : "Server";
}

export function makeHostDirectory(
  list: readonly Machine[],
  localHostId: string | null,
  overrides: SidebarPreferences["hostOverrides"],
  colors: Colors,
): HostDirectory {
  const label = (hostId: string) => list.find((host) => host.serverId === hostId)?.label ?? hostId;
  const rank = (hostId: string) => (hostId === localHostId ? 0 : 1);
  return {
    list,
    label,
    isLocal: (hostId) => hostId === localHostId,
    color: (hostId) => colors.host(hostId),
    icon: (hostId) => hostIconName(overrides[hostId]?.icon ?? "auto", hostId === localHostId),
    compare: (a, b) => rank(a) - rank(b) || compareNames(label(a), label(b)) || a.localeCompare(b),
  };
}

/**
 * What changes often: the open workspace and chat, and each workspace's chats. Components read
 * their part with `useLive`, so a status change re-renders the rows it touches, not the list.
 */
export interface LiveState {
  activeWorkspace: string | null;
  activeAgent: string | null;
  activeHost: string | null;
  /** Open chats of each workspace by its ref key, for the Tree feature. */
  chats: ReadonlyMap<string, readonly ChatItem[]>;
  /** Tree: the parent workspace key of each workspace an agent made, by ref key. */
  parentOf: ReadonlyMap<string, string>;
  /** Chats that exist, by host and id, so a write can drop group and space refs to chats that are gone. */
  liveChats: ReadonlySet<string>;
  /** The chats waiting for a permission answer, by `chatKey`. */
  waiting: ReadonlySet<string>;
  /** The strongest raised state of each workspace's chats, by `raisedKey`. */
  raised: ReadonlyMap<string, RaisedState>;
  /** Counts the raised states that went stale; a row that reads one follows it. */
  raisedExpired: number;
}

export class LiveStore {
  private listeners = new Set<() => void>();
  constructor(private state: LiveState) {}
  get = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  set(next: LiveState) {
    if (next === this.state) return;
    this.state = next;
    for (const listener of this.listeners) listener();
  }
}

/** A part of the live state; the component re-renders only when that part changes. */
export function useLive<T>(select: (state: LiveState) => T): T {
  const { live } = useSidebar();
  return useSyncExternalStore(live.subscribe, () => select(live.get()), () => select(live.get()));
}


/** The lists past what a space, a filter or a fold hides; read when an order is saved. */
export interface WholeLists {
  /** A list's keys in its current order. */
  all(listKey: string): readonly string[];
  /** Whether the machine of a workspace's key answered and has that workspace no more. */
  gone(key: string): boolean;
}

export interface SidebarContextValue {
  /** Paseo's navigation, stable for the sidebar's life. */
  navigation: PluginSidebarViewProps["navigation"];
  live: LiveStore;
  /** Stable for the sidebar's life, as `navigation`. */
  lists: WholeLists;
  theme: PluginSidebarViewProps["theme"];
  palette: SidebarPalette;
  /** Touch sizing: compact layouts and native platforms. */
  touch: boolean;
  /** Pointer devices get hover affordances; always `!touch`. */
  pointer: boolean;
  preferences: Preferences;
  directory: ProjectDirectory;
  hosts: HostDirectory;
  colors: Colors;
  /** Row and spacing sizes for the chosen Size and One-line rows on this layout. */
  metrics: Metrics;
  on: Effective;
  /** Opens the plugin's settings page; absent on apps without it. */
  openSettings?: (page?: "features" | "look") => void;
  /** A preview: rows do not open, and no menus or action buttons show. Folding still works. */
  readOnly: boolean;
}

const SidebarContext = createContext<SidebarContextValue | null>(null);

export const SidebarContextProvider = SidebarContext.Provider;

/** Draws `children` on another surface, such as a group's card: what covers or cuts out takes its colour. */
export function OnSurface({ color, children }: { color: string; children: ReactNode }) {
  const sidebar = useSidebar();
  const value = useMemo(
    () => ({ ...sidebar, palette: { ...sidebar.palette, backdrop: color } }),
    [sidebar, color],
  );
  return <SidebarContext.Provider value={value}>{children}</SidebarContext.Provider>;
}

/** The context when there is one, for hooks that also run outside the sidebar. */
export function useOptionalSidebar(): SidebarContextValue | null {
  return useContext(SidebarContext);
}

export function useSidebar(): SidebarContextValue {
  const value = useContext(SidebarContext);
  if (!value) throw new Error("Sidebar context is missing");
  return value;
}

/**
 * Hover state. Spread `onHoverIn`/`onHoverOut` on a leaf `Pressable`. For anything that contains
 * other pressables, put `onPointerEnter`/`onPointerLeave` on a wrapping `View` instead:
 * react-native-web's `Pressable` ends its own hover when the pointer enters a nested
 * `Pressable`, which would hide the very buttons the pointer is moving to.
 */
export function useHover() {
  const [hovered, setHovered] = useState(false);
  const onHoverIn = useCallback(() => setHovered(true), []);
  const onHoverOut = useCallback(() => setHovered(false), []);
  return useMemo(
    () => ({
      hovered,
      onHoverIn,
      onHoverOut,
      onPointerEnter: onHoverIn,
      onPointerLeave: onHoverOut,
    }),
    [hovered, onHoverIn, onHoverOut],
  );
}

/** The fill of a pressable sidebar row: pressed wins over hovered. */
export function fill(palette: SidebarPalette, pressed: boolean, hovered: boolean): string {
  if (pressed) return palette.pressed;
  return hovered ? palette.hover : "transparent";
}

export const disclosureLabel = (collapsed: boolean, name: string) =>
  `${collapsed ? "Expand" : "Collapse"} ${name}`;
