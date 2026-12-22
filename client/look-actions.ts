import { useMemo } from "react";
import type { ColorChoice, HostChoice, LabelLook } from "../shared/preferences";
import type { Preferences } from "./preferences";

/** Edits to colors and icons. Each reads the latest values, so quick edits do not clash. */
interface LookActions {
  /** Auto goes back to the color picked from the machine's id. */
  setHostColor(hostId: string, color: HostChoice | "auto"): void;
  setProjectColor(viewKey: string, color: ColorChoice | "auto"): void;
  setLabelColor(labelKey: string, color: ColorChoice | "auto"): void;
  /** A label's own style ("default" follows the default style) and icon. */
  setLabelLook(labelKey: string, look: Partial<LabelLook>): void;
  /** A set icon or one emoji; undefined goes back to the initial. */
  setProjectIcon(viewKey: string, icon: string | undefined): void;
}

/** A copy of the map with `key` set, or removed when `value` is undefined. */
function withEntry<V>(map: Readonly<Record<string, V>>, key: string, value: V | undefined) {
  const next = { ...map };
  if (value === undefined) delete next[key];
  else next[key] = value;
  return next;
}

export function useLookActions(preferences: Preferences): LookActions {
  const { update } = preferences;
  return useMemo<LookActions>(
    () => ({
      setHostColor: (hostId, color) =>
        update((current) => ({
          hostOverrides: {
            ...current.hostOverrides,
            [hostId]: {
              color,
              icon: current.hostOverrides[hostId]?.icon ?? "auto",
            },
          },
        })),
      setProjectColor: (viewKey, color) =>
        update((current) => ({
          projectColors: withEntry(
            current.projectColors,
            viewKey,
            color === "auto" ? undefined : color,
          ),
        })),
      setLabelColor: (labelKey, color) =>
        update((current) => ({
          labelColors: withEntry(
            current.labelColors,
            labelKey,
            color === "auto" ? undefined : color,
          ),
        })),
      setLabelLook: (labelKey, look) =>
        update((current) => {
          const next: LabelLook = {
            ...(current.labelStyles[labelKey] ?? { style: "default" }),
            ...look,
          };
          const plain = next.style === "default" && !next.icon;
          return {
            labelStyles: withEntry(
              current.labelStyles,
              labelKey,
              plain ? undefined : next.icon ? next : { style: next.style },
            ),
          };
        }),
      setProjectIcon: (viewKey, icon) =>
        update((current) => ({ projectIcons: withEntry(current.projectIcons, viewKey, icon) })),
    }),
    [update],
  );
}
