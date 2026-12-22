import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { SettingsAction, SettingsCard, SettingsSection } from "@getpaseo/plugin/client/ui";
import { DEFAULT_LAYOUT } from "../../shared/preferences";
import { resetAll, resetPatch, type ResetArea } from "../../shared/reset";
import type { Preferences } from "../preferences";
import { font, radius, space, TOUCH_TARGET, ink } from "../ui/tokens";

type Theme = PluginSurfaceProps["theme"];

const AREAS: { area: ResetArea; label: string; hint: string }[] = [
  { area: "order", label: "Order", hint: "Hand order, sorts, Pinned's grouping and machine order." },
  { area: "colors", label: "Colours and icons", hint: "Machine, project, group, Space and label colours, and every icon." },
  { area: "labels", label: "Labels", hint: "The label style and each label's own colour, style and icon." },
  { area: "look", label: "Look", hint: "Size, one-line rows, colours, status, headings and Pinned's look." },
];

/** One reset per area, and Reset all behind a confirmation. Groups, Spaces and views stay. */
export function ResetSection({ preferences, theme }: { preferences: Preferences; theme: Theme }) {
  const { update } = preferences;
  const [confirming, setConfirming] = useState(false);
  return (
    <SettingsSection title="Reset">
      <SettingsCard>
        {AREAS.map(({ area, label, hint }) => (
          <SettingsAction
            key={area}
            label={label}
            hint={hint}
            actionLabel="Reset"
            onPress={() => update((current) => resetPatch(area, { ...DEFAULT_LAYOUT, ...current }))}
          />
        ))}
        {confirming ? (
          <View style={{ padding: space.s3, gap: space.s2 }}>
            <Text style={[font("label"), { color: theme.colors.foreground }]}>Reset all four?</Text>
            <Text style={[font("meta"), { color: theme.colors.foregroundMuted }]}>
              Order, colours and icons, labels and look go back to their defaults. Groups, Spaces and
              views stay. This cannot be undone.
            </Text>
            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: space.s2 }}>
              <ConfirmButton theme={theme} label="Cancel" onPress={() => setConfirming(false)} />
              <ConfirmButton
                theme={theme}
                label="Reset all"
                destructive
                onPress={() => {
                  update((current) => resetAll({ ...DEFAULT_LAYOUT, ...current }));
                  setConfirming(false);
                }}
              />
            </View>
          </View>
        ) : (
          <SettingsAction
            label="Reset all"
            hint="All four areas at once; asks first."
            actionLabel="Reset all"
            onPress={() => setConfirming(true)}
          />
        )}
      </SettingsCard>
    </SettingsSection>
  );
}

function ConfirmButton({
  theme,
  label,
  destructive = false,
  onPress,
}: {
  theme: Theme;
  label: string;
  destructive?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={(TOUCH_TARGET - 32) / 2}
      style={({ pressed }) => ({
        minHeight: 32,
        justifyContent: "center",
        paddingHorizontal: space.s3,
        borderRadius: radius.r2,
        backgroundColor: destructive ? theme.colors.statusDanger : theme.colors.surface2,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Text style={[font("label"), { color: destructive ? ink.white : theme.colors.foreground }]}>{label}</Text>
    </Pressable>
  );
}
