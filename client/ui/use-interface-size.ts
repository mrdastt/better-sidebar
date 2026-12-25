import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { interfaceSize, UI_BASE } from "./tokens";

/**
 * The user's Paseo interface size: the theme's, which changes with the setting on every platform.
 * An app whose theme has none (before 0.21) keeps it in the browser's storage, re-read every few
 * seconds; its native apps keep Paseo's base.
 */
export function useInterfaceSize(themed: number | undefined): number {
  const stored = themed === undefined && Platform.OS === "web";
  const [size, setSize] = useState(() => (stored ? interfaceSize() : UI_BASE));
  useEffect(() => {
    if (!stored) return;
    const timer = setInterval(() => setSize(interfaceSize()), 2000);
    return () => clearInterval(timer);
  }, [stored]);
  return themed ?? size;
}
