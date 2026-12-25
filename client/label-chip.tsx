import { useEffect, useRef } from "react";
import { Text, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import { isIconName } from "../shared/icons";
import { resolveLabel, rowLabels, type ResolvedLabel } from "../shared/label-look";
import { labelColor } from "./colors";
import { useSidebar } from "./context";
import { withAlpha, type SidebarPalette } from "./palette";
import { FONT_TINY, TYPE, radius } from "./ui/tokens";

/** Label chips: Tag, Outline, Text and Dot, each neutral or in its chosen colour. */

interface Ink {
  text: string;
  fill: string;
  border: string;
  dot: string;
}

/** Stock's label colour: violet text on a 10% violet tint (identityForeground, identityTint). */
const STOCK_LABEL = { dark: "#a392d5", light: "#6d49b5", tint: "#7a6aa81a" };

/**
 * The colours of one label: its chosen colour's readable tone, or, with none, stock's violet
 * under Paseo's colours and the neutral tag colours under the others.
 */
export function inkOf(label: ResolvedLabel, palette: SidebarPalette, muted: string, stock = false): Ink {
  if (!label.color && stock && label.style !== "dot") {
    const text = palette.dark ? STOCK_LABEL.dark : STOCK_LABEL.light;
    return { text, fill: STOCK_LABEL.tint, border: withAlpha(text, 0.55), dot: text };
  }
  if (!label.color)
    return {
      text: label.style === "dot" ? muted : palette.tagText,
      fill: palette.tagFill,
      border: withAlpha(muted, 0.55),
      dot: palette.extraMuted,
    };
  const color = labelColor(label.color, palette.dark);
  return {
    text: label.style === "dot" ? muted : color.text,
    fill: color.tint,
    border: withAlpha(color.text, 0.55),
    dot: color.fill,
  };
}

function LabelChip({ label, size = "row" }: { label: ResolvedLabel; size?: "row" | "card" }) {
  const { palette, theme, metrics, preferences } = useSidebar();
  const stock = preferences.values.appearance.preset === "paseo";
  const ink = inkOf(label, palette, theme.colors.foregroundMuted, stock);
  const boxed = label.style === "tag" || label.style === "outline";
  const card = size === "card";
  // Stock draws labels at the second line's size, regular weight.
  const fontSize = card ? FONT_TINY : stock ? metrics.font.meta : metrics.font.micro - (metrics.paseo ? 0 : 0.5);
  const chipHeight = card ? 14 : metrics.line.meta;
  const textHeight = label.style === "outline" ? chipHeight - 2 : chipHeight;
  return (
    <View
      accessibilityLabel={`Label ${label.name}`}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: label.style === "dot" ? 4 : 3,
        height: chipHeight,
        paddingHorizontal: boxed ? (card ? 4 : 5) : 0,
        borderRadius: radius.r1,
        backgroundColor: label.style === "tag" ? ink.fill : "transparent",
        borderWidth: label.style === "outline" ? 1 : 0,
        borderColor: ink.border,
        flexShrink: 1,
        minWidth: 0,
      }}
    >
      {label.style === "dot" ? (
        <View style={{ width: card ? 5 : 6, height: card ? 5 : 6, borderRadius: 3, backgroundColor: ink.dot }} />
      ) : null}
      {label.icon ? (
        isIconName(label.icon) ? (
          <Icon name={label.icon} size={card ? 9 : 10} color={ink.text} />
        ) : (
          <Text style={{ fontSize: TYPE.monogram.size }}>{label.icon}</Text>
        )
      ) : null}
      <Text
        numberOfLines={1}
        style={{
          color: ink.text,
          fontSize,
          fontWeight: stock ? "400" : "500",
          // The outline's 1 px border takes 2 px of the height: the text box fills what is left so
          // the name sits centred in the border.
          lineHeight: textHeight,
          height: textHeight,
          flexShrink: 1,
        }}
      >
        {label.name}
      </Text>
    </View>
  );
}

/** Labels laid out in a line: pills 3 px apart, text and dot labels 5 px apart. */
export function LabelLine({ labels, size }: { labels: readonly ResolvedLabel[]; size?: "row" | "card" }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "nowrap", minWidth: 0, flexShrink: 1 }}>
      {labels.map((label, index) => {
        const previous = labels[index - 1];
        const loose = previous && (previous.style === "text" || previous.style === "dot") && (label.style === "text" || label.style === "dot");
        return (
          <View key={label.key} style={{ marginLeft: index === 0 ? 0 : loose ? 5 : 3, flexShrink: 1, minWidth: 0 }}>
            <LabelChip label={label} size={size} />
          </View>
        );
      })}
    </View>
  );
}

export function useResolvedLabels(names: readonly string[]): ResolvedLabel[] {
  const { preferences, on } = useSidebar();
  return names.map((name) => resolveLabel(name, preferences.values, on.labels));
}

/**
 * The labels on a row's first line: two, then "+N" in faint text. Hovering them for a moment
 * opens `card` (every label and the row's details) under the row.
 */
export function RowLabels({
  names,
  onCard,
  inline = false,
}: {
  names: readonly string[];
  /** On the title line (Right side), 20 tall; otherwise on line 2, 16 tall as stock. */
  inline?: boolean;
  /** Called with true when the hover card should show, false when it should hide. */
  onCard?: (shown: boolean) => void;
}) {
  const { palette, metrics, pointer, preferences } = useSidebar();
  const labels = useResolvedLabels(names);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  if (labels.length === 0) return null;
  // Under Paseo's colours every label shows, as stock; the others keep two and "+N".
  const { shown, more } =
    preferences.values.appearance.preset === "paseo" ? { shown: labels, more: 0 } : rowLabels(labels);
  const hover =
    pointer && onCard
      ? {
          onPointerEnter: () => {
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => onCard(true), 350);
          },
          onPointerLeave: () => {
            if (timer.current) clearTimeout(timer.current);
            onCard(false);
          },
        }
      : {};
  return (
    <View
      {...hover}
      style={{ flexDirection: "row", alignItems: "center", gap: 3, flexShrink: 1, minWidth: 0, height: inline ? metrics.line.row : metrics.line.meta }}
    >
      <LabelLine labels={shown} />
      {more > 0 ? (
        <Text
          style={{
            color: palette.extraMuted,
            fontSize: metrics.font.meta,
            fontVariant: ["tabular-nums"],
            paddingHorizontal: 4,
          }}
        >
          {`+${more}`}
        </Text>
      ) : null}
    </View>
  );
}
