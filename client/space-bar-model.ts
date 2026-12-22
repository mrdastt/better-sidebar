import type { SpacesBar } from "../shared/preferences";

/**
 * What one Spaces bar item shows: its icon, or its coloured dot. A space with no icon is always
 * its dot. Icons mode, touch (no hover) and a hovered bar show every icon; resting Dots mode shows
 * only the active space's.
 */
export function spaceBarLook(
  mode: SpacesBar,
  item: { hasIcon: boolean; active: boolean },
  bar: { hovered: boolean; touch: boolean },
): "icon" | "dot" {
  if (!item.hasIcon) return "dot";
  if (mode === "icons" || bar.touch || bar.hovered || item.active) return "icon";
  return "dot";
}

/** Common emoji offered on a space's Icon page; "Type an emoji…" takes any other. */
export const SPACE_EMOJI = [
  "🏠", "💼", "🧪", "🚀", "🤖", "🌍", "📚", "❤️",
  "🔧", "💻", "🐛", "💡", "⭐", "🎨", "🎮", "🎵",
  "📝", "🔥", "🌱", "☕", "🧠", "📦", "🔒", "🎯",
] as const;
