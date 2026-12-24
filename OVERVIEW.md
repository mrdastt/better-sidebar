BetterSidebar replaces Paseo's workspace list with one you arrange yourself: a Space for each kind of work, groups for your projects, labels in your own colors, and everything in the order you drag it. It starts out looking like Paseo's own sidebar, and each feature is a switch.

## Setup

Choose **BetterSidebar** under Settings > Sidebar > Sidebar view. Choose the default view there to switch back; your arrangement is kept. The plugin needs no account, token or external tool. It needs Paseo 0.19.0 or later, on the daemon and in the app. A few extras need a newer app: the command that switches between this sidebar and Paseo's own needs 0.21.

Install it on **one machine only**, the one that is online most. Every computer, browser and phone connected to that machine shows the same sidebar. A second install would keep its own arrangement, and the two don't sync.

## What it does

- **Spaces** show one set of work at a time. Move a chat, workspace, project or group into one from its menu, and switch between them from a bar at the bottom of the sidebar.
- **Groups** are folders of your own for projects, workspaces and single chats, from any machine.
- **No project.** Chats that belong to no project sit together in a "No project" group above your projects.
- **Order.** Drag projects, workspaces, chats, groups and machines, or sort a list by newest or recent activity. On touch, hold and then move; with the keyboard, press Alt+Enter.
- **Labels.** Paseo's labels show on every row. Give each one a style, a color and an icon, and let rules or automatic labels add them for you.
- **Views and presets.** List by project, machine, status or in one flat list. Four presets set the view, features and look together, with a live preview in the settings.
- **Pin new chats automatically** pins each chat you start yourself. It is off by default. A second switch covers chats with no project.
- **Tree, Inbox strip, status chips and Older fold** show chats under their workspace, what needs you, counts by status, and idle work folded away.
- **Agent tools.** Agents get `sidebar_*` tools to read and arrange the sidebar, and to label and pin workspaces. Each action has a switch under Device; renaming, reordering, moving and deleting are off by default.

## Data access

The plugin reads the names, folders, status, labels, git and pull request state of your projects, workspaces and chats through Paseo, to draw the rows and hover cards. It also reads each chat's title, model, context use, cost and last error. It does not read messages.

It stores the arrangement in Paseo's plugin settings on the machine that runs it, and folds and filters on each device. It writes Paseo labels and pins when you, a setting or an agent tool asks for it, and its menus can rename, archive and remove, as Paseo's own menus do. In the web and desktop apps it reads Paseo's own display settings from the browser's storage, and asks the daemon at 127.0.0.1:6767 for its id to tell which machine you are on.

The plugin sends nothing to outside services. When an agent calls a `sidebar_*` tool, the result, with project and workspace names, goes to that agent's model provider.

## Limits

- Mark as read, and renaming or removing a project, use parts of the Paseo app that plugins have no official call for. If a Paseo update changes them, those menu items are dimmed.
- Resizing Paseo's top area works in the web and desktop apps only.
- Agent tools, label rules and automatic labels don't reach chats with no project: Paseo doesn't show those to a plugin's server part. You can still label them yourself.
- While the machine that runs the plugin is offline, Paseo's own sidebar shows instead.
