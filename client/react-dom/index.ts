import type { ReactNode } from "react";

/**
 * Stand-in for react-dom, which Paseo does not hand to plugins. @dnd-kit/core imports two
 * functions from it: React 18 and later batch updates on their own, and the portal is only used
 * for an `accessibility.container`, which the sidebar never sets.
 */
export function unstable_batchedUpdates<T>(update: () => T): T {
  return update();
}

export function createPortal(children: ReactNode): ReactNode {
  return children;
}
