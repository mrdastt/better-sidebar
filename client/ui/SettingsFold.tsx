import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { SettingsCard } from "@getpaseo/plugin/client/ui";
import { Chevron, Fold } from "../motion";
import { font, space, TOUCH_TARGET } from "./tokens";

type Theme = PluginSurfaceProps["theme"];

/**
 * A folded settings card, for Advanced settings: its header says what is inside and, in a muted line, the current
 * values ("Label · Stack · card on"); press it to show the controls. Closed by default.
 */
export function SettingsFold({
  theme,
  title,
  summary,
  children,
}: {
  theme: Theme;
  title: string;
  summary?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <SettingsCard>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={title}
          onPress={() => setOpen((value) => !value)}
          style={({ pressed }) => ({
            minHeight: TOUCH_TARGET,
            flexDirection: "row",
            alignItems: "center",
            gap: space.s3,
            paddingHorizontal: space.s4,
            paddingVertical: space.s2,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ ...font("row"), color: theme.colors.foreground }}>{title}</Text>
            {summary ? (
              <Text numberOfLines={1} style={{ ...font("meta"), color: theme.colors.foregroundMuted }}>
                {summary}
              </Text>
            ) : null}
          </View>
          <Chevron open={open} color={theme.colors.foregroundMuted} size={14} />
        </Pressable>
        <Fold open={open}>
          <View>{children}</View>
        </Fold>
    </SettingsCard>
  );
}
