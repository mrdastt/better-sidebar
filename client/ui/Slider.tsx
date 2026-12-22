import { useRef, useState } from "react";
import { PanResponder, Platform, Text, View, type LayoutChangeEvent } from "react-native";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { duration, easing, font, radius, space, tabular, TOUCH_TARGET } from "./tokens";

type Theme = PluginSurfaceProps["theme"];

/**
 * A value on a track: drag the thumb or anywhere on the track (mouse and touch, tracking 1:1),
 * or use the arrow keys, Home and End once focused. The value label sits at the right. The
 * touch area is 44 tall whatever the track's thickness. The SDK has no slider, so this is ours.
 */
export function Slider({
  theme,
  label,
  value,
  min,
  max,
  step,
  format = String,
  onChange,
}: {
  theme: Theme;
  /** For screen readers. */
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format?: (value: number) => string;
  onChange: (value: number) => void;
}) {
  const width = useRef(0);
  const [dragging, setDragging] = useState<number | null>(null);
  // Keyboard focus only (focus-visible on web): the ring sits on the thumb, not the browser's box.
  const [focused, setFocused] = useState(false);
  const focusProps = {
    onFocus: (event: { target?: unknown }) => {
      const target = event.target as { matches?: (query: string) => boolean } | undefined;
      setFocused(target?.matches?.(":focus-visible") ?? true);
    },
    onBlur: () => setFocused(false),
  };
  const shown = dragging ?? value;
  const snap = (raw: number) => Math.min(max, Math.max(min, Math.round(raw / step) * step));
  const at = (x: number) => snap(min + (Math.max(0, Math.min(width.current, x)) / (width.current || 1)) * (max - min));
  const latest = useRef(value);
  latest.current = shown;
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => setDragging(at(event.nativeEvent.locationX)),
      onPanResponderMove: (event) => setDragging(at(event.nativeEvent.locationX)),
      onPanResponderRelease: () => {
        onChangeRef.current(latest.current);
        setDragging(null);
      },
      onPanResponderTerminate: () => setDragging(null),
    }),
  ).current;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const fraction = (shown - min) / (max - min);
  const keys = (event: { nativeEvent: { key?: string }; preventDefault?: () => void }) => {
    const key = event.nativeEvent.key;
    const next =
      key === "ArrowRight" || key === "ArrowUp"
        ? value + step
        : key === "ArrowLeft" || key === "ArrowDown"
          ? value - step
          : key === "Home"
            ? min
            : key === "End"
              ? max
              : null;
    if (next === null) return;
    event.preventDefault?.();
    onChange(snap(next));
  };
  const thumb = 18;
  const web = Platform.OS === "web";
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.s3, minWidth: 200 }}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ min, max, now: shown, text: format(shown) }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(event) =>
          onChange(snap(value + (event.nativeEvent.actionName === "increment" ? step : -step)))
        }
        {...({ focusable: true, tabIndex: 0, onKeyDown: keys, ...focusProps } as object)}
        onLayout={(event: LayoutChangeEvent) => (width.current = event.nativeEvent.layout.width)}
        {...responder.panHandlers}
        style={{ flex: 1, height: TOUCH_TARGET, justifyContent: "center", ...(web ? ({ cursor: "pointer", touchAction: "none", outlineStyle: "none" } as object) : null) }}
      >
        <View pointerEvents="none" style={{ height: 4, borderRadius: 2, backgroundColor: theme.colors.surface2 }}>
          <View style={{ width: `${fraction * 100}%`, height: 4, borderRadius: 2, backgroundColor: theme.colors.accent }} />
        </View>
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: `${fraction * 100}%`,
            marginLeft: -thumb / 2,
            width: thumb,
            height: thumb,
            borderRadius: thumb / 2,
            backgroundColor: theme.colors.foreground,
            borderWidth: focused ? 2 : 1,
            borderColor: focused ? theme.colors.accent : theme.colors.border,
            ...(web && focused ? ({ boxShadow: `0 0 0 2px ${theme.colors.accent}` } as object) : null),
            transform: [{ scale: dragging === null ? 1 : 1.12 }],
            ...(web
              ? ({ transitionProperty: "transform", transitionDuration: `${duration.press}ms`, transitionTimingFunction: easing.out } as object)
              : null),
          }}
        />
      </View>
      <Text
        style={{
          ...font("label"),
          ...tabular,
          minWidth: 40,
          textAlign: "right",
          color: theme.colors.foreground,
          borderRadius: radius.r1,
        }}
      >
        {format(shown)}
      </Text>
    </View>
  );
}
