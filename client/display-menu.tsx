import { availability } from "./availability";
import { useMemo, useState } from "react";
import { View } from "react-native";
import {
  MACHINE_ORDERS,
  QUICK_FILTERS,
  VIEWS,
  type Feature,
  type MachineOrder,
  type QuickFilter,
  type SidebarPreferences,
  type Sort,
  type ViewMode,
} from "../shared/preferences";
import { useSidebar } from "./context";
import { MenuBack, MenuCard, MenuDot, MenuItem, MenuNote, MenuSeparator } from "./controls";
import { currentSpace } from "./groups";
import { NO_PROJECT_NAME } from "../shared/no-project";
import { ProjectTile } from "./indicators";
import { filterCount, toggled, type Workspace } from "./model";
import { markWorkspaceRead, readState } from "./host-runtime";
import { useToast } from "@getpaseo/plugin/client/ui";
import type { SidebarData } from "./queries";
import { SpaceMenu } from "./space-switcher";
import { errorText } from "./error-text";
import { useOnline } from "./runtime";
import { isProject } from "./no-project";
import { useProjectName, useWorkspaces } from "./source";
import { radius } from "./ui/tokens";

/**
 * The sidebar menu under the sliders button: seven rows, each opening a short page. Feature
 * rows show only while their feature is on (client/features.ts).
 */

type Page =
  | "root"
  | "view"
  | "machineOrder"
  | "sort"
  | "filter"
  | "host"
  | "project"
  | "labels"
  | "show"
  | "spaces";

type FilterField = "hostFilter" | "projectFilter" | "labelFilter";

const QUICK: Record<QuickFilter, { label: string; icon: string }> = {
  needs: { label: "Needs you", icon: "CircleHelp" },
  running: { label: "Running", icon: "LoaderCircle" },
  failed: { label: "Failed", icon: "CircleAlert" },
};

export const VIEW: Record<ViewMode, { label: string; icon: string }> = {
  default: { label: "Default", icon: "List" },
  machine: { label: "Machine", icon: "Server" },
  status: { label: "Status", icon: "Activity" },
  flat: { label: "Flat", icon: "Rows3" },
};

/** The layout features the View page can switch, in page order. */
const LAYOUT_FEATURES: { feature: Feature; label: string; icon: string }[] = [
  { feature: "groups", label: "Groups", icon: "Folder" },
  { feature: "tree", label: "Tree", icon: "ListTree" },
  { feature: "singleRows", label: "Single rows", icon: "Layers" },
  { feature: "headings", label: "Machine headings", icon: "Monitor" },
];

const SORT: Record<Sort, string> = { manual: "Manual", created: "Newest", lastPrompt: "Recent" };
const SORT_ORDER: readonly Sort[] = ["manual", "created", "lastPrompt"];
export const MACHINE_ORDER: Record<MachineOrder, string> = {
  manual: "Manual",
  name: "Name",
  recent: "Recent",
};

/** A filter's current value: "All", the one selected name, or a count. */
function filterValue(selected: readonly string[], name?: (id: string) => string): string {
  if (selected.length === 0) return "All";
  return selected.length === 1 && name ? name(selected[0]) : `${selected.length}`;
}

export function DisplayMenu({
  data,
  close,
}: {
  data: Pick<SidebarData, "labels" | "projectOptions" | "multiHost">;
  close: () => void;
}) {
  const { preferences, hosts, theme, colors, openSettings, on, palette, touch } = useSidebar();
  const values = preferences.values;
  const unavailable = availability(values, { multiHost: data.multiHost, touch });
  const [page, setPage] = useState<Page>("root");
  const set = (patch: Partial<SidebarPreferences>) => preferences.update(patch);
  const toggleIn = (field: FilterField, id: string) =>
    preferences.update((current) => ({ [field]: toggled(current[field], id) }));
  const back = (title: string, to: Page = "root") => (
    <MenuBack title={title} onPress={() => setPage(to)} />
  );
  const count = filterCount(values);
  const space = currentSpace(values.spaces, on.activeSpace);

  switch (page) {
    case "view":
      return (
        <MenuCard>
          {back("View")}
          {VIEWS.map((view) => (
            <MenuItem
              key={view}
              {...VIEW[view]}
              checked={values.view === view}
              onPress={() => set({ view })}
            />
          ))}
          <MenuSeparator />
          {LAYOUT_FEATURES.map(({ feature, label, icon }) => (
            <MenuItem
              key={feature}
              icon={icon}
              label={label}
              checked={values.features[feature]}
              unavailable={unavailable[feature]}
              onPress={() => {
                // Read here: a change can run again, and "the other one" would then switch it back.
                const on = !values.features[feature];
                preferences.update((current) => ({ features: { ...current.features, [feature]: on } }));
              }}
            />
          ))}
          <MenuSeparator />
          <MenuItem
            icon="ArrowUpDown"
            label="Machine order"
            value={MACHINE_ORDER[values.machineOrder]}
            submenu
            unavailable={unavailable.machineOrder}
            onPress={() => setPage("machineOrder")}
          />
        </MenuCard>
      );
    case "machineOrder":
      return (
        <MenuCard>
          {back("Machine order", "view")}
          {MACHINE_ORDERS.map((machineOrder) => (
            <MenuItem
              key={machineOrder}
              label={MACHINE_ORDER[machineOrder]}
              checked={values.machineOrder === machineOrder}
              onPress={() => set({ machineOrder })}
            />
          ))}
        </MenuCard>
      );
    case "sort":
      return (
        <MenuCard>
          {back("Sort")}
          {SORT_ORDER.map((sort) => (
            <MenuItem
              key={sort}
              label={SORT[sort]}
              checked={values.sort === sort}
              onPress={() => set({ sort })}
            />
          ))}
        </MenuCard>
      );
    case "show":
      return (
        <MenuCard>
          {back("Show")}
          {/* Time and Diff share the slot at the end of the row: picking one clears the other. */}
          <MenuItem
            icon="Clock"
            label="Time"
            checked={values.trailing === "timestamp"}
            onPress={() =>
              set({ trailing: values.trailing === "timestamp" ? "none" : "timestamp" })
            }
          />
          <MenuItem
            icon="GitBranch"
            label="Branch"
            checked={values.rowItems.branch}
            onPress={() =>
              set({ rowItems: { ...values.rowItems, branch: !values.rowItems.branch } })
            }
          />
          <MenuItem
            icon="Folder"
            label="Project"
            checked={values.rowItems.project}
            onPress={() =>
              set({ rowItems: { ...values.rowItems, project: !values.rowItems.project } })
            }
          />
          <MenuItem
            icon="Server"
            label="Machine"
            checked={values.rowItems.host !== "off"}
            onPress={() =>
              set({ rowItems: { ...values.rowItems, host: values.rowItems.host === "off" ? "name" : "off" } })
            }
          />
          <MenuItem
            icon="CheckCheck"
            label="Checks"
            checked={values.checks !== "none"}
            onPress={() => set({ checks: values.checks === "none" ? "iconAndText" : "none" })}
          />
          <MenuItem
            icon="Diff"
            label="Diff"
            checked={values.trailing === "diff"}
            onPress={() => set({ trailing: values.trailing === "diff" ? "none" : "diff" })}
          />
          <MenuItem
            icon="Tag"
            label="Labels"
            checked={values.rowItems.labels}
            unavailable={unavailable.rowLabels}
            onPress={() =>
              set({ rowItems: { ...values.rowItems, labels: !values.rowItems.labels } })
            }
          />
          <MenuItem
            icon="Image"
            label="Project icon"
            checked={values.pinnedIcon}
            onPress={() => set({ pinnedIcon: !values.pinnedIcon })}
          />
        </MenuCard>
      );
    case "filter":
      return (
        <MenuCard>
          {back("Filter")}
          {hosts.list.length > 1 ? (
            <MenuItem
              icon="Server"
              label="Machine"
              value={filterValue(values.hostFilter, hosts.label)}
              submenu
              onPress={() => setPage("host")}
            />
          ) : null}
          {data.projectOptions.length > 1 ? (
            <MenuItem
              icon="Folder"
              label="Project"
              value={filterValue(values.projectFilter)}
              submenu
              onPress={() => setPage("project")}
            />
          ) : null}
          {(on.labels && data.labels.length > 0) || values.labelFilter.length > 0 ? (
            <MenuItem
              icon="Tag"
              label="Labels"
              value={filterValue(values.labelFilter, (key) =>
                key === ""
                  ? "Unlabeled"
                  : (data.labels.find((label) => label.key === key)?.title ?? key),
              )}
              submenu
              onPress={() => setPage("labels")}
            />
          ) : null}
          {hosts.list.length > 1 ||
          data.projectOptions.length > 1 ||
          (on.labels && data.labels.length > 0) ||
          values.labelFilter.length > 0 ? (
            <MenuSeparator />
          ) : null}
          {QUICK_FILTERS.map((quick) => (
            <MenuItem
              key={quick}
              icon={QUICK[quick].icon}
              label={QUICK[quick].label}
              checked={values.quickFilter.includes(quick)}
              onPress={() =>
                preferences.update((current) => ({
                  quickFilter: toggled(current.quickFilter, quick),
                }))
              }
            />
          ))}
          <MenuSeparator />
          <MenuItem
            icon="EyeOff"
            label="Show background"
            checked={values.showBackground}
            onPress={() => set({ showBackground: !values.showBackground })}
          />
          {count > 0 ? (
            <>
              <MenuSeparator />
              <MenuItem
                icon="X"
                label="Clear filters"
                onPress={() =>
                  set({ hostFilter: [], projectFilter: [], labelFilter: [], quickFilter: [] })
                }
              />
            </>
          ) : null}
        </MenuCard>
      );
    case "host":
      return (
        <MenuCard>
          {back("Machine", "filter")}
          <MenuItem
            label="All machines"
            checked={values.hostFilter.length === 0}
            onPress={() => set({ hostFilter: [] })}
          />
          {hosts.list.map((host) => (
            <MenuItem
              key={host.serverId}
              label={hosts.label(host.serverId)}
              checked={values.hostFilter.includes(host.serverId)}
              leading={<MachineDot hostId={host.serverId} />}
              onPress={() => toggleIn("hostFilter", host.serverId)}
            />
          ))}
        </MenuCard>
      );
    case "project":
      return (
        <MenuCard>
          {back("Project", "filter")}
          <MenuItem
            label="All projects"
            checked={values.projectFilter.length === 0}
            onPress={() => set({ projectFilter: [] })}
          />
          {data.projectOptions.map((option) => (
            <ProjectFilterItem
              key={option.viewKey}
              option={option}
              checked={values.projectFilter.includes(option.viewKey)}
              onPress={() => toggleIn("projectFilter", option.viewKey)}
            />
          ))}
        </MenuCard>
      );
    case "labels":
      return (
        <MenuCard>
          {back("Labels", "filter")}
          {data.labels.map((label) => (
            <MenuItem
              key={label.key}
              label={label.title}
              checked={values.labelFilter.includes(label.key)}
              leading={<MenuDot color={colors.label(label.key)?.fill ?? palette.extraMuted} />}
              onPress={() => toggleIn("labelFilter", label.key)}
            />
          ))}
          <MenuItem
            label="Unlabeled"
            checked={values.labelFilter.includes("")}
            leading={<HollowDot />}
            onPress={() => toggleIn("labelFilter", "")}
          />
        </MenuCard>
      );
    case "spaces":
      return <SpaceMenu data={data} close={close} back={() => setPage("root")} />;
    default:
      break;
  }

  return (
    <MenuCard>
      <MenuItem
        icon="List"
        label="View"
        value={VIEW[values.view].label}
        submenu
        onPress={() => setPage("view")}
      />
      {values.view !== "status" ? (
        <MenuItem
          icon="ArrowUpDown"
          label="Sort"
          value={SORT[values.sort]}
          submenu
          onPress={() => setPage("sort")}
        />
      ) : null}
      <MenuItem
        icon="Filter"
        label="Filter"
        badge={count > 0 ? count : undefined}
        submenu
        onPress={() => setPage("filter")}
      />
      <MenuItem icon="Eye" label="Show" submenu onPress={() => setPage("show")} />
      <MarkAllRead close={close} />
      {on.spaces ? (
        <MenuItem
          icon="LayoutGrid"
          label="Spaces"
          value={space?.name ?? "All"}
          submenu
          onPress={() => setPage("spaces")}
        />
      ) : null}
      {openSettings ? (
        <>
          <MenuSeparator />
          <MenuItem
            icon="PanelLeft"
            label="Sidebar settings..."
            onPress={() => {
              close();
              openSettings("features");
            }}
          />
          <MenuItem
            icon="SlidersHorizontal"
            label="Look..."
            onPress={() => {
              close();
              openSettings("look");
            }}
          />
        </>
      ) : null}
      {preferences.error ? <MenuNote text={preferences.error} error /> : null}
    </MenuCard>
  );
}

export function ProjectFilterItem({
  option,
  checked,
  value,
  onPress,
}: {
  option: SidebarData["projectOptions"][number];
  checked: boolean;
  /** A muted note at the end, such as the space it is in. */
  value?: string;
  onPress: () => void;
}) {
  const { reference } = option;
  const known = useProjectName(isProject(reference) ? reference : null);
  const name = known ?? (isProject(reference) ? option.viewKey : NO_PROJECT_NAME);
  return (
    <MenuItem
      label={name}
      checked={checked}
      value={value}
      leading={<ProjectTile viewKey={option.viewKey} name={name} size={14} />}
      onPress={onPress}
    />
  );
}

/** The "Unlabeled" marker: a hollow circle. */
function HollowDot() {
  const { theme } = useSidebar();
  return (
    <View style={{ width: 14, alignItems: "center" }}>
      <View
        style={{
          width: 11,
          height: 11,
          borderRadius: radius.chip,
          borderWidth: 1.5,
          borderColor: theme.colors.foregroundMuted,
        }}
      />
    </View>
  );
}

function MachineDot({ hostId }: { hostId: string }) {
  const { theme } = useSidebar();
  return <MenuDot color={useOnline(hostId) ? theme.colors.statusSuccess : theme.colors.foregroundMuted} />;
}

/**
 * Mark all as read: clears every unread workspace on every host (archived ones are not listed),
 * through the app's own client (client/host-runtime.ts). Hidden where nothing is unread or the
 * app offers no route.
 */
function MarkAllRead({ close }: { close: () => void }) {
  const toast = useToast();
  const unread = useWorkspaces(
    useMemo(() => ({ where: (workspace: Workspace) => readState(workspace.status) === "unread" }), []),
  );
  const byHost = new Map<string, string[]>();
  for (const workspace of unread) byHost.set(workspace.hostId, [...(byHost.get(workspace.hostId) ?? []), workspace.id]);
  const actions = [...byHost].flatMap(([hostId, ids]) => markWorkspaceRead(hostId, ids) ?? []);
  if (actions.length === 0) return null;
  return (
    <MenuItem
      icon="CheckCheck"
      label="Mark all as read"
      onPress={() => {
        close();
        Promise.all(actions.map((action) => action())).catch((failure: unknown) =>
          toast.error(errorText(failure)),
        );
      }}
    />
  );
}
