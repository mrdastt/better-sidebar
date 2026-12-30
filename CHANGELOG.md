# Changelog

## 0.12.1

- Fixed: on Paseo 0.23, labels set by your rules and the automatic labels could stay as they were after you changed a rule or chose Remove automatic labels.

## 0.12.0

- The text of the status line under a row is gray again, with only its icon in color. To color the whole line, choose All in color under Look > Rows > Status line.

## 0.11.1

- Fixed: in the iOS and Android apps, when several new chats were pinned at once and one failed, that one was not tried again.
- Fixed: in the iOS and Android apps, every Space command did the same as the last one in the list.

## 0.11.0

- Fixed: a change made right after another could be lost, and a save that failed was not tried again. The sidebar now saves every change in order and says when one is still waiting.
- Fixed: dragging a row while a filter, a Space or a fold hid others moved the hidden ones too. Only the row you drag changes its place.
- Fixed: a new Space did not open, a project on two machines was moved into a group or Space on one of them only, and opening a pinned workspace did not switch to its Space.
- Fixed: a chat that waits for your answer showed Running on machines without the plugin and after a reload. It now says Needs you.
- The status line under a row looks like Paseo's own, and says Waiting while a chat waits for what it started. Screen readers read it with the row.
- A machine that is offline looks it: its rows are dimmed and their marks stand still. Pin, Rename, Labels and Archive say "Machine offline" instead of hanging.
- Archiving several workspaces names each one that failed, with the reason, and keeps it selected.
- Deleting a group or Space that holds something asks first.
- Fixed: on a busy phone, holding a Space could open its Color page instead of its menu.
- Fixed: a row held at the bottom edge scrolled the list on for ever.
- Fixed: larger text was cut off, and the iOS and Android apps ignored Paseo's text size.
- Fixed: a project in a group showed as a dark band across the group's card. Hover cards are solid, a long machine name no longer pushes labels out, and heading buttons are easier to hit with a finger.
- Select mode and settings that are switched off now work with a screen reader and the keyboard.
- Agents get only the sidebar tools that are switched on, and the tools for groups only while Groups is on. That saves tokens in every chat.

## 0.10.0

- Fixed: with Paseo 0.22, one workspace without a project stopped the whole sidebar from loading.
- New: chats that belong to no project sit together in a "No project" group above your projects.
- New setting, **Pin new chats with no project**, right under **Pin new chats automatically**. It follows that switch until you set it.
- Archiving a workspace shows Paseo's own warning before a folder with files in it is deleted, also when you archive several at once.
- A row that fails to draw no longer takes the rest of the sidebar with it.

## 0.9.4

- Fixed: **Pin new chats automatically** also pinned chats started by a script, such as `paseo run --label job=nightly` on a timer. A chat that a program started with a label now stays unpinned. Labels you give a workspace change nothing.

## 0.9.3

- Fixed: in the iOS and Android apps, the menus of chats, workspaces, projects and Spaces opened out of reach inside their row. They now open as a sheet from the bottom of the screen, and so do the dialogs behind them.
- Faster on phones: the list no longer redraws while your machines reconnect after the app was in the background. Pull requests, checks and chat usage stay in place meanwhile.
- Fixed: in the apps, holding and dragging a chat or workspace moved the whole project or group around it. The row you hold is now the one that moves, it stays above the others, and they slide aside as on the desktop.
- A project, workspace or chat can be dropped anywhere in a group, not only on its heading. The group lights up while it would take the drop.
- Fixed: on Android the keyboard stayed up after a dialog closed.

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
