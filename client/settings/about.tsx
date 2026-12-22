import { Text, View } from "react-native";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import {
  Markdown,
  SettingsCard,
  SettingsRow,
  SettingsSection,
} from "@getpaseo/plugin/client/ui";
import { OVERVIEW, VERSION } from "../../shared/about";
import { DISPLAY_NAME } from "../../shared/name";
import { SettingsFold } from "../ui/SettingsFold";
import { font } from "../ui/tokens";

const DETAILS: [string, string][] = [
  ["Version", VERSION],
  ["Plugin ID", "better-sidebar"],
];

/** About, folded at the foot of Device: the overview and version. */
export function AboutFold({ theme }: Pick<PluginSurfaceProps, "theme">) {
  const muted = { ...font("body"), color: theme.colors.foregroundMuted };
  return (
    <SettingsSection title="About">
    <SettingsFold theme={theme} title={DISPLAY_NAME} summary={`Version ${VERSION}`}>
    <View style={{ gap: 16, padding: 16 }}>
      <Markdown>{OVERVIEW}</Markdown>
      <SettingsSection title="Details">
        <SettingsCard>
          {DETAILS.map(([label, value]) => (
            <SettingsRow key={label} label={label}>
              <Text selectable style={muted}>
                {value}
              </Text>
            </SettingsRow>
          ))}
        </SettingsCard>
      </SettingsSection>
    </View>
    </SettingsFold>
    </SettingsSection>
  );
}
