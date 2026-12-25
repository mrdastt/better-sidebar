import { Fragment, type ReactNode } from "react";
import { Pressable, Switch, Text, View } from "react-native";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import {
  SettingsCard,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
} from "@getpaseo/plugin/client/ui";
import { listKeys, PINNED_SORT, resolveSort } from "../order";
import { SettingsFold } from "../ui/SettingsFold";
import { PresetPicker } from "./preset-picker";
import {
  GROUPED_ITEMS_OPTIONS,
  MACHINE_ORDER_OPTIONS,
  NESTING_OPTIONS,
  SORT_OPTIONS,
  VIEW_OPTIONS,
} from "./options";
import { autoPinTimes, DEFAULT_PREFERENCES, type Feature, type SidebarPreferences } from "../../shared/preferences";
import { usePreferences, type Preferences } from "../preferences";
import { PageWithPreview } from "./preview";
import { useAvailability } from "./use-availability";
import { DISPLAY_NAME } from "../../shared/name";
import { font, TYPE, radius, ink } from "../ui/tokens";

type Theme = PluginSurfaceProps["theme"];

interface FeatureRow {
  feature: Feature;
  label: string;
  /** One line in plain words: what the switch does. */
  description: string;
}

/** The Sidebar page's Layout, in page order: what shapes the list, then the extras. */
const SECTIONS: { title: string; rows: FeatureRow[] }[] = [
  {
    title: "Layout",
    rows: [
      { feature: "groups", label: "Groups", description: "Folders of your own that hold projects, workspaces or chats." },
      { feature: "spaces", label: "Spaces", description: "Holders for groups, projects, workspaces and chats; open one to see only its work." },
      { feature: "tree", label: "Tree", description: "Shows a workspace's chats under it, folded with a chevron." },
      { feature: "headings", label: "Machine headings", description: "Splits the list under one heading per machine (Machine and Status view, and Pinned by machine)." },
      { feature: "singleRows", label: "Single rows", description: "A project with one workspace becomes one row; its chats show under it with Tree." },
    ],
  },
  {
    title: "Extras",
    rows: [
      { feature: "inbox", label: "Inbox strip", description: "A strip at the top with the workspaces and chats that need you." },
      { feature: "statusChips", label: "Status chips", description: "Counts of running, needs you and failed work by the Workspaces heading; press one to filter." },
      { feature: "olderFold", label: "Older fold", description: "Folds a project's idle workspaces older than the chosen age into one line." },
      { feature: "stickyHeaders", label: "Sticky headers", description: "Machine, group and project headings stay at the top while their rows scroll." },
    ],
  },
];

/** " · Default" or " · Set by you": a row's value against the plugin's default. */
export function source(values: SidebarPreferences, ...keys: (keyof SidebarPreferences)[]): string {
  const same = keys.every((key) => JSON.stringify(values[key]) === JSON.stringify(DEFAULT_PREFERENCES[key]));
  return same ? " · Default" : " · Set by you";
}
const featureSource = (values: SidebarPreferences, feature: Feature) =>
  values.features[feature] === DEFAULT_PREFERENCES.features[feature] ? " · Default" : " · Set by you";

const OLDER_DAYS = [
  { value: "7", label: "7 days" },
  { value: "14", label: "14 days" },
  { value: "30", label: "30 days" },
] as const;

/**
 * The Sidebar page, where to start: a preset first, then the layout's switches, Pinned, the
 * extras, and folds for the finer layout choices and how it all fits together.
 */
export function SidebarSettings({ theme, layout, host }: PluginSurfaceProps) {
  const preferences = usePreferences();
  if (preferences.loading) return null;
  const touch = layout.compact;
  const machine = host.label.trim() || "this computer";
  return (
    <PageWithPreview
      theme={theme}
      layout={layout}
      preferences={preferences}
      lead={
        <>
          <SettingsSection title={`${DISPLAY_NAME} on ${machine}`}>
            <SettingsCard>
              <SettingsRow
                label={`Settings for ${machine}`}
                hint={`Arranges Paseo's workspace list your way. Kept on ${machine} and shared by your devices; choose what each device keeps for itself under Device.`}
              />
            </SettingsCard>
          </SettingsSection>
          <PresetPicker preferences={preferences} theme={theme} touch={touch} />
        </>
      }
    >
      <FeatureSwitches
        preferences={preferences}
        theme={theme}
        touch={touch}
        lead={
          <SettingsSelect
            label="View"
            hint={`Default is Paseo's own; Machine puts machines first, Status sorts by what needs you, Flat is one list.${source(preferences.values, "view")}`}
            value={preferences.values.view}
            options={VIEW_OPTIONS}
            onValueChange={(view) => preferences.update({ view })}
          />
        }
        after={<LayoutDetails preferences={preferences} theme={theme} touch={touch} />}
        pinned={<PinnedSection preferences={preferences} theme={theme} touch={touch} />}
      />
      <HowItWorks theme={theme} />
    </PageWithPreview>
  );
}

const TERMS: [string, string][] = [
  ["Project", "a folder or repo."],
  ["Workspace", "one working copy of a project, on a branch."],
  ["Chat", "one conversation in a workspace."],
];

const RULES_OF_THUMB = [
  "Groups hold projects, workspaces or chats.",
  "A Space holds groups, projects, workspaces or chats; each is in one Space at most.",
  "Labels and pins belong to workspaces.",
  "Colors and icons belong to machines, projects and groups.",
  "Drag order works at every level.",
];

/** A short primer, folded at the end: the three things the list shows, and who owns what. */
function HowItWorks({ theme }: { theme: Theme }) {
  const text = { ...font("body"), color: theme.colors.foregroundMuted };
  return (
    <SettingsFold theme={theme} title="How it works" summary="Projects, workspaces, chats, and who owns what">
        <View style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 8 }}>
          <View>
            {TERMS.map(([term, meaning]) => (
              <Text key={term} style={text}>
                <Text style={{ color: theme.colors.foreground, fontWeight: "600" }}>{term}</Text>
                {` = ${meaning}`}
              </Text>
            ))}
          </View>
          <View>
            {RULES_OF_THUMB.map((line) => (
              <Text key={line} style={text}>
                {line}
              </Text>
            ))}
          </View>
        </View>
    </SettingsFold>
  );
}

function FeatureSwitches({
  preferences,
  theme,
  touch,
  lead,
  after,
  pinned,
}: {
  preferences: Preferences;
  theme: Theme;
  touch: boolean;
  /** The first row of Layout (the View). */
  lead: ReactNode;
  /** Under the Layout card (its fold of finer choices). */
  after: ReactNode;
  /** Between Layout and Extras. */
  pinned: ReactNode;
}) {
  const { values, update } = preferences;
  const unavailable = useAvailability(preferences, touch);
  const set = (feature: Feature) => (on: boolean) =>
    update((current) => ({ features: { ...current.features, [feature]: on } }));
  // Each feature's own choice sits beside its switch, and only while it is on.
  // A dimmed feature has no effect: its sub-choice hides and its switch reads off (value kept).
  const option = (feature: Feature) => {
    if (!values.features[feature] || unavailable[feature]) return null;
    if (feature === "tree")
      return (
        <Segmented
          theme={theme}
          touch={touch}
          label="Chats"
          value={values.treeChats}
          options={[
            { value: "active", label: "Active only" },
            { value: "all", label: "All" },
          ]}
          onChange={(treeChats) => update({ treeChats })}
        />
      );
    if (feature === "spaces")
      return (
        <Segmented
          theme={theme}
          touch={touch}
          label="Spaces bar"
          value={values.spacesBar}
          options={[
            { value: "icons", label: "Icons" },
            { value: "dots", label: "Dots" },
            { value: "off", label: "Off" },
          ]}
          onChange={(spacesBar) => update({ spacesBar })}
        />
      );
    if (feature === "headings")
      return (
        <Segmented
          theme={theme}
          touch={touch}
          label="When"
          value={values.headings}
          options={[
            { value: "auto", label: "Auto" },
            { value: "on", label: "Always" },
          ]}
          onChange={(headings) => update({ headings })}
        />
      );
    if (feature === "olderFold")
      return (
        <Segmented
          theme={theme}
          touch={touch}
          label="Older than"
          value={(OLDER_DAYS.find((days) => Number(days.value) === values.olderDays)?.value ??
            "14") as (typeof OLDER_DAYS)[number]["value"]}
          options={OLDER_DAYS}
          onChange={(days) => update({ olderDays: Number(days) })}
        />
      );
    return null;
  };
  return (
    <>
      {SECTIONS.map((section, index) => (
        <Fragment key={section.title}>
        {index === 1 ? pinned : null}
        <SettingsSection title={section.title}>
          <SettingsCard>
            {index === 0 ? lead : null}
            {section.rows.map(({ feature, label, description }) => (
              <SettingsRow key={feature} label={label} hint={unavailable[feature] ?? `${description}${featureSource(values, feature)}`}>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    // No effect with the current choices: dimmed, the value kept.
                    opacity: unavailable[feature] ? 0.45 : 1,
                  }}
                >
                  {option(feature)}
                  <Switch
                    accessibilityLabel={label}
                    accessibilityHint={unavailable[feature]}
                    disabled={!!unavailable[feature]}
                    value={values.features[feature] && !unavailable[feature]}
                    onValueChange={set(feature)}
                    trackColor={{ false: theme.colors.border, true: theme.colors.accent }}
                    thumbColor={ink.white}
                    {...{ activeThumbColor: ink.white }}
                  />
                </View>
              </SettingsRow>
            ))}
          </SettingsCard>
          {index === 0 ? after : null}
        </SettingsSection>
        </Fragment>
      ))}
    </>
  );
}

/** Two or three choices side by side, the picked one raised; 44 tall on touch. */
export function Segmented<Value extends string>({
  theme,
  touch,
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  theme: Theme;
  touch: boolean;
  label: string;
  value: Value;
  options: readonly { value: Value; label: string }[];
  onChange: (value: Value) => void;
  disabled?: boolean;
}) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      pointerEvents={disabled ? "none" : "auto"}
      style={{
        opacity: disabled ? 0.45 : 1,
        flexDirection: "row",
        padding: 2,
        gap: 2,
        borderRadius: radius.control,
        backgroundColor: theme.colors.surface2,
      }}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected, disabled }}
            accessibilityLabel={option.label}
            disabled={disabled}
            onPress={() => onChange(option.value)}
            style={{
              minHeight: touch ? 40 : 22,
              justifyContent: "center",
              paddingHorizontal: 8,
              borderRadius: radius.badge,
              backgroundColor: selected ? theme.colors.surface0 : "transparent",
            }}
          >
            <Text
              style={{
                fontSize: TYPE.meta.size,
                color: selected ? theme.colors.foreground : theme.colors.foregroundMuted,
              }}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The layout's finer choices, folded: their values show in the header. */
function LayoutDetails({ preferences, theme, touch }: { preferences: Preferences; theme: Theme; touch: boolean }) {
  const { values, update } = preferences;
  const unavailable = useAvailability(preferences, touch);
  const summary = [
    MACHINE_ORDER_OPTIONS.find((option) => option.value === values.machineOrder)?.label,
    NESTING_OPTIONS.find((option) => option.value === values.nesting)?.label,
    values.nestByFolder ? "nested by folder" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <SettingsFold theme={theme} title="More layout" summary={summary}>
        <SettingsSelect
          label="Machine order"
          hint={unavailable.machineOrder ?? `The order of the machine headings.${source(values, "machineOrder")}`}
          disabled={!!unavailable.machineOrder}
          value={values.machineOrder}
          options={MACHINE_ORDER_OPTIONS}
          onValueChange={(machineOrder) => update({ machineOrder })}
        />
        <SettingsSelect
          label="Grouped items"
          hint={
            unavailable.groupedItems ??
            `Group only: an item in a group shows only there. Both: it also stays in its normal place, so it appears twice.${source(values, "groupedItems")}`
          }
          disabled={!!unavailable.groupedItems}
          value={values.groupedItems}
          options={GROUPED_ITEMS_OPTIONS}
          onValueChange={(groupedItems) => update({ groupedItems })}
        />
        <SettingsSelect
          label="Machine view"
          hint={unavailable.nesting ?? `In Machine view: groups inside each machine, or machines inside each group.${source(values, "nesting")}`}
          disabled={!!unavailable.nesting}
          value={values.nesting}
          options={NESTING_OPTIONS}
          onValueChange={(nesting) => update({ nesting })}
        />
        <SettingsSwitch
          label="Nest by folder"
          hint={
            unavailable.nestByFolder ??
            `A project whose folder is inside another project's folder shows under it. Dragging is off.${source(values, "nestByFolder")}`
          }
          disabled={!!unavailable.nestByFolder}
          value={values.nestByFolder}
          onValueChange={(nestByFolder) => update({ nestByFolder })}
        />
    </SettingsFold>
  );
}

function PinnedSection({ preferences, theme, touch }: { preferences: Preferences; theme: Theme; touch: boolean }) {
  const { values, update } = preferences;
  const unavailable = useAvailability(preferences, touch);
  const sort = resolveSort({ sorts: values.sorts, globalSort: values.sort }, listKeys.pinned, PINNED_SORT);
  return (
    <SettingsSection title="Pinned">
      <SettingsCard>
        <SettingsSwitch
          label="By machine"
          hint={unavailable.pinnedGrouping ?? `Splits Pinned under one heading per machine, in every view.${source(values, "pinnedGrouping")}`}
          disabled={!!unavailable.pinnedGrouping}
          value={values.pinnedGrouping === "machine"}
          onValueChange={(on) => update({ pinnedGrouping: on ? "machine" : "flat" })}
        />
        <SettingsSelect
          label="Sort"
          hint={`The order of pinned rows; Manual keeps the order you drag.${sort === PINNED_SORT ? " · Default" : " · Set by you"}`}
          value={sort}
          options={SORT_OPTIONS}
          onValueChange={(next) =>
            update((current) => ({ sorts: { ...current.sorts, [listKeys.pinned]: next } }))
          }
        />
        <SettingsSwitch
          label="Pin new chats automatically"
          hint={`Pins each chat you start yourself in a project from now on, once. Chats that agents, schedules, scripts and other plugins start stay unpinned.${source(values, "autoPinSince")}`}
          value={!!values.autoPinSince}
          onValueChange={(on) => update({ autoPinSince: on ? new Date().toISOString() : null })}
        />
        <SettingsSwitch
          label="Pin new chats with no project"
          hint={`The same for chats you start without a project. Follows the switch above until you set it.${source(values, "autoPinNoProjectSince")}`}
          value={!!autoPinTimes(values).noProject}
          onValueChange={(on) => update({ autoPinNoProjectSince: on ? new Date().toISOString() : null })}
        />
        <SettingsSwitch
          label="Project icon"
          hint={`Pinned rows start with their project's tile, as Paseo's do.${source(values, "pinnedIcon")}`}
          value={values.pinnedIcon}
          onValueChange={(pinnedIcon) => update({ pinnedIcon })}
        />
        <SettingsRow label="Divider" hint={`What separates Pinned from the rest of the list.${source(values, "pinnedDivider")}`}>
          <Segmented
            theme={theme}
            touch={touch}
            label="Divider"
            value={values.pinnedDivider}
            options={[
              { value: "none", label: "None" },
              { value: "line", label: "Line" },
              { value: "space", label: "Space" },
            ]}
            onChange={(pinnedDivider) => update({ pinnedDivider })}
          />
        </SettingsRow>
      </SettingsCard>
    </SettingsSection>
  );
}
