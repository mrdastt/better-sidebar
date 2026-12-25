import { View } from "react-native";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { SettingsCard, SettingsSection, SettingsSwitch } from "@getpaseo/plugin/client/ui";
import { SaveRetry, usePreferences } from "../preferences";
import { AboutFold } from "./about";
import { AgentsFold } from "./agents";
import { ResetSection } from "./resets";

/**
 * Device: whether this device uses the shared order and look, what agents may change, resets,
 * and About at the foot. The switches show the stored "this device only" inverted.
 */
export function DeviceSettings({ theme }: PluginSurfaceProps) {
  const preferences = usePreferences();
  if (preferences.loading) return null;
  return (
    <View style={{ gap: 16 }}>
      <SaveRetry preferences={preferences} />
      <SettingsSection title="This device">
        <SettingsCard>
          <SettingsSwitch
            label="Same order on every device"
            hint={
              preferences.deviceOnlyOrder
                ? "Off: this device keeps its own order. Turn on to use the shared one again"
                : "This phone or computer shows the shared order and pins"
            }
            value={!preferences.deviceOnlyOrder}
            onValueChange={(shared) => preferences.setDeviceOnly(!shared, "order")}
            error={preferences.error}
          />
          <SettingsSwitch
            label="Same look on every device"
            hint={
              preferences.deviceOnly
                ? "Off: this device keeps its own look, labels and groups. Turn on to use the shared ones again"
                : "This phone or computer shows the shared look, labels and groups"
            }
            value={!preferences.deviceOnly}
            onValueChange={(shared) => preferences.setDeviceOnly(!shared, "layout")}
          />
        </SettingsCard>
      </SettingsSection>
      <AgentsFold preferences={preferences} theme={theme} />
      <ResetSection preferences={preferences} theme={theme} />
      <AboutFold theme={theme} />
    </View>
  );
}
