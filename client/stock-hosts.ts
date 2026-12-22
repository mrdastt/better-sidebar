/**
 * How stock Paseo draws a machine on a row (its Host row item): the icon and colour the user
 * gave the host in Paseo's own settings. Paseo keeps them in its host registry, which the web
 * and desktop apps store in localStorage; plugins get no API for it, so this reads it there and
 * falls back to the plugin's own icon and a muted colour elsewhere.
 */
const REGISTRY_KEY = "@paseo:daemon-registry";

/** Paseo's identity colours for text (identityForeground), dark and light themes. */
const FOREGROUND_DARK: Record<string, string> = {
  violet: "#a392d5",
  sky: "#6aa6ce",
  emerald: "#6cae96",
  orange: "#cc8f64",
  pink: "#d87da3",
  indigo: "#9299d5",
  teal: "#6cacab",
  red: "#d88381",
  amber: "#b29d64",
  blue: "#7ba1d5",
};
const FOREGROUND_LIGHT: Record<string, string> = {
  violet: "#6d49b5",
  sky: "#3d6985",
  emerald: "#3e6e5d",
  orange: "#845838",
  pink: "#974168",
  indigo: "#5251c2",
  teal: "#3e6d6c",
  red: "#9c4243",
  amber: "#716239",
  blue: "#39649e",
};

/** Paseo's host icon names as Lucide icons. */
const ICONS: Record<string, string> = {
  server: "Server",
  laptop: "Laptop",
  desktop: "Monitor",
  mini: "Box",
  workstation: "Cpu",
  cloud: "Cloud",
  container: "Container",
  board: "CircuitBoard",
  terminal: "Terminal",
};

interface StockHost {
  /** Text colour, or null for Paseo's muted "none". */
  color: string | null;
  /** Lucide icon name, or null when the user left it automatic. */
  icon: string | null;
  /** The user hid the host badge in Paseo. */
  hidden: boolean;
}

interface RegistryEntry {
  serverId?: string;
  appearance?: { color?: string; icon?: string | null; badgeDisplay?: string | null };
}

let cache: { raw: string | null; byId: Map<string, RegistryEntry> } = { raw: null, byId: new Map() };

function registry(): Map<string, RegistryEntry> {
  try {
    const storage = (globalThis as { localStorage?: { getItem(key: string): string | null } }).localStorage;
    const raw = storage?.getItem(REGISTRY_KEY) ?? null;
    if (raw === cache.raw) return cache.byId;
    const list = raw ? (JSON.parse(raw) as RegistryEntry[]) : [];
    const byId = new Map(
      (Array.isArray(list) ? list : []).filter((entry) => entry.serverId).map((entry) => [entry.serverId!, entry]),
    );
    cache = { raw, byId };
    return byId;
  } catch {
    return cache.byId;
  }
}

/** The host's look in Paseo's own settings. */
export function stockHost(hostId: string, dark: boolean): StockHost {
  const appearance = registry().get(hostId)?.appearance;
  const name = appearance?.color;
  const color = name && name !== "none" ? ((dark ? FOREGROUND_DARK : FOREGROUND_LIGHT)[name] ?? null) : null;
  const icon = appearance?.icon ? (ICONS[appearance.icon] ?? null) : null;
  return { color, icon, hidden: appearance?.badgeDisplay === "hidden" };
}
