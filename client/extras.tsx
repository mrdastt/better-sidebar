import { createContext, useContext, type ReactNode } from "react";
import type { WorkspaceIndicator } from "./model";
import type { WorkspaceRef } from "@getpaseo/plugin/client";
import { Platform, Pressable, Text, View, type ViewStyle } from "react-native";
import { useHover, useSidebar } from "./context";
import { Guided } from "./controls";
import { IndicatorGlyph, LeadingSlot } from "./indicators";
import type { RowList } from "./layout";
import { QUICK_INDICATOR, STATUS_LABEL, quickCount, toggled } from "./model";
import { Chevron, FadeIn, Fold, hoverTransition } from "./motion";
import { useToggleExpanded } from "./ui-state";
import { prefersReducedMotion } from "./web";
import { duration, easing, TYPE } from "./ui/tokens";
import { QUICK_FILTERS, type QuickFilter } from "../shared/preferences";

const still = prefersReducedMotion();

/** The Sidebar page's extras: Status chips, the Older fold and Sticky headers (the Inbox strip is in inbox.tsx). */

/** A quiet tabular count. A new value fades in where the old one was. */
export function Count({ value }: { value: number }) {
  const { palette, metrics } = useSidebar();
  return (
    <FadeIn key={value}>
    <Text
      style={{
        color: palette.extraMuted,
        fontSize: metrics.font.meta,
        fontWeight: "500",
        fontVariant: ["tabular-nums"],
      }}
    >
      {value}
    </Text>
    </FadeIn>
  );
}

/**
 * Counts of running, waiting and failed workspaces beside the Workspaces heading. Each chip
 * toggles its quick filter; a chip that is on keeps the selected fill.
 */
export function StatusChips({
  counts,
  onBeforeFilter,
}: {
  counts: ReadonlyMap<WorkspaceIndicator, number>;
  /** Called before a chip changes the filter, so the list can keep its scroll position. */
  onBeforeFilter?: () => void;
}) {
  const { preferences, readOnly } = useSidebar();
  const active = preferences.values.quickFilter;
  const chips = CHIP_ORDER.filter(
    (quick) => quickCount(quick, counts) > 0 || active.includes(quick),
  );
  if (chips.length === 0) return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 3, marginRight: 2 }}>
      {chips.map((quick) => (
        <StatusChip
          key={quick}
          quick={quick}
          count={quickCount(quick, counts)}
          on={active.includes(quick)}
          onPress={
            readOnly
              ? undefined
              : () => {
                  onBeforeFilter?.();
                  preferences.update((values) => ({
                    quickFilter: toggled(values.quickFilter, quick),
                  }));
                }
          }
        />
      ))}
    </View>
  );
}

const CHIP_ORDER: readonly QuickFilter[] = ["running", ...QUICK_FILTERS.filter((q) => q !== "running")];

function StatusChip({
  quick,
  count,
  on,
  onPress,
}: {
  quick: QuickFilter;
  count: number;
  on: boolean;
  onPress?: () => void;
}) {
  const { palette, metrics } = useSidebar();
  const hover = useHover();
  const indicator = QUICK_INDICATOR[quick];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${count} ${STATUS_LABEL[indicator].toLowerCase()}`}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      onHoverIn={hover.onHoverIn}
      onHoverOut={hover.onHoverOut}
      style={{
        height: 18,
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingLeft: 5,
        paddingRight: 6,
        borderRadius: 9,
        backgroundColor: on || hover.hovered ? palette.selected : palette.tagFill,
        ...hoverTransition,
      }}
    >
      <View style={{ width: 8, alignItems: "center", justifyContent: "center" }}>
        <IndicatorGlyph indicator={indicator} small />
      </View>
      <Text
        style={{
          color: palette.text2,
          fontSize: metrics.font.meta,
          fontWeight: "500",
          fontVariant: ["tabular-nums"],
        }}
      >
        {count}
      </Text>
    </Pressable>
  );
}

/**
 * A project's idle workspaces older than the Older cut-off, folded behind one quiet "Older" row
 * with their count. Open for this session only, like Show more.
 */
export function OlderFold({
  older,
  row,
}: {
  older: NonNullable<RowList<WorkspaceRef>["older"]>;
  row: (reference: WorkspaceRef) => ReactNode;
}) {
  const { theme, palette, metrics } = useSidebar();
  const hover = useHover();
  const toggle = useToggleExpanded();
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Older, ${older.rows.length} ${older.rows.length === 1 ? "workspace" : "workspaces"}`}
        accessibilityState={{ expanded: older.open }}
        onPress={() => toggle(older.key)}
        onHoverIn={hover.onHoverIn}
        onHoverOut={hover.onHoverOut}
        style={{
          minHeight: metrics.rowMinHeight,
          marginBottom: metrics.rowGap,
          paddingLeft: 8,
          paddingRight: metrics.paseo ? 12 : 8,
          borderRadius: metrics.rowRadius,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          backgroundColor: hover.hovered ? palette.hover : "transparent",
          ...hoverTransition,
        }}
      >
        <LeadingSlot>
          <Chevron open={older.open} color={palette.chevron} />
        </LeadingSlot>
        <Text
          style={{
            flex: 1,
            color: hover.hovered ? theme.colors.foreground : theme.colors.foregroundMuted,
            fontSize: metrics.font.meta + 1,
            lineHeight: TYPE.row.line,
          }}
        >
          Older
        </Text>
        <Count value={older.rows.length} />
      </Pressable>
      <Fold open={older.open}>
        <Guided>{older.rows.map(row)}</Guided>
      </Fold>
    </View>
  );
}

/**
 * Sticky headers: a heading stays at the top of the list while its rows scroll under it, on its
 * backdrop. `top` stacks a project header under its machine heading. Web only; native lists
 * scroll as before.
 */
export function stickyStyle(top: number, backdrop: string, layer: number): ViewStyle {
  if (Platform.OS !== "web") return {};
  // react-native-web passes "sticky" through; React Native's own types do not list it.
  return {
    position: "sticky" as ViewStyle["position"],
    top,
    zIndex: layer,
    backgroundColor: backdrop,
    // The pinned Inbox bar coming or going moves stuck headers down or up, never at a jump.
    ...(still
      ? null
      : ({
          transitionProperty: "top",
          transitionDuration: `${duration.quick}ms`,
          transitionTimingFunction: easing.out,
        } as object)),
  };
}

/**
 * How far below the top headers stick: the height of the pinned Inbox bar while the strip has
 * something in it, so headers stack under the bar, never under or over it.
 */
export const StickyBase = createContext(0);

/** stickyStyle, offset below the pinned Inbox bar. */
export function useStickyStyle() {
  const base = useContext(StickyBase);
  return (top: number, backdrop: string, layer: number) => stickyStyle(top + base, backdrop, layer);
}

/** Height of a machine heading, which a sticky project header sits below. */
export function hostHeadingHeight(badge: boolean, rowHeight: number, touch: boolean): number {
  return badge ? rowHeight : touch ? 38 : 28;
}
