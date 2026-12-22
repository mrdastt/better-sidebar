import type { ReactNode, ReactPortal } from "react";
import { Platform } from "react-native";

/**
 * A React portal into document.body, on the web only. Paseo hands plugins no react-dom, but a
 * portal is only an element the host renderer (react-dom under react-native-web) knows how to
 * mount: its `$$typeof` is React's registered `react.portal` symbol, as react-dom's createPortal
 * builds. Context and events flow through it as usual. Without it a menu is clipped by the
 * sidebar's scroller, whose overflow and transform also trap `position: fixed`.
 */
const PORTAL = Symbol.for("react.portal");

type Body = { appendChild?: unknown } | null | undefined;
const body = (): Body => (globalThis as { document?: { body?: Body } }).document?.body;

/** Whether `portal` can draw outside the plugin's surface here. */
export const canPortal = (): boolean => Platform.OS === "web" && !!body()?.appendChild;

/** `children` drawn into the page's body (web), or in place where there is no page. */
export function portal(children: ReactNode): ReactNode {
  const container = body();
  if (!canPortal()) return children;
  return { $$typeof: PORTAL, key: null, children, containerInfo: container, implementation: null } as unknown as ReactPortal;
}
