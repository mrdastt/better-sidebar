import { useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { makePalette } from "../palette";
import { SaveRetry, type Preferences } from "../preferences";
import { makeSample, previewValues, withSampleLabels } from "../sample";
import { WorkspaceSidebar } from "../sidebar";
import { SampleProvider } from "../source";
import { TYPE } from "../ui/tokens";

/** Settings beside the preview from this width; below it the preview sits on top. */
const SIDE_BY_SIDE = 640;
const PREVIEW_WIDTH = 300;

const noop = () => undefined;
const PREVIEW_NAVIGATION = {
  openWorkspace: noop,
  openAgent: noop,
  openTerminal: noop,
  openProject: noop,
};
const NO_ACTIVE = { workspace: null, agent: null };

/**
 * A settings page with a sidebar preview beside it, restyled the moment an option changes: it
 * draws from the page's own preferences, not a second copy that waits for the save. On wide
 * screens it stays in view while the settings scroll; below 640 wide it sits on top.
 */
export function PageWithPreview({
  theme,
  layout,
  preferences,
  lead,
  children,
}: Pick<PluginSurfaceProps, "theme" | "layout"> & {
  preferences: Preferences;
  /** Shown above the preview on a phone (the page's first step), above the settings beside it. */
  lead?: ReactNode;
  children: ReactNode;
}) {
  const [width, setWidth] = useState(0);
  const side = !layout.compact && width >= SIDE_BY_SIDE;
  const preview = (
    <Preview
      theme={theme}
      layout={layout}
      height={side ? 640 : 420}
      width={side ? PREVIEW_WIDTH : undefined}
      preferences={preferences}
      sticky={side}
    />
  );
  const settings = (
    // Under the preview it fills the page width; sized by its content it overflowed a phone.
    <View style={{ flex: side ? 1 : undefined, alignSelf: side ? undefined : "stretch", minWidth: 0, gap: 16 }}>
      {side ? lead : null}
      {children}
    </View>
  );
  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{ flexDirection: side ? "row" : "column", alignItems: "flex-start", gap: 20 }}
    >
      <SaveRetry preferences={preferences} />
      {side || !lead ? null : <View style={{ alignSelf: "stretch" }}>{lead}</View>}
      {side ? settings : preview}
      {side ? preview : settings}
    </View>
  );
}

/** The sidebar, read-only, on built-in sample data, in the saved view. */
function Preview({
  theme,
  layout,
  height,
  width,
  preferences,
  sticky,
}: Pick<PluginSurfaceProps, "theme" | "layout"> & {
  height: number;
  width?: number;
  preferences: Preferences;
  sticky: boolean;
}) {
  const palette = makePalette(theme);
  const base = useMemo(() => makeSample(Date.now()), []);
  const { features, labelRules, autoLabels } = preferences.values;
  const sample = useMemo(
    () => withSampleLabels(base, { ...preferences.values, features, labelRules, autoLabels }),
    // Only the label settings change the sample.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [base, features.labels, labelRules, autoLabels],
  );
  const shown = useMemo(
    () => ({ ...preferences, values: previewValues(preferences.values) }),
    [preferences],
  );
  return (
    <View
      style={{
        width: width ?? "100%",
        gap: 8,
        // Web only: the preview stays beside the settings while they scroll.
        ...(sticky ? { position: "sticky" as "relative", top: 12 } : null),
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: TYPE.meta.size }}>Preview</Text>
        <Text
          style={{
            color: theme.colors.foregroundMuted,
            fontSize: TYPE.micro.size,
            paddingHorizontal: 7,
            paddingVertical: 1,
            borderRadius: 9,
            backgroundColor: theme.colors.surface2,
          }}
        >
          Sample data
        </Text>
      </View>
      <View
        style={{
          height,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: palette.backdrop,
          overflow: "hidden",
        }}
      >
        <SampleProvider value={sample}>
          <WorkspaceSidebar
            theme={theme}
            layout={layout}
            active={NO_ACTIVE}
            navigation={PREVIEW_NAVIGATION}
            dismiss={noop}
            readOnly
            preferences={shown}
          />
        </SampleProvider>
      </View>
    </View>
  );
}
