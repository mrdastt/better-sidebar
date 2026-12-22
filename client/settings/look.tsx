import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { usePreferences } from "../preferences";
import { RuntimeProvider } from "../runtime";
import { MoreLook, RowsSection } from "./appearance";
import { PresetCards } from "./look-top";
import { PaletteSection } from "./palette";
import { PageWithPreview } from "./preview";

/** The Look page: rows (Size, One-line rows, line 2, status), colour sets, the rest folded, colours and icons. */
export function LookSettings({ theme, layout }: PluginSurfaceProps) {
  const preferences = usePreferences();
  if (preferences.loading) return null;
  const touch = layout.compact;
  return (
    <PageWithPreview theme={theme} layout={layout} preferences={preferences}>
      <RowsSection preferences={preferences} theme={theme} touch={touch} />
      <PresetCards preferences={preferences} theme={theme} touch={touch} />
      <MoreLook preferences={preferences} theme={theme} touch={touch} />
      <RuntimeProvider watchWorkspaces={false}>
        <PaletteSection
          preferences={preferences}
          theme={theme}
          touch={touch || layout.platform !== "web"}
        />
      </RuntimeProvider>
    </PageWithPreview>
  );
}
