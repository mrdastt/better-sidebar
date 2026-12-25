import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, Platform, Pressable, Text, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import { isIconName } from "../shared/icons";
import { NO_PROJECT } from "../shared/no-project";
import { useSidebar } from "./context";
import { Dot } from "./controls";
import { runningArc, STOCK_IDLE_LIGHT, STOCK_MARKS_DARK, TYPE, radius, ink } from "./ui/tokens";
import { RunningArc, StillContext } from "./motion";
import { useAway } from "./runtime";
import {
  INDICATOR_WORD,
  knownIndicator,
  projectInitial,
  type StatusWord,
  type WorkspaceIndicator,
} from "./model";
import type { IdentityColor, SidebarPalette } from "./palette";
import type { CheckSummary } from "./runtime";

/**
 * Status marks and project tiles. The marks
 * differ by shape as well as colour: running is the dot inside a turning arc, needs you a
 * 7 px dot, failed a 7 px diamond, unseen done a 7 px ring; idle shows nothing.
 */

/** The archiving ring's spin: one loop shared by every ring, running while one is mounted. */
const spin = new Animated.Value(0);
let spinUsers = 0;
let spinLoop: Animated.CompositeAnimation | null = null;

function useSpin() {
  useEffect(() => {
    spinUsers += 1;
    if (!spinLoop) {
      spin.setValue(0);
      spinLoop = Animated.loop(
        Animated.timing(spin, {
          toValue: 1,
          duration: 900,
          easing: Easing.linear,
          useNativeDriver: Platform.OS !== "web",
        }),
      );
      spinLoop.start();
    }
    return () => {
      spinUsers -= 1;
      if (spinUsers === 0 && spinLoop) {
        spinLoop.stop();
        spinLoop = null;
      }
    };
  }, []);
  return spin;
}

/** 12px ring with a spinning quarter arc: a row that is archiving. */
function StatusRing() {
  const { palette } = useSidebar();
  const color = palette.dot.running;
  const rotate = useSpin().interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  const ring = {
    position: "absolute" as const,
    width: 12,
    height: 12,
    borderRadius: radius.chip,
    borderWidth: 1.5,
  };
  return (
    <View style={{ width: 12, height: 12, alignItems: "center", justifyContent: "center" }}>
      <View style={{ ...ring, borderColor: color, opacity: 0.3 }} />
      <Animated.View
        style={{
          ...ring,
          borderColor: "transparent",
          borderTopColor: color,
          opacity: 0.9,
          transform: [{ rotate }],
        }}
      />
    </View>
  );
}


/**
 * The mark for a status in the chosen style. Paseo: stock's own 6 px dots, one colour per
 * status and a grey dot for idle. Filled: solid 7 px dots, idle shows nothing. Outline: a
 * different shape per status (dot, diamond, ring). Waiting is still where running turns: stock's
 * dashed ring in Paseo and Outline, a running-coloured dot in Filled. `small` is the 5 px mark of
 * status chips and headings. A status this version does not know draws as running.
 */
export function IndicatorGlyph({
  indicator: given,
  small = false,
}: {
  indicator: WorkspaceIndicator;
  small?: boolean;
}) {
  const { palette, preferences, metrics, theme } = useSidebar();
  const indicator = knownIndicator(given);
  const style = preferences.values.appearance.marks;
  if (style === "outline") return <OutlineGlyph indicator={indicator} small={small} />;
  const size = small ? 5 : style === "paseo" ? metrics.mark : 7;
  const running = style === "paseo" && palette.dark ? STOCK_MARKS_DARK.running : palette.dot.running;
  // Running turns in every style; Paseo keeps stock's blue. Stock's needs you is an amber disc
  // with "!".
  if (indicator === "running")
    return (
      <RunningArc color={running} size={size} />
    );
  if (indicator === "waiting")
    return style === "paseo" ? <WaitingRing color={running} size={size} /> : <Dot color={palette.dot.running} size={size} />;
  if (style === "paseo" && !small && indicator === "needs_input")
    return <StockNeeds color={palette.dark ? STOCK_MARKS_DARK.warning : palette.dot.warning} size={Math.round(size * 1.85)} ink={palette.dark ? STOCK_MARKS_DARK.ink : theme.colors.surface0} />;
  switch (indicator) {
    case "needs_input":
      return <Dot color={palette.dot.warning} size={size} />;
    case "failed":
      return <Dot color={palette.dot.danger} size={size} />;
    case "attention":
      return <Dot color={palette.dot.success} size={size} />;
    default:
      return style === "paseo" && !small ? (
        <Dot color={palette.dark ? STOCK_MARKS_DARK.idle : STOCK_IDLE_LIGHT} size={size} />
      ) : null;
  }
}

function StockNeeds({ color, size, ink }: { color: string; size: number; ink: string }) {
  return (
    <View
      accessibilityLabel="Needs you"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ color: ink, fontSize: Math.round(size * 0.7), lineHeight: size, fontWeight: "800" }}>!</Text>
    </View>
  );
}

/**
 * Stock's waiting mark: the running ring's stroke and colour as eight still dashes, no centre
 * dot, a little smaller than the running ring and centred in the same box.
 */
function WaitingRing({ color, size }: { color: string; size: number }) {
  const box = Math.round(size * runningArc.ring);
  const icon = useMemo(() => ({ svg: waitingSvg(box, (box * 5) / 6, color) }), [box, color]);
  return (
    <View accessibilityLabel="Waiting" style={{ width: box, height: box }}>
      <Icon icon={icon} size={box} color={color} />
    </View>
  );
}

function waitingSvg(box: number, diameter: number, color: string): string {
  const stroke = runningArc.stroke;
  const r = (diameter - stroke) / 2;
  const dash = (Math.PI * r) / 8;
  const c = box / 2;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box} ${box}">` +
    `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" ` +
    `stroke-dasharray="${dash.toFixed(3)} ${dash.toFixed(3)}" transform="rotate(-101.25 ${c} ${c})"/></svg>`
  );
}

/** Outline marks: a different shape per status, the unseen-done mark hollow. */
function OutlineGlyph({
  indicator,
  small = false,
}: {
  indicator: WorkspaceIndicator;
  small?: boolean;
}) {
  const { palette, metrics } = useSidebar();
  const size = small ? 5 : 7;
  switch (indicator) {
    case "running":
      return <RunningArc color={palette.dot.running} size={small ? 5 : metrics.mark} />;
    case "waiting":
      return <WaitingRing color={palette.dot.running} size={small ? 5 : metrics.mark} />;
    case "needs_input":
      return <Dot color={palette.dot.warning} size={size} />;
    case "failed":
      return (
        <View
          style={{
            width: size,
            height: size,
            borderRadius: small ? 1.5 : 2,
            backgroundColor: palette.dot.danger,
            transform: [{ rotate: "45deg" }, { scale: 0.9 }],
          }}
        />
      );
    case "attention":
      return (
        <View
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            borderWidth: 1.5,
            borderColor: palette.dot.success,
          }}
        />
      );
    default:
      return null;
  }
}

export function indicatorColor(palette: SidebarPalette, indicator: WorkspaceIndicator): string {
  switch (knownIndicator(indicator)) {
    case "running":
    case "waiting":
      return palette.word.running;
    case "needs_input":
      return palette.word.warning;
    case "attention":
      return palette.word.success;
    case "failed":
      return palette.word.danger;
    default:
      return palette.extraMuted;
  }
}

/** A status as a small word in its status color, for the label displays. */
export function StatusWordText({
  indicator,
  word = INDICATOR_WORD[knownIndicator(indicator)],
}: {
  indicator: WorkspaceIndicator;
  word?: StatusWord;
}) {
  const { palette, metrics } = useSidebar();
  return (
    <Text
      numberOfLines={1}
      style={{
        color: indicatorColor(palette, indicator),
        fontSize: metrics.font.meta,
        fontWeight: "500",
        lineHeight: metrics.line.row,
        flexShrink: 0,
      }}
    >
      {word}
    </Text>
  );
}

/**
 * Shows the status word in a small card: on hover for a pointer, on long press for touch.
 * A short press still goes to `onPress`, so the glyph never blocks the row it sits in.
 */
function StatusTip({
  word,
  onPress,
  children,
}: {
  word: StatusWord;
  onPress?: () => void;
  children: ReactNode;
}) {
  const { theme, pointer, readOnly } = useSidebar();
  const [shown, setShown] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const card = shown ? (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 20,
        left: -4,
        zIndex: 20,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: radius.chip,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface2,
      }}
    >
      <Text numberOfLines={1} style={{ color: theme.colors.foreground, fontSize: TYPE.meta.size }}>
        {word}
      </Text>
    </View>
  ) : null;
  if (readOnly) return <>{children}</>;
  if (pointer)
    return (
      <View
        onPointerEnter={() => setShown(true)}
        onPointerLeave={() => setShown(false)}
        style={{ zIndex: shown ? 20 : 0 }}
      >
        {children}
        {card}
      </View>
    );
  return (
    <View style={{ zIndex: shown ? 20 : 0 }}>
      <Pressable
        accessibilityLabel={word}
        onPress={onPress}
        onLongPress={() => {
          setShown(true);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => setShown(false), 1800);
        }}
        delayLongPress={350}
        hitSlop={6}
      >
        {children}
      </Pressable>
      {card}
    </View>
  );
}

/** What a row or heading of these machines draws: its running marks stand still while all of them are away. */
export function AwayScope({ hosts, children }: { hosts: readonly string[]; children: ReactNode }) {
  return <StillContext.Provider value={useAway(hosts)}>{children}</StillContext.Provider>;
}

/** The leading slot every row and header shares: 16px (20 touch) in Default, else 12 (14). */
export function LeadingSlot({ children }: { children?: ReactNode }) {
  const { metrics } = useSidebar();
  return (
    <View
      style={{ width: metrics.slot, height: metrics.line.row, alignItems: "center", justifyContent: "center" }}
    >
      {children}
    </View>
  );
}

/**
 * The status slot of a row: the mark (with the word in a small card on hover when the status
 * shows as a mark only), the archiving ring, or nothing when the word replaces the mark.
 */
export function StatusIndicator({
  indicator,
  loading,
  word = INDICATOR_WORD[knownIndicator(indicator)],
  onPress,
}: {
  indicator: WorkspaceIndicator;
  /** Archiving: shows the running ring. */
  loading: boolean;
  word?: StatusWord;
  /** A short press on the mark, such as opening the row. */
  onPress?: () => void;
}) {
  const { preferences } = useSidebar();
  const display = preferences.values.statusDisplay;
  if (loading)
    return (
      <LeadingSlot>
        <StatusRing />
      </LeadingSlot>
    );
  const idleMark = preferences.values.appearance.marks === "paseo";
  if (display === "replace" || (indicator === "done" && !idleMark)) return <LeadingSlot />;
  const glyph = <IndicatorGlyph indicator={indicator} />;
  return (
    <LeadingSlot>
      {display === "dot" ? (
        <StatusTip word={word} onPress={onPress}>
          {glyph}
        </StatusTip>
      ) : (
        glyph
      )}
    </LeadingSlot>
  );
}

/**
 * A rounded square in an identity color: a lucide icon, an emoji or the initial. The Default
 * view keeps Paseo's tile (radius 25%, letter weight 600); the other views use radius 30%, letter 62% of the size, weight 700. Light themes add a faint inner edge.
 */
export function Tile({
  color,
  icon,
  initial,
  size,
}: {
  color: IdentityColor;
  /** A name from the icon set or one emoji; none shows the initial. */
  icon?: string;
  initial: string;
  size: number;
}) {
  const { palette, metrics, preferences } = useSidebar();
  const paseo = metrics.paseo;
  // Stock's letter is 9/400 white on its own colours; the lighter colour sets take a bolder letter.
  const stockColours = preferences.values.appearance.preset === "paseo";
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * (paseo ? 0.25 : 0.3)),
        backgroundColor: color.fill,
        alignItems: "center",
        justifyContent: "center",
        ...(palette.dark ? null : { borderWidth: 1, borderColor: ink.edge }),
      }}
    >
      {icon && isIconName(icon) ? (
        <Icon name={icon} size={Math.round(size * 0.65)} color={color.ink} />
      ) : (
        <Text
          style={{
            color: color.ink,
            fontSize: paseo ? Math.round(size * (size >= 20 ? 0.45 : 0.5625) * 2) / 2 : Math.round(size * 0.62),
            lineHeight: size - (palette.dark ? 0 : 2),
            fontWeight: stockColours ? "400" : paseo ? "600" : "700",
            letterSpacing: paseo ? 0 : -0.2,
          }}
        >
          {icon ?? initial}
        </Text>
      )}
    </View>
  );
}

/** Paseo's own mark for workspaces without a project: lucide's folder in dashes. */
export function NoProjectIcon({ size }: { size: number }) {
  const { theme } = useSidebar();
  const color = theme.colors.foregroundMuted;
  const icon = useMemo(
    () => ({
      svg:
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">` +
        `<path d="M17 6h3a2 2 0 0 1 2 2v2"/><path d="M22 14v4a2 2 0 0 1-2 2h-3"/><path d="M13 20h-2"/><path d="M7 20H4a2 2 0 0 1-2-2v-4"/>` +
        `<path d="M2 10V5a2 2 0 0 1 2-2h3.93a2 2 0 0 1 1.67.9l.81 1.2a2 2 0 0 0 1.69.9H13"/></svg>`,
    }),
    [color],
  );
  return <Icon icon={icon} size={size} color={color} />;
}

/**
 * The project tile: the project's identity color with its icon, emoji or initial. Without a
 * project, the dashed folder and no color.
 */
export function ProjectTile({
  viewKey,
  name,
  size,
}: {
  viewKey: string;
  name: string;
  size: number;
}) {
  const { colors, preferences } = useSidebar();
  if (viewKey === NO_PROJECT) return <NoProjectIcon size={size} />;
  return (
    <Tile
      color={colors.project(viewKey)}
      icon={preferences.values.projectIcons[viewKey]}
      initial={projectInitial(name)}
      size={size}
    />
  );
}

/**
 * A project tile with a status badge at its corner. The badge shell is filled with the row's
 * backdrop so it knocks out of the tile. `done` and null show no badge.
 */
export function ProjectStatusVisual({
  viewKey,
  name,
  indicator,
  backdrop,
  tile,
}: {
  viewKey: string;
  name: string;
  indicator: WorkspaceIndicator | null;
  backdrop: string;
  /** Another tile, such as a group's, drawn instead of the project's. */
  tile?: ReactNode;
}) {
  const { metrics } = useSidebar();
  const ring = indicator === "running" || indicator === "waiting";
  // The badge's backdrop clears the mark by 1 px; the running arc is twice the mark.
  const shell = ring ? Math.round(metrics.mark * runningArc.ring) + 2 : 12;
  return (
    <LeadingSlot>
      <View>
        {tile ?? <ProjectTile viewKey={viewKey} name={name} size={metrics.tile} />}
        {indicator && indicator !== "done" ? (
          <View
            style={{
              position: "absolute",
              right: ring ? -shell / 2 + 2 : -4,
              bottom: ring ? -shell / 2 + 2 : -4,
              width: shell,
              height: shell,
              borderRadius: shell / 2,
              backgroundColor: backdrop,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <IndicatorGlyph indicator={indicator} />
          </View>
        ) : null}
      </View>
    </LeadingSlot>
  );
}

function checksSvg(summary: CheckSummary, color: string): string {
  let inner = "";
  if (summary.state === "passed")
    inner = `<path d="m8.5 12 2.5 2.5 4.5-5" stroke="${color}" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  else if (summary.state === "failed")
    inner = `<path d="m9 9 6 6M15 9l-6 6" stroke="${color}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
  else {
    const filled =
      summary.total === 0 ? 0 : Math.floor((summary.completed / summary.total) * 4) / 4;
    if (filled >= 1) inner = `<circle cx="12" cy="12" r="6" fill="${color}"/>`;
    else if (filled > 0) {
      const angle = filled * 2 * Math.PI;
      const x = (12 + 6 * Math.sin(angle)).toFixed(3);
      const y = (12 - 6 * Math.cos(angle)).toFixed(3);
      const large = filled > 0.5 ? 1 : 0;
      inner = `<path d="M12 12V6A6 6 0 ${large} 1 ${x} ${y}Z" fill="${color}"/>`;
    }
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">` +
    `<circle cx="12" cy="12" r="10" stroke="${color}" stroke-width="2" fill="none"/>${inner}</svg>`
  );
}

export function ChecksGlyph({ summary, color }: { summary: CheckSummary; color: string }) {
  const icon = useMemo(() => ({ svg: checksSvg(summary, color) }), [summary, color]);
  return <Icon icon={icon} size={12} color={color} />;
}
