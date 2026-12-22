import { useEffect } from "react";
import { useAskName } from "./dialogs";
import { useSidebar } from "./context";
import { useGroupActions } from "./group-actions";
import { useMenu } from "./ui-state";

/**
 * Command Center entries run outside the sidebar, so they send a request here and the mounted
 * sidebar acts on it. With no sidebar on screen nothing happens.
 */
import type { SpaceCommand } from "./shortcuts";

type Listener = (command: SpaceCommand) => void;
const listeners = new Set<Listener>();
let pendingPage: "manage" | null = null;

export function sendSpaceCommand(command: SpaceCommand) {
  // With no sidebar listening the request must not wait for the next time the menu opens.
  pendingPage = command === "manage" && listeners.size > 0 ? "manage" : null;
  for (const listener of listeners) listener(command);
}

/** The page the Space menu opens on, once: "manage" after the Manage spaces command. */
export function takeSpacePage(): "root" | "manage" {
  const page = pendingPage ?? "root";
  pendingPage = null;
  return page;
}

/**
 * Rendered once inside the sidebar: opens the Space menu or asks for a new Space's name. Either
 * turns the Spaces feature on, since the menu lives in the Workspaces heading it adds.
 */
export function SpaceCommands() {
  const { preferences } = useSidebar();
  const actions = useGroupActions(preferences);
  const ask = useAskName();
  const menu = useMenu("space");
  const { show } = menu;
  const { createSpace } = actions;
  useEffect(() => {
    const listener: Listener = (command) => {
      if (!preferences.values.features.spaces)
        preferences.update((current) => ({ features: { ...current.features, spaces: true } }));
      if (command === "new") ask({ title: "New space", action: "Create", onSubmit: createSpace });
      else show();
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [ask, createSpace, show, preferences]);
  return null;
}
