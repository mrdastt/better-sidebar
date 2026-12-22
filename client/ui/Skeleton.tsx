import { Platform, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { prefersReducedMotion } from "../web";
import { radius, space, STOCK_ROW } from "./tokens";

const breathe =
  Platform.OS === "web" && !prefersReducedMotion()
    ? ({ animationKeyframes: [{ "0%": { opacity: 1 }, "50%": { opacity: 0.55 }, "100%": { opacity: 1 } }], animationDuration: "1200ms", animationIterationCount: "infinite" } as object)
    : null;

/** Rows of tile and title bars in the list's shape while the layout loads; still under reduced motion. */
export function SidebarSkeleton({ theme, rows = 8 }: { theme: PluginTheme; rows?: number }) {
  const bar = theme.colors.surface2;
  return (
    <View accessibilityLabel="Loading workspaces" style={{ paddingHorizontal: STOCK_ROW.edge, paddingTop: space.s3, ...breathe }}>
      <View style={{ height: 8, width: 48, marginLeft: space.s2, marginBottom: space.s4, borderRadius: radius.r1, backgroundColor: bar }} />
      {Array.from({ length: rows }, (_, index) => (
        <View
          key={index}
          style={{ height: STOCK_ROW.oneLine, flexDirection: "row", alignItems: "center", gap: STOCK_ROW.gap, paddingHorizontal: space.s2 }}
        >
          <View style={{ width: STOCK_ROW.tile, height: STOCK_ROW.tile, borderRadius: radius.r1, backgroundColor: bar }} />
          <View style={{ height: 8, width: `${45 + ((index * 17) % 35)}%`, borderRadius: radius.r1, backgroundColor: bar }} />
          <View style={{ flex: 1 }} />
          <View style={{ height: 8, width: 18, borderRadius: radius.r1, backgroundColor: bar }} />
        </View>
      ))}
    </View>
  );
}
