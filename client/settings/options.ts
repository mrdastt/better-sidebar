import {
  GUIDES,
  LIST_SORTS,
  NESTINGS,
  STATUS_DISPLAYS,
  TIME_FORMATS,
  VIEWS,
  GROUPED_ITEMS,
  MACHINE_ORDERS,
  TITLE_SOURCES,
  CHECKS_DISPLAY,
  MARK_STYLES,
  STATUS_LINES,
  TAG_PLACES,
  CHAT_ROW_LEADS,
  GROUP_TILES,
} from "../../shared/preferences";
import { MACHINE_ORDER, VIEW } from "../display-menu";
import { capitalize } from "../model";
import { SORT_LABEL } from "../order";

/** Option lists for the settings pages' selects. */
const options = <Value extends string>(
  values: readonly Value[],
  label: (value: Value) => string = capitalize,
) => values.map((value) => ({ value, label: label(value) }));

const labelled =
  <Value extends string>(names: Record<Value, string>) =>
  (value: Value) =>
    names[value];

export const GUIDE_OPTIONS = options(GUIDES);
export const TIME_FORMAT_OPTIONS = options(TIME_FORMATS);
export const STATUS_DISPLAY_OPTIONS = options(
  STATUS_DISPLAYS,
  labelled({ dot: "Mark", label: "Mark and word", replace: "Word" }),
);
export const VIEW_OPTIONS = options(VIEWS, (view) => VIEW[view].label);
export const NESTING_OPTIONS = options(
  NESTINGS,
  labelled({ machineFirst: "Machine first", groupFirst: "Group first" }),
);
export const GROUPED_ITEMS_OPTIONS = options(
  GROUPED_ITEMS,
  labelled({ groupOnly: "Group only", both: "Both" }),
);
export const SORT_OPTIONS = options(LIST_SORTS, labelled(SORT_LABEL));
export const MACHINE_ORDER_OPTIONS = options(MACHINE_ORDERS, labelled(MACHINE_ORDER));
export const TITLE_OPTIONS = options(
  TITLE_SOURCES,
  labelled({ title: "Title", branch: "Branch name" }),
);
export const CHECKS_OPTIONS = options(
  CHECKS_DISPLAY,
  labelled({ iconAndText: "Icon and text", icon: "Icon only", none: "Hidden" }),
);
export const MARK_STYLE_OPTIONS = options(MARK_STYLES, labelled({ paseo: "Paseo", filled: "Filled", outline: "Outline" }));
export const STATUS_LINE_OPTIONS = options(STATUS_LINES, labelled({ icon: "Gray text", all: "All in color" }));
export const TAG_PLACE_OPTIONS = options(TAG_PLACES, labelled({ below: "Below title", right: "Right side" }));
export const CHAT_ROW_OPTIONS = options(
  CHAT_ROW_LEADS,
  labelled({ both: "Mark and icon", mark: "Mark only", icon: "Icon only" }),
);
export const GROUP_TILE_OPTIONS = options(GROUP_TILES, labelled({ stack: "Stack", icon: "Icon" }));
