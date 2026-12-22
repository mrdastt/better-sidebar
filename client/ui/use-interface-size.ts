import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { interfaceSize, UI_BASE } from "./tokens";

/**
 * The user's Paseo interface size, re-read every few seconds on web so a change in Paseo's
 * Appearance settings reaches the sidebar without a reload. Native apps keep Paseo's base.
 */
export function useInterfaceSize(): number {
  const web = Platform.OS === "web";
  const [size, setSize] = useState(() => (web ? interfaceSize() : UI_BASE));
  useEffect(() => {
    if (!web) return;
    const timer = setInterval(() => setSize(interfaceSize()), 2000);
    return () => clearInterval(timer);
  }, [web]);
  return size;
}
