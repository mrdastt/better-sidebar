import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { SettingsSection, SettingsSwitch } from "@getpaseo/plugin/client/ui";
import { AGENT_ACTION_LABELS } from "../../shared/agents";
import { AGENT_ACTIONS } from "../../shared/preferences";
import type { Preferences } from "../preferences";
import { SettingsFold } from "../ui/SettingsFold";

/** Which sidebar actions agents may use through the sidebar_* tools, folded; the header lists the allowed ones. */
export function AgentsFold({ preferences, theme }: { preferences: Preferences; theme: PluginSurfaceProps["theme"] }) {
  const { values, update, deviceOnly } = preferences;
  const allowed = AGENT_ACTIONS.filter((action) => values.agentPermissions[action]);
  const summary = allowed.length === 0 ? "Nothing" : allowed.map((action) => AGENT_ACTION_LABELS[action]).join(", ");
  return (
    <SettingsSection title="Agents">
      <SettingsFold theme={theme} title="What agents may change" summary={summary}>
        {AGENT_ACTIONS.map((action) => (
          <SettingsSwitch
            key={action}
            label={AGENT_ACTION_LABELS[action]}
            hint={
              action === "list" && deviceOnly
                ? "Agents read the shared layout, not this device's own"
                : undefined
            }
            value={values.agentPermissions[action]}
            onValueChange={(on) =>
              update((current) => ({
                agentPermissions: { ...current.agentPermissions, [action]: on },
              }))
            }
          />
        ))}
      </SettingsFold>
    </SettingsSection>
  );
}
