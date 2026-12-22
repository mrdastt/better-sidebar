import { Pressable, Text, View } from "react-native";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { SettingsSection } from "@getpaseo/plugin/client/ui";
import { LAYOUT_PRESETS, type LayoutPreset } from "../../shared/preferences";
import { forgetPresetTweaks, PRESET_INFO, presetChanged, presetPatch } from "../../shared/presets";
import { makeColors, autoColorName } from "../colors";
import { makePalette } from "../palette";
import type { Preferences } from "../preferences";
import { font, radius, space, STOCK_MARKS_DARK, TOUCH_TARGET } from "../ui/tokens";
import { RunningArc } from "../motion";

type Theme = PluginSurfaceProps["theme"];

/**
 * Where to start (the page's moment): one card per preset, each a miniature of the sidebar it
 * makes, drawn in the user's theme and tile colours. One press sets view, features and look; a
 * later tweak marks the card Changed, with a way back. Each preset keeps its tweaks while another
 * is in use; Reset on its card forgets them.
 */
export function PresetPicker({ preferences, theme, touch }: { preferences: Preferences; theme: Theme; touch: boolean }) {
  const { values, update } = preferences;
  const changed = presetChanged(values);
  const apply = (preset: LayoutPreset, fresh = false) => update((current) => presetPatch(preset, current, fresh));
  return (
    <SettingsSection title="Start from">
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s3 }}>
        {LAYOUT_PRESETS.map((preset) => {
          const selected = values.layoutPreset === preset;
          const tweaked = selected ? changed : !!values.presetTweaks[preset];
          return (
            <Pressable
              key={preset}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`${PRESET_INFO[preset].name}: ${PRESET_INFO[preset].description}`}
              onPress={() => apply(preset)}
              style={({ pressed }) => ({
                flexGrow: 1,
                flexBasis: touch ? 150 : 170,
                maxWidth: touch ? undefined : 260,
                padding: space.s3,
                gap: space.s2,
                borderRadius: radius.r3,
                borderWidth: selected ? 1.5 : 1,
                borderColor: selected ? theme.colors.accent : theme.colors.border,
                backgroundColor: theme.colors.surface1,
                transform: [{ scale: pressed ? 0.97 : 1 }],
              })}
            >
              <Miniature preset={preset} theme={theme} preferences={preferences} />
              <View style={{ gap: 2, minHeight: TOUCH_TARGET - space.s2 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: space.s2 }}>
                  <Text style={{ ...font("heading"), color: theme.colors.foreground }}>{PRESET_INFO[preset].name}</Text>
                  {tweaked ? (
                    <Text style={{ ...font("meta"), color: theme.colors.foregroundMuted }}>Changed</Text>
                  ) : null}
                </View>
                <Text style={{ ...font("meta"), color: theme.colors.foregroundMuted }}>{PRESET_INFO[preset].description}</Text>
              </View>
              {tweaked ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    selected ? apply(preset, true) : update((current) => forgetPresetTweaks(preset, current))
                  }
                  hitSlop={8}
                  style={{ alignSelf: "flex-start", minHeight: touch ? TOUCH_TARGET : 24, justifyContent: "center" }}
                >
                  <Text style={{ ...font("label"), color: theme.colors.accent }}>{selected ? `Back to ${PRESET_INFO[preset].name}` : "Reset"}</Text>
                </Pressable>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </SettingsSection>
  );
}

/** Sample rows: project key, then the status shown (null for idle). */
const SAMPLE: [string, "running" | "needs" | null][] = [
  ["shop", "needs"],
  ["app", "running"],
  ["docs", null],
  ["api", null],
  ["notes", null],
];

/** A small drawing of the sidebar a preset makes: tiles, title bars, headings and marks. */
function Miniature({ preset, theme, preferences }: { preset: LayoutPreset; theme: Theme; preferences: Preferences }) {
  const dark = makePalette(theme).dark;
  const colors = makeColors(preferences.values, dark);
  const bar = theme.colors.foregroundMuted;
  const oneLine = preset === "dense";
  const rowH = oneLine ? 9 : 12;
  const mark = (status: "running" | "needs" | null) =>
    status === "running" ? (
      <View style={{ position: "absolute", right: -3, bottom: -3 }}>
        <RunningArc color={STOCK_MARKS_DARK.running} size={3} />
      </View>
    ) : status ? (
      <View
        style={{
          position: "absolute",
          right: -2,
          bottom: -2,
          width: 5,
          height: 5,
          borderRadius: 3,
          borderWidth: 1,
          borderColor: theme.colors.surface1,
          backgroundColor: theme.colors.statusWarning,
        }}
      />
    ) : null;
  const row = (key: string, status: "running" | "needs" | null, indent = 0, second = false) => (
    <View key={`${key}${indent}`} style={{ flexDirection: "row", alignItems: "center", gap: 4, height: rowH + (second ? 5 : 0), paddingLeft: indent }}>
      <View>
        <View style={{ width: oneLine ? 6 : 7, height: oneLine ? 6 : 7, borderRadius: 2, backgroundColor: colors.named(autoColorName(key)).fill }} />
        {mark(status)}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ height: 3, width: `${50 + ((key.length * 13) % 35)}%`, borderRadius: 2, backgroundColor: theme.colors.foreground, opacity: 0.55 }} />
        {second ? <View style={{ height: 2, width: "30%", borderRadius: 1, backgroundColor: bar, opacity: 0.45 }} /> : null}
      </View>
      <View style={{ width: 8, height: 2, borderRadius: 1, backgroundColor: bar, opacity: 0.45 }} />
    </View>
  );
  const heading = (text: number, key: string) => (
    <View key={key} style={{ height: 9, justifyContent: "center" }}>
      <View style={{ width: text, height: 2, borderRadius: 1, backgroundColor: bar, opacity: 0.6 }} />
    </View>
  );
  const rows =
    preset === "organised"
      ? [heading(22, "h1"), row("plugins", null), row("shop", "needs", 6), row("app", "running", 6), heading(18, "h2"), row("docs", null)]
      : preset === "triage"
        ? [
            <View key="inbox" style={{ height: 11, borderRadius: 3, backgroundColor: theme.colors.statusWarning, opacity: 0.18 }} />,
            heading(16, "h1"),
            row("shop", "needs"),
            heading(20, "h2"),
            row("app", "running"),
            row("docs", null),
          ]
        : preset === "dense"
          ? [...SAMPLE, ["plugin", null] as const, ["feed", null] as const].map(([key, status]) => row(key, status))
          : SAMPLE.map(([key, status], index) => row(key, status, 0, index % 2 === 0));
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ height: 76, padding: space.s2, gap: 1, borderRadius: radius.r2, backgroundColor: theme.colors.surface0, overflow: "hidden" }}
    >
      {rows}
    </View>
  );
}
