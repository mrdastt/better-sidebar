import { memo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { PluginAgentSnapshot } from "@getpaseo/plugin";
import { ProviderIcon } from "@getpaseo/plugin/client/ui";
import { NO_PROJECT_NAME } from "../shared/no-project";
import { useHover, useLive, useSidebar } from "./context";
import { BrokenRow, IconButton } from "./controls";
import { useDragHandle } from "./drag";
import { hoverTransition } from "./motion";
import { chatKey, type ChatItem } from "./groups";
import { AwayScope, ProjectTile, StatusIndicator, StatusWordText } from "./indicators";
import { useNow } from "./clock";
import { capitalize, chatState, formatTime, sameSnapshot } from "./model";
import { RowBoundary } from "./row-boundary";
import { ProjectTag } from "./row-items";
import { MachineTag } from "./sections";
import { ChatMenu } from "./row-menu";
import { useAway } from "./runtime";
import { useMenu } from "./ui-state";
import { useAgent, useWorkspace } from "./source";
import { AWAY_OPACITY } from "./ui/tokens";


/**
 * A chat listed by itself, in a group or a space: status, title, and the workspace it lives in. Pressing opens the
 * chat tab. A chat that has gone away draws nothing; the next write prunes its ref.
 */
export const ChatRow = memo(function ChatRow({
  chat,
  tagHost,
  nested = false,
  inbox = "",
}: {
  chat: ChatItem;
  tagHost: boolean;
  /** Under its own workspace (the Tree feature): one quiet line with the time. */
  nested?: boolean;
  /** In the Inbox strip: one line with the project tile and the time. The value scopes its menu. */
  inbox?: string;
}) {
  const agent = useAgent(chat, undefined, sameSnapshot);
  if (!agent) return null;
  return (
    <RowBoundary data={agent} fallback={<BrokenRow name={agent.title?.trim() || capitalize(agent.provider)} />}>
      <AwayScope hosts={[chat.hostId]}>
        <Row chat={chat} agent={agent} tagHost={tagHost} nested={nested} inbox={inbox} />
      </AwayScope>
    </RowBoundary>
  );
});

function Row({
  chat,
  agent,
  tagHost,
  nested,
  inbox,
}: {
  chat: ChatItem;
  agent: PluginAgentSnapshot;
  tagHost: boolean;
  nested: boolean;
  inbox: string;
}) {
  const workspace = useWorkspace(agent.workspace, (value) => ({
    name: value.name,
    projectId: value.projectId,
    projectName: value.projectDisplayName ?? NO_PROJECT_NAME,
  }));
  const {
    navigation,
    theme,
    palette,
    touch,
    pointer,
    directory,
    metrics,
    readOnly,
    preferences,
  } = useSidebar();
  const hover = useHover();
  const handle = useDragHandle();
  const menu = useMenu(`${inbox}chat:${chat.key}`);
  const [pressed, setPressed] = useState(false);
  const waiting = useLive((live) => live.waiting.has(chatKey(chat.hostId, chat.id)));
  useLive((live) => live.raisedExpired);
  const state = chatState(agent, waiting);
  const away = useAway([chat.hostId]);
  const title = agent.title?.trim() || capitalize(agent.provider);
  const selected = useLive((state) => state.activeAgent === chat.key);
  const hovered = pointer && (hover.hovered || menu.open);
  const backdrop = pressed
    ? palette.pressed
    : selected
      ? palette.selected
      : hovered
        ? palette.hover
        : palette.backdrop;
  const open = () => {
    menu.close();
    navigation.openAgent(chat);
  };
  const viewKey = workspace ? directory.viewKey(agent.hostId, workspace.projectId) : null;
  const display = preferences.values.statusDisplay;
  // Under a workspace (Tree): the status mark, the provider icon, or both.
  const lead = preferences.values.appearance.chatRows;
  return (
    <View>
      <View
        onPointerEnter={hover.onPointerEnter}
        onPointerLeave={hover.onPointerLeave}
        {...(readOnly ? {} : handle)}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title}, ${state.word}${away ? ", machine offline" : ""}`}
          accessibilityState={{ selected }}
          onPress={readOnly ? undefined : open}
          {...(readOnly ? {} : menu.contextMenu)}
          onPressIn={() => setPressed(true)}
          onPressOut={() => setPressed(false)}
          unstable_pressDelay={touch ? 130 : undefined}
          style={{
            minHeight: nested ? metrics.chatMinHeight : metrics.rowMinHeight,
            marginBottom: nested ? 0 : metrics.rowGap,
            paddingVertical: Math.max(0, ((nested ? metrics.chatMinHeight : metrics.rowMinHeight) - 20) / 2),
            paddingLeft: 8,
            paddingRight: metrics.paseo ? 12 : 8,
            borderRadius: metrics.rowRadius,
            gap: 4,
            opacity: away ? AWAY_OPACITY : 1,
            justifyContent: "center",
            backgroundColor: pressed || selected || hovered || menu.open ? backdrop : "transparent",
            ...hoverTransition,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
            {!nested || lead !== "icon" ? (
              <StatusIndicator
                indicator={state.indicator}
                word={state.word}
                loading={false}
                onPress={readOnly ? undefined : open}
              />
            ) : null}
            {nested && lead !== "mark" ? (
              <View style={{ height: metrics.line.row, width: lead === "icon" ? metrics.slot : undefined, alignItems: "center", justifyContent: "center" }}>
                <ProviderIcon provider={agent.provider} hostId={agent.hostId} size={Math.round(metrics.font.chat)} color={palette.extraMuted} />
              </View>
            ) : null}
            {!!inbox && workspace && viewKey ? (
              <View style={{ height: metrics.line.row, justifyContent: "center" }}>
                <ProjectTile
                  viewKey={viewKey}
                  name={workspace.projectName}
                  size={metrics.paseo ? 14 : metrics.tile}
                />
              </View>
            ) : null}
            <Text
              numberOfLines={1}
              style={{
                flex: 1,
                minWidth: 0,
                color:
                  nested && !selected
                    ? theme.colors.foregroundMuted
                    : metrics.paseo
                      ? theme.colors.foreground
                      : palette.text2,
                fontSize: nested ? metrics.font.chat : metrics.font.row,
                lineHeight: metrics.line.row,
                opacity: hovered || nested || !metrics.paseo ? 1 : 0.76,
              }}
            >
              {title}
            </Text>
            {hovered ? null : display !== "dot" && state.indicator !== "done" ? (
              <StatusWordText indicator={state.indicator} word={state.word} />
            ) : (nested || inbox) && preferences.values.trailing === "timestamp" ? (
              <ChatTime at={agent.lastActivityAt} />
            ) : null}
            {!readOnly && (hovered || touch) ? (
              <IconButton
                icon={touch ? "MoreVertical" : "MoreHorizontal"}
                label={`More actions for ${title}`}
                onPress={menu.toggle}
                active={menu.open}
                size={touch ? 32 : 20}
                iconSize={touch ? 18 : 14}
                style={touch ? { marginTop: -6, marginRight: -14 } : undefined}
              />
            ) : null}
          </View>
          {nested || inbox ? null : (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0, paddingLeft: metrics.slot + 8 }}>
            {tagHost ? <MachineTag hostId={chat.hostId} /> : null}
            {workspace && viewKey ? (
              <ProjectTag viewKey={viewKey} name={workspace.projectName} />
            ) : null}
            {workspace ? (
              <Text
                numberOfLines={1}
                style={{
                  flexShrink: 1,
                  color: theme.colors.foregroundMuted,
                  fontSize: metrics.font.meta,
                  lineHeight: metrics.line.meta,
                }}
              >
                {workspace.name}
              </Text>
            ) : null}
          </View>
          )}
        </Pressable>
      </View>
      {menu.open ? <ChatMenu chat={chat} workspace={agent.workspace} title={title} close={menu.close} /> : null}
    </View>
  );
}

/** The chat's last activity, as the workspace rows show their time. */
function ChatTime({ at }: { at: string }) {
  const { palette, preferences, metrics } = useSidebar();
  const now = useNow();
  const text = formatTime(at, now, preferences.values.appearance.timeFormat);
  return text ? (
    <Text
      style={{
        fontSize: metrics.font.meta,
        fontWeight: metrics.paseo ? "400" : "500",
        lineHeight: metrics.line.row,
        color: palette.extraMuted,
        fontVariant: ["tabular-nums"],
      }}
    >
      {text}
    </Text>
  ) : null;
}
