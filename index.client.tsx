import type { PluginClientContext, PluginSidebarViewProps } from "@getpaseo/plugin/client";
import { LabelsSettings } from "./client/settings/labels";
import { SidebarSettings } from "./client/settings/features";
import { LookSettings } from "./client/settings/look";
import { DeviceSettings } from "./client/settings/device";
import { sendSpaceCommand } from "./client/space-commands";
import { WorkspaceSidebar } from "./client/sidebar";
import { removeNavResize } from "./client/nav-resize";
import { registerShortcuts } from "./client/shortcuts";
import { PLUGIN_ICON } from "./shared/icon";
import { DISPLAY_NAME } from "./shared/name";

export default function contribute(client: PluginClientContext) {
  const cleanups: (() => unknown)[] = [];
  cleanups.push(
    client.addSettingsScreen({
      id: "features",
      title: "Sidebar",
      icon: PLUGIN_ICON,
      Component: SidebarSettings,
    }),
    client.addSettingsScreen({
      id: "look",
      title: "Look",
      icon: "Palette",
      Component: LookSettings,
    }),
    client.addSettingsScreen({
      id: "labels",
      title: "Labels",
      icon: "Tag",
      Component: LabelsSettings,
    }),
    client.addSettingsScreen({
      id: "device",
      title: "Device",
      icon: "Monitor",
      Component: DeviceSettings,
    }),
  );
  cleanups.push(registerShortcuts(client, { send: sendSpaceCommand, viewId: "hosts" }));
  const openSettings = (page: "features" | "look" = "look") => client.openSettings(page);
  function Sidebar(props: PluginSidebarViewProps) {
    return <WorkspaceSidebar {...props} openSettings={openSettings} />;
  }
  cleanups.push(
    client.addSidebarView({
      id: "hosts",
      title: DISPLAY_NAME,
      description: "Arrange the sidebar with Spaces, groups, labels and drag order",
      Component: Sidebar,
    }),
  );
  return () => {
    for (const cleanup of cleanups) void cleanup();
    removeNavResize();
  };
}
