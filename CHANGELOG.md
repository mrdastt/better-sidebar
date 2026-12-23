# Changelog

## 0.9.2

- Rows now also show the status that a plugin writes to `plaza.status`. The sidebar's own `better-sidebar.status` comes first.
- New key `better-sidebar.stateAt`: a plugin can say when it wrote `better-sidebar.state`. A state older than 5 minutes no longer counts, so a plugin that stops halfway cannot leave a row on Running or Needs you.

## 0.9.1

- American spelling in every text, such as Color and Unlabeled. The preset Organised is now shown as **Organized**; your layout and settings stay as they are.
- New pictures and a clearer overview.

## 0.9.0

- **Move to space**, in the menus of chats, workspaces, projects, groups and several selected rows. Spaces now hold single chats and workspaces too.
- Each thing is in one Space at most. A chat or workspace can have a different Space than its project or group. A layout with a project or group in two Spaces stays as it is until you move it. A project that is in one Space by itself and in another through its group now shows only in its own.
- In a Space, the Inbox strip and status chips show only what is in that Space.
- Fixed: a single chat in a group could disappear from it after Paseo restarted.
- Fixed: a reload went back to All when the open workspace was not in the Space you had picked.
- Fixed: a hover card could stay open when the pointer left its row just as the card opened.

## 0.8.1

First public release.

- Views: Default, Machine, Status and Flat, with an optional Tree of chats under each workspace.
- Four presets (Paseo, Organized, Dense, Triage) with a live preview. Each keeps your changes.
- Groups for projects, workspaces and chats, and Spaces with a bar at the bottom of the sidebar.
- Drag order for every list with mouse, touch or keyboard, or sort by newest or recent.
- Label styles, colors, rules and automatic labels on top of Paseo's own labels.
- Pin new chats automatically (off by default).
- Inbox strip, status chips, Older fold, sticky headers and hover cards.
- Seven color sets, custom colors, icons and a Size slider from 80% to 130%.
- `sidebar_*` agent tools with a switch per action.
- A device can keep its own order or its own look.
- Metadata keys that let other plugins show a status line or raise a row.
