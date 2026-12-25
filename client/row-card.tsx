import { useMemo, type ReactNode } from "react";
import { Text, View, type TextStyle } from "react-native";
import type { AgentRef, WorkspaceRef } from "@getpaseo/plugin/client";
import type { PluginAgentSnapshot } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useNow } from "./clock";
import { useLive, useSidebar } from "./context";
import { chatKey } from "./groups";
import { ChecksGlyph, IndicatorGlyph, indicatorColor, ProjectTile } from "./indicators";
import { LabelLine, useResolvedLabels } from "./label-chip";
import {
  capitalize,
  chatState,
  raisedKey,
  type ChatUsage,
  compactNumber,
  displayTitle,
  formatCost,
  formatTime,
  INDICATOR_WORD,
  knownIndicator,
  normalizeBranch,
  sameSnapshot,
  workspaceState,
  type Workspace,
} from "./model";
import { useChatUsage, useWorkspaceRuntime, type GitHint, type WorkspaceRuntime } from "./runtime";
import { useAgent, useAgents, useWorkspace } from "./source";
import { hoverCard, tabular, TYPE } from "./ui/tokens";

const { rows, gaps } = hoverCard;

const small: TextStyle = { fontSize: TYPE.micro.size, lineHeight: rows.line };

/**
 * A workspace row's compact hover card, drawn inside the hover callout (client/floating.tsx):
 * one fixed template, the same height for every workspace. Line 1: title + status/time. Line 2:
 * project · machine + inline labels if any. Line 3: git + pull request ("No repository" / "No
 * pull request" in muted text, combined). Hairline, then two chat slots with context meter and
 * cost ("No open chats" when empty).
 */
/**
 * The workspace as the sidebar shows it: Paseo's snapshot with its status raised by its chats'
 * raised states (`workspaceState`). The row, its word and its hover card all read this one.
 */
export function useShownWorkspace(reference: WorkspaceRef): Workspace | null {
  const snapshot = useWorkspace(reference, undefined, sameSnapshot);
  const raised = useLive((state) => (snapshot && state.raised.get(raisedKey(snapshot))) || null);
  return useMemo(() => {
    if (!snapshot) return null;
    const indicator = workspaceState(snapshot.indicator, raised);
    // Paseo's age is for its own status; a raised status shows none rather than a wrong one.
    return indicator === snapshot.indicator ? snapshot : { ...snapshot, indicator, statusEnteredAt: null };
  }, [snapshot, raised]);
}

export function RowCard({
  reference,
  workspace: opened,
  projectName,
  viewKey,
}: {
  reference: WorkspaceRef;
  /** The workspace when the card opened; the card follows it live from there. */
  workspace: Workspace;
  projectName: string;
  viewKey: string;
}) {
  const workspace = useShownWorkspace(reference) ?? opened;
  const { theme, palette, hosts, preferences } = useSidebar();
  const now = useNow();
  const runtime = useWorkspaceRuntime(workspace.hostId, workspace.id);
  const labels = useResolvedLabels(workspace.labels);
  const age = formatTime(workspace.statusEnteredAt, now, preferences.values.appearance.timeFormat);
  const muted = { ...small, color: theme.colors.foregroundMuted };
  const idle = workspace.indicator === "done";
  const statusText = [idle ? null : INDICATOR_WORD[knownIndicator(workspace.indicator)], age].filter(Boolean).join(" ");
  return (
    <View
      style={{
        flex: 1,
        paddingHorizontal: hoverCard.pad.x,
        paddingVertical: hoverCard.pad.y,
        overflow: "hidden",
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, height: rows.title, overflow: "hidden" }}>
        <Text
          numberOfLines={1}
          style={{
            flex: 1,
            minWidth: 0,
            color: theme.colors.foreground,
            fontSize: TYPE.meta.size,
            lineHeight: rows.title,
            fontWeight: "600",
          }}
        >
          {displayTitle(workspace, preferences.values.titleSource)}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 }}>
          {idle ? null : <IndicatorGlyph indicator={workspace.indicator} small />}
          {statusText ? (
            <Text
              numberOfLines={1}
              style={{ ...small, ...tabular, color: idle ? palette.extraMuted : indicatorColor(palette, workspace.indicator) }}
            >
              {statusText}
            </Text>
          ) : null}
        </View>
      </View>
      <Gap size={gaps.title} />
      <Line>
        <ProjectTile viewKey={viewKey} name={projectName} size={11} />
        <Text numberOfLines={1} style={{ ...muted, flexShrink: 1, minWidth: 0 }}>
          {`${projectName} · ${hosts.label(workspace.hostId)}`}
        </Text>
        {labels.length > 0 ? (
          <>
            <View style={{ flex: 1, minWidth: 4 }} />
            <LabelLine labels={labels.slice(0, hoverCard.labels)} size="card" />
            {labels.length > hoverCard.labels ? (
              <Text style={{ ...small, ...tabular, color: palette.extraMuted, flexShrink: 0 }}>
                {`+${labels.length - hoverCard.labels}`}
              </Text>
            ) : null}
          </>
        ) : null}
      </Line>
      <Gap size={gaps.line} />
      <GitReviewLine
        branch={normalizeBranch(workspace.branch)}
        git={runtime.git}
        diff={workspace.diffStat}
        runtime={runtime}
      />
      <CardChats reference={workspace.ref} />
    </View>
  );
}

const Gap = ({ size }: { size: number }) => <View style={{ height: size }} />;

/** A slot's quiet stand-in when there is nothing to show. */
function Placeholder({ icon, children }: { icon?: "GitBranch" | "GitPullRequest"; children: string }) {
  const { palette } = useSidebar();
  return (
    <>
      {icon ? <Icon name={icon} size={10} color={palette.extraMuted} /> : null}
      <Text numberOfLines={1} style={{ ...small, color: palette.extraMuted, flexShrink: 1, minWidth: 0 }}>
        {children}
      </Text>
    </>
  );
}

/** One template row: fixed height, one line, whatever it holds. */
function Line({ children }: { children: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, height: rows.line, overflow: "hidden" }}>
      {children}
    </View>
  );
}

/**
 * Combined git + pull request line: branch and git state (uncommitted dot, ↑ ahead, ↓ behind,
 * +additions, −deletions) on the left; pull request, checks or service on the right. Uses muted
 * "No repository" / "No pull request" placeholders when absent so the row never collapses.
 */
function GitReviewLine({
  branch,
  git,
  diff,
  runtime,
}: {
  branch: string | null;
  git: GitHint | null;
  diff: { additions: number; deletions: number } | null;
  runtime: WorkspaceRuntime;
}) {
  const { theme, palette } = useSidebar();
  const changed = !!diff && (diff.additions > 0 || diff.deletions > 0);
  const hasGit = !!branch || !!git?.dirty || changed;
  const { pullRequest: pr, checks, service } = runtime;
  const hasReview = !!pr || !!checks || !!service;

  if (!hasGit && !hasReview) {
    return (
      <Line>
        <Placeholder icon="GitBranch">No repository · No pull request</Placeholder>
      </Line>
    );
  }

  const origin = git?.against === "origin";
  const stat = (text: string, color: string) => (
    <Text style={{ ...small, ...tabular, color, flexShrink: 0 }}>{text}</Text>
  );
  const prColor =
    pr?.state === "open" ? theme.colors.statusSuccess : pr?.state === "merged" ? palette.merged : palette.extraMuted;
  const checksColor =
    checks?.state === "failed"
      ? theme.colors.statusDanger
      : checks?.state === "running"
        ? theme.colors.statusWarning
        : theme.colors.statusSuccess;

  return (
    <Line>
      {hasGit ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 3, flexShrink: 1, minWidth: 0 }}>
          <Icon name="GitBranch" size={10} color={palette.extraMuted} />
          <Text
            numberOfLines={1}
            style={{ ...small, flexShrink: 1, minWidth: 0, fontFamily: "monospace", color: theme.colors.foregroundMuted }}
          >
            {branch ?? "detached"}
          </Text>
          {git?.dirty ? stat("●", theme.colors.statusWarning) : null}
          {git?.ahead ? stat(`↑${git.ahead}`, origin ? theme.colors.statusWarning : palette.extraMuted) : null}
          {git?.behind ? stat(`↓${git.behind}`, palette.extraMuted) : null}
          {changed ? stat(`+${compactNumber(diff.additions)}`, theme.colors.statusSuccess) : null}
          {changed ? stat(`−${compactNumber(diff.deletions)}`, theme.colors.statusDanger) : null}
        </View>
      ) : (
        <Placeholder icon="GitBranch">No repository</Placeholder>
      )}
      <View style={{ flex: 1, minWidth: 4 }} />
      {hasReview ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 }}>
          {pr ? (
            <>
              <Icon name={pr.state === "merged" ? "GitMerge" : "GitPullRequest"} size={10} color={prColor} />
              <Text style={{ ...small, ...tabular, color: prColor }}>
                {pr.number ? `#${pr.number}` : pr.state}
              </Text>
            </>
          ) : null}
          {checks ? (
            <>
              <ChecksGlyph summary={checks} color={checksColor} />
              {checks.state === "running" ? (
                <Text style={{ ...small, ...tabular, color: checksColor }}>
                  {`${checks.completed}/${checks.total}`}
                </Text>
              ) : null}
            </>
          ) : null}
          {service && !pr && !checks ? (
            <Text
              numberOfLines={1}
              style={{
                ...small,
                maxWidth: 96,
                color: service.healthy ? theme.colors.foregroundMuted : theme.colors.statusDanger,
              }}
            >
              {`▶ ${service.name}`}
            </Text>
          ) : null}
        </View>
      ) : (
        <Text numberOfLines={1} style={{ ...small, color: palette.extraMuted, flexShrink: 0 }}>
          No pull request
        </Text>
      )}
    </Line>
  );
}

/**
 * The workspace's latest open chats in two fixed slots under a hairline: status mark, title, then
 * why it waits on you (a failed chat's error), else its context meter and tokens, else its model;
 * cost and time. Unused slots stay empty so the card height never changes.
 */
function CardChats({ reference }: { reference: WorkspaceRef }) {
  const { palette } = useSidebar();
  const chats = useAgents(
    useMemo(
      () => ({
        where: (agent: PluginAgentSnapshot) =>
          agent.workspace.key === reference.key && !agent.background && agent.status !== "closed",
        orderBy: (a: PluginAgentSnapshot, b: PluginAgentSnapshot) =>
          b.lastActivityAt.localeCompare(a.lastActivityAt),
      }),
      [reference.key],
    ),
  );
  const slots = hoverCard.chats * rows.slot + (hoverCard.chats - 1) * gaps.slot;
  return (
    <>
      <View style={{ height: 1, marginVertical: gaps.divider, backgroundColor: palette.borderStrong }} />
      <View
        style={{
          height: slots,
          gap: gaps.slot,
          overflow: "hidden",
          justifyContent: chats.length ? "flex-start" : "center",
        }}
      >
        {chats.length === 0 ? (
          <Text style={{ ...small, textAlign: "center", color: palette.extraMuted }}>No open chats</Text>
        ) : (
          chats.slice(0, hoverCard.chats).map((chat) => <CardChat key={chat.key} chat={chat} />)
        )}
      </View>
    </>
  );
}

/** Why a chat waits on you; only reasons that ask something of you (the mark shows the rest). */
const ATTENTION_WORD: Record<string, string> = { error: "Failed" };

/** "claude-opus-5-5" → "opus-5-5"; "openai/gpt-5.5" → "gpt-5.5". */
const shortModel = (model: string | null | undefined) =>
  model ? (model.split("/").pop() ?? model).replace(/^claude-/, "") : null;

function CardChat({ chat }: { chat: AgentRef }) {
  const { theme, palette, preferences } = useSidebar();
  const now = useNow();
  const agent = useAgent(chat, undefined, sameSnapshot);
  const waiting = useLive((live) => live.waiting.has(chatKey(chat.hostId, chat.id)));
  const usage = useChatUsage(chat.hostId, chat.id);
  if (!agent) return null;
  const state = chatState(agent, waiting);
  const failed = agent.status === "error" || (agent.requiresAttention && agent.attentionReason === "error");
  // The row's own word wins: a permission request or a raised state is "Needs you".
  const why =
    state.indicator === "needs_input"
      ? "Needs you"
      : failed && usage?.error
        ? usage.error
        : agent.requiresAttention
          ? (ATTENTION_WORD[agent.attentionReason ?? ""] ?? null)
          : null;
  const age = formatTime(agent.lastActivityAt, now, preferences.values.appearance.timeFormat);
  const cost = usage?.costUsd ? formatCost(usage.costUsd) : null;
  const dim = { ...small, ...tabular, color: palette.extraMuted, flexShrink: 0 };
  return (
    <Line>
      <View style={{ width: 8, alignItems: "center", flexShrink: 0 }}>
        <IndicatorGlyph indicator={state.indicator} small />
      </View>
      <Text numberOfLines={1} style={{ ...small, flex: 1, minWidth: 0, color: theme.colors.foreground }}>
        {agent.title?.trim() || capitalize(agent.provider)}
      </Text>
      {why ? (
        <Text
          numberOfLines={1}
          style={{
            ...small,
            flexShrink: 1,
            maxWidth: "42%",
            color: failed && state.indicator !== "needs_input" ? theme.colors.statusDanger : indicatorColor(palette, state.indicator),
          }}
        >
          {why}
        </Text>
      ) : usage?.contextUsed ? (
        <ContextMeter usage={usage} />
      ) : (
        <Text numberOfLines={1} style={{ ...dim, flexShrink: 1, maxWidth: "38%" }}>
          {shortModel(agent.model) ?? agent.provider}
        </Text>
      )}
      {cost ? <Text style={dim}>{cost}</Text> : null}
      {age ? <Text style={dim}>{age}</Text> : null}
    </Line>
  );
}

/** How full the chat's context window is: a tiny bar (amber near full, red at it) and the tokens. */
function ContextMeter({ usage }: { usage: ChatUsage }) {
  const { theme, palette } = useSidebar();
  const { meter } = hoverCard;
  const used = usage.contextUsed ?? 0;
  const share = usage.contextMax ? Math.min(1, used / usage.contextMax) : null;
  const fill =
    share === null || share < meter.warn
      ? theme.colors.foregroundMuted
      : share < meter.full
        ? theme.colors.statusWarning
        : theme.colors.statusDanger;
  return (
    <View
      accessibilityLabel={`Context ${share === null ? "" : `${Math.round(share * 100)}% · `}${used} tokens`}
      style={{ flexDirection: "row", alignItems: "center", gap: 3, flexShrink: 0 }}
    >
      {share === null ? null : (
        <View
          style={{
            width: meter.width,
            height: meter.height,
            borderRadius: meter.height / 2,
            overflow: "hidden",
            backgroundColor: palette.borderStrong,
          }}
        >
          <View style={{ width: Math.max(1, Math.round(share * meter.width)), height: meter.height, backgroundColor: fill }} />
        </View>
      )}
      <Text style={{ ...small, ...tabular, color: share !== null && share >= meter.warn ? fill : palette.extraMuted }}>
        {compactNumber(used)}
      </Text>
    </View>
  );
}
