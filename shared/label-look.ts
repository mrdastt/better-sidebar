import { labelKey } from "./labels";
import type { ColorChoice, LabelStyle, SidebarPreferences } from "./preferences";

/** How one label draws: its style, its chosen colour (none is neutral) and its icon. */
export interface ResolvedLabel {
  name: string;
  key: string;
  style: LabelStyle;
  color: ColorChoice | null;
  icon?: string;
}

/**
 * A label's look from the settings: its own style, else the default style. Without the Labels
 * feature (`styled` false) every label takes the default style, neutral and without an icon.
 */
export function resolveLabel(
  name: string,
  values: Pick<SidebarPreferences, "labelColors" | "labelStyles" | "appearance">,
  styled = true,
): ResolvedLabel {
  const key = labelKey(name);
  const own = styled ? values.labelStyles[key] : undefined;
  return {
    name,
    key,
    style: own && own.style !== "default" ? own.style : values.appearance.tagStyle,
    color: (styled && values.labelColors[key]) || null,
    ...(own?.icon ? { icon: own.icon } : null),
  };
}

/** A row shows at most `max` labels; the rest count as "+N" and show in the hover card. */
export function rowLabels<T>(labels: readonly T[], max = 2): { shown: readonly T[]; more: number } {
  return labels.length <= max
    ? { shown: labels, more: 0 }
    : { shown: labels.slice(0, max), more: labels.length - max };
}
