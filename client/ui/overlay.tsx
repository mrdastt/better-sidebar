import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Modal } from "react-native";
import { SidebarContextProvider, useSidebar } from "../context";
import { canPortal, portal } from "./portal";

/**
 * Draws over the whole app. On the web that is a portal into the page's body. The iOS and Android
 * apps have no page: there the children are drawn by `OverlayHost`, in one native `Modal` at the
 * sidebar's root. Drawn in place they would sit inside the row that opened them, clipped by it.
 *
 * One modal for the sidebar, not one per menu: a menu's page can be a component of its own, and
 * iOS drops a modal that opens while another one closes.
 */
interface Layer {
  children: ReactNode;
  /** Android's Back. */
  onBack(): void;
}
interface Host {
  show(owner: object, layer: Layer): void;
  hide(owner: object): void;
}

const HostContext = createContext<Host | null>(null);

/** Sits inside the sidebar's other providers: overlay content is drawn here and reads them. */
export function OverlayHost({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<{ owner: object; layer: Layer } | null>(null);
  const host = useMemo<Host>(
    () => ({
      show: (owner, layer) => setShown({ owner, layer }),
      hide: (owner) => setShown((current) => (current?.owner === owner ? null : current)),
    }),
    [],
  );
  return (
    <HostContext.Provider value={host}>
      {children}
      {canPortal() ? null : (
        <Modal
          visible={!!shown}
          transparent
          statusBarTranslucent
          navigationBarTranslucent
          onRequestClose={() => shown?.layer.onBack()}
        >
          {shown?.layer.children}
        </Modal>
      )}
    </HostContext.Provider>
  );
}

export function Overlay({ children, onBack }: { children: ReactNode; onBack: () => void }) {
  return canPortal() ? portal(children) : <NativeOverlay onBack={onBack}>{children}</NativeOverlay>;
}

function NativeOverlay({ children, onBack }: Layer) {
  const host = useContext(HostContext);
  const sidebar = useSidebar();
  const owner = useRef({}).current;
  // Every render: the menu's rows changed. A page that replaces another in one commit takes the
  // modal over before it closes.
  useLayoutEffect(() => {
    host?.show(owner, { children: <SidebarContextProvider value={sidebar}>{children}</SidebarContextProvider>, onBack });
  });
  useLayoutEffect(() => () => host?.hide(owner), [host, owner]);
  return null;
}
