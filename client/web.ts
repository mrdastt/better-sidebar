/**
 * The few DOM calls the sidebar makes on web (react-native-web renders Views as elements).
 * Typed here because the plugin builds without the DOM library; every call is guarded, so
 * native platforms get no-ops.
 */
interface WebNode {
  contains(other: unknown): boolean;
  focus?: () => void;
  matches?: (selector: string) => boolean;
  querySelector?: (selector: string) => WebNode | null;
  addEventListener?: (type: string, listener: (event: WebEvent) => void, capture?: boolean) => void;
  removeEventListener?: (type: string, listener: (event: WebEvent) => void, capture?: boolean) => void;
}

interface WebDocument {
  addEventListener(type: string, listener: (event: WebEvent) => void, capture?: boolean): void;
  removeEventListener(type: string, listener: (event: WebEvent) => void, capture?: boolean): void;
}

export interface WebEvent {
  key?: string;
  target?: unknown;
  stopPropagation?: () => void;
}

export const webDocument = (globalThis as { document?: WebDocument }).document ?? null;

/** A rendered View as a DOM node, or null off web. */
export const asWebNode = (node: unknown): WebNode | null =>
  node && typeof (node as WebNode).contains === "function" ? (node as WebNode) : null;

/** Whether `prefers-reduced-motion: reduce` is set; false off web. */
export function prefersReducedMotion(): boolean {
  const media = (globalThis as { matchMedia?: (query: string) => { matches: boolean } }).matchMedia;
  return typeof media === "function" && media("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Ignores the click a browser sends for the finger that just lifted: a busy one sends it late, onto
 * whatever opened under the finger meanwhile. That click, the next press or a moment ends it, as a
 * screen reader clicks without a press.
 */
export function ignoreLiftClick(): void {
  const drop = (event: WebEvent) => {
    event.stopPropagation?.();
    end();
  };
  const end = () => {
    clearTimeout(timer);
    webDocument?.removeEventListener("click", drop, true);
    webDocument?.removeEventListener("pointerdown", end, true);
  };
  const timer = setTimeout(end, 700);
  webDocument?.addEventListener("click", drop, true);
  webDocument?.addEventListener("pointerdown", end, true);
}
