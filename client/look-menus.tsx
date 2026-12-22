import { ICON_CHOICES, isIconName, parseIcon } from "../shared/icons";
import { Pressable, View } from "react-native";
import {
  isCustomColor,
  LABEL_STYLES,
  parseHexColor,
  type ColorChoice,
  type HostColor,
  type LabelStyle,
  type ProjectColor,
} from "../shared/preferences";
import { useSidebar } from "./context";
import { radius, space } from "./ui/tokens";
import { MenuBack, MenuCard, MenuDot, MenuItem } from "./controls";
import { useAskName } from "./dialogs";
import { capitalize } from "./model";

/** Menu pages shared by machine, project and group headers: a colour grid and an icon list. */

/**
 * Automatic, the colours as one grid of swatches, and Custom... (a typed #rrggbb with a live
 * swatch). Picking closes the menu.
 */
export function ColorPage({
  choices,
  current,
  fillOf,
  onPick,
  back,
  close,
  autoLabel = "Automatic",
}: {
  /** The name of the "auto" choice; labels call it None. */
  autoLabel?: string;
  choices: readonly ProjectColor[];
  current: ColorChoice | HostColor | "auto";
  /** The swatch shown for a choice, and for Automatic. */
  fillOf: (choice: ColorChoice | "auto") => string;
  onPick: (choice: ColorChoice | "auto") => void;
  back: () => void;
  close: () => void;
}) {
  const { theme, touch } = useSidebar();
  const ask = useAskName();
  const pick = (choice: ColorChoice | "auto") => {
    onPick(choice);
    close();
  };
  const swatch = touch ? 28 : 20;
  const custom = isCustomColor(current);
  return (
    <MenuCard>
      <MenuBack title="Colour" onPress={back} />
      <MenuItem
        label={autoLabel}
        checked={current === "auto"}
        leading={<MenuDot color={fillOf("auto")} />}
        onPress={() => pick("auto")}
      />
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="Colours"
        style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s1, padding: space.s2 }}
      >
        {choices.map((choice) => {
          const selected = current === choice;
          return (
            <Pressable
              key={choice}
              accessibilityRole="radio"
              accessibilityLabel={capitalize(choice)}
              accessibilityState={{ selected }}
              onPress={() => pick(choice)}
              style={({ pressed }) => ({
                width: swatch + 8,
                height: swatch + 8,
                borderRadius: radius.r2,
                borderWidth: 2,
                borderColor: selected ? theme.colors.foreground : "transparent",
                alignItems: "center",
                justifyContent: "center",
                opacity: pressed ? 0.8 : 1,
              })}
            >
              <View style={{ width: swatch, height: swatch, borderRadius: radius.r1, backgroundColor: fillOf(choice) }} />
            </Pressable>
          );
        })}
      </View>
      <MenuItem
        icon="Pipette"
        label="Custom..."
        checked={custom}
        value={custom ? current : undefined}
        leading={custom ? <MenuDot color={current} /> : undefined}
        onPress={() => {
          close();
          ask({
            title: "Custom colour",
            placeholder: "#rrggbb",
            action: "Set",
            initial: custom ? current : "",
            validate: parseHexColor,
            preview: (hex) => (
              <View
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: radius.r1,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  backgroundColor: hex ?? "transparent",
                }}
              />
            ),
            onSubmit: (hex) => onPick(hex as ColorChoice),
          });
        }}
      />
    </MenuCard>
  );
}

/** The set icons, "Emoji...", and None (the initial). */
export function IconPage({
  current,
  onPick,
  back,
  close,
}: {
  current: string | undefined;
  onPick: (icon: string | undefined) => void;
  back: () => void;
  close: () => void;
}) {
  const ask = useAskName();
  return (
    <MenuCard>
      <MenuBack title="Icon" onPress={back} />
      {ICON_CHOICES.map((choice) => (
        <MenuItem
          key={choice.name}
          icon={choice.name}
          label={choice.label}
          checked={current === choice.name}
          onPress={() => {
            onPick(choice.name);
            close();
          }}
        />
      ))}
      <MenuItem
        icon="Smile"
        label="Emoji..."
        checked={current !== undefined && !isIconName(current)}
        onPress={() => {
          close();
          ask({
            title: "Emoji",
            placeholder: "One emoji",
            action: "Set",
            validate: parseIcon,
            onSubmit: onPick,
          });
        }}
      />
      <MenuItem
        icon="X"
        label="None"
        checked={current === undefined}
        onPress={() => {
          onPick(undefined);
          close();
        }}
      />
    </MenuCard>
  );
}

/** The default style, then the four label styles; picking closes the menu. */
export function LabelStylePage({
  current,
  defaultStyle,
  onPick,
  back,
  close,
}: {
  current: LabelStyle | "default";
  defaultStyle: LabelStyle;
  onPick: (style: LabelStyle | "default") => void;
  back: () => void;
  close: () => void;
}) {
  return (
    <MenuCard>
      <MenuBack title="Style" onPress={back} />
      {(["default", ...LABEL_STYLES] as const).map((style) => (
        <MenuItem
          key={style}
          label={style === "default" ? `Default (${capitalize(defaultStyle)})` : capitalize(style)}
          checked={current === style}
          onPress={() => {
            onPick(style);
            close();
          }}
        />
      ))}
    </MenuCard>
  );
}
