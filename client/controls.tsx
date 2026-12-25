import type { ReactNode } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useHover, useSidebar } from "./context";
import { useOpenMenu } from "./ui-state";
import { keyboardFocus, MenuPopover } from "./ui/Menu";
import { TOUCH_TARGET, TYPE, radius } from "./ui/tokens";

/** Small controls shared across the view: icon buttons, dots and inline menus. */

/** What a button needs above and below to be a finger's height; sideways only half the gap to its neighbour. */
const tall = (size: number) => Math.max(0, (TOUCH_TARGET - size) / 2);

export function IconButton({
  icon,
  label,
  onPress,
  size,
  iconSize,
  style,
  hoverFill,
  active,
}: {
  icon: string;
  label: string;
  onPress: () => void;
  size: number;
  iconSize: number;
  style?: object;
  hoverFill?: string;
  /** Held down, such as the ⋯ of an open menu. */
  active?: boolean;
}) {
  const { theme, touch } = useSidebar();
  const hover = useHover();
  const slop = touch ? { top: tall(size), bottom: tall(size), left: 2, right: 2 } : 4;
  const lit = hover.hovered || !!active;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={active === undefined ? undefined : { expanded: active }}
      onPress={onPress}
      onHoverIn={hover.onHoverIn}
      onHoverOut={hover.onHoverOut}
      hitSlop={slop}
      style={({ pressed }) => [
        {
          width: size,
          height: size,
          borderRadius: size >= 24 ? 6 : 4,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: lit || pressed ? (hoverFill ?? theme.colors.surface2) : "transparent",
        },
        style,
      ]}
    >
      {/* A browser knows no hitSlop. */}
      {touch && Platform.OS === "web" ? (
        <View style={{ position: "absolute", top: -tall(size), bottom: -tall(size), left: -2, right: -2 }} />
      ) : null}
      <Icon
        name={icon}
        size={iconSize}
        color={lit ? theme.colors.foreground : theme.colors.foregroundMuted}
      />
    </Pressable>
  );
}

/** A filled circle, such as a status or label color. */
export function Dot({
  color,
  size = 6,
  opacity = 1,
}: {
  color: string;
  size?: number;
  opacity?: number;
}) {
  return (
    <View
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, opacity }}
    />
  );
}

/** Every menu item's leading column: one width, so icons, dots and labels line up. */
const MENU_ICON = 16;

/** A color dot for a menu item's icon column. */
export function MenuDot({ color }: { color: string }) {
  return <Dot color={color} size={8} />;
}

/** A menu's card: the floating popover (client/ui/Menu.tsx) at the open menu's anchor. */
export function MenuCard({
  children,
  heading,
  title,
}: {
  children: ReactNode;
  /** Above the rows on desktop (a workspace's tile, title and line 2). */
  heading?: ReactNode;
  /** The phone sheet's one plain line instead, as stock's sheets have. */
  title?: string;
}) {
  const open = useOpenMenu();
  return (
    <MenuPopover anchor={open.anchor} heading={heading} title={title} onDismiss={open.dismiss}>
      {children}
    </MenuPopover>
  );
}

export function MenuItem({
  icon,
  label,
  onPress,
  checked,
  value,
  submenu,
  destructive,
  leading,
  badge,
  strong,
  unavailable,
}: {
  icon?: string;
  label: string;
  /** Why the item has no effect right now: it is dimmed, not pressable, with this line under it. */
  unavailable?: string;
  onPress: () => void;
  checked?: boolean;
  /** A current value shown at the end, for rows that open a sub-page. */
  value?: string;
  submenu?: boolean;
  destructive?: boolean;
  leading?: ReactNode;
  /** A count in the accent color, such as active filters. */
  badge?: number;
  strong?: boolean;
}) {
  const { theme, touch } = useSidebar();
  const hover = useHover();
  const color = destructive ? theme.colors.statusDanger : theme.colors.foreground;
  return (
    <Pressable
      accessibilityRole="menuitem"
      accessibilityLabel={label}
      accessibilityState={
        checked === undefined ? { disabled: !!unavailable } : { checked, disabled: !!unavailable }
      }
      accessibilityHint={unavailable}
      disabled={!!unavailable}
      onPress={onPress}
      onHoverIn={hover.onHoverIn}
      onHoverOut={hover.onHoverOut}
      style={(state) => {
        const { pressed, focused } = state as { pressed: boolean; focused?: boolean };
        const ring = !!focused && keyboardFocus();
        return {
          // One height for every one-line item; a reason adds its line.
          minHeight: touch ? 44 : unavailable ? 40 : 30,
          paddingHorizontal: 8,
          paddingVertical: 4,
          borderRadius: radius.chip,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          backgroundColor:
            (!unavailable && (pressed || hover.hovered)) || ring ? theme.colors.surface2 : "transparent",
          outlineStyle: "none",
          boxShadow: ring ? `inset 0 0 0 1px ${theme.colors.border}` : undefined,
        } as object;
      }}
    >
      <View
        style={{
          width: MENU_ICON,
          alignItems: "center",
          justifyContent: "center",
          opacity: unavailable ? 0.5 : 1,
        }}
      >
        {leading ??
          (icon ? (
            <Icon name={icon} size={touch ? 14 : 15} color={destructive ? color : theme.colors.foregroundMuted} />
          ) : null)}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          numberOfLines={1}
          style={{
            color,
            // Stock's phone sheet: 14 px text.
            fontSize: touch ? 14 : 13,
            lineHeight: TYPE.row.line,
            fontWeight: strong ? "600" : "400",
            opacity: unavailable ? 0.5 : 1,
          }}
        >
          {label}
        </Text>
        {unavailable ? (
          <Text
            numberOfLines={1}
            style={{ color: theme.colors.foregroundMuted, fontSize: TYPE.micro.size, lineHeight: TYPE.micro.line }}
          >
            {unavailable}
          </Text>
        ) : null}
      </View>
      {badge ? <CountBadge count={badge} /> : null}
      {value ? (
        <Text
          numberOfLines={1}
          style={{ color: theme.colors.foregroundMuted, fontSize: TYPE.meta.size, maxWidth: 110 }}
        >
          {value}
        </Text>
      ) : null}
      {checked ? <Icon name="Check" size={14} color={theme.colors.foreground} /> : null}
      {submenu ? <Icon name="ChevronRight" size={14} color={theme.colors.foregroundMuted} /> : null}
    </Pressable>
  );
}

export function MenuSeparator() {
  const { theme, touch } = useSidebar();
  // Stock's phone sheet has no rules between its rows.
  if (touch) return null;
  return (
    <View
      style={{
        height: 1,
        marginVertical: 4,
        marginHorizontal: -4,
        backgroundColor: theme.colors.border,
      }}
    />
  );
}

/** A small round count in the accent color, such as the number of active filters. */
export function CountBadge({ count, ring }: { count: number; ring?: string }) {
  const { theme } = useSidebar();
  return (
    <View
      style={{
        minWidth: 14,
        height: 14,
        paddingHorizontal: 3,
        borderRadius: radius.control,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: theme.colors.accent,
        ...(ring
          ? { borderWidth: 2, borderColor: ring, minWidth: 18, height: 18, borderRadius: 9 }
          : null),
      }}
    >
      <Text style={{ color: theme.colors.accentForeground, fontSize: TYPE.monogram.size, fontWeight: "700" }}>
        {String(count)}
      </Text>
    </View>
  );
}

export function MenuBack({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <>
      <MenuItem icon="ChevronLeft" label={title} onPress={onPress} strong />
      <MenuSeparator />
    </>
  );
}

export function MenuNote({ text, error }: { text: string; error?: boolean }) {
  const { theme } = useSidebar();
  return (
    <Text
      style={{
        color: error ? theme.colors.statusDanger : theme.colors.foregroundMuted,
        fontSize: TYPE.meta.size,
        lineHeight: TYPE.meta.line,
        paddingHorizontal: 12,
        paddingVertical: 4,
      }}
    >
      {text}
    </Text>
  );
}

const GUIDE_WIDTH = { off: 0, thin: 1, thick: 2 } as const;

/**
 * A parent's children, one level in, on a neutral guide line under the parent's leading slot
 * (`x` from the left edge), 2 px short of the top and bottom.
 */
export function Guided({ x, children }: { x?: number; children: ReactNode }) {
  const { palette, preferences, metrics } = useSidebar();
  const at = x ?? metrics.guideX;
  const width = GUIDE_WIDTH[preferences.values.appearance.guides];
  return (
    <View>
      <View style={{ paddingLeft: metrics.indent }}>
        {children}
      </View>
      {width > 0 ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: at - width / 2,
            width,
            top: 2,
            bottom: 2,
            backgroundColor: palette.guide,
          }}
        />
      ) : null}
    </View>
  );
}

/** A row that failed to draw (client/row-boundary.tsx): its name, muted, and nothing to press. */
export function BrokenRow({ name }: { name: string }) {
  const { theme, metrics } = useSidebar();
  return (
    <View style={{ minHeight: metrics.rowMinHeight, justifyContent: "center", paddingLeft: 32, paddingRight: 8 }}>
      {/* In line with the titles around it, past their mark or tile. */}
      <Text numberOfLines={1} style={{ color: theme.colors.foregroundMuted, fontSize: metrics.font.row }}>
        {name}
      </Text>
    </View>
  );
}
