// The plugin's commands as Paseo actions (SDK 0.20 `addAction` + `addKeybinding`), each with a
// Command Center row; Settings → Shortcuts lists the ones with a key, where you can change it.
// An app without actions gets the plain Command Center rows instead. Keys avoid Paseo's own
// defaults.
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { DISPLAY_NAME } from "../shared/name";

type PluginCleanup = () => unknown;

export type SpaceCommand = "switch" | "new" | "manage";

type Client = Pick<PluginClientContext, "addCommandCenterItem"> &
  Partial<Pick<PluginClientContext, "addAction" | "addKeybinding" | "sidebarView">>;

const KEYWORDS = ["space", "sidebar"];

/** The Spaces commands, and the default key of the one pressed often. */
export const SPACE_ACTIONS = [
  { id: "space-switch", title: "Switch to space", command: "switch", combo: "Mod+Alt+S" },
  { id: "space-new", title: "New space", command: "new" },
  { id: "space-manage", title: "Manage spaces", command: "manage" },
] as const satisfies readonly { id: string; title: string; command: SpaceCommand; combo?: string }[];

export const SWITCH_SIDEBAR = {
  id: "sidebar-switch",
  title: `Switch between ${DISPLAY_NAME} and Paseo's sidebar`,
  combo: "Mod+Alt+Shift+S",
} as const;

/** Registers the commands; returns their cleanup. `viewId` is this plugin's sidebar view. */
export function registerShortcuts(client: Client, deps: { send(command: SpaceCommand): void; viewId: string }): PluginCleanup {
  const cleanups: PluginCleanup[] = [];
  const actions = typeof client.addAction === "function" && typeof client.addKeybinding === "function";
  try {
    // Not a loop: in the phone apps every command would do what the last one does.
    SPACE_ACTIONS.forEach((entry) => {
      const run = () => deps.send(entry.command);
      if (!actions) {
        cleanups.push(client.addCommandCenterItem({ id: entry.id, title: entry.title, icon: "Layers", keywords: KEYWORDS, context: "global", onSelect: run }));
        return;
      }
      cleanups.push(client.addAction!({ id: entry.id, title: entry.title, icon: "Layers", context: "global", run }));
      cleanups.push(client.addCommandCenterItem({ id: entry.id, action: entry.id, keywords: KEYWORDS }));
      if ("combo" in entry) cleanups.push(client.addKeybinding!({ action: entry.id, combo: entry.combo }));
    });
    // Paseo 0.21 lets a plugin pick the sidebar; an older app has no `sidebarView`, so no row.
    const view = client.sidebarView;
    if (actions && view && typeof view.toggle === "function") {
      cleanups.push(client.addAction!({ id: SWITCH_SIDEBAR.id, title: SWITCH_SIDEBAR.title, icon: "PanelLeft", context: "global", run: () => view.toggle(deps.viewId) }));
      cleanups.push(client.addCommandCenterItem({ id: SWITCH_SIDEBAR.id, action: SWITCH_SIDEBAR.id, keywords: [...KEYWORDS, "betterSidebar", "paseo", "default", "switch"] }));
      cleanups.push(client.addKeybinding!({ action: SWITCH_SIDEBAR.id, combo: SWITCH_SIDEBAR.combo }));
    }
  } catch (error) {
    clean(cleanups);
    throw error;
  }
  return () => clean(cleanups);
}

function clean(cleanups: PluginCleanup[]) {
  for (const cleanup of cleanups.reverse()) {
    try {
      void cleanup();
    } catch {
      // the rest still go
    }
  }
}
