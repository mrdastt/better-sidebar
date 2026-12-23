import { useEffect, useLayoutEffect, useRef } from "react";
import { Keyboard, type TextInput } from "react-native";
import { canPortal } from "./portal";

/**
 * Focuses a field as it appears: spread the result on it. In the apps it waits for the menu that
 * asked for the field to be gone: focused under a native modal, a field gets no keyboard. And it
 * takes the keyboard away with the field: Android leaves it up, over half the sidebar.
 */
export function useAutoFocus() {
  const ref = useRef<TextInput>(null);
  const now = canPortal();
  useEffect(() => {
    if (now) return;
    const timer = setTimeout(() => ref.current?.focus(), 150);
    return () => clearTimeout(timer);
  }, [now]);
  useLayoutEffect(() => (now ? undefined : () => Keyboard.dismiss()), [now]);
  return { ref, autoFocus: now };
}
