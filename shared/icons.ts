/** Icons a group or project can show on its tile: a small lucide set, or one typed emoji. */
export const ICON_CHOICES = [
  { name: "Folder", label: "Folder" },
  { name: "Star", label: "Star" },
  { name: "Briefcase", label: "Briefcase" },
  { name: "Blocks", label: "Blocks" },
  { name: "House", label: "Home" },
  { name: "FlaskConical", label: "Flask" },
  { name: "Rocket", label: "Rocket" },
  { name: "Bot", label: "Bot" },
  { name: "Globe", label: "Globe" },
  { name: "Book", label: "Book" },
  { name: "Heart", label: "Heart" },
  { name: "Wrench", label: "Wrench" },
  { name: "Server", label: "Server" },
  { name: "Laptop", label: "Laptop" },
  { name: "Eye", label: "Eye" },
  { name: "Ban", label: "Ban" },
  { name: "Flag", label: "Flag" },
  { name: "Lightbulb", label: "Idea" },
  { name: "Bug", label: "Bug" },
  { name: "Clock", label: "Clock" },
] as const;

const NAMES: readonly string[] = ICON_CHOICES.map((choice) => choice.name);

const segmenter =
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;

/** Code points that extend the picture before them: variation selectors, skin tones, keycap, tags. */
const EXTENDS = (cp: number) =>
  cp === 0xfe0e || cp === 0xfe0f || (cp >= 0x1f3fb && cp <= 0x1f3ff) || cp === 0x20e3 || (cp >= 0xe0020 && cp <= 0xe007f);
const ZWJ = 0x200d;
const isRegional = (cp: number) => cp >= 0x1f1e6 && cp <= 0x1f1ff;

/**
 * Splits text into clusters where Intl.Segmenter is missing (React Native): keeps an emoji with its
 * variation selector, skin tone, keycap or tag characters, ZWJ sequences (👨‍💻) and flag pairs
 * together. Enough for "is this one emoji"; not a full grapheme splitter.
 */
export function emojiClusters(text: string): string[] {
  const out: string[] = [];
  let joined = false;
  let regionalOpen = false;
  for (const char of text) {
    const cp = char.codePointAt(0) ?? 0;
    const glue: boolean = out.length > 0 && (joined || cp === ZWJ || EXTENDS(cp) || (isRegional(cp) && regionalOpen));
    if (glue) out[out.length - 1] += char;
    else out.push(char);
    regionalOpen = isRegional(cp) && !(glue && regionalOpen && !joined);
    joined = cp === ZWJ;
  }
  return out;
}

const graphemes = (text: string): string[] =>
  segmenter ? [...segmenter.segment(text)].map((part) => part.segment) : emojiClusters(text);

/** An emoji, a flag or a keycap: one picture, not a letter. */
const PICTURE = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u;

/** Whether a stored icon is one of the lucide set (as opposed to an emoji). */
export const isIconName = (icon: string): boolean => NAMES.includes(icon);

/**
 * A stored or typed icon, cleaned: a name from the set, or exactly one emoji. Anything else is
 * undefined, so a damaged value falls back to the initial.
 */
export function parseIcon(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  if (isIconName(text)) return text;
  const parts = graphemes(text);
  return parts.length === 1 && PICTURE.test(text) ? text : undefined;
}
