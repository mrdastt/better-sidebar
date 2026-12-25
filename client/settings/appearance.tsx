import { View } from "react-native";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import {
  SettingsCard,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
} from "@getpaseo/plugin/client/ui";
import { HOST_ITEMS, SIZE_RANGE, type SidebarPreferences } from "../../shared/preferences";
import type { Preferences } from "../preferences";
import { Slider } from "../ui/Slider";
import { SettingsFold } from "../ui/SettingsFold";
import { Segmented } from "./features";
import { useAvailability } from "./use-availability";
import {
  CHECKS_OPTIONS,
  MARK_STYLE_OPTIONS,
  CHAT_ROW_OPTIONS,
  GROUP_TILE_OPTIONS,
  GUIDE_OPTIONS,
  STATUS_DISPLAY_OPTIONS,
  STATUS_LINE_OPTIONS,
  TIME_FORMAT_OPTIONS,
  TITLE_OPTIONS,
} from "./options";

type Appearance = SidebarPreferences["appearance"];
type Theme = PluginSurfaceProps["theme"];

const HOST_ITEM_LABEL: Record<(typeof HOST_ITEMS)[number], string> = {
  off: "Off",
  icon: "Icon",
  name: "Icon and name",
};

function useSetters(preferences: Preferences) {
  const { update } = preferences;
  return {
    appearance:
      <Key extends keyof Appearance>(key: Key) =>
      (value: Appearance[Key]) =>
        update((current) => ({ appearance: { ...current.appearance, [key]: value } })),
    item:
      <Key extends keyof SidebarPreferences["rowItems"]>(key: Key) =>
      (value: SidebarPreferences["rowItems"][Key]) =>
        update((current) => ({ rowItems: { ...current.rowItems, [key]: value } })),
  };
}

/** Rows: the two size knobs, what line 2 shows (stock's row items) and how status reads. */
export function RowsSection({ preferences, theme, touch }: { preferences: Preferences; theme: Theme; touch: boolean }) {
  const { values, update } = preferences;
  const unavailable = useAvailability(preferences, touch);
  const set = useSetters(preferences);
  const appearance = values.appearance;
  const oneLine = appearance.rowStyle === "compact";
  const lineTwo = unavailable.lineTwo;
  return (
    <SettingsSection title="Rows">
      <SettingsCard>
        <SettingsRow label="Size" hint="Row height, text, tiles and marks together; 100% is Paseo's own.">
          <View style={{ width: touch ? 200 : 240 }}>
            <Slider
              theme={theme}
              label="Size"
              value={appearance.size}
              min={SIZE_RANGE.min}
              max={SIZE_RANGE.max}
              step={SIZE_RANGE.step}
              format={(value) => `${value}%`}
              onChange={set.appearance("size")}
            />
          </View>
        </SettingsRow>
        <SettingsSwitch
          label="One-line rows"
          hint="One line per row; branch and labels move to the hover card."
          value={oneLine}
          onValueChange={(on) => set.appearance("rowStyle")(on ? "compact" : "paseo")}
        />
        <SettingsRow label="Machine on rows" hint={lineTwo ?? "The machine on the second line, once two machines are connected."}>
          <Segmented
            theme={theme}
            touch={touch}
            label="Machine on rows"
            value={values.rowItems.host}
            options={HOST_ITEMS.map((value) => ({ value, label: HOST_ITEM_LABEL[value] }))}
            onChange={set.item("host")}
            disabled={!!lineTwo}
          />
        </SettingsRow>
        <SettingsSwitch
          label="Project"
          hint={lineTwo ?? "The project's folder and name on the second line, where no heading names it."}
          disabled={!!lineTwo}
          value={values.rowItems.project && !lineTwo}
          onValueChange={set.item("project")}
        />
        <SettingsSwitch
          label="Branch"
          hint={lineTwo ?? "The git branch on the second line."}
          disabled={!!lineTwo}
          value={values.rowItems.branch && !lineTwo}
          onValueChange={set.item("branch")}
        />
        <SettingsSwitch
          label="Labels"
          hint={unavailable.rowLabels ?? "Paseo's workspace labels on the row."}
          disabled={!!unavailable.rowLabels}
          value={values.rowItems.labels && !unavailable.rowLabels}
          onValueChange={set.item("labels")}
        />
        <SettingsSelect
          label="Status word"
          hint="A mark (its word on hover or long press), mark and word, or the word alone."
          value={values.statusDisplay}
          options={STATUS_DISPLAY_OPTIONS}
          onValueChange={(statusDisplay) => update({ statusDisplay })}
        />
        <SettingsSelect
          label="Status marks"
          hint="Paseo: Paseo's own marks. Filled: solid dots. Outline: a shape per status."
          value={appearance.marks}
          options={MARK_STYLE_OPTIONS}
          onValueChange={set.appearance("marks")}
        />
        <SettingsSelect
          label="Status line"
          hint="What a chat is doing, under its row: only the icon in color, or the text too."
          value={appearance.statusLine}
          options={STATUS_LINE_OPTIONS}
          onValueChange={set.appearance("statusLine")}
        />
        <SettingsSelect
          label="Chat rows"
          hint={unavailable.chatRows ?? "What a chat under its workspace starts with: its mark, its provider's icon, or both."}
          disabled={!!unavailable.chatRows}
          value={appearance.chatRows}
          options={CHAT_ROW_OPTIONS}
          onValueChange={set.appearance("chatRows")}
        />
      </SettingsCard>
    </SettingsSection>
  );
}

/** The finer look choices, folded; the header lists their values. */
export function MoreLook({ preferences, theme, touch }: { preferences: Preferences; theme: Theme; touch: boolean }) {
  const { values, update } = preferences;
  const unavailable = useAvailability(preferences, touch);
  const set = useSetters(preferences);
  const appearance = values.appearance;
  const summary = [
    values.headingStyle === "badge" ? "Badge headings" : "Label headings",
    appearance.groupTile === "stack" ? "stacked group tiles" : "group icons",
    appearance.hoverCard ? "hover card" : "no hover card",
    appearance.timeFormat === "relative" ? "relative time" : "absolute time",
  ].join(" · ");
  return (
    <SettingsSection title="More">
      <SettingsFold theme={theme} title="More look" summary={summary}>
        <SettingsRow
          label="Machine heading"
          hint={unavailable.headings ?? "A small label, or a badge in the machine's color."}
        >
          <Segmented
            theme={theme}
            touch={touch}
            label="Machine heading"
            value={values.headingStyle}
            options={[
              { value: "label", label: "Label" },
              { value: "badge", label: "Badge" },
            ]}
            onChange={(headingStyle) => update({ headingStyle })}
          />
        </SettingsRow>
        <SettingsSelect
          label="Group tile"
          hint={unavailable.groupTile ?? "Up to three of the group's project tiles overlapped, or the group's own tile."}
          disabled={!!unavailable.groupTile}
          value={appearance.groupTile}
          options={GROUP_TILE_OPTIONS}
          onValueChange={set.appearance("groupTile")}
        />
        <SettingsSwitch
          label="Group card"
          hint={unavailable.groupCard ?? "A faint card behind a group's heading and rows."}
          disabled={!!unavailable.groupCard}
          value={appearance.groupCard}
          onValueChange={set.appearance("groupCard")}
        />
        <SettingsSwitch
          label="Hover card"
          hint={unavailable.hoverCard ?? "Resting the pointer on a row shows all its details and labels."}
          disabled={!!unavailable.hoverCard}
          value={appearance.hoverCard}
          onValueChange={set.appearance("hoverCard")}
        />
        <SettingsSelect
          label="Title"
          hint="The workspace's own title or its branch."
          value={values.titleSource}
          options={TITLE_OPTIONS}
          onValueChange={(titleSource) => update({ titleSource })}
        />
        <SettingsSelect
          label="Checks"
          hint="Pass or fail of the pull request's checks on the second line."
          value={values.checks}
          options={CHECKS_OPTIONS}
          onValueChange={(checks) => update({ checks })}
        />
        <SettingsSelect
          label="Guide lines"
          hint="Thin lines joining nested rows to their heading (not in Default view)."
          value={appearance.guides}
          options={GUIDE_OPTIONS}
          onValueChange={set.appearance("guides")}
        />
        <SettingsSelect
          label="Time format"
          hint="5h, or the date and time."
          value={appearance.timeFormat}
          options={TIME_FORMAT_OPTIONS}
          onValueChange={set.appearance("timeFormat")}
        />
      </SettingsFold>
    </SettingsSection>
  );
}
