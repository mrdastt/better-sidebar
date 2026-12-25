import { useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import { isIconName } from "../shared/icons";
import type { Space, SpacesBar as SpacesBarMode } from "../shared/preferences";
import { useHover, useSidebar } from "./context";
import { IconButton } from "./controls";
import { useAskName } from "./dialogs";
import { useGroupActions } from "./group-actions";
import { currentSpace } from "./groups";
import { spaceBarLook } from "./space-bar-model";
import { SpaceEditMenu } from "./space-switcher";
import { useMenu, useOpenMenuSuffix } from "./ui-state";
import { duration, easing, radius, TYPE } from "./ui/tokens";
import { ignoreLiftClick, prefersReducedMotion } from "./web";

const web = Platform.OS === "web";
const still = prefersReducedMotion();
/** Web-only transition styles; native and reduced motion switch at once. */
const css = (style: Record<string, unknown>) => (web && !still ? (style as object) : {});
const GROW = css({
  transitionProperty: "width, opacity, transform",
  transitionDuration: `${duration.quick}ms`,
  transitionTimingFunction: easing.out,
});
/** The bar's side padding and the gap between items. */
const PAD = 8;
const GAP = 2;
const MENU = "spacebar:";

/**
 * The Spaces bar at the bottom of the view, above Paseo's usage bar: All, then each space, then
 * +. Press switches; right-click or long-press edits a space. Dots mode shows dots that grow into
 * icons while the pointer is over the bar; touch always shows icons. Many spaces scroll sideways.
 */
export function SpacesBar({ mode }: { mode: SpacesBarMode }) {
  const { preferences, palette, theme, touch, readOnly, on } = useSidebar();
  const actions = useGroupActions(preferences);
  const ask = useAskName();
  const bar = useHover();
  const { spaces } = preferences.values;
  const active = currentSpace(spaces, on.activeSpace);
  const hovered = bar.hovered && !touch;
  const size = touch ? 40 : 26;
  const items = spaces.map((space) => {
    const look = spaceBarLook(mode, { hasIcon: !!space.icon, active: active?.id === space.id }, { hovered, touch });
    // A resting dot takes less room; it widens as it turns into its icon.
    return { space, look, width: look === "icon" || !space.icon ? size : Math.round(size * 0.7) };
  });
  // Each item's centre from the widths it is growing to, so a name sits over its item even while
  // the dots before it are still widening (react-native-web reports no layout for a pure move).
  const centres: number[] = [];
  let x = PAD;
  for (const width of [size, ...items.map((item) => item.width)]) {
    centres.push(x + width / 2);
    x += width + GAP;
  }
  const [named, setNamed] = useState<{ name: string; centre: number } | null>(null);
  const [labelWidth, setLabelWidth] = useState(0);
  const scrollX = useRef(0);
  const showName = (name: string, index: number) => setNamed({ name, centre: centres[index] - scrollX.current });
  const hideName = () => setNamed(null);
  return (
    <View
      accessibilityRole="toolbar"
      accessibilityLabel="Spaces"
      onPointerEnter={bar.onPointerEnter}
      onPointerLeave={() => {
        bar.onPointerLeave();
        hideName();
      }}
      style={{
        borderTopWidth: 1,
        borderTopColor: theme.colors.border,
        backgroundColor: palette.backdrop,
        paddingVertical: touch ? 4 : 3,
      }}
    >
      {named && !touch ? (
        <View
          pointerEvents="none"
          onLayout={(event) => setLabelWidth(event.nativeEvent.layout.width)}
          style={{
            position: "absolute",
            bottom: "100%",
            left: Math.max(4, named.centre - labelWidth / 2),
            marginBottom: 4,
            paddingHorizontal: 6,
            paddingVertical: 2,
            borderRadius: radius.badge,
            backgroundColor: palette.popover,
            borderWidth: 1,
            borderColor: theme.colors.border,
            zIndex: 10,
          }}
        >
          <Text numberOfLines={1} style={{ color: theme.colors.foreground, fontSize: TYPE.meta.size }}>
            {named.name}
          </Text>
        </View>
      ) : null}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        onScroll={(event) => {
          scrollX.current = event.nativeEvent.contentOffset.x;
          hideName();
        }}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingHorizontal: PAD, gap: GAP, alignItems: "center" }}
      >
        <BarItem
          label="All"
          size={size}
          active={!active}
          onPress={() => actions.setActiveSpace(null)}
          onHoverIn={() => showName("All", 0)}
          onHoverOut={hideName}
        >
          <Icon
            name="Layers"
            size={touch ? 18 : 14}
            color={!active ? theme.colors.foreground : theme.colors.foregroundMuted}
          />
        </BarItem>
        {items.map(({ space, look, width }, index) => (
          <SpaceItem
            key={space.id}
            space={space}
            size={size}
            width={width}
            active={active?.id === space.id}
            look={look}
            onHoverIn={() => showName(space.name, index + 1)}
            onHoverOut={hideName}
          />
        ))}
        {readOnly ? null : (
          <IconButton
            icon="Plus"
            label="New space"
            size={size - 4}
            iconSize={touch ? 18 : 14}
            hoverFill={palette.hover}
            onPress={() => ask({ title: "New space", action: "Create", onSubmit: actions.createSpace })}
          />
        )}
      </ScrollView>
    </View>
  );
}

/**
 * The edit menu of the bar's space whose menu is open. Drawn at the sidebar's root, beside the
 * Space menu: off the web a menu draws in place, and the bar's scroller would clip it.
 */
export function SpacesBarMenu({ close }: { close: () => void }) {
  const { preferences, readOnly } = useSidebar();
  const id = useOpenMenuSuffix(MENU);
  const space = id === null ? undefined : preferences.values.spaces.find((item) => item.id === id);
  return space && !readOnly ? <SpaceEditMenu space={space} close={close} /> : null;
}

function SpaceItem({
  space,
  size,
  width,
  active,
  look,
  onHoverIn,
  onHoverOut,
}: {
  space: Space;
  size: number;
  width: number;
  active: boolean;
  look: "icon" | "dot";
  onHoverIn: () => void;
  onHoverOut: () => void;
}) {
  const { preferences, colors, theme, touch } = useSidebar();
  const actions = useGroupActions(preferences);
  const menu = useMenu(`${MENU}${space.id}`);
  // The phone's sheet opens under the finger: open it once the finger lifts, so the release
  // does not land on the sheet's first row.
  const held = useRef(false);
  const fill = colors.group(space.id, space.color).fill;
  const icon = look === "icon";
  return (
    <BarItem
      label={space.name}
      size={size}
      width={width}
      active={active}
      onPress={() => actions.setActiveSpace(space.id)}
      onLongPress={touch ? () => (held.current = true) : undefined}
      onPressOut={() => {
        if (!held.current) return;
        held.current = false;
        ignoreLiftClick();
        setTimeout(() => menu.show(), 0);
      }}
      // Touch gets the long-press only: Android web also fires contextmenu on a long-press.
      contextMenu={touch ? undefined : menu.contextMenu}
      onHoverIn={onHoverIn}
      onHoverOut={onHoverOut}
    >
      <View
        style={[
          { position: "absolute", width: 8, height: 8, borderRadius: 4, backgroundColor: fill },
          { opacity: icon ? 0 : 1, transform: [{ scale: icon ? 2 : 1 }] },
          GROW,
        ]}
      />
      {space.icon ? (
        <View
          style={[
            { position: "absolute", alignItems: "center", justifyContent: "center" },
            { opacity: icon ? 1 : 0, transform: [{ scale: icon ? 1 : 0.4 }] },
            GROW,
          ]}
        >
          {isIconName(space.icon) ? (
            <Icon name={space.icon} size={touch ? 18 : 14} color={theme.colors.foreground} />
          ) : (
            <Text style={{ fontSize: touch ? 18 : 14, lineHeight: touch ? 22 : 18 }}>{space.icon}</Text>
          )}
        </View>
      ) : null}
    </BarItem>
  );
}

function BarItem({
  label,
  size,
  width = size,
  active,
  onPress,
  onLongPress,
  onPressOut,
  contextMenu,
  onHoverIn,
  onHoverOut,
  children,
}: {
  label: string;
  size: number;
  width?: number;
  active: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  onPressOut?: () => void;
  contextMenu?: object;
  onHoverIn: () => void;
  onHoverOut: () => void;
  children: ReactNode;
}) {
  const { palette, theme, readOnly } = useSidebar();
  const hover = useHover();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      disabled={readOnly}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressOut={onPressOut}
      {...(readOnly ? {} : contextMenu)}
      onHoverIn={() => {
        hover.onHoverIn();
        onHoverIn();
      }}
      onHoverOut={() => {
        hover.onHoverOut();
        onHoverOut();
      }}
      style={({ pressed }) => [
        {
          width,
          height: size,
          borderRadius: radius.r2,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: active
            ? palette.selected
            : pressed || hover.hovered
              ? palette.hover
              : "transparent",
          borderWidth: 1,
          borderColor: active ? theme.colors.border : "transparent",
        },
        GROW,
      ]}
    >
      {children}
    </Pressable>
  );
}
