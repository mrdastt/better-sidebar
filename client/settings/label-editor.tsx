import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useWorkspaces, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { Icon, SettingsCard, SettingsRow, SettingsSection } from "@getpaseo/plugin/client/ui";
import { ICON_CHOICES, isIconName } from "../../shared/icons";
import { resolveLabel, type ResolvedLabel } from "../../shared/label-look";
import { LABEL_STYLES, PROJECT_COLOR_NAMES, type LabelStyle } from "../../shared/preferences";
import { labelColor } from "../colors";
import { inkOf } from "../label-chip";
import { useLookActions } from "../look-actions";
import { compareNames, labelKey } from "../model";
import { makePalette, type SidebarPalette } from "../palette";
import type { Preferences } from "../preferences";
import { LabelStyleRow } from "./look-top";
import { capitalize } from "../model";
import { TYPE, radius, FONT_TINY } from "../ui/tokens";

type Theme = PluginSurfaceProps["theme"];


/** A label chip drawn from the settings page's own theme (no sidebar around it). */
function Chip({ label, theme, palette }: { label: ResolvedLabel; theme: Theme; palette: SidebarPalette }) {
  const ink = inkOf(label, palette, theme.colors.foregroundMuted);
  const boxed = label.style === "tag" || label.style === "outline";
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: label.style === "dot" ? 4 : 3,
        height: 18,
        paddingHorizontal: boxed ? 6 : 0,
        borderRadius: radius.r1,
        backgroundColor: label.style === "tag" ? ink.fill : "transparent",
        borderWidth: label.style === "outline" ? 1 : 0,
        borderColor: ink.border,
      }}
    >
      {label.style === "dot" ? (
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: ink.dot }} />
      ) : null}
      {label.icon && isIconName(label.icon) ? <Icon name={label.icon} size={11} color={ink.text} /> : null}
      {label.icon && !isIconName(label.icon) ? <Text style={{ fontSize: FONT_TINY }}>{label.icon}</Text> : null}
      <Text style={{ color: ink.text, fontSize: 11.5, fontWeight: "500" }}>{label.name}</Text>
    </View>
  );
}

/** Small choices in a wrapping line, the picked one raised. */
function Choices<Value extends string>({
  label,
  value,
  options,
  onChange,
  theme,
  palette,
}: {
  label: string;
  value: Value;
  options: readonly { value: Value; label?: string; swatch?: string; icon?: string }[];
  onChange: (value: Value) => void;
  theme: Theme;
  palette: SidebarPalette;
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 }}>
      <Text style={{ width: 44, color: theme.colors.foregroundMuted, fontSize: TYPE.meta.size }}>{label}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
        {options.map((option) => {
          const on = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityLabel={option.label ?? option.value}
              accessibilityState={{ selected: on }}
              onPress={() => onChange(option.value)}
              style={{
                minWidth: 24,
                height: 24,
                paddingHorizontal: option.label ? 8 : 0,
                borderRadius: radius.chip,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: on ? palette.selected : "transparent",
                borderWidth: on ? 0 : 1,
                borderColor: on ? "transparent" : theme.colors.border,
              }}
            >
              {option.swatch ? (
                <View style={{ width: 12, height: 12, borderRadius: radius.chip, backgroundColor: option.swatch }} />
              ) : option.icon ? (
                <Icon name={option.icon} size={13} color={on ? theme.colors.foreground : theme.colors.foregroundMuted} />
              ) : (
                <Text style={{ fontSize: TYPE.meta.size, color: on ? theme.colors.foreground : theme.colors.foregroundMuted }}>
                  {option.label}
                </Text>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/**
 * The Labels page's look: the default style, then each label in use with its own style,
 * colour and icon. A label opens to its choices.
 */
export function LabelLooks({ preferences, theme }: { preferences: Preferences; theme: Theme }) {
  const palette = makePalette(theme);
  const look = useLookActions(preferences);
  const [open, setOpen] = useState<string | null>(null);
  const groups = useWorkspaces(
    useMemo(
      () => ({
        groupBy: (w: { labels: readonly string[] }) =>
          w.labels.map((label) => ({ key: labelKey(label), title: label })),
      }),
      [],
    ),
  );
  const names = useMemo(
    () => groups.map((group) => group.title ?? group.key).sort(compareNames),
    [groups],
  );
  const { values } = preferences;
  return (
    <SettingsSection title="Look">
      <SettingsCard>
        <LabelStyleRow preferences={preferences} theme={theme} />
        {names.map((name) => {
          const label = resolveLabel(name, values);
          const own = values.labelStyles[label.key];
          const expanded = open === label.key;
          return (
            <View key={label.key}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${name} look`}
                accessibilityState={{ expanded }}
                onPress={() => setOpen(expanded ? null : label.key)}
              >
                <SettingsRow label={name}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Chip label={label} theme={theme} palette={palette} />
                    <Icon name={expanded ? "ChevronUp" : "ChevronDown"} size={14} color={palette.extraMuted} />
                  </View>
                </SettingsRow>
              </Pressable>
              {expanded ? (
                <View style={{ paddingHorizontal: 16, paddingBottom: 10, gap: 2 }}>
                  <Choices<LabelStyle | "default">
                    label="Style"
                    value={own?.style ?? "default"}
                    options={[
                      { value: "default", label: "Default" },
                      ...LABEL_STYLES.map((style) => ({ value: style, label: capitalize(style) })),
                    ]}
                    onChange={(style) => look.setLabelLook(label.key, { style })}
                    theme={theme}
                    palette={palette}
                  />
                  <Choices
                    label="Colour"
                    value={values.labelColors[label.key] ?? "auto"}
                    options={[
                      { value: "auto", label: "None" },
                      ...PROJECT_COLOR_NAMES.map((color) => ({
                        value: color,
                        swatch: labelColor(color, palette.dark).fill,
                      })),
                    ]}
                    onChange={(color) => look.setLabelColor(label.key, color)}
                    theme={theme}
                    palette={palette}
                  />
                  <Choices
                    label="Icon"
                    value={own?.icon ?? "none"}
                    options={[
                      { value: "none", label: "None" },
                      ...ICON_CHOICES.map((choice) => ({ value: choice.name, icon: choice.name })),
                    ]}
                    onChange={(icon) =>
                      look.setLabelLook(label.key, { icon: icon === "none" ? undefined : icon })
                    }
                    theme={theme}
                    palette={palette}
                  />
                </View>
              ) : null}
            </View>
          );
        })}
      </SettingsCard>
    </SettingsSection>
  );
}
