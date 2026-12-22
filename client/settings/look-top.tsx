import { useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { Icon, SettingsRow, SettingsSection } from "@getpaseo/plugin/client/ui";
import {
  LABEL_STYLES,
  PRESETS,
  type LabelStyle,
  type Preset,
  type ProjectColor,
} from "../../shared/preferences";
import { colorFor, labelColor } from "../colors";
import { makePalette, withAlpha } from "../palette";
import type { Preferences } from "../preferences";
import { cardGrid, font, radius, space, TOUCH_TARGET, ink, FONT_TINY } from "../ui/tokens";

type Theme = PluginSurfaceProps["theme"];

const PRESET_NAMES: Record<Preset, string> = {
  soft: "Soft",
  paseo: "Paseo",
  mono: "Mono",
  vivid: "Vivid",
  warm: "Warm",
  cool: "Cool",
  muted: "Muted",
};

/** The sample tiles on each colour card: four, so they always fit inside the card's padding. */
const SAMPLE: { letter: string; color: ProjectColor }[] = [
  { letter: "M", color: "emerald" },
  { letter: "P", color: "violet" },
  { letter: "S", color: "pink" },
  { letter: "H", color: "amber" },
];

/** Colours: one card per preset, the picked one ringed in the accent with a check. */
export function PresetCards({
  preferences,
  theme,
  touch,
}: {
  preferences: Preferences;
  theme: Theme;
  touch: boolean;
}) {
  const { dark } = makePalette(theme);
  const current = preferences.values.appearance.preset;
  // Equal columns from the grid's own width: 4, or 2 when narrow; the last row never stretches.
  // Cards take a share of the grid (not pixels), so their width never feeds back into the grid's.
  const [width, setWidth] = useState(0);
  const columns = width > 0 && width < cardGrid.narrowBelow ? cardGrid.narrowColumns : cardGrid.columns;
  const cardWidth =
    Platform.OS === "web"
      ? `calc(${100 / columns}% - ${(cardGrid.gap * (columns - 1)) / columns}px)`
      : Math.floor((width - cardGrid.gap * (columns - 1)) / columns);
  const pick = (preset: Preset) =>
    preferences.update((values) => ({ appearance: { ...values.appearance, preset } }));
  return (
    <SettingsSection title="Colours">
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="Colours"
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={{ width: "100%", flexDirection: "row", flexWrap: "wrap", gap: cardGrid.gap, opacity: width > 0 ? 1 : 0 }}
      >
        {PRESETS.map((preset) => {
          const on = preset === current;
          return (
            <Pressable
              key={preset}
              accessibilityRole="radio"
              accessibilityLabel={PRESET_NAMES[preset]}
              accessibilityState={{ selected: on }}
              onPress={() => pick(preset)}
              style={(state) => ({
                width: cardWidth as number,
                minHeight: touch ? TOUCH_TARGET + space.s4 : undefined,
                paddingTop: space.s3,
                paddingHorizontal: space.s3,
                paddingBottom: space.s2,
                borderRadius: radius.r3,
                overflow: "hidden",
                borderWidth: on ? 1.5 : 1,
                borderColor: on ? theme.colors.accent : theme.colors.border,
                backgroundColor:
                  (state as { hovered?: boolean }).hovered && !on
                    ? theme.colors.surface1
                    : theme.colors.surface0,
              })}
            >
              <View style={{ flexDirection: "row", gap: space.s1 }}>
                {SAMPLE.map((tile, index) => {
                  const color = colorFor(tile.color, preset, dark);
                  return (
                    <View
                      key={index}
                      style={{
                        width: 14,
                        height: 14,
                        borderRadius: radius.r1,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: color.fill,
                        ...(dark ? null : { borderWidth: 1, borderColor: ink.edge }),
                      }}
                    >
                      <Text
                        style={{
                          color: color.ink,
                          ...font("monogram"),
                          lineHeight: dark ? 14 : 12,
                        }}
                      >
                        {tile.letter}
                      </Text>
                    </View>
                  );
                })}
              </View>
              <View
                style={{
                  marginTop: space.s2,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <Text numberOfLines={1} style={{ ...font("label"), color: theme.colors.foreground }}>
                  {PRESET_NAMES[preset]}
                </Text>
                {on ? <Icon name="Check" size={13} color={theme.colors.accent} /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </SettingsSection>
  );
}

const STYLE_NAMES: Record<LabelStyle, string> = {
  tag: "Tag",
  outline: "Outline",
  text: "Text",
  dot: "Dot",
};

/** A small sample of a label style: "review" neutral for Tag, "idea" in amber for the rest. */
function StyleSample({ style, theme }: { style: LabelStyle; theme: Theme }) {
  const palette = makePalette(theme);
  const amber = labelColor("amber", palette.dark);
  const neutral = style === "tag";
  const text = neutral ? palette.tagText : style === "dot" ? theme.colors.foregroundMuted : amber.text;
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
        height: 15,
        paddingHorizontal: style === "tag" || style === "outline" ? 4 : 0,
        borderRadius: radius.r1,
        backgroundColor: style === "tag" ? palette.tagFill : "transparent",
        borderWidth: style === "outline" ? 1 : 0,
        borderColor: withAlpha(amber.text, 0.55),
      }}
    >
      {style === "dot" ? (
        <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: amber.fill }} />
      ) : null}
      <Text style={{ color: text, fontSize: FONT_TINY, fontWeight: "500" }}>
        {neutral ? "review" : "idea"}
      </Text>
    </View>
  );
}

/** Four label styles side by side, each with a sample above its name; the picked one raised. */
function LabelStylePicker({
  theme,
  value,
  onChange,
  label = "Label style",
}: {
  theme: Theme;
  value: LabelStyle;
  onChange: (style: LabelStyle) => void;
  label?: string;
}) {
  const palette = makePalette(theme);
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", gap: 4 }}>
      {LABEL_STYLES.map((style) => {
        const on = style === value;
        return (
          <Pressable
            key={style}
            accessibilityRole="radio"
            accessibilityLabel={STYLE_NAMES[style]}
            accessibilityState={{ selected: on }}
            onPress={() => onChange(style)}
            style={{
              alignItems: "center",
              gap: 3,
              paddingTop: 4,
              paddingHorizontal: 6,
              paddingBottom: 3,
              borderRadius: radius.control,
              backgroundColor: on ? palette.selected : "transparent",
            }}
          >
            <StyleSample style={style} theme={theme} />
            <Text
              style={{
                fontSize: FONT_TINY,
                color: on ? theme.colors.foreground : palette.extraMuted,
              }}
            >
              {STYLE_NAMES[style]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The default label style, as a settings row. */
export function LabelStyleRow({ preferences, theme }: { preferences: Preferences; theme: Theme }) {
  return (
    <SettingsRow label="Label style" hint="How labels without a style of their own are drawn.">
      <LabelStylePicker
        theme={theme}
        value={preferences.values.appearance.tagStyle}
        onChange={(tagStyle) =>
          preferences.update((current) => ({ appearance: { ...current.appearance, tagStyle } }))
        }
      />
    </SettingsRow>
  );
}
