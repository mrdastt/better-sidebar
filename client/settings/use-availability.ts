import { availability, type Availability } from "../availability";
import type { Preferences } from "../preferences";
import { useHosts } from "../source";

/** The availability table for the settings pages: this device's layout and the known machines. */
export function useAvailability(preferences: Preferences, touch: boolean): Availability {
  const multiHost = useHosts().length >= 2;
  return availability(preferences.values, { multiHost, touch });
}
