# BetterSidebar

A sidebar for [Paseo](https://paseo.sh) with Spaces, groups and drag order: switch between sets of projects, file them in folders of your own, and put everything in the order you want.

<a href="https://cdn.jsdelivr.net/gh/mrdastt/better-sidebar@f4452dba9a9545d16245399ec42e10d8ec95f542/better-sidebar.mp4"><img src="assets/cover.png" width="720" alt="The sidebar with a group of projects, workspaces with colored labels, and the Spaces bar under them"></a>

[Watch the 30-second video](https://cdn.jsdelivr.net/gh/mrdastt/better-sidebar@f4452dba9a9545d16245399ec42e10d8ec95f542/better-sidebar.mp4)

## Get started

1. Pick **one machine**, the one that is online most, and install it there:

   ```bash
   paseo plugin add mrdastt/better-sidebar
   ```

2. Open Settings > Sidebar > Sidebar view and choose **BetterSidebar**.
3. Pick a preset under Settings > Plugins > BetterSidebar, or keep the default look, which matches Paseo's own sidebar.

### Install it on one machine only

That machine keeps your groups, Spaces and order. Every computer, browser and phone connected to it shows the same sidebar, with projects from every machine you connect to. There is nothing else to set up.

Don't install it on a second machine. Each install keeps its own arrangement and they don't sync with each other, so your sidebar could change depending on which machine is online.

To go back, choose the default view in the same setting; your arrangement is kept. BetterSidebar needs Paseo 0.19.0 or later, on the machine and in the app.

## Features

### Groups

Groups are folders of your own. They hold projects, workspaces and single chats, from any machine. Make one from a row's menu, then drag more into it. Deleting a group asks first when it holds something, and what is in it stays in the sidebar.

<img src="assets/groups.png" width="720" alt="A project is dragged onto the group Shop to file it there">

### Chats with no project

Chats that belong to no project sit together in a "No project" group above your projects. You can pin and label them, or move one into a group or Space, like any other.

### Spaces

A Space holds the chats, workspaces, projects and groups you move into it, and shows only those. Turn Spaces on in the settings, then right-click a chat, workspace, project or group and choose **Move to space**. On touch, use its menu button. Pick a Space, or **New space...** to make one.

Each thing is in one Space at a time. A chat or workspace can have a different Space than its project. **Remove from space**, in the same menu, puts it back. **All** always shows everything.

A bar at the bottom shows your Spaces and a + for the next one. Click one to switch. Right-click it, or long-press on touch, to rename it or change its icon and color.

<img src="assets/spaces.png" width="720" alt="Two Spaces side by side, Product and Writing, each with its own projects and its icon lit in the bar at the bottom">

### Drag to reorder

Drag projects, workspaces, chats, groups and machines. On touch, hold and then move. With the keyboard, press Alt+Enter on a row and use the arrow keys. A list can also sort itself by newest or recent activity.

<img src="assets/reorder.gif" width="360" alt="A project and then a workspace are dragged to a new place in the list">

### Labels

Paseo's labels show on every row. With Labels on, each one can have its own style, color and icon. Rules can add labels by title or project, and automatic labels can show a chat's status or model.

<img src="assets/labels.png" width="720" alt="The colors a label can have, in a workspace's menu, beside the rules that add labels by title or project">

### Pin new chats automatically

With this on, each chat you start is pinned once. Chats started by agents, schedules, scripts and other plugins are left alone, and a chat you unpin stays unpinned. A chat counts as started by a script when it was given a label at the start, as in `paseo run --label job=nightly`. Labels you give a workspace don't matter here. It is off by default.

**Pin new chats with no project**, right below it, does the same for chats that belong to no project. It follows the first switch until you set it.

<img src="assets/pin.gif" width="640" alt="A new chat is started and appears under Pinned by itself">

### Views and presets

List your work by project, machine, status or in one flat list. The Paseo, Organized, Dense and Triage presets set the view, features and look together. Each one keeps your changes.

<img src="assets/presets.png" width="720" alt="The Paseo, Organized, Dense and Triage presets in the settings, with a live preview beside them">

<img src="assets/views.png" width="720" alt="The Status view in a light theme: what needs input first, then what is ready to review and what is working">

### Row menu

Right-click any row or heading, or use its menu button, for Paseo's own actions and the sidebar's. **Select** picks several rows at once.

<img src="assets/row-menu.png" width="440" alt="A workspace's menu, with actions to pin, rename, label, group, move and archive it">

### Phone

<img src="assets/phone.png" width="720" alt="The same groups and order in the sidebar on a computer and on a phone">

### And more

- **Tree** lists a workspace's chats under it.
- **Inbox strip** shows what needs you at the top, and **status chips** count running, waiting and failed work.
- **Older fold** tucks away workspaces that have been idle for longer than you choose.
- **Hover cards** show a workspace's branch, pull request, chats and context use.
- **Shortcuts.** Cmd/Ctrl+Alt+S opens the Space menu. On Paseo 0.21 or later, Cmd/Ctrl+Alt+Shift+S switches between this sidebar and Paseo's own. Change them in Settings > Shortcuts.

## Settings

Settings > Plugins > BetterSidebar has four pages, with a live preview beside the first two.

| Page | What is on it |
|---|---|
| Sidebar | Presets, view, features, Pinned |
| Look | Size, one-line rows, status marks, status line, color sets, icons |
| Labels | Label styles, rules, automatic labels |
| Device | Whether this device keeps its own order or look, what agents may do, resets, About |

### Agent tools

Agents get `sidebar_*` tools to read and arrange the sidebar. Each action has a switch under Device > Agents. Reading, adding, labeling and pinning are on by default. Renaming, reordering, moving and deleting are off. A chat gets the tools that are switched on when it opens, and the ones for groups only while Groups is on. They don't reach chats with no project yet, since Paseo doesn't show those to a plugin's server part.

### For plugin authors

Other plugins can show their state in the sidebar through Paseo metadata and labels:

| Key | Where | Value | Effect |
|---|---|---|---|
| `better-sidebar.status` | Workspace metadata | `{ text, state, step?, of?, waitingOn? }`, with `state` one of `"working"`, `"done"`, `"stopped"` | A status line under the row, such as "3/5 Running tests". While `"working"`, a `waitingOn` of 1 or more (how many things it started and waits for) makes it "Waiting · Running tests" |
| `plaza.status` | Workspace metadata | The same shape | The same line, when `better-sidebar.status` has none |
| `better-sidebar.state` | Chat metadata | `"working"` or `"needs-you"` | The row shows Running or Needs you |
| `better-sidebar.stateAt` | Chat metadata, optional | ISO time of the last write | Without a new write, the state stops counting after 5 minutes |
| `better-sidebar.skip-pin` | Chat or workspace label | Any | Automatic pinning leaves the chat alone |

Set a metadata key to `null` to clear it. If you set `better-sidebar.stateAt`, write both keys again every minute while the work goes on. Automatic pinning already skips a chat that has any label of its own, other than Paseo's `paseo.*` keys. Use `better-sidebar.skip-pin` for a chat that has no other label. Set it when you create the chat: automatic pinning decides once, when the first chat of a new workspace shows.

## Privacy

The plugin sends nothing to outside services. It has no analytics and starts no other programs.

**It reads**, through Paseo:

- projects, workspaces and chats: names, folders, status, labels, and git and pull request state
- each chat's title, model, context use, cost and last error, but not its messages
- in the web and desktop apps, Paseo's own display settings and machine list from the browser's storage
- `http://127.0.0.1:6767/api/status`, the daemon on your own computer, to tell which machine you are on

**It writes:**

- your arrangement and settings, to `plugin-settings/better-sidebar/layout.json` in Paseo's home folder on the machine that runs the plugin
- folds, filters and a device's own copy of the layout, to that device's plugin settings, and the height of the top area to the browser's storage
- Paseo labels and pins, when you, a setting or an agent tool asks for it, and a `better-sidebar.auto` metadata key that records which labels the plugin set
- renames, archives, read marks and project removals, when you choose them in a menu

When an agent calls a `sidebar_*` tool, the result goes to that agent's model provider. It holds project, workspace and group names. Turn off **See the sidebar** under Device > Agents to stop that.

## Development

```bash
npm ci --ignore-scripts
npm run typecheck
npm test
```

To try a local copy, run `paseo plugin install <folder>`, and `paseo plugin reload better-sidebar` after a change.

Mark as read, project rename and remove, and the top area's height rely on parts of the Paseo app that plugins have no official call for. After a Paseo update, this checks that they are still there:

```bash
node tests/host-runtime-check.mjs <the largest web-ui/_expo/static/js/web/index-*.js of the installed Paseo>
```
