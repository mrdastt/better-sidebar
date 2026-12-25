import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  autoColorName,
  autoHostColorName,
  colorFor,
  hostColor,
  labelColor,
  makeColors,
  PRESET_DEFINITIONS,
  spreadColors,
  customColor,
} from "../client/colors";
import { makePalette } from "../client/palette";
import {
  COLOR_NAMES,
  DEFAULT_PREFERENCES,
  HOST_COLOR_NAMES,
  layoutSettings,
  PRESETS,
  PROJECT_COLOR_NAMES,
  parseHexColor,
} from "../shared/preferences";

const defaults = {
  appearance: DEFAULT_PREFERENCES.appearance,
  hostOverrides: {},
  projectColors: {},
  labelColors: {},
};

// WCAG contrast between two #rrggbb colors.
function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const channel = (index: number) => {
      const value = parseInt(hex.slice(index, index + 2), 16) / 255;
      return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const SIDEBAR = { dark: "#141716", light: "#f4f4f5" };

describe("colour presets", () => {
  it("starts on Paseo's colours, and reads a stored Default preset as Soft", () => {
    assert.equal(DEFAULT_PREFERENCES.appearance.preset, "paseo");
    const parsed = layoutSettings.schema.parse({ appearance: { preset: "default" } });
    assert.equal(parsed.appearance.preset, "soft");
  });

  it("uses the preset's own values", () => {
    assert.deepEqual(colorFor("violet", "soft", true), {
      fill: "#c4b4e5",
      ink: "#1b1d1c",
      text: "#c4b4e5",
      tint: "#c4b4e529",
    });
    assert.equal(colorFor("violet", "soft", false).fill, "#ddcffa");
    assert.equal(colorFor("violet", "soft", false).text, "#6b578f");
    // Paseo is stock's identity colours: tile fill, white letter, identityForeground for text.
    assert.deepEqual(colorFor("indigo", "paseo", true), {
      fill: "#6a70b8",
      ink: "#ffffff",
      text: "#9299d5",
      tint: "#6a70b829",
    });
    assert.equal(colorFor("blue", "vivid", true).ink, "#ffffff");
  });

  it("defines every colour in every preset and theme as hex", () => {
    const hex = /^#[0-9a-f]{6}$/i;
    for (const preset of PRESETS)
      for (const dark of [true, false])
        for (const name of PROJECT_COLOR_NAMES) {
          const color = colorFor(name, preset, dark);
          assert.ok(hex.test(color.fill) && hex.test(color.ink) && hex.test(color.text), name);
        }
  });

  it("keeps tile letters readable on every tile", () => {
    for (const preset of PRESETS)
      for (const dark of [true, false])
        for (const name of PROJECT_COLOR_NAMES) {
          const { fill, ink } = colorFor(name, preset, dark);
          const ratio = contrast(ink, fill);
          // Bold letters on a small solid tile: the large-text floor.
          assert.ok(ratio >= 3, `${preset} ${dark ? "dark" : "light"} ${name}: ${ratio.toFixed(2)}`);
        }
  });

  it("keeps text in a colour readable on the sidebar in both themes", () => {
    for (const preset of PRESETS)
      for (const name of PROJECT_COLOR_NAMES) {
        const onDark = contrast(colorFor(name, preset, true).text, SIDEBAR.dark);
        const onLight = contrast(colorFor(name, preset, false).text, SIDEBAR.light);
        assert.ok(onLight >= 4.5, `${preset} ${name} on light: ${onLight.toFixed(2)}`);
        // Vivid fills are darker; as group icon strokes they need the graphics floor.
        assert.ok(onDark >= (preset === "vivid" ? 3 : 4.5), `${preset} ${name} on dark`);
      }
  });

  it("gives one ink per preset and theme", () => {
    for (const preset of PRESETS)
      for (const dark of [true, false])
        assert.equal(
          new Set(COLOR_NAMES.map((name) => colorFor(name, preset, dark).ink)).size,
          1,
        );
    assert.equal(PRESET_DEFINITIONS.soft.ink(false), "#2a2c2b");
  });
});

describe("automatic colours spread over the list", () => {
  // OKLCH hues of the palette, for checking that neighbours differ.
  const hue: Record<string, number> = {
    violet: 300, sky: 225, emerald: 160, orange: 55, pink: 350,
    indigo: 275, teal: 190, red: 22, amber: 85, blue: 250,
  };
  const gap = (a: string, b: string) => {
    const d = Math.abs(hue[a] - hue[b]);
    return Math.min(d, 360 - d);
  };
  const names = Array.from({ length: 40 }, (_, i) => `/home/you/projects/repo-${i * 7919}`);
  const sixProjects = ["api", "design", "blog", "storefront", "docs", "website"];

  it("gives neighbours colours at least 40 degrees of hue apart, and never the same two apart", () => {
    for (const list of [names, sixProjects]) {
      const spread = spreadColors(list, {});
      const colors = list.map((key) => spread.get(key)!);
      for (let i = 1; i < colors.length; i++) {
        assert.ok(gap(colors[i], colors[i - 1]) >= 40, `${colors[i - 1]} then ${colors[i]}`);
        if (i > 1) assert.notEqual(colors[i], colors[i - 2]);
      }
    }
  });

  it("keeps a project's hashed colour when its neighbours allow it", () => {
    const spread = spreadColors(names, {});
    const kept = names.filter((key) => spread.get(key) === autoColorName(key)).length;
    assert.ok(kept >= names.length / 2, `${kept} of ${names.length} kept`);
  });

  it("never overrides a chosen colour, and spreads around it", () => {
    const chosen = { [names[3]]: "pink" as const, [names[4]]: "pink" as const };
    const spread = spreadColors(names, chosen);
    assert.equal(spread.has(names[3]), false);
    assert.equal(spread.has(names[4]), false);
    assert.ok(gap(spread.get(names[5])!, "pink") >= 40);
    assert.notEqual(spread.get(names[6]), "pink");
  });

  it("changes nothing above a removed or added project and settles back soon below it", () => {
    const before = spreadColors(names, {});
    let changedTotal = 0;
    for (let removed = 0; removed < names.length; removed++) {
      const list = names.filter((_, i) => i !== removed);
      const after = spreadColors(list, {});
      const changed = list.filter((key) => after.get(key) !== before.get(key));
      for (const key of changed) assert.ok(names.indexOf(key) > removed);
      changedTotal += changed.length;
    }
    assert.ok(changedTotal / names.length < 2, `${changedTotal / names.length} changed on average`);
    const added = spreadColors([...names.slice(0, 10), "/new/project", ...names.slice(10)], {});
    for (const key of names.slice(0, 10)) assert.equal(added.get(key), before.get(key));
  });

  it("colours a project through makeColors in list order", () => {
    const soft = { ...defaults, appearance: { ...defaults.appearance, preset: "soft" as const } };
    const colors = makeColors(soft, true, sixProjects);
    const spread = spreadColors(sixProjects, {});
    for (const key of sixProjects) assert.deepEqual(colors.project(key), colorFor(spread.get(key)!, "soft", true));
  });

  it("keeps stock's hashed colours under Paseo's colours, without spreading", () => {
    const colors = makeColors(defaults, true, sixProjects);
    for (const key of sixProjects) assert.deepEqual(colors.project(key), colorFor(autoColorName(key), "paseo", true));
  });
});

describe("colours by item", () => {
  it("gives a project its hashed colour, or the chosen one, in the preset", () => {
    for (const preset of PRESETS) {
      const appearance = { ...defaults.appearance, preset };
      const colors = makeColors({ ...defaults, appearance, projectColors: { repo: "teal" } }, true);
      assert.deepEqual(colors.project("repo"), colorFor("teal", preset, true));
      assert.deepEqual(colors.project("other"), colorFor(autoColorName("other"), preset, true));
    }
  });

  it("keeps a label's chosen Soft colour under every preset, and leaves the rest neutral", () => {
    for (const preset of PRESETS) {
      const appearance = { ...defaults.appearance, preset };
      const colors = makeColors({ ...defaults, appearance, labelColors: { reply: "red" } }, false);
      assert.deepEqual(colors.label("reply"), labelColor("red", false));
      assert.equal(colors.label("other"), null);
    }
  });

  it("maps a host's chosen or automatic colour into the preset", () => {
    const colors = makeColors(
      {
        ...defaults,
        hostOverrides: {
          srv: { color: "coral", icon: "auto" },
          other: { color: "auto", icon: "auto" },
        },
      },
      true,
    );
    assert.deepEqual(colors.host("srv"), hostColor("coral", "paseo", true));
    assert.deepEqual(colors.host("other"), hostColor(autoHostColorName("other"), "paseo", true));
    for (const name of HOST_COLOR_NAMES)
      assert.ok(
        (PROJECT_COLOR_NAMES as readonly string[]).every((project) => project !== name),
        name,
      );
  });
});

describe("status colours", () => {
  it("keep marks and words readable on Paseo's dark and light sidebars", () => {
    const theme = (surface0: string) =>
      makePalette({
        colors: { surface0, foreground: "#000000", foregroundMuted: "#777777", border: "#888888", surface1: "#ffffff", surface2: "#ffffff" },
      } as never);
    for (const [surface0, background] of [
      ["#181b1a", SIDEBAR.dark],
      ["#ffffff", SIDEBAR.light],
    ]) {
      const { dot, word } = theme(surface0);
      // Marks are shapes (the 3:1 graphics floor); words are 11 px text (4.5:1).
      for (const [name, color] of Object.entries(dot))
        assert.ok(contrast(color, background) >= 3, `mark ${name} on ${background}`);
      for (const [name, color] of Object.entries(word))
        assert.ok(contrast(color, background) >= 4.5, `word ${name} on ${background}`);
    }
  });
});

describe("the status line's gray", () => {
  it("reads on the open row in light, dark and unknown themes", () => {
    for (const [surface0, foreground, foregroundMuted, open] of [
      ["#ffffff", "#1a1a1e", "#71717a", "#d4d4d5"],
      ["#18181b", "#fafafa", "#a1a1aa", "#272729"],
      // Unknown themes: the open row is the text color at 15% (light) or 9% (dark) over the surface.
      ["#fdf6e3", "#073642", "#657b83", "#d8d9cb"],
      ["#002b36", "#eee8d5", "#839496", "#153c44"],
    ]) {
      const { mutedOnSelected } = makePalette({
        colors: { surface0, foreground, foregroundMuted, border: "#888888", surface1: surface0, surface2: surface0 },
      } as never);
      assert.ok(contrast(mutedOnSelected, open) >= 4.5, `${mutedOnSelected} on ${open}`);
    }
  });
});

describe("custom colours", () => {
  it("reads typed hex in short or long form and refuses the rest", () => {
    assert.equal(parseHexColor("#ABC"), "#aabbcc");
    assert.equal(parseHexColor("12abEF"), "#12abef");
    assert.equal(parseHexColor("#12345"), undefined);
    assert.equal(parseHexColor("teal"), undefined);
  });

  it("keeps a custom colour readable as text and as a tile letter in both themes", () => {
    for (const hex of ["#101010", "#f0f0a0", "#3366ff", "#ff4400"])
      for (const dark of [true, false]) {
        const color = customColor(hex, dark);
        assert.equal(color.fill, hex);
        assert.ok(contrast(color.ink, hex) >= 3, `${hex} ink`);
        assert.ok(contrast(color.text, dark ? SIDEBAR.dark : SIDEBAR.light) >= 4.5, `${hex} text ${dark}`);
      }
  });
});
