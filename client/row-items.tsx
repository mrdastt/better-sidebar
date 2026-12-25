import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { openExternalUrl } from "@getpaseo/plugin/client";
import { Icon, useToast } from "@getpaseo/plugin/client/ui";
import type { SidebarPreferences } from "../shared/preferences";
import { errorText } from "./error-text";
import { useHover, useSidebar, type SidebarContextValue } from "./context";
import { NO_PROJECT } from "../shared/no-project";
import { ChecksGlyph, NoProjectIcon, ProjectTile } from "./indicators";
import { stockHost } from "./stock-hosts";
import { normalizeBranch, type Workspace } from "./model";
import type { PullRequestState, WorkspaceRuntime } from "./runtime";

/**
 * The items of a row's second line, in display order. Each item owns whether it is on and how it
 * draws; MetaRow reads it.
 */
export interface ItemContext {
  workspace: Workspace;
  runtime: WorkspaceRuntime;
  projectName: string;
  viewKey: string;
  /** Under a project header, which already names the project. */
  underProject: boolean;
  /** The machine's name, for rows where no heading says which machine they are on. */
  hostLabel?: string;
  /** Where the row sits; see client/workspace-row. */
  variant?: string;
  /** The row's labels when they sit on the second line (Tags and labels: Below title). */
  labels?: ReactNode;
  /** Left inset of the second line, so it starts under the title as in stock Paseo. */
  inset?: number;
  sidebar: SidebarContextValue;
}

interface RowItemDefinition {
  id: string;
  /** How readily the item gives up width. */
  shrink: number;
  enabled(values: SidebarPreferences): boolean;
  render(context: ItemContext): ReactNode;
}

function MetaText({
  children,
  color,
  bold,
}: {
  children: ReactNode;
  color: string;
  bold?: boolean;
}) {
  const { metrics } = useSidebar();
  return (
    <Text
      numberOfLines={1}
      style={{
        color,
        fontSize: metrics.font.meta,
        lineHeight: metrics.line.meta,
        flexShrink: 1,
        fontWeight: bold ? "600" : "400",
      }}
    >
      {children}
    </Text>
  );
}

/** The project on a row's second line, where no heading names it: its small tile and name. */
export function ProjectTag({ viewKey, name }: { viewKey: string; name: string }) {
  const { theme } = useSidebar();
  return (
    <>
      <ProjectTile viewKey={viewKey} name={name} size={12} />
      <MetaText color={theme.colors.foregroundMuted}>{name}</MetaText>
    </>
  );
}

/**
 * The machine as stock draws its Host item: Paseo's icon and colour for the host (muted when the
 * user gave it none), then the name unless the setting is Icon.
 */
export function HostItem({ hostId, label, withName }: { hostId: string; label: string; withName: boolean }) {
  const { theme, hosts, palette, preferences } = useSidebar();
  const stock = stockHost(hostId, palette.dark);
  const chosen = preferences.values.hostOverrides[hostId]?.color;
  const color =
    chosen && chosen !== "auto" ? hosts.color(hostId).text : (stock.color ?? theme.colors.foregroundMuted);
  // An icon chosen in Paseo, else one chosen here, else stock's default look (a cloud: plugins
  // can't read the machine kind Paseo detects).
  const own = preferences.values.hostOverrides[hostId]?.icon;
  const icon = stock.icon ?? (own && own !== "auto" ? hosts.icon(hostId) : "Cloud");
  return (
    <>
      <Icon name={icon} size={12} color={color} />
      {withName ? <MetaText color={color}>{label}</MetaText> : null}
    </>
  );
}

const ROW_ITEMS: readonly RowItemDefinition[] = [
  {
    id: "branch",
    shrink: 1,
    enabled: (values) => values.rowItems.branch,
    render: ({ workspace, sidebar }) => {
      const branch = normalizeBranch(workspace.branch);
      const muted = sidebar.theme.colors.foregroundMuted;
      return branch ? (
        <>
          <Icon name="GitBranch" size={12} color={muted} />
          <MetaText color={muted}>{branch}</MetaText>
        </>
      ) : null;
    },
  },
  {
    // Stock's Project item (folder and name) where it is on; otherwise the project still shows
    // as its tile and name wherever no heading or tile names it (Status and Flat views).
    id: "project",
    shrink: 1,
    enabled: () => true,
    render: ({ underProject, projectName, viewKey, sidebar }) => {
      if (underProject) return null;
      if (!sidebar.preferences.values.rowItems.project) return <ProjectTag viewKey={viewKey} name={projectName} />;
      const muted = sidebar.theme.colors.foregroundMuted;
      return (
        <>
          {viewKey === NO_PROJECT ? <NoProjectIcon size={12} /> : <Icon name="Folder" size={12} color={muted} />}
          <MetaText color={muted}>{projectName}</MetaText>
        </>
      );
    },
  },
  {
    id: "machine",
    shrink: 0,
    enabled: (values) => values.rowItems.host !== "off",
    render: ({ hostLabel, workspace, sidebar }) =>
      hostLabel && !stockHost(workspace.hostId, sidebar.palette.dark).hidden ? (
        <HostItem
          hostId={workspace.hostId}
          label={hostLabel}
          withName={sidebar.preferences.values.rowItems.host === "name"}
        />
      ) : null,
  },
  {
    id: "labels",
    shrink: 1,
    enabled: () => true,
    render: ({ labels }) => labels ?? null,
  },
  {
    id: "changeRequest",
    shrink: 0,
    enabled: () => true,
    render: ({ runtime }) =>
      runtime.pullRequest ? <PullRequestItem {...runtime.pullRequest} /> : null,
  },
  {
    id: "checks",
    shrink: 0,
    enabled: (values) => values.checks !== "none",
    render: ({ runtime, sidebar }) => {
      const checks = runtime.checks;
      if (!checks) return null;
      const { colors } = sidebar.theme;
      const color =
        checks.state === "passed"
          ? colors.statusSuccess
          : checks.state === "failed"
            ? colors.statusDanger
            : colors.statusWarning;
      return (
        <>
          <ChecksGlyph summary={checks} color={color} />
          {sidebar.preferences.values.checks === "iconAndText" ? (
            <MetaText color={color}>{checks.state}</MetaText>
          ) : null}
        </>
      );
    },
  },
  {
    id: "services",
    shrink: 1,
    enabled: () => true,
    // Desktop only, like the built-in sidebar.
    render: ({ runtime, sidebar }) => {
      const service = runtime.service;
      if (!service || !sidebar.pointer) return null;
      const { colors } = sidebar.theme;
      const color = service.healthy ? colors.statusSuccess : colors.statusDanger;
      return (
        <>
          <Icon name="Globe" size={12} color={color} />
          <MetaText color={color}>{service.name}</MetaText>
        </>
      );
    },
  },
];

/** Whether any shown item reads pull request, checks or service data. */
/** The second line; nothing when no item has something to say. */
export function MetaRow(context: Omit<ItemContext, "sidebar">) {
  const sidebar = useSidebar();
  // As stock: the Host item shows only once more than one machine is connected.
  const multiHost = sidebar.hosts.list.length >= 2;
  const full = { ...context, sidebar };
  const parts = ROW_ITEMS.flatMap((item) => {
    if (!item.enabled(sidebar.preferences.values) || (item.id === "machine" && !multiHost)) return [];
    const node = item.render(full);
    // As stock: the machine's name gives way before the labels do.
    const shrink = item.id === "machine" && context.labels ? 100 : item.shrink;
    return node ? [{ id: item.id, shrink, node }] : [];
  });
  if (parts.length === 0) return null;
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        minWidth: 0,
        paddingLeft: context.inset ?? 0,
      }}
    >
      {parts.map((part, index) => (
        <View
          key={part.id}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            minWidth: 0,
            flexShrink: part.shrink,
          }}
        >
          {index > 0 ? (
            <Text style={{ color: sidebar.palette.extraMuted, fontSize: sidebar.metrics.font.meta, lineHeight: sidebar.metrics.line.meta }}>
              ·
            </Text>
          ) : null}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 3,
              minWidth: 0,
              flexShrink: 1,
            }}
          >
            {part.node}
          </View>
        </View>
      ))}
    </View>
  );
}

const PR_ICON: Record<PullRequestState, string> = {
  open: "GitPullRequest",
  merged: "GitMerge",
  closed: "GitPullRequestClosed",
};

function PullRequestItem({
  url,
  number,
  state,
}: {
  url: string;
  number: number | null;
  state: PullRequestState;
}) {
  const { theme, palette } = useSidebar();
  const hover = useHover();
  const toast = useToast();
  const stateColor: Record<PullRequestState, string> = {
    open: theme.colors.statusSuccess,
    merged: palette.merged,
    closed: theme.colors.statusDanger,
  };
  const suffix = state === "merged" ? " Merged" : state === "closed" ? " Closed" : "";
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`Open pull request ${number ?? ""}`}
      hitSlop={4}
      onHoverIn={hover.onHoverIn}
      onHoverOut={hover.onHoverOut}
      onPress={() => {
        openExternalUrl(url).catch((error: unknown) => toast.error(errorText(error)));
      }}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
        opacity: pressed ? 0.82 : 1,
      })}
    >
      <Icon
        name={hover.hovered ? "ExternalLink" : PR_ICON[state]}
        size={12}
        color={hover.hovered ? theme.colors.foreground : stateColor[state]}
      />
      <MetaText color={hover.hovered ? theme.colors.foreground : theme.colors.foregroundMuted}>
        {`${number ?? ""}${suffix}`}
      </MetaText>
    </Pressable>
  );
}
