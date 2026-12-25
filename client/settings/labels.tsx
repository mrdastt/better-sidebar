import { useRef, useState } from "react";
import { Text, View } from "react-native";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { useRpc } from "@getpaseo/plugin/client";
import {
  SettingsAction,
  SettingsCard,
  SettingsInput,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
  type SettingsInputHandle,
} from "@getpaseo/plugin/client/ui";
import { AUTO_LABELS, labelsRun, RULE_MATCHES, type AutoLabel, type RuleMatch } from "../../shared/labels";
import type { LabelRule } from "../../shared/labels";
import { addRule } from "../../shared/group-ops";
import { syncLabels } from "../../shared/rpc";
import { usePreferences } from "../preferences";
import { LabelLooks } from "./label-editor";
import { TAG_PLACE_OPTIONS } from "./options";
import { PageWithPreview } from "./preview";
import { useAvailability } from "./use-availability";
import { font, space } from "../ui/tokens";

const AUTO: Record<AutoLabel, { label: string; hint: string }> = {
  status: { label: "Status", hint: "Running, Waiting, Idle or Blocked" },
  reply: { label: "Reply", hint: "An agent asks for input" },
  you: { label: "You", hint: "A chat you started" },
  model: { label: "Model", hint: "Provider, model and effort" },
};

const MATCH: Record<RuleMatch, string> = { title: "Title", project: "Project" };

/** The Labels tab: automatic labels, rules, and removing what the plugin set. */
export function LabelsSettings({ theme, layout }: PluginSurfaceProps) {
  const preferences = usePreferences();
  const sync = useRpc(syncLabels);
  const unavailable = useAvailability(preferences, layout.compact);
  if (preferences.loading) return null;
  const { values, update } = preferences;
  // Runs on this host's plugin server, which reads the saved settings after its own delay.
  const refresh = (clean = false) => void sync({ clean }).catch(() => undefined);
  const setRules = (edit: (rules: LabelRule[]) => LabelRule[]) => {
    update((current) => ({ labelRules: edit(current.labelRules) }));
    refresh();
  };
  // The server keeps applying them, also with Label tools off.
  const keepsRunning = labelsRun(values.labelRules, values.autoLabels);
  return (
    <PageWithPreview theme={theme} layout={layout} preferences={preferences}>
      <SettingsSection title="Labels">
        <SettingsCard>
          <SettingsSwitch
            label="Label tools"
            hint="Styles, colors, rules and automatic labels. Paseo's own labels show either way."
            value={values.features.labels}
            onValueChange={(on) =>
              update((current) => ({ features: { ...current.features, labels: on } }))
            }
          />
          <SettingsSelect
            label="Where"
            hint={
              unavailable.tagPlace ??
              "On the second line under the title, or before the time on the first."
            }
            disabled={!!unavailable.tagPlace}
            value={values.appearance.tagPlace}
            options={TAG_PLACE_OPTIONS}
            onValueChange={(tagPlace) =>
              update((current) => ({ appearance: { ...current.appearance, tagPlace } }))
            }
          />
        </SettingsCard>
      </SettingsSection>
      {unavailable.tagStyle ? (
        <Text
          style={{
            ...font("body"),
            color: theme.colors.foregroundMuted,
            marginBottom: space.s2,
          }}
        >
          {unavailable.tagStyle} to use Look, Automatic labels and Rules.
          {keepsRunning ? " Your rules and automatic labels keep running." : ""}
        </Text>
      ) : (
        <>
          <LabelLooks preferences={preferences} theme={theme} />
          <SettingsSection title="Automatic labels">
            <SettingsCard>
              {AUTO_LABELS.map((name) => (
                <SettingsSwitch
                  key={name}
                  label={AUTO[name].label}
                  hint={AUTO[name].hint}
                  value={values.autoLabels[name]}
                  onValueChange={(on) => {
                    update((current) => ({ autoLabels: { ...current.autoLabels, [name]: on } }));
                    refresh();
                  }}
                />
              ))}
              <SettingsAction
                label="Remove automatic labels"
                hint="Turns these and the rules off. Labels you added stay."
                actionLabel="Remove"
                onPress={() => {
                  update((current) => ({
                    autoLabels: { status: false, reply: false, you: false, model: false },
                    labelRules: current.labelRules.map((rule) => ({ ...rule, enabled: false })),
                  }));
                  refresh(true);
                }}
              />
            </SettingsCard>
          </SettingsSection>
          <SettingsSection title="Rules">
            <Text
              style={{
                ...font("body"),
                color: theme.colors.foregroundMuted,
                marginBottom: space.s2,
              }}
            >
              A rule adds a label to every workspace whose title or project name contains some text.
              For example: Title contains "fix" {"\u2192"} label "bug".
            </Text>
            <SettingsCard>
              {values.labelRules.map((rule) => (
                <RuleRow key={rule.id} rule={rule} setRules={setRules} />
              ))}
            </SettingsCard>
            <RuleForm key={values.labelRules.length} setRules={setRules} />
          </SettingsSection>
        </>
      )}
    </PageWithPreview>
  );
}

type SetRules = (edit: (rules: LabelRule[]) => LabelRule[]) => void;

function RuleRow({ rule, setRules }: { rule: LabelRule; setRules: SetRules }) {
  const [editing, setEditing] = useState(false);
  const patch = (change: Partial<LabelRule>) =>
    setRules((rules) => rules.map((item) => (item.id === rule.id ? { ...item, ...change } : item)));
  return (
    <>
      <SettingsSwitch
        label={`${MATCH[rule.match]} contains "${rule.contains}"`}
        hint={`Label: ${rule.label}`}
        value={rule.enabled}
        onValueChange={(enabled) => patch({ enabled })}
      />
      <SettingsAction
        label={editing ? "Editing" : "Edit or delete"}
        actionLabel={editing ? "Done" : "Edit"}
        onPress={() => setEditing(!editing)}
      />
      {editing ? (
        <>
          <RuleFields initial={rule} onChange={(change) => patch(change)} />
          <SettingsAction
            label="Delete rule"
            actionLabel="Delete"
            onPress={() => setRules((rules) => rules.filter((item) => item.id !== rule.id))}
          />
        </>
      ) : null}
    </>
  );
}

function RuleFields({
  initial,
  onChange,
}: {
  initial: LabelRule;
  onChange: (change: Partial<LabelRule>) => void;
}) {
  return (
    <>
      <SettingsSelect
        label="Match"
        value={initial.match}
        options={RULE_MATCHES.map((value) => ({ value, label: MATCH[value] }))}
        onValueChange={(match) => onChange({ match })}
      />
      <SettingsInput
        label="Contains"
        initialValue={initial.contains}
        onChangeText={(text) => text.trim() && onChange({ contains: text.trim() })}
      />
      <SettingsInput
        label="Label"
        initialValue={initial.label}
        onChangeText={(text) => text.trim() && onChange({ label: text.trim() })}
      />
    </>
  );
}

/** A new rule: pick what to match, type the text and the label, then Add. */
function RuleForm({ setRules }: { setRules: SetRules }) {
  const [match, setMatch] = useState<RuleMatch>("title");
  const contains = useRef("");
  const label = useRef("");
  const containsField = useRef<SettingsInputHandle>(null);
  const labelField = useRef<SettingsInputHandle>(null);
  const add = () => {
    const text = contains.current.trim();
    const name = label.current.trim();
    if (!text || !name) return;
    containsField.current?.replaceText("");
    labelField.current?.replaceText("");
    contains.current = "";
    label.current = "";
    setRules(addRule({ match, contains: text, label: name, enabled: true }));
  };
  return (
    <View style={{ marginTop: 8 }}>
      <SettingsCard>
        <SettingsSelect
          label="New rule"
          hint="Where to look for the text: the workspace title or the project name."
          value={match}
          options={RULE_MATCHES.map((value) => ({ value, label: `${MATCH[value]} contains` }))}
          onValueChange={(value) => setMatch(value as RuleMatch)}
        />
        <SettingsInput
          ref={containsField}
          label="Text"
          placeholder="fix"
          hint="Found anywhere in it, ignoring case."
          onChangeText={(text) => (contains.current = text)}
        />
        <SettingsInput
          ref={labelField}
          label="Label"
          placeholder="bug"
          hint="The label the matching workspaces get."
          onChangeText={(text) => (label.current = text)}
        />
        <SettingsAction label="Add rule" actionLabel="Add" onPress={add} />
      </SettingsCard>
    </View>
  );
}
