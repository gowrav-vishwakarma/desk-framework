# Desk framework

[![tests](https://github.com/gowrav-vishwakarma/desk-framework/actions/workflows/test.yml/badge.svg)](https://github.com/gowrav-vishwakarma/desk-framework/actions/workflows/test.yml)

Keyboard-first UI for a Quasar app: shortcuts, focus order, dialogs, menu bar, and the spreadsheet grid. A product's pages, records, and API calls live in its own folder and are not part of this one.

**Examples in these docs.** Paths under `src/tenant/` and words like voucher, party or ledger name the reference app this framework was built in (the Ankpal desk, `ankpal-erp/ankpal-desk-frontend`, whose company desk is `src/tenant/` and admin desk `src/admin/`). They show one way to use a feature. Nothing here imports them, and a project that uses this package does not need them.

The framework always runs inside Quasar. `vue` (3.5.45 or later: its DOM attribute types accept `undefined` under `exactOptionalPropertyTypes`, which the framework's templates rely on) and `quasar` are peer dependencies. It also uses `vue-router`, `@tanstack/vue-virtual`, `@tanstack/vue-table`, `xlsx-js-style` and `echarts` (peers too). The testkit (`@desk/framework/testkit`) has no runtime imports: it runs in Node beside Playwright, Vitest or an MCP server without pulling them in.

**Changes:** [`CHANGELOG.md`](CHANGELOG.md), append only, with what an app has to do when it updates. A change an app can see appends its line there and updates its how-to here, in the same commit.

## Reports

The report studio (list, viewer, pivot over any report, designer) is `src/reports`, on the report engine of
`@ops/framework`; guide: [`docs/reports.md`](docs/reports.md).

## Package

`@desk/framework` ships its source (`.ts`, `.vue`, `.css`); the host's Vite and Quasar build compile it, so there is no build step here. Exports: `.` (`src/index.ts`), `./testkit` (`src/testkit/index.ts`), and `./*` for deep paths into `src/`.

A host installs it from a local checkout next to its own repository, as the ops backend does with `@ops/framework`:

```sh
git clone git@github.com:gowrav-vishwakarma/desk-framework.git
# in the host
npm install ../desk-framework   # "@desk/framework": "file:../desk-framework"
```

The host sets `install-links=true` in its `.npmrc` (npm copies the package into `node_modules`, so there is one vue and one quasar), aliases `@desk/framework` to `node_modules/@desk/framework/src` (Quasar: `build.alias`, which also writes the tsconfig paths), and adds `@desk/framework` to Vite's `optimizeDeps.exclude`. Peers: vue 3, quasar 2, vue-router 4 or 5 (the router APIs used, `useRoute`, `useRouter`, the leave guards and the injection keys, are the same in both; the tests run on 4), the TanStack table and virtual packages, echarts 6 and xlsx-js-style. The Ankpal desk (`ankpal-erp/ankpal-desk-frontend`) does all three, pins the commit it is tested with in `.desk-framework-ref`, and copies a new commit in with `npm run fw:update`.

For Ankpal, where every checkout goes and how to run the API and the desk locally is in the Workspace section of
[`ankpal-desk-frontend/README.md`](https://github.com/Ankpal-ERP/ankpal-desk-frontend#workspace-clone-and-run-everything)
(this repo sits beside the `ankpal-erp` folder, at the commit in the desk's `.desk-framework-ref`).

Here: `npm test` runs the unit tests (Vitest, happy-dom, Quasar plugin) in `test/`, and `npm run typecheck` runs `vue-tsc` over `src/` and `test/`. CI runs both.

## Import rule

Files under `src/` may import Vue, Quasar, those libraries, and other files of this package. They must not import a host app: a host's behavior comes in through `configureDesk`, props and callbacks.

## For agents

Whenever you change a product that uses this framework, split the work. Enrich the framework with the generic part, and leave the product's own meaning in the app. The framework is shared by every project that uses it, so a product name, a folder name, or a business word must not become part of it.

**Framework.** How a control behaves for any product: focus, keys, dialogs, grids, lists, layout, themes. If a second product would want the same behavior, put the mechanism here as a prop, a callback, or a `configureDesk` hook, and export a new host-facing symbol from `index.ts`. The host passes in the labels, the rows, and the decisions.

**App.** What this product means: its screens, its field names, its rules for when something opens or is required, its API, and its save shape. That code lives in the product's own folder and calls the framework. It does not belong in this package.

If one change needs both, implement the mechanism in the framework and pass the product's rule in from the app. Update this README in the same change when that boundary moves.

## Files

`src/files`: file fields that upload on pick, thumbnails, and a viewer. The host gives `configureDesk({ files })`:
`upload(file, { onProgress, signal })` answers what to store (`{ path }`, usually a temporary path the record's save
keeps), and `urlOf(file)` answers a link to show a stored file (a public address, or a short-lived signed link, so it
may be a promise; reused for `linkLifetime`, 60 s). A stored value is a path, `{ path, name?, size?, type? }`, or a
list of either (`deskFilesOf` reads all of them, and comma-joined paths).

- `DeskField kind="file"` (`v-model:files`, `file: { accept, maxSize, multiple, maxFiles }`) and `DeskFileBox`: Ctrl+Enter
  (`grid-cell-dialog`) picks, `file-view` (Space) opens the viewer, `file-remove` (Delete) takes the current file out,
  paste and drop add files; Enter and Tab move on as on every field.
- `DeskFileBox layout="gallery"` shows large tiles; `reorder` lets `file-move-back` / `file-move-on` (Alt+Left / Alt+Right)
  move the current file, `first-label` marks the first one (a product's cover image).
- Settings grid `editor: 'file'` (`file: { accept, maxSize, multiple, upload }`): Enter or a click picks, Space views,
  Delete clears. `upload: false` keeps the picked `File` for a page that reads it in the browser (an import sheet).
- `DeskFilePreview` (read only, `zoom: 'dialog' | 'tab' | 'none'`), `DeskFileThumb`, `DeskFileViewer` (+ / - / wheel
  zoom, 0 fits, drag pans, PDFs in the browser's reader, Left / Right between files, D downloads).
- The picker opens from a detached input (`pickDeskFiles`), straight from the key or click, so no editor has to stay
  open while it has focus. Tests answer it with the testkit's `deskPickFile` (Playwright's file chooser).

## Driving a page

Support AI and any other agent drive an open desk page through `window.__desk` (`automation/driver.ts`); an agent does not click grid cells. Tests use the testkit (`testkit/README.md`) both ways: a page's own test acts as a person (clicks and keys on the stable selectors the framework stamps: `data-desk-path`, `data-desk-field`, `data-setting`, `data-desk-action`, `data-desk-menu-item`), and later tests that only need the page as a step use the driver's ops (`…Direct` helpers) to go fast. Reading state always goes through the driver. Whatever a test does, it can do only what a person could do now: an op whose element a person clicks (a header, dialog or F-key button, a dialog's answer) declares it as its `target`, and the testkit clicks that element with a real pointer click (it fails when the button is hidden, disabled or covered); every other op is refused while an open modal dialog covers its node, and `navigate` is refused while a dialog is open (`automation/outcome.ts`, `registry.ts` `unreachableReason`). A `navigate` that makes a page with unsaved changes ask first returns as the question shows (`{ ok: true, asked: 'leave' }`), as a person's click does: answer the leave dialog (`answer` keep / lose / save) and the navigation then finishes or stays. Any reader (a test, an external agent, the Support AI) sees **what a dialog says** the way a person does, plus what a person infers: the driver's `dialog()` (testkit `deskDialog`, tool `desk_dialog`, also in `read('top')`) gives its title, message and lines, `reasons` (why it asks: the server's warning codes, passed by `askDeskConfirm({ reasons })`), the values it asks for, and each answer with the `answer` choices that press it and whether it `commits` for the user (an agent may never press those). A dialog's owner says this through `DeskDialog`'s `says` prop (`form/dialogSays.ts`).

The driver is installed only while the host's `automation.enabled()` is true. Ankpal's company shell sets `window.__DESK_AUTOMATION__ = true` before setup, so `__desk` is there after sign-in. A test can also open `?deskAutomation=1` (kept for the tab) or set `localStorage.deskAutomation = '1'`.

Call `waitIdle()` after a navigation or a save. Start with `snapshot({ format: 'outline', depth: 2 })`. Every later call takes a path from that snapshot (`page:payment-add/form:form/grid:payment-party`). A short name that matches more than one node is refused, and `error` plus `reason` name the exact paths and the legal values.

| Call | Use |
| --- | --- |
| `describe(path)` | The ops that node accepts, and their arguments. |
| `fields(path)` | Flat list of fields under a form: path, editor, value, options. |
| `fill(path, value)` / `fillForm(path, values)` | Set `DeskField`s. A lookup value is the label (or the only match). |
| `act(path, 'set', { key, value })` | One cell of a settings grid. Same lookup and select rules. |
| `act(grid, 'setCell', { row, col, value })` | Type into an entry-grid cell and commit it. `row` is the index. |
| `act(grid, 'openCellDialog', { row, col })` | Open the cell's dialog. `rows(grid, { limit, columns })` reads what is on screen. |
| `act(dialog, 'accept')` / `'cancel'` | OK or Cancel. `press` with `{ id }` runs a named button or page action (`action-save-form`). |
| `navigate(target)` | A route the host knows (`payment/add`). |
| `prefs.read` / `prefs.write` | The desk preference store. |

A call returns `{ ok: false, error, reason }` when it cannot do what was asked. Read `reason` and try the path or value it lists. Do not guess a second path.

**Readouts.** Figures a page shows that are not fields (a footer's totals, a running balance) are read, not filled: the page passes `DeskForm :readout` (a function returning a plain object), merged into the form node's `read()`. Ankpal's voucher form gives `footer`: `taxable`, `tax`, `roundOff`, `grandTotal`, `payable` (null when that line is not on screen) and `lines` (each footer line by id).

## AI agents (`automation/agent`): the AI never commits

An AI agent (an AI app in a panel's iframe, or a chat the page streams itself) works the open page through **client
tools**: named as the AI side declares them, run here. The framework gives the page tools (`desk_snapshot`,
`desk_describe`, `desk_read`, `desk_rows`, `desk_fields`, `desk_targets`, `desk_wait_idle`, `desk_audit`, `desk_events`,
`desk_navigate`, `desk_act`, `desk_fill`, `desk_fill_form`, `desk_press`, `desk_type`: calls into `window.__desk`); an
app adds its own (`deskAgentRuntime().register([...])`), a page adds tools while it is open (`useDeskAgentTools`).

- **Never a commit.** An agent may read, navigate and fill; it never saves, posts, cancels, confirms, deletes or approves,
  even after asking: the user presses the button. Every call runs as the agent (`runAsAgent`), and every commit is
  refused while one runs, whatever led to it: an op marked `commits` (`desk_describe` shows the mark), the form's Save
  (`DeskForm`), a sheet's save, a `DeskButton` marked `commits`, a commit key (Save, delete, the host's
  `automation.commitActions`), a question's Yes (`answerDeskConfirm`), and **every write request** (`agentWriteRefusal`:
  the host's HTTP client checks it before sending; reads that POST pass). A call that may change the page holds until the
  page is idle, so what it set off is the agent's too. The agent gets `{ ok: false, reason: 'agent-commit', error }` and
  tells the user what to press.
- **Levels.** Each tool is `read`, `navigate` or `fill`; there is no commit level.
- **A frame** (`connectAgentFrame` / `useDeskAgentFrame`): only that frame's window from the agent app's origin is heard.
  It asks `hello?` and gets the handshake: protocol, driver version, the tools it may call now (the runtime's
  `manifest`, narrowed by `allows`) and the session's credentials: **a token is never put in a frame's URL**. Then it
  calls tools by name and gets each answer with the call's id (`AITALK_FRAME_MESSAGES`: aitalk's message names).
- **Log.** `runtime.log()`: every call, its args, whether it worked and how long it took; `agent-call` and
  `agent-refused` events.

## Controlled runs (`automation/control`): watching a tool step by step

A person watches a tool (a Playwright test, an MCP agent) drive the desk, one step at a time. A bar at the bottom shows
the file, the test, its step, what runs next and why it waits; **Step** (S) runs one step, **To commit** (C) runs to the
next commit or page change, **Play** (P) runs on, **Stop** (X) ends the run, **Next** (N) leaves a test's result card
(passed, failed, known gap). **Speed** paces moves (a click, moving between cells, a key, a page load); typing keeps its
own speed. While the run waits, a shield covers the page and swallows keys, so the viewer cannot change what the test
sees; while it plays, Pause or Ctrl+. holds it before its next step. A ring marks the element the next step acts on.

- **A commit** is what the AI agent gate refuses (`agent/gate.ts`): an op that `commits`, a dialog's answer or close, a
  `DeskButton` with `commits` (it renders `data-desk-commits`), a key whose action commits (`previewDeskKey`), Escape
  over a dialog, or a button id ending in a commit word (`-save`, `-yes`, `-lose`, `-close`…). **A page change** holds too.
- **Never in a normal build.** The host imports `@desk/framework/automation/control` only under its own build flag and
  calls `installDeskControl()`; without the flag the entry is not in the bundle at all.
- **Off until a tool switches it on**, even in a build that carries it: every call goes straight through and no bar is
  drawn until `controlPage` sets `__DESK_CONTROL_ON__` before the page loads (or calls `activate()`). One test build
  serves normal runs and controlled ones.
- **Any tool through the driver is controlled as it is:** `installDeskControl` wraps the driver's acting calls (`act`,
  `fill`, `fillForm`, `keys.press` / `type`, `navigate`, a person's click). A Playwright test also calls the testkit's
  `controlPage(page)` so its own clicks, keys and page loads wait too, and tells the bar its test with
  `deskControlInfo` and its end with `deskControlResult`.
- The rules are pure (`control/decide.ts`), the controller takes a view (`control/controller.ts`), the bar is plain DOM in
  a closed shadow root (`control/bar.ts`, no `data-desk-*`); tests in `test/deskControl.spec.ts`.


A new app imports only `@desk/framework` (`src/index.ts`). That import also loads the theme stylesheets. Ankpal pages keep the deep paths they already use (`@desk/framework/grid/...` once they import the package). A new host-facing symbol is added to `index.ts`. Form layout and spreadsheet export stay off that list until a host needs them. Pivot is on it as `PivotDesigner` and, for a page that shows a fixed pivot without the designer, `PivotTable` and `PivotChart`.

## Host

Call `configureDesk` once, before `loadDeskKeymap` and before a lookup opens. Ankpal does this in `src/tenant/layout/DeskLayout.vue`.

```ts
configureDesk({
  presets, // id -> action id -> key list, or a loader (() => import('./tally.json')): only the preset in use is fetched
  presetLabels, // { id, label } shown in the keys dialog
  keyNote: (actionId) => '', // optional short note per key in the keys dialog ("Not built yet")
  offers: (actionId) => true, // optional: keys this desk has (a panel without the company menu leaves its menu keys out)
  defaultPreset,
  label: (actionId) => 'Human name',
  initialPreset: () => null, // used only when this user has no stored preset
  searchLookup: async (lookup, query) => [],
  extraBindings: { 'my-page-action': ['alt', 'l'] }, // optional default keys for the host's own actions
  // First-key commands (`focus/questionKeys.ts`) are switched off the same way: { 'field-help': [], 'grid-filter-open': [] }
  locale: () => 'en-US', // optional number locale; the browser's without it ('en-IN' gives 1,00,000.00)
  companyCurrency: () => 'USD', // optional code; without it every row is company currency (one amount)
  companyCurrencySymbol: () => '$', // optional; the browser's symbol for the code is used without it
  companyCurrencyId: () => 7, // optional; rows that name their currency by id match on it
  decimals: () => ({ qty: 3, money: 2 }), // company places, 0 to 8; default 2 each
  prefs, // optional DeskPrefStore; the IndexedDB default is used without it
});

registerDeskTheme({ id, label, swatches }); // optional extra theme, CSS under :root[data-desk-theme='<id>']
setDeskDefaultTheme(id); // optional: the theme of users who never chose one (Light otherwise); a saved choice always wins
```

A theme's CSS sets the colour tokens of `theme/desk-tokens.css`, and, for shape and depth, any of its **theme shape
tokens** (listed there under THEME-SHAPE-TOKENS): card, popup and dialog radius and shadow, grid lines, header type,
row stripe and hover, the cell cursor, buttons and their main button, inputs, the menu bar and window tabs. None is set
by default; every rule carries today's look as its fallback, so a theme sets only what it changes and other themes look
exactly as before (`test/deskThemeTokens.spec.ts`). `--desk-popup-blur: 0px` keeps menus solid while frosted bars blur.

### Keys

Every key is an action id with a key list; the preset gives them, the user changes any of them in the keys dialog
(Ctrl+Alt+K), framework keys included (Ctrl+Arrow moves, Ctrl+Enter jump, window keys). A key acts at one level
(`keys/keymap.ts` `keyLevel`), in the order a press reaches them:

- **In a field** (`DESK_FIELD_KEYS`): the focused field, grid or lookup (line dialog, star in cache, column filter,
  field help, file keys). A lookup with an editor also answers the page's New and Edit keys on its own row.
- **On the page**: the page or dialog on top (`action-…` and the page's own ids).
- **Everywhere**: the shell (`nav-…` menu pages, `quick-…` entries, `desk-…` windows, moves, search).

Two keys may share a combo only when a field key is one of them (inside its field it acts, the other works everywhere
else), or both are field keys that never hold focus together (`DESK_SHARED_FIELD_KEYS`). A page key and an everywhere key
may not: on that page the everywhere key would never run. Combos the browser keeps (`isBrowserKeptCombo`: Ctrl+W, T, N,
Q, Tab, with Shift too; Alt+F4) never reach a page and are refused. The keys dialog applies the same rules
(`deskKeyChange`): a kept combo is refused, a clashing one moves only after the user agrees. Hosts guard their presets
with `comboConflicts` and `isBrowserKeptCombo` in a unit test. The jump outline while holding the key shows only for a
Ctrl (Cmd) jump key: a held Alt is the menu's tap.

### Numbers and currencies

`currency/money.ts` is the one formatter. Do not write `toFixed(2)` or a local `Intl.NumberFormat` on a page.

- `formatDeskDecimal(value, places)`: grouping from the host's `locale`, padded to `places`, and saved digits beyond it are kept up to 8 (`10.5` → `10.50`, `10.1256` → `10.1256`). `formatDeskNumber(value, 'qty' | 'money' | n)` reads the host's decimals.
- A grid column with `decimals: 'qty' | 'money' | n` shows its number that way. The page footer sums in the column's places (money by default). Editors still open on the raw value, so focusing a cell does not rewrite it.
- A column's `emptyText` is what a blank cell shows (`'open'` for an end date not set); a value still shows as the column's type and places show it. Prefer it to a `format` that only fills blanks, which skips the date and number formatting.
- A currency column is `type: 'currency'` with the row's currency in `money` (values) or `moneyFrom` (row keys, such as `{ code: 'currency', rate: 'conversionRate' }`). Do not give it a `format`, which skips all of this.
- A row in the company currency shows one plain amount. A row in another currency shows two lines. The company amount is `amount × rate`, rounded to money places; a missing or non-positive rate counts as 1. The document amount is the saved number. Each line carries its symbol, or the code when there is none.
- Which line is on top is the **face**: `company` (default) or `document`. There is no per-person setting. A column sets it with `moneyView`: `{ face?: 'document', symbol?: 'auto' | 'always' | 'never', second?: false }`. `symbol: 'always'` adds the symbol to company rows too; `second: false` drops the second line.

The shell is `layout/DeskShell.vue` (`q-layout`). It is one viewport tall. The header, toolbar and status bar keep their own height, and the page slot fills what is left and is the only part that scrolls. The host fills those slots and installs keys with `installDeskKeys`.

`DeskMenuBar` draws a menu from `DeskMenuNode`. A node with `route` navigates. A node with `value` is picked instead: the bar emits `pick` and the host decides what to do. Enter picks a value. Right still opens that node's children. `checked` draws a tick. `icon` draws an icon before the label and `endIcon` one at the end of the row, as a mark (names in `menu/menuIcons.ts`, inline strokes in the text colour); rows of a submenu line up when any has an icon, and `hint` is the row's tooltip. `refused` shows a row the user cannot use yet, still opening its page (which says why): `permission` (denied colours, a padlock), `plan` (a tag) or `unavailable` (the app does not offer the page yet: muted, a clock; `DESK_MENU_REFUSAL_ICONS`). `up` opens the menus above the bar, which a footer menu needs. `open(index)` opens one top menu, for a shortcut.

Enter and Tab move to the next field that is on screen and can be edited. A field that is hidden, read-only, or disabled is skipped. Shift+Tab skips those the same way, going back. A text input or textarea selects its value when it takes focus, so typing replaces it and Enter moves on.

## Realtime and system notices

`src/realtime/deskRealtime.ts` (import it by path; needs `socket.io-client`) is the browser side of an ops realtime
server (`@ops/framework/realtime`): `startDeskRealtime({ url, key, ticket })` opens one connection per browser and
`key` (one tab holds it through the Web Locks API, the others hear it over a `BroadcastChannel`), with every namespace
of its ticket on it, a fresh ticket for each connection and growing waits between tries. The browser's `offline`
closes the connection at once and `online` tries again at once with the waits started over (`network` option, default
`window`), so a desk back on the network catches up without sitting out a long wait. `ticket()` answering `null`
stops it (signed out). `on(namespace, event, handler)` runs in every tab. The socket only pushes; reload over HTTP what
a message names.

`showDeskNotice({ id, title, message, details })` shows a system notice (OK only) through `DeskNoticeHost` (mount it
once, beside `DeskConfirmHost`): one at a time, above pages and dialogs; a notice of the same id while one is shown
merges into it (details added once), so a burst of changes is one dialog.

## Effects levels: how much motion and glass

`theme/deskEffects.ts` sets `data-desk-effects="off|light|full"` on the document. The user picks Auto (the default) or a level
in the theme menu (`DeskThemeEffectsSection`). Auto follows a suggestion from the machine: processor cores, memory, a
software-only GPU, the system's reduced-motion / reduced-transparency / data-saver settings and a short frame-time sample
taken after the first screen settles; the reasons show as the row's tooltip.

- **Off**: no transitions and no blur. Busy spinners still turn, because they are the only sign of work.
- **Light**: short fades and soft shadows, no blur. `--desk-chrome-blur` is forced to 0 and `backdrop-filter` is off.
- **Full**: themes may blur fixed chrome (menu bar, footer, menus, dialogs) through `--desk-chrome-blur`. Never blur grids, rows
  or anything that scrolls.

Themes key extra effects on the attribute and animate only `transform` and `opacity` for `var(--desk-motion)`.

## Compact rows: dense tables for who wants them

`theme/deskCompact.ts` puts `data-desk-compact` on the document while the user has Compact rows on (`DeskThemeCompactSection`
in the theme menu; off by default, kept per browser). It works with every theme and every grid, and changes only the drawing:

- The rules that make rows roomier are written for `:root:not([data-desk-compact])`: a layout's row spacing and medium / large
  initials. In compact rows they simply do not apply. Write a new "roomier" rule the same way.
- Cell and heading padding are the grid's tight ones, whatever the theme sets; a theme may give its own
  (`--desk-compact-cell-pad-y`, `--desk-compact-head-pad-y`).
- A field with `hideInCompact` (the designer's Hide in compact) is not drawn. A Default's `captionField` line has it. Copy,
  export and filters still read the field. Nothing is guessed: a small line without the mark, such as an amount's second
  currency, always shows.

Layouts and pages know nothing of it, so there is no compact copy of a layout to keep.

## Desk windows (opt-in)

A host that wants each menu pick in its own window renders `DeskWindowHost` where it had its routed `DeskPageLayer`, calls
`installDeskWindows(router, { place, home, titleOf })` in its layout, opens menu picks with `openDeskWindow(path)` and puts
`DeskWindowTaskbar` in its footer. A host that does none of this works as before, one page at a time.

- Windows open maximized. Moving inside a window (from a list to a form and back) stays in that window. A second pick of the same
  menu address brings its window back where it was left; one left on a `passing(path)` page (a print page) goes back to
  the menu row's own page. `pageQuery` (`['noteType']`) names query keys that make an address
  another page: each value has its own window and page, so one form serving two documents never shows one under the other's
  address. Any other query is the same page.
- Windows off screen are kept alive (`KeepAlive`, at most `maxKept`; the oldest without unsaved changes reload when shown).
  Their key layers and automation nodes are suspended (`layer.suspended`, `node.suspended`), so keys, `__desk.top` and
  snapshots see only the window on screen.
- Each window gives its pages a route of their own (`windows/windowRoute.ts`), which follows the router only while that window
  is on screen.
- Switching windows never asks about unsaved changes, because the page stays open. Closing a window with changes shows it and asks.
  `deskIsDirty` looks only at the window on screen; `deskWindowDirty(id)` marks a window on the taskbar.
- The address bar is the window on screen, so a reload shows it again. The window list is kept per browser tab
  (sessionStorage) and per place (`place(path).scope`: company, branch, year).
- Taskbar order: newest on the left. A window opened, picked again from the menu or reloaded moves to the left end; a tab
  click or key keeps its place, so its number stays. Past `maxOpen` (default 8) opening one more closes the window untouched
  longest, never the one on screen or one with unsaved changes. When the row runs short of width the first three tabs and the
  one on screen stay whole and the rest squeeze (CSS only), keeping their number and age colour; a squeezed tab opens up under
  the pointer.
- Keys: Alt+PageDown / Alt+PageUp next / previous, Ctrl+1..9 the window whose tab shows that number (the same key twice
  within half a second asks to close it: `askCloseDeskWindow`; unsaved changes ask that question instead), Ctrl+Alt+M minimize,
  Ctrl+Alt+W close, Ctrl+R reload the window on screen (`releaseReservedDeskCombo`: with windows off, Ctrl+R is the browser's
  reload again; Ctrl+Shift+R always is). Ctrl+W / Ctrl+T / Ctrl+N stay the browser's: Chrome never hands them to a page.
  Alt+1..4 are the presets' quick entries.
- A paged list in a window (`DeskGrid`, `useDeskWindowPaging`) restarts its window's age when a page or page-size change has loaded.
- Switching never reloads a page. Each taskbar entry shows its data's age, "(5 min)", and a click on it reloads that window. The age turns
  orange, then red, after the page's `useDeskFreshness({ warnAfter, staleAfter })` times (default 1 and 5 minutes).
- `__desk.windows`: `list()` (with each window's `loadedAt`), `open(target)` (as a menu pick), `activate(id)`, `minimize(id?)`, `close(id?)`, `refresh(id?)`, `mode(on?)`. With windows
  on, `navigate` is a menu pick too. A test runner sets `window.__DESK_WINDOWS__` (true / false) in an init script; `?deskWindows=1|0` in the address wins over it; else the user's choice. Automation alone cannot tell a test from a person (the in-app AI turns it on too).
- The user turns windows on or off with `setDeskWindowsOn`, kept in localStorage.

## Spotlight (Ctrl+Space)

`<DeskSpotlight :sources :synonyms :codes />` (in the shell's `overlay` slot): one search box over everything a user can go to,
in the lookup's look (the suggest table, theme tokens). `openDeskSpotlight()` opens it from a button; the key is
`desk-spotlight` (Ctrl+Space; macOS and some Linux input methods take Ctrl+Space first: the user rebinds it).

- **Sources** (`spotlight/types.ts`, `DeskSpotlightSource`): the host's. `entries()` is read at each opening (pages from
  the menu as the user sees it, with its refusal marks; settings; actions); `tail(query)` adds a last row for any query
  (Ankpal: Ask Support AI). `search(query, signal)` is for entries found elsewhere, asked after a pause in typing and
  aborted when the query changes: **records** (accounts, products, vouchers by number) come this way later, as their own
  source with a server search; nothing in the overlay changes for them.
- **Entries** (`DeskSpotlightEntry`): kind, label, `trail` (where inside its page, shown before the label:
  "Master Setup › Inventory Setup › Manage Batch"), `path` (the menu), `about` (a few words on what it does, not a help
  text: rows stay one line),
  `keywords` (other words people use), `codes` (short codes, `SI`), `related` (ids shown beside it), `key`, `refused`, `open()`.
- **Ranker** (`DeskSpotlightRanker`): the default `createFuzzySpotlightRanker` has no library. `prepare` splits each entry
  once; each word typed must match a word (whole or its plural, its start, inside it, one typo or a swap, its letters in
  order); label counts most, then keywords, path, about; synonyms match both ways; starred and recent entries rank
  higher; of equal matches a page leads an action, an action a setting; settings (`quietKinds`) come after every other
  match unless one's name is exactly what was typed or a kind word is typed ("warehouse setting" puts settings first);
  an entry's **code** leads everything once it is a finished word, with a space after it or other words beside it, in
  either order ("si ", "new si", "si new"), if the other words match too; until then "po" may still become "pos" and
  ranks as any word. `codes` (the host's whole list) names codes whose page this user may not have: such a finished code
  matches only as a whole word, so "Nothing matches" shows instead of another voucher;
  with few results, entries missing one of several words follow. An embeddings ranker can replace or wrap it later:
  same interface, loaded only when on.
- **Lists** (`deskSpotlightGroups`): nothing typed, the starred entries then the recent ones (`deskPrefs`, per user);
  typed, the hits grouped by source (the best group first), then the related entries of the top hits, then the tails.
- **Keys inside**: Up/Down move, Enter opens (then remembered as recent), Tab the next group, Ctrl+D star, Esc closes.
- **A link to one setting**: `?setting=<key>` (with `?tab=` for the tab) puts the `DeskSettingsGrid` cursor on that
  setting, so a settings entry lands exactly there. It is a one-time instruction: the grid takes it out of the address
  after landing (the same link works again; a reload does not jump back), it never asks about unsaved changes (as
  `?tab=`), and only the grid's own page reads it. With windows on, a link with a query moves the open window still on
  that page to it (a window moved on to a form is left alone), and `DeskTabs` follows a later `?tab=` on its page,
  nested strips too.

## Shell tint: which part of the app this is

`<DeskShell tint="partner">` marks the shell (`data-desk-tint`) so a user always knows which part of the app they are
in (an admin panel, a partner panel), in any theme. The app gives each tint two colours under
`.desk-shell[data-desk-tint='<name>']`: `--desk-tint-accent` (a 3 px line under the top bar) and `--desk-tint-wash`
(a faint wash over the page, use a low alpha). No tint: the shell looks as before.

## Shaping what is typed

`DeskField` props for the typed kinds (text, number, password, textarea):

- `placeholder` is the hint while the field is empty. It wins over the hint of the `placeholder` label style.
- `mask` is a pattern, one character per position: `A` a letter, `9` a digit, `*` either (`applyDeskMask` in `form/fieldMask.ts`). Typed or pasted characters fill the positions in order; one that does not fit is dropped and the position waits, and spaces and dashes go. Letters are upper-cased when the pattern takes letters. The pattern length is the longest value unless `maxlength` is given. The framework names no formats: a product keeps its own patterns (an id such as `AAAAA9999A`) in its own code.
- `formatter(value)` runs on every input, after the mask. What it returns is shown and stored, such as upper-cased text or digits only. A product's own rules (an id format) live in the product as a formatter.
- Typing filters (`form/typing.ts`): every input kind has a default filter run on each key. A `number` or `currency` field and grid cell take numbers only (digits, one decimal point, a leading minus); letters and marks are dropped as they come. A field's `formatter`, or a grid column's `typing`, replaces the default; `null` keeps everything typed. New kinds get their default in `DEFAULT_TYPING`, never per page.
- `maxlength` caps the value after the mask and formatter, not through the native attribute, so a paste like `ABCDE 1234 F` keeps its last characters once the spaces go.
- `numeric` (number kind) stores a Number, or null when empty. Without it a number field stores the typed text, as before. Text that is not a number stays text, so validation can show it.

## Required fields and errors

Any page can use this. It does not know what a page is about.

- **Required:** pass `required` to `DeskField`. The label shows `*`. After focus leaves an empty required field, it turns reddish (`--desk-invalid-bg`, `--desk-error` in `theme/desk-tokens.css`).
- **Errors:** the page builds a list of `DeskIssue` (`{ message, fieldId? }`, see `form/issues.ts`) and passes it to `DeskForm` as `:issues`.
  - An issue whose `fieldId` is on screen shows under that field.
  - Any other issue (no `fieldId`, or its field is not mounted, like a closed tab) shows as a stacked toast. Toasts have no timeout. An issue leaves the toasts when its field mounts, and disappears when it leaves the list.
- **When to check:** the page decides. The usual pattern is a `checked` ref set by the first Save, and `computed(() => checked.value ? validate(...) : [])`, so the list rechecks as the user types and a fresh form is not red.
- **Server errors:** pass them as `:server-issues`. `issuesFromErrors` in `form/issues.ts` turns a qnatk `errors` map (`{ key: string[] }`) into that list. A full path is tried, then its last segment (`bankDetail.bankName` looks up `bankName`), then the key itself. A key no field uses, such as `Error`, never mounts, so it shows in the form's header strip. Editing a field hides its server error until the page replaces the list (the next save); a settings row counts as its `key`, a `DeskGrid` as its `field-id` (a cell changed or a row deleted), so a grid-wide refusal such as `Visit 2: …` steps aside once the grid is edited. Pages never clear these by hand. A load or autofill does not count as an edit. When the list arrives, the first issue's field takes the focus; a field in a closed tab first has its tab opened (each `DeskTabItem` names its pane's field ids in `fields`). Pages call `applySaveFailure(caught, serverIssues)` (`erp/data/saveFailure.ts`): ops' field `errors` go under their fields, its `blockers` to the header strip, and the page header gets a message only when the answer named neither.
- **Where unplaced problems show:** one switch for every form, `DESK_UNPLACED_ISSUES` in `form/issueDisplay.ts`: `header` (a strip at the top of the form, default) or `toast`.

Examples: `validateAccount` (`src/tenant/pages/accounts/accountForm.ts`) and `validateVoucher` (`src/tenant/voucher/validate.ts`). A settings cell mounts its `key`, so an issue with that `fieldId` shows on the cell. An entry-grid cell does not mount a field id, so a line-grid problem stays an issue without `fieldId`.

## Unsaved changes

**One form, one dirty flag.** A form is one record. However many settings sheets, grids and tabs show it, it has one unsaved-changes state, owned by the form, never by a grid or a tab. Switching tabs inside one form keeps every edit and asks nothing. Only dropping the page asks: leaving the route, closing its dialog, a reload, the GUI | Desk switch.

**Start every form page like this** (`form/formDirty.ts`):

```ts
const form = ref(emptyRecord());
const changes = useDeskFormDirty(() => form.value, { ignore: ['ready'] });
// after a load:  form.value = loaded; changes.reset();
// after a save:  changes.reset();
```

```vue
<DeskForm :dirty="changes" :issues="issues" @save="save"> … </DeskForm>
```

- `DeskForm :dirty` registers the page's one leave check and arms the tracker on the first pointer or key input inside the form. Do not also call `useDeskDirty` on that page; the check on top of the stack is the one that counts.
- **Quiet start.** Until the first input, every change becomes the baseline: defaults, a company currency that arrives late, a pane filling in what it needs. A change the page makes from outside the form (a dialog in the footer, such as GST autofill) calls `changes.arm()` first, so it counts.
- **Per-key baselines.** The tracker keeps one baseline per top-level key of the record. `changes.isDirty('inventory')` tells a save which sections to send. `changes.rebase('rates')` takes a section loaded late, or saved by its own call, as clean without touching the others.
- **Lazy sections.** `await changes.settle(['inventory'], async () => { await loadSection(); tab.value = 'inventory'; })` loads and shows a section, waits a tick for the pane to mount, and re-baselines the listed keys that were clean before. Opening a tab is not an edit, and an edit the user made earlier stays dirty.
- **Do not navigate on a tab switch.** A route or query change runs the leave check. Keep the selected tab in component state. The one exception is `?tab=`: `DeskTabs` writes it so a reload opens the same tab, and the leave check lets an update that changes only `tab` through.
- **Grids hold rows, not dirtiness.** An entry grid edits an array on the record (`useGridRows` / an entry-rows helper with a blank starter row). Blank rows never reach the record, so they are neither dirty nor saved.

**Sub-forms that save on their own** (opening balance lines, opening stock) join the form instead of tracking themselves:

```ts
useDeskFormPart({ dirty: () => linesTyped.value, save: saveLines, guard: 'page' });
```

- `guard: 'page'` (default): the part keeps its work while hidden (`KeepAlive`, or the lines live on the record), so only leaving the page asks.
- `guard: 'swap'`: the part loses its work when it unmounts. `DeskTabs` inside the form asks before a switch that would unmount it (only parts inside that tab pane), with **Save**, **Keep editing** and **Lose changes**.
- `save` resolves `true` when it went through. When it is given, the question offers **Save**: on a swap for the parts being dropped, and on page leave when the record is clean and every dirty part can save itself. A failed save keeps the user where they are with the part's own message.
- `withForm: true`: the form's own Save (button, Ctrl+S) saves the part as well, so the part has no Save button of its own and nobody misses one. The page calls `changes.readyToSave()` before it sends its record (each dirty part's `ready()` says on screen why not; false stops the whole save), then `changes.saveWithForm()` after the record went through (false: the part's own message says why; the record stays saved). `changes.partsDirty` tells the page its Save has work even when the record is unchanged, so it may skip sending an unchanged record. A new record's part saves against the id the record's save returned: the page keeps that id so a second Save after a failed part updates, never creates twice.

**Pages whose tabs are separate records** (Company Setup, Master Setup) are not one form. Each tab saves on its own, so the page calls `askDeskLeave()` before it swaps a tab, and registers `useDeskDirty(() => tabDirty)` itself without `DeskForm :dirty`. A simple single-record page may still call `useDeskDirty(() => dirty)` directly; new form pages use the tracker.

**The question.** `form/leaveGuard.ts`. A page with something to save calls `useDeskDirty(() => isDirty)` (DeskForm does it for a tracked form). While that is true, leaving the route (including a change of route params), a browser reload and `askDeskLeave()` all ask first. The GUI | Desk toggle calls `askDeskLeave()` itself, and so does a page whose tabs each save on their own (Company Setup, Master Setup) before it swaps a tab. Tabs that are parts of one form switch freely (see above). It resolves `true` at once when nothing is dirty. Otherwise `DeskLeaveDialog` (mounted once by the host) asks, and it resolves `true` for **Lose changes** and `false` for **Keep editing** or Escape. It shows **Save** only when the check came with a save (`useDeskDirty(check, save)`, or a tracked form whose dirty parts can all save themselves); that resolves `true` once the save went through. Otherwise the user saves with the page's own button or Ctrl+S. `confirmDeskDiscard({ what, save })` asks the same question about part of a page. The hooks are route-scoped (`onBeforeRouteLeave`, `onBeforeRouteUpdate`) so there is no global guard, and they go away with the page. Pages stack: a page opened in a dialog sits on top of the page under it, the question is about the page on top, and a page in a dialog adds no route hooks. A dialog host registers a never-dirty check below the page it shows, so a page that tracks nothing never asks about the page underneath.

## Button ids

Every button a person can reach carries an id of at least two words naming its thing and action (`charge-add-new`,
`user-invite-save`): `data-desk-action`, else `data-desk-field`, else its label's slug. One word (`save`) or only
generic words (`add-new`) fail the audit (`deskButtonIdProblem`). `DeskActionButtons` draws a header action's
`buttonId` as its `data-desk-action`; the host sets it from the model and the action. Row buttons keep the action name
in `data-desk-action` and carry a row id in `data-desk-field`: `<grid name>-<action>-<row key>` (`deskRowActionId`,
`grid/rowActions.ts`), the ⋮ opener `<grid name>-row-more-<row key>`, the ⋮ menu's items the same id as the action's
button would have. The row's `<tr>` carries its key (`data-desk-row`, the `key` the grid's `read` / `rows` report). The
audit checks row buttons by these ids: one without its row id, or two reachable buttons sharing one, is a finding.

## Asking for a value

`askDeskInput({ title, message, fields, okLabel })` asks for values on the confirm dialog (a reason, a date, a choice): it resolves the values typed, or `null` on Cancel or Escape. A required field left empty keeps the dialog open and says so. `askDeskConfirm` is the same dialog with only a question.

```ts
const typed = await askDeskInput({ title: 'Cancel invoice', message: 'Why?', fields: [{ id: 'reason', label: 'Reason', required: true }], okLabel: 'Cancel invoice' });
if (typed) await cancel(row.id, typed.reason);
```

## Buttons that run once

Save, OK, Apply and the like take one click at a time. Use `DeskButton` for them, not a bare `<button>`.
While the work runs the button shows a spinner and ignores clicks, then takes clicks again.
It stays focusable while busy (`aria-disabled`, not `disabled`), so keyboard focus is not lost mid-save.

- `:task="saveTask"`: the page makes `const saveTask = useDeskTask(save)` and binds the same
  `saveTask.run` to the button, `DeskForm @save` and its `action-save` handler, so a double click
  or a repeated Ctrl+S runs once.
- `:action="fn"`: the button makes its own task. Fine when nothing else starts the same work.
- `:loading="saving" @click="save"`: the page already keeps a `saving` flag. The button draws it and
  ignores clicks while it is on.
- `repeat`: take every click (a stepper, a "next" button).
- `after="dirty"`: after a success, wait until the form has unsaved changes again before taking a
  click. A failure unlocks at once. The dirty source is `:dirty` (a `useDeskFormDirty` tracker or
  `() => boolean`), or the enclosing `DeskForm`'s tracker. Without one it behaves like `done`.

The work fails when it throws or returns `false`; anything else is a success. Return `false` when
validation stops a save, so `after="dirty"` does not lock a form the user still has to fix.

## Calls a page makes

The framework does not own the host's HTTP client; it owns the page, so it gives the client what a page means for a call (`request/`).

**Abort on leaving a page.** `installDeskPageAbort(router)` (once, before the host's own `beforeEach` guards) keeps one `AbortController` per page. A page is a route path: a param change is another page, a query or hash change (`?tab=`, a filter) the same one. The host's client sets every request's `signal` to `deskPageSignal()` when the call brings none (axios: a `synchronous` request interceptor, so the signal is taken when the call is made). When a navigation lands, every page but the one on screen is aborted, also when the navigation was refused. While a navigation runs, calls belong to the page being opened, so a route guard that loads for it keeps its call; the page being left asks its leave question and runs its Save before that. Before the first page `deskPageSignal()` is undefined (never aborted). A load several pages share (a once-per-session read kept in a module) passes `signal: deskSharedSignal()`, which no page change aborts.

**A component's own abort.** `useDeskLatest()` for work where only the newest run counts (a report re-run when its filters change, a search as the user types): `latest.run((signal) => load(filters, signal))` aborts the run before it and resolves with the answer; a replaced run rejects with an `AbortError` even if its answer came in, so a stale answer never lands. Leaving the page, unmounting the component and `latest.abort()` stop it too. `latest.busy` is the loading flag of the newest run, so a replaced run never turns it off.

**An abort says nothing.** `deskIsAborted(error)` knows an abort (`AbortError`, axios `CanceledError` / `ERR_CANCELED`) from an answer. The host's error-to-words function answers an empty message for it, so no toast, header line or dialog shows it.

**Idempotency keys.** The host's client gives every write its own key (`deskUuid()`: a v4 UUID, also on a plain-http page) and repeats the write with the same key while the server says the same save is still running or the answer was lost, so pages do nothing for it. Only a form's save needs a key that outlives one call (a reload in between): the form's draft owns it (below).

## Drafts

Every desk form survives an accidental reload: the `useDeskFormDirty` tracker keeps a draft unless the page opts out (`useDeskFormDirty(source, { draft: false })`). Standard forms need no code (`form/draft.ts`).

- **One rule for Add and Edit: the URL key is the only way back.** On the form's first change the page puts `?draft=<key>` in its URL (`router.replace`, no new history entry) and keeps the unsent form under that key (made and written 300 ms after the last change, and on `pagehide`: a long form is not turned into text on each key). A reload keeps the URL, so the form comes back with the draft and its idempotency key, and `DeskForm` says so in a strip ("Unsaved changes from … restored. Discard them"; the button is `form-draft-discard`). Opening the page without the key (Add New from the list or the menu, Edit, a link) starts with an empty form or the server record and drops that page's old drafts, so a stale draft never overrides a saved record. A change of only `?draft` (or `?tab`) does not leave the page (`leaveGuard.ts`). A first key due while a navigation waits on the leave question goes on only when it ends, and only if the user stayed: a replace then would cancel the navigation, so "Lose changes" would lead nowhere.
- **Gone** when the form is clean again (a save: the page calls `changes.reset()`), with its key leaving the URL (unless the page is being left, as a save that goes back to the list); on Discard (`changes.draft.discard()` puts the record back as loaded); at logout (`clearDeskDrafts()`); and after a day (`DESK_DRAFT_MAX_AGE_MS`, the server's idempotency window). Leaving in the app keeps it under its key, so Back brings the URL and the draft back.
- **When it starts.** The tracker's first `reset()` (the page put its record or a new form's defaults on the form) reads a draft named by the URL and restores it: the loaded form becomes the baseline and the draft goes over it, so the form is dirty. A later `reset()` before the user touched the form (a second load step) puts the draft on again. A page with nothing to load still calls `reset()` once.
- **Keyed** by the host's `draftScope` (`configureDesk({ draftScope: () => 'c7:u3' })`: company and user), the page's path (it names the record) and the URL key. No scope, a page inside a dialog, or `draft: false`: nothing is kept.
- **What is kept.** The tracker's source as JSON, files (any `Blob`) left out; a restore assigns its top-level keys onto the source. A page whose source is a copy (server-only fields left out) or that loads in parts passes `draft: { read, apply }`.
- **The save's idempotency key.** `changes.draft.submit((key) => save(key))` runs the save with the draft's key, which the host's client sends as `Idempotency-Key`: the pending key (a save whose answer never came, also after a reload), else a new one, kept with the draft. Success ends the submission; so does a failure the server answered (host `submitAnswered(error)`: a refusal, a timeout). A lost answer or an aborted call keeps it, so the next Save repeats the same submission and the server answers it instead of saving twice. Writes outside a draft get a key per call from the host's client.
- **Stored** in IndexedDB (`desk-drafts`, `storage/deskDrafts.ts`); a host or test passes another `DeskDraftStore` as `configureDesk({ drafts })`, such as `createMemoryDraftStore()` (one store kept across two app mounts stands for a reload in a test). The IndexedDB store itself is tested on `fake-indexeddb` (dev dependency, `test/deskDraft.spec.ts`).

## Pages in a dialog

`page/`. A desk page is a plain component, so the same one runs as a route and inside a dialog. The page asks `useDeskPage({ routeClose, routeSaved })` where it runs:

- `params`: the route params when routed, the `params` of the open call in a dialog (`{ id: '12' }`, `{ id: 'new' }`).
- `close()`: in a dialog it asks `askDeskLeave()` and closes with nothing. Routed, it calls `routeClose`.
- `saved({ response, data })`: in a dialog it closes and hands the result to the opener. Routed, it calls `routeSaved` (for example back to the list). The page calls it after the save went through and its own dirty state is cleared.

`openDeskPage({ page, params, title, result })` opens a page in a dialog and resolves with the save, or null when the user closed it. `result` is `'response'` (default, the API reply), `'data'` (what the page holds) or `'both'`. `DeskPageDialogHost` draws the open pages and each host mounts it once, beside `DeskConfirmHost`. The page loads before the dialog shows, so focus lands on its first field. A page in a dialog joins the dialog's key layer, so Ctrl+S, Escape and the field jump keys work as on the routed page, and a page leaves out keys that would replace it (the account page drops New).

With `addButton` (on `DeskLookupBox` or `DeskField`), a lookup with an `editor` (`DeskLookupConfig.editor`) shows "+" beside its box: the mouse way to the New key, through the same `runLookupEditor(lookup, 'new', { typed })`. In a form the box opens the editor page and picks the saved row; in a grid cell it emits `editor` and the grid runs it, as for the key. The button is out of the tab order and keeps focus in the box; its id is `<fieldId>-add-new`. It is off by default, so a host turns it on per field; without an `editor` there is no button even with the flag. A product that wants "+" on a list of its own records gives that lookup an `editor` page, not a click handler.

**Lookups with an editor.** `DeskLookupConfig.editor` (`DeskLookupEditor`) names the page, the params for New (`create`) and Edit (`edit`, which receives the row picked here or null), the `result` mode and `toRow`, which turns the save into the row to pick. The lookup then answers the preset's `action-new` and `action-edit` keys and adds New and Edit rows to its right-click menu. Opening it drops a search still due, so the list never comes back over the form. A lookup without an editor leaves those keys alone, which matters because Ctrl+Enter is Edit in some presets and the section jump everywhere else. In a form the box picks the returned row through its normal `pick` path. A grid cell and a settings cell run the editor themselves and write the row like a picked one, because they rebuild the cell when focus leaves. The product supplies the editor (`accountEditor` and `productEditor` in `src/tenant/data/pageEditors.ts`) and the framework never imports its pages. A column whose `commit` stores the id under another name sets `lookupId`, so Edit on a resting cell can open that record.

`panel-class="is-full"` makes a dialog almost the whole window, and the grid inside it takes the remaining height. `is-sheet`, `is-page`, `is-link` and `is-wide` are the narrower sizes.

**Stacking.** Every dialog draws above the host header (`.desk-dialog`, z-index 2100; the Quasar header is 2000). A question opened over a dialog (`front`, 2200) draws above it. Lookup lists, calendars, currency pickers, context menus, column menus and the jump peek draw above those (2300), so a list opened inside a dialog is not hidden. A date calendar is placed like the other popups (`menu/placePopup.ts`), by its drawn size: under its input, above it when the window bottom is too close, always inside the window.

## Settings grid

A screen of named fields is a `DeskSettingsGrid` (`grid/DeskSettingsGrid.vue`, rows from `grid/settings.ts`). It is not `DeskGrid`. Two settings to a row: label, value, label, value. The page builds `rows` with `sectionRows(id, title, settings)`, passes `read(key)`, and handles `change(key, value)`. The grid keeps no values. The cursor stays in view on a sheet longer than the page, and Space opens a choice as Enter does. Do not add a second field layout, and do not restyle the grid for one page. A behavior every such form needs is added here once. A `number` setting with `decimals` shows exactly that many places at rest (a price at the company's rate places: 1250.5 shows 1250.500); what is typed and stored is untouched.

`DeskSetting` is `{ key, label, editor, required?, options?, lookup?, numeric?, readonly?, hint? }`. `key` is the field id the page's validation and server field map already use. `editor` is `check` (Yes/No), `select`, `number`, `text`, `date`, `month`, `lookup`, `file`, `chips`, or `currency`. A `month` setting (or grid column `editor: 'month'`) is a month and year, as a medicine's batch dates are printed: it takes `03/2027`, `3/27`, `3 27`, `mar 27`, `March 2027`, `2027-03`, `0327`; shows and opens as `Mar 2027`; stores the 1st of the month (`2027-03-01`, `parseDeskMonth` / `formatDeskMonth` in `date/deskDate.ts`), or its last day with `monthDay: 'last'` (an expiry month); left on the same month, a stored day stays. On a `date` setting or column `monthDay` also lets a month and its year be typed where a day is asked: `12/2026` is 31 Dec with `last`, 1 Dec with `first`. Text that is not a month changes nothing in a settings cell; emptied, it is cleared to null. Its editor is `date/DeskMonthInput.vue` with the month calendar (`DeskCalendar pick="month"`: the twelve months of a year, ‹ › a year): F4 or Alt+Down opens it (focus does when the date preference says so), and a resting settings row's calendar mark (a button, `<key>-pick-date`) opens the editor with it shown. While it is open and nothing is typed, Left / Right move a month, Up / Down three, PageUp / PageDown a year; a typed month becomes the one shown when it opens; Enter keeps the month, Escape closes the calendar.

- A section title is one bold row. The cursor never lands on a title, a label, an empty half, or a `readonly` value.
- A setting that is hidden is left out of the array passed to `sectionRows`, so the pairs close up. The page decides which settings exist.
- `required` paints `*` on the label. The page decides which keys are required.
- Inside a `DeskForm`, each visible key is mounted. An issue for that key marks the cell and uses the message as its title. A page with no `DeskForm` leaves this unused.
- `currency` opens `DeskCurrencyInput`. `read` returns `{ code, name?, symbol?, currencyRate? }`. `change` sends that object back, including the rate. An empty value becomes the company currency with factor 1, the same rule as the control. That fill is not an edit. The closed cell shows the code or the name, following the currency show-as preference. `lookup` is the currency list.
- `chips` is a lookup that stores a list of records. `lookup.labelKey` is the chip text. Its editor is `DeskLookupBox` with `multiple`. The list opens with the chosen records on top, checked, and Enter or a click selects or unselects the highlighted row without closing the list. Rows keep their place while you toggle. After a toggle the search text is selected, so more rows of the same search can be picked and the next name typed replaces the search. Typing searches, and found rows that are already chosen show checked. Tab finishes and moves on, and so do Left and Right when the caret is at the edge of the search (an empty search always is). A caret in the middle of a search still moves through that text. With `lookup.clearAfterPick` (a list whose rows are what was typed, such as aliases) each pick empties the search and closes the list, so the next value is typed fresh. Escape closes the list. Delete on a closed chips cell clears it, and × on a chip removes that one. Right-click the closed cell, or the open list, and Show as chooses how a long list is drawn: `A +4` (the default), `A, B +3`, every name wrapped inside the column so the row grows, or every name on one line. The choice is saved for this browser. The cell title is the full list.
- `file` stores the chosen `File`.
- Arrows, Tab, and Enter move only between value cells. Arrows move and never open a list. Enter on a closed cell opens the list with the current value highlighted, or starts editing. Enter in an open list picks the highlighted value, closes it, and moves to the next cell, closed. Escape closes and keeps the old value.
- Escape on a select or lookup whose list is closed: a grid cell takes it and cancels its edit (`cancel`). A form field leaves it alone, so its dialog closes or its page handles it.
- `enterJump` makes Enter on the last cell run the section jump, the same place Ctrl+Enter goes. It is off unless the page sets it. `exitTo` still wins when the page passes one. When there is no next cell and no section jump, Enter focuses the layer's `data-form-save-btn` (Save or OK).
- `ctrlArrows` makes Ctrl+Arrow move one cell, the same as Arrow. At the edge it continues into the nearest cell of the next grid, and a Ctrl+Arrow that enters this sheet lands on the cell in line with where it came from. It is on for both `DeskSettingsGrid` and `DeskGrid`. Pass `:ctrl-arrows="false"` when that grid should stay one field.
- `arrowLeave` makes a plain arrow do that same step out when there is no further cell in this grid. It is off unless the page stacks grids in one block and sets `:arrow-leave="true"`.
- `displayOnly` shows a dimmed, non-interactive grid (no tab stop, focus square, or desk field). Use it with `mode="report"` for embedded history or reference tables inside a dialog.
- When settings appear or disappear, the cursor stays on its setting or the closest earlier one.
- The sheet is as tall as its rows. A page that wants it to fill the pane sets `flex: 1` and `min-height: 0` on `.desk-settings`.
- `initial` is the page's first focus, on the first editable cell. A grid marked `initial` that appears after the page opened (shown once its data loads, behind `v-if`) takes that first focus when it mounts, through the focus layer (`focusLateInitial`), unless the user has already moved or a dialog is on top; `DeskGrid` does the same. `autofocus` is deprecated: an alias of `initial`, never a focus call of its own. Before saving, the page calls the exposed `commitOpen()` so an open editor is written.

## Filter panel

`filter/DeskFilterPanel.vue` is the filter strip of a report page. The report passes a `DeskFilterSpec` (`fields` as `DeskSetting`, `defaults`, `phrases`, optional `validate` and `onChange`) and binds the applied values with `v-model:values`. The framework knows nothing about a report's payload or response: the page turns the values into its own request.

- Closed, it shows one sentence from `phrases` (for example "Showing Sales of HO branch for this year till date"). A phrase rule is `{ id, when?, text }`. Rules run in order and every rule whose `when` passes adds its text, so a rule can depend on several fields. `deskListPhrase` and `deskPeriodPhrase` write the common pieces. The closed panel draws the chosen values bold and the words around them quieter: wrap a value in `deskValue(text)` (the two helpers and `{key}` placeholders already do). `describeDeskFilter` still returns plain text for titles and exports.
- Ctrl+F (`action-filter`) opens it on its first field. Ctrl+S applies, closes and emits `apply`, then `applied` so the page can focus its grid (`focusFirstRow()`). Escape throws away the draft and closes, from any cell, including one being edited. If a list or calendar is open, the first Escape closes only that. While open, the panel takes Ctrl+S and the cancel action from the page and gives them back on close.
- The sheet uses `ctrl-arrows` and `enter-jump`, the same as an account or product form. Ctrl+Arrow moves one cell, and at the edge it continues to Apply or Cancel. Ctrl+Enter, and Enter leaving the last cell, land on Apply.
- A list `DeskGrid` with `show-filter` answers Ctrl+F by moving to the filter box of the cursor's column, typed or a pick list. A page with a panel sets `:filter-shortcut="false"` on its grid.

## What is stored on the computer, and what may be shared

| Kind | Where | Shared? |
| --- | --- | --- |
| UI settings: layouts, column order / widths / hidden, form layouts, checklists, toggles | `DeskPrefStore` (`storage/deskPrefs.ts`), one record; `readDeskUi()` / `replaceDeskUi()` | Yes: one layout, or all of them so a person has the same look on another system |
| Theme, font size, compact, effects, shortcuts, windows on / off | `localStorage`, because the first paint needs them | Yes, but not in `readDeskUi()` yet: a "share all my UI settings" must add them |
| Unsent forms (`form/draft.ts`) | `DeskDraftStore` | Never: company data, gone at logout |
| Filters, sort and page a list was left with (`page/kept.ts`) | `sessionStorage` | Never: company data, gone at logout |

A new thing to store goes into one of these by one question: would the user hand it to a colleague? A setting goes through `writeDeskPref`; company data never does.

## Filters kept on a reload

A list or report comes back as it was after a reload and after opening a record: column filters, sort and the applied filter panel. A page opened new (a menu pick, another browser tab) starts clean, so yesterday's search never hides today's rows; a filter wanted every day is saved in a layout tab. The grid footer names the filtered columns with a **Clear** button (Escape does the same).

- **Where:** `page/kept.ts`, this browser tab's `sessionStorage`, one small record per company and user (`draftScope`), desk window, address and part. It is read at once, so the first request carries the filters, and written when a filter is applied, not per key.
- **Not a setting:** filter text can name a party, so it is not in `readDeskUi()` (the settings a user downloads or shares), and the host drops it at logout with `clearDeskKept()`.
- **On its own:** `useDeskGridLayouts` (every layout list) and `useDeskFilterLayouts`. A tab picked, saved or reset replaces what was kept.
- **Field types that load later:** pass `catalogReady` to `useDeskGridLayouts`. A list that opens with filters (kept, or a layout tab's) waits for it, so a fixed-value column is not asked with a text search; other lists do not wait.
- **One line more:** a page with only a panel calls `useDeskKeptFilter(name).open(spec, values)` before its first load; server column filters take `useDeskColumnFilters({ keep: storageKey, onChange })`; an open tab or status is `useDeskKeptRef(name, initial)`; anything else is `useDeskKept(name)`.
- **Opened new:** the menu, menu keys and Spotlight open through `openDeskWindow`, which forgets what the page kept. A home tile or an app's own menu calls `openDeskPageFresh(router, target)`; a plain `router.push` (back to the list from a record) keeps it.
- **Never in a page dialog:** a dialog always opens fresh.

## Filter panel in layout tabs

A page with a `DeskFilterPanel` can keep its filter in grid layouts, so people save tabs such as
"Debtors this year". The layout's `view.panel` holds the values and `view.options` the page toggles.

**Spec.** Give the filter spec `saved`: `period` turns a date pair into a named range ("This year
till date") so a tab does not go stale; `restore` drops what the user can no longer use; `skip`
keeps keys out. Lookup values are stored as the objects the panel holds (id and name), never typed ids.

**Page.** `useDeskFilterLayouts` does the wiring:

```ts
const toggles = createDeskToggles('report-view', [{ id: 'showZero', label: 'Show zero values', default: false }]);
const { layouts, designer, panelFilter, viewModified } = useDeskFilterLayouts({
  storageKey: 'report-cols',
  columns, // the Default layout and the designer's fields
  extraFields, // optional catalog fields, such as numbers behind formatted text, for rules
  spec,
  applied, // Ref of the values the rows were loaded with
  toggles, // optional
  ready: () => pageSizeReady.value, // optional extra gate
  onOpen: (values) => { filterValues.value = values; void load(1); },
});
```

Then bind, in the page:

- `DeskGridLayoutTabs :layouts :active :modified="viewModified" @select="layouts.select"`
- `DeskGrid :key :storage-key="layouts.gridStorageKey.value" :columns="layouts.columns.value"
  :layout-designer="layouts.menu.value" @update:hidden="layouts.onHidden" @layout="designer.onCommand"`
- `DeskGridDesigner ... :panel-filter="panelFilter"`. "Opens with" then shows the page's own filter
  fields (`DeskFilterSavedFields`), with a Period choice for the dates.
- `DeskToolbarMenu id label icon="settings" :menu="deskTogglesMenu(toggles)"` for a gear on the toolbar.

The layout menu then offers Save current filters, Reset to saved filters and New tab from current
filters, and the open tab shows a dot while the screen differs from it. Saved values are starting
values: people change the filter on a tab as usual; reopening the tab or reloading goes back to
what it saved. Cells that depend on a toggle read `toggles.screen[id]` in their column `format`.

Lower-level pieces, for a page that wires it differently: `freezeDeskFilter` / `thawDeskFilter` /
`sameDeskFilter`, `deskSavedFilter`, `useDeskGridLayouts({ viewModified })` with `viewPanel`,
`saveView` and `resetView`, and `useDeskGridDesigner(layouts, { currentView })`.

A list page whose filter is the grid's own column boxes uses `DeskLayoutGrid`: the tabs, note,
grid and designer in one, given `layouts`, `designer`, the paging bind (`DeskGridPagingBind`) and
row actions. `catalogFromColumns(columns)` gives such a list a catalog from its columns. A list whose rows are picked
for an action passes `pick-column` (a `pick: true` column, drawn before the layout's columns) and `v-model:picked`
(see Picking rows). `@filter` tells the page a column filter was typed (the layout has it already): a list whose picks
must be of the rows filtered clears them there.

## Focus is the framework's job

A page or dialog does not move focus by hand. Mark the first field or grid `initial` (or pass `initial-focus`) and the layer focuses it when it opens. A `DeskDialog` returns focus to the field that opened it when it closes. A click on blank space is recovered by Enter and Escape (see Focus recovery in `keys/README.md`). Call `focusFirstRow()` only for a change the layer cannot know about, such as new rows after a filter. `focusDeskField(id)` focuses one field through its layer's rules, for the same kind of case (a field a host action points at); it answers false when that field is not on screen.

## Grouped rows

A report whose rows come in sets (a document's header line, then its detail lines) returns
`desk-group-head` or `desk-group-line` from `DeskGrid`'s `rowClass`. A set then reads as one block:
no rules between its lines, a heavier rule above the next head, and the lines indented. Pass
`rowNumber` to number the sets instead of every line. Detail lines are drawn dimmer; mark a column `quiet: true` to
dim it on head lines too, so the eye goes to the main columns first.

**Repeated values.** `repeats: 'hide' | 'dim'` on a column (or "Same as the row above" in the
layout designer) blanks or dims a value equal to the row above. Such columns chain left to right:
when an earlier one changes, the later ones show again. The row where the leftmost one changes is
`desk-block-start` and gets a stronger line above it, so each block (a group's accounts) reads apart.

**Report figures.** `zeros: 'dim' | 'hide'` on a number column draws zeros faint or leaves the
cell blank (copy and export keep the 0). `captionField` names a row field shown small under the
value; unlike a `caption` function, grid layouts keep it as a muted second line. `DeskGrid totals`
takes values for the summary line, such as server totals over every page; each column formats its
own, the first column shows `totalsLabel` when it has none, and a column's `tone` colours its total.
`footLines` adds lines under it, drawn the same way, each a record with its label in `__label`
(an MIS total without one category). A column's `cellTone(row)` colours one body cell, such as a
negative profit in `danger`.
`DeskStatCards` draws figures above a grid (`{ id, label, value, tone, line }`), one row per line.
Tones are `success`, `info`, `warning`, `alert`, `danger` (`--desk-tone-*` tokens).

**Lines that flow down.** A head's cell may hold more than one line (a type with its narration
under it). Mark the column `spill` (in code, or "Let extra lines flow into the rows below" in the
layout designer) and pass `DeskGrid :spill-rows="(row) => n"`, the free rows under that row (its
detail lines). The head keeps its height and the extra lines draw over the cells below, capped at
`n` rows so they stop before the next group. This is drawing, not a row span: it stays correct
when the grid paints only the rows on screen.

## Quick filter on a report grid

**Typed filters wait for Enter.** Typing on a cell (or in the filter row box) drafts that column's
filter: the box turns dashed and the footer says `Filter Party: "acm" · Enter to filter · Esc to
cancel`. Nothing is emitted while typing, so a slow typist on a large report does not start a
request per key. Enter applies the draft (one `filter` emit, none when the text did not change).
Escape drops it; Escape with no draft clears the applied filter, as before. Moving away drops it
too: an arrow or any other non-typing key (which then does its usual job), a click on another
cell, focus leaving the grid, or leaving the filter row box. The header filter dialog's Apply
still applies at once. This lives in `DeskGrid`, so every list, report and dialog grid gets it.

**On the server (preferred).** `useDeskColumnFilters({ onChange })` holds the filter-row text and
calls `onChange` when it changes (no wait by default, as the grid emits only on Enter). The page turns it into its request
next to its own filter and reloads page 1, so paging and the count follow the filter. Bind
`:filter-values="cf.start.value"` (the text survives a remount) and `@filter="cf.onFilter"`. How the
text becomes a request is the product's job, as with `layouts.query`.

**On loaded rows.** For a server that takes no column filters:

A report whose server takes no column filters can still offer the filter row. `useDeskLocalFilter(rows,
columns, { groupOf?, enabled? })` filters what is loaded (one page), on top of the page's own filter,
in the filter box syntax (`contains`, `= x`, `^= x`, `in: a, b`, `> 200 <= 500` on number or
right-aligned columns). With `groupOf`, a group (a head and its lines) is kept whole when its rows
together meet every filter. Bind `:rows="quick.rows.value"` and `@filter="quick.onFilter"` on a
`DeskGrid mode="list" show-filter`, so typing on a cell starts that column's filter.

Such a report usually moves by row. When the filter is on it moves by cell instead
(`selection="cell"`, Enter still emits `open`); add `soft-cursor` for a lighter cell frame with no
fill handle. Key the grid on the mode, so it remounts cleanly when the user switches.

## Rows that stay

In an entry grid, Delete removes the cursor row (under `minRows` it clears it instead). A removed row is told by `@removed` (`{ row, record }`), a cleared one by `@change`: a page that keeps totals or anything else worked out over the rows works it out again on both (a `computed` over the rows needs neither). `rowDeletable(row, index)` lets the page keep a row: return `true` to allow the delete, or the reason the row stays. The grid then neither removes nor clears the row, and the reason shows in the status line (`data-desk-grid-refusal`) until the cursor moves to another row. The page owns the rule; for example, a voucher keeps a scheme's free line, which goes with its bought line or its scheme.

## A row's own look and the footer's words

`rowClass(row)` adds a class to a body row and `rowStyle(row)` an inline style (a colour that is data, not a theme's). `itemCount` with `itemNoun` (`['party', 'parties']`) says what a paged report counts. A column's `commit(row, text, picked)` gets the typed text, a number editor's value as its digits, or `''` with the picked record as the third argument.

## Row selection

`fit-width` on `DeskGrid` shares the panel across the columns, so the table does not scroll sideways. Text that does not fit is cut with an ellipsis.

`DeskGrid selection="row"` selects the whole row instead of a cell. Up and Down move rows, Left and Right scroll, Enter emits `open`, and Ctrl+Enter (`grid-cell-dialog`) emits `open-page` when the page listens for it. Double-click emits `open`, Ctrl+double-click emits `open-page` (`pointerGestures.ts`). Typing does nothing unless the grid has a filter row. Use it with `mode="list"` for paged reports so paging keys work.

**Page size.** Pass `pageSizes` and `v-model:pageSizeChoice` on `DeskGrid`, or spread `gridPaging` from `useDeskList(source, { storageKey, sizes?, initial? })`. The select sits before the row count in the footer. Choices are `10`, `20`, `50`, `100`, `500`, `1000`, `dynamic`, `infinite`, and `all`; each page passes a subset with `sizes` or `deskPageSizesExcept('all', …)`. The choice is saved under `grid-page-size:<storageKey>`. Server lists send `limit` / `offset` through `buildDeskListBody`; `all` omits both. All is a null limit. A list with no page-size control still uses its default page, and that default must not replace the null. The grid op `pageSize` sets the same choice (`{ size: 1000 }` or `{ size: 'all' }`). The testkit wraps it: `deskPageSize`, `deskCountRows`, `deskFindRow`, `deskActions`. `dynamic` measures how many rows fit the body (minus one row so nothing is clipped), saves `grid-page-fit:<storageKey>`, reloads, and remeasures when the grid body is resized. `infinite` appends batches and shows `N of M rows` in the footer. Paged modes (fixed size, **Dynamic**, and so on) show a range and total (`1–20 of 1,234 items`) plus **Page X of Y** when Prev/Next are shown; `gridPaging` passes `itemCount` from the server `count`.

## Picking rows

A grid takes rows for an action (post these parties, link these lines) through one pick column: `pick: true` on a
column (`grid/pick.ts`; two are refused). It shows a check mark for a picked row, and picking is a selection, not an edit,
so it works in every mode, read-only `report` and `list` grids included.

How the mark looks is separate from how picking works. The looks (`DESK_PICK_LOOKS`) are `box` (the default checkbox),
`box-outline`, `circle` (an empty circle, a solid one with a tick when picked), `circle-outline`, `tick` (faint until
picked) and `tick-only` (blank until picked). They are CSS on the same element, so every key, click and test id is the same.

- A project sets its own for every grid: `configureDesk({ pickLook: () => 'circle' })`. It is read while drawing, so it
  may follow the theme or a user setting.
- One grid differs with `pickLook` on its pick column; that wins over the project's.
- Themes set `--desk-pick-size`, `--desk-pick-color` (picked) and `--desk-pick-line` (not picked).
- A project's own look is any other name plus its two icons (SVG masks, painted in those colours):

```css
/* configureDesk({ pickLook: () => 'star' }) */
.desk-grid td.is-pick-look-star { --desk-pick-off: url('star-line.svg'); --desk-pick-on: url('star-solid.svg'); }
```

  For anything an icon cannot draw, style `.desk-cell-check.is-empty` / `.is-full` under that class.

- Keys on the pick column: **Y** picks, **N** unpicks (any case), **Space** toggles; a **double-click** toggles (a single
  click only moves there). **Shift+Up / Down** picks while moving. **Ctrl+A** picks the rows shown, **Ctrl+Shift+A**
  unpicks them. Nothing picks while a cell is being typed into.
- **Space on any cell** picks the row when picking is all the grid does (a `report` / `list` grid, or an entry grid
  whose other columns are all `readonly`); in a grid with other editable cells Space keeps its meaning. `pickOnSpace`
  (true / false) overrides it.
- Once a search is typed into a cell (its draft holds text), Space is part of the search ("hari bhai"), never a pick;
  before any typing, Space picks as above.
- Where picks live: `v-model:picked` (row ids: every row needs `row.id`, a row without one is refused at once), kept across pages and sorting, looked up as a set so a big page draws in one pass; without it, on the row's own
  pick-column field (an entry grid that saves it; `change` is emitted as for any cell).
- `pickable(row)` returns `true` or why the row may not be picked; `pickMax` caps the count ("Only 5 can be picked").
  A refusal shows in the status line as a Delete refusal does (the first one when several rows are refused).
- The pick cell shows a centred box, empty until the row is picked; a picked row takes the theme's `--desk-row-picked` colour (each theme defines it; the cursor row's colour stays on top). The header counts the picks (`Pick · 3`). Automation: the grid ops `pick` (`{ rows, value }`, refusals answered) and
  `picked` (ids and count).

## Read-only grids

Use the mode, not per-column flags, for a grid nobody edits: `mode="report"` (cursor, keys, row actions, paging; no
editing; no filter row unless `showFilter`) or `mode="list"` (the same with sorting and the list's type-to-filter).
`displayOnly` is a plain table with no cursor or focus. In an entry grid, `readonly` on a column (or a function of the
row) locks just that column. A grid that only picks rows is a `report` / `list` grid with a pick column, never an
entry grid made read-only column by column.

## One key, several handlers on a page

A page or dialog layer keeps every handler registered for an action, newest last; the newest that applies runs. A
handler may say when it applies (`useDeskLayer({ handlers: { id: { run, when } } })`); when `when()` is false the key
goes on to the next one. Each registration removes only its own handler, so a component that unmounts never takes
another's key with it (a filter panel's Ctrl+S / Escape are its own while it is open, the page's again after).

**Ctrl+F** (`action-filter`) is the grid's while it shows its search row (a `list` grid with `showFilter`); otherwise
it reaches the page's `DeskFilterPanel`, which opens, and Escape closes it. A page with both that wants the panel even
then sets `filterShortcut="false"` on the grid. Pages no longer set it only to free Ctrl+F for the panel.

## Grid corner menu

`DeskGrid` puts `≡` in the top-left header cell when there is something to choose. The menu holds:

- **Pin totals**, when the page fills the `#foot` slot. Bind it with `v-model:pin-foot`. Pinned totals stick to the grid's bottom only while a body row still fits above them (`footPinFits` in `grid/footPin.ts`); in a shorter grid they scroll with the rows, so they never cover the row being typed in.

Total lines with an `edit` in the `foot` prop are keyboard targets. Arrow Down from the last row reaches them, and Enter emits `foot` with that edit. With `foot-entry`, Enter that finishes the rows lands on the first such line instead of the next field. On a line, Enter moves to the next one (Shift+Enter back), and past the last one it goes to the next field. Ctrl+Enter emits `foot`.
- **Page toggles**, from the `options` prop (`{ id, label, checked }`). Choosing one emits `option` with that id. The page stores the checked state.
- **Columns**, when `columnPicker` is on (the default). Hidden columns are remembered in the settings store under `storageKey`.

Arrow keys move in the menu. Enter or Space toggles the highlighted row. Escape closes it.

## Column resize and reorder

`resizeColumns` is on by default. Drag the right edge of a header to change width. With `storageKey`, widths are saved under `grid-widths:<storageKey>`.

Drag a header to move its column (a grip shows at its top on hover); a click still sorts. `reorderColumns` is on by default for `list` and `report` grids with a `storageKey`, off for the others and for a grid with column groups. The pick column and pinned columns stay in place, as do the row numbers and Actions. The header menu has Move left and Move right. The order is saved under `grid-order:<storageKey>` with the page's own order it was made on: when the page or the layout designer reorders its columns, the new order shows.

`DeskColumn.pin` is `start` or `end`. Pinned columns stay at the left or right in definition order; only unpinned columns reorder. Resize still applies to pinned columns unless the grid sets `:resize-columns="false"`.

**Reset columns** (last in the grid's ≡ menu, and the grid op `resetColumns`) puts shown columns, order, widths and text layouts back to the page's own.

A header click sorts ascending, then descending, then clears the sort (the list's own order).

## Column header menu

Right-click a list header when the column allows it: list mode with `show-filter`, or `textLayoutMenu`, or sort (`sortable` is true by default in list mode). The filter row still opens the filter dialog directly on right-click.

The header menu offers:

- **Filter…** when `show-filter` is on (same dialog as the filter row).
- **Sort ascending / descending**, and **Clear sort** when this column is sorted, in list mode unless `sortable: false`.
- A separator, then **Cell text** (wrap, clip, ellipsis at end, ellipsis in middle) only when the column sets `textLayoutMenu: true`.

`@sort` receives an optional second argument: `'asc'`, `'desc'`, or `'clear'`. A header click still toggles direction and sends only the column id. List pages should use `applyColumnSort` from `useDeskList.ts`.

With `storageKey`, text layout is saved under `grid-text-layout:<storageKey>` (same IndexedDB prefs bag as widths and column order).

## Columns that do not filter or sort

One rule (`grid/listFilter.ts`, `columnFilterEnabled`) says whether a column takes a filter, and every part of the grid
follows it, so a list never offers a box it would ignore:

- A column filters unless `filterable: false`. A pick column and a column with `fields: []` filter only with `filterable: true`.
- A column that does not has no box in the filter row, only a faint red cell. Typing on it shows `Items can't be filtered` in the
  footer, **Filter…** in its menu is disabled, and Ctrl+F goes to the nearest column that filters.
- A designed layout's column filters when it has a `filterField` (**Filter on** in the designer). When it shows several values,
  the box's tooltip names the one it reads.
- A list header with `sortable: false` says so in its tooltip.

Text that cannot filter its column (`abc` in an amount, a half-typed range) is not sent: the box is outlined red and the footer
says what to type. Number and date columns check this by themselves. `filterAs: 'number' | 'date'` names the stored type when
the cell shows text; `filterCheck` replaces the check, and `filterCheck: null` turns it off.

A report page that keeps its server's names per field passes them through `layouts.byFilterColumn(fields)`, so a column the user
added in the designer filters as the shipped one does.

### Fixed values: `filterChoices`

A column whose field holds fixed values (a status, a yes / no) names them: `filterChoices: [{ value: 'open', label: 'Open' }]`. Its filter box and header filter are then a pick list, and the typed forms (`= open`, `!= open`, `in: open, paid`) match labels and values. `value` is what is stored, `label` what the cell shows. A row with no stored value belongs to the choice marked `unset: true` (an unset switch that shows as Active). The page's list code turns the text into its request: exact values, since a database enum or boolean has no text search.

## Column header filter

The filter dialog writes the same text the filter row accepts, and typing in the row still works.

- A number or amount shows two comparisons, **Greater than** and **Less or equal** until you change them. Fill either blank, or both, then Apply. `>=` with `<=` is written as `100..200`. One blank is `> 200`.
- A date uses those same two blanks for a comparison such as `> oct 2026`. A period chip (`today`, `last month`, `last fy`, `-15 days`, and the rest) sets that whole period, so `last month` is the month itself.
- Any other column offers Contains, Equals, Starts with, Ends with, Does not equal, and Does not contain. Contains stays plain text. The others are written as `=`, `^=`, `$=`, `!=`, and `!~`.

Clear empties that column. Escape or a click outside closes without applying. Enter applies.

A row action is `{ name, label, disabled, title?, tone?, class? }`. The host decides which actions exist. `title` is the button tooltip, used for a reason the button is disabled. The label stays the short name. `tone` adds `desk-tone-<tone>` (`deskActionClass` does this for a toolbar button too). `danger` uses `--desk-danger` and `--desk-danger-bg`, which follow `--desk-error` and `--desk-invalid-bg` unless a theme sets them. A disabled danger button stays muted. `class` is extra classes the host passes through.

`askDeskConfirm({ title, message, details?, okLabel?, cancelLabel?, tone? })` returns a promise: `true` for OK, `false` for Cancel, Escape, or a second ask while one is open. `details` is a list of lines under the message. The host mounts `DeskConfirmHost` once, next to `DeskLeaveDialog`. A `danger` question focuses Cancel, so Enter backs out, and Ctrl+S does not confirm it. The framework does not know what an action payload looks like. The product decides which actions are danger and which questions to ask.

A select column's `options` is either a list or a function of the row. The function runs for the row being edited, so each line can offer its own units. A resting cell still shows the matching label.

Enter on a resting lookup, select, or check follows that column's `opensOnEnter`. `true` opens the list. `false` leaves the cell and moves to the next one. A function is called with the row, so one column can open on some lines and skip others. When the column omits it, a select or check opens, and a lookup opens only if that lookup's own `opensOnEnter` is set. A select with one option or none never opens. The next Enter, once the list is open, keeps or changes the value and moves on. Alt+Down still opens a lookup when Enter is set to move on.

A select sets `blank`, and a lookup sets `blank` on `DeskLookupConfig` or on the column. The list then starts with "---". Choosing it stores null and Enter moves to the next cell. `afterBlank` can be `exit` to leave the grid instead, or a function of the row, so one column can leave on some lines and move on others. An empty box still opens that "---" row when focus does not search, so the next Enter can choose it without waiting. A form select uses the same `blank` prop on `DeskField`. The resting cell stays empty; "---" is only in the open list. A select whose own options include one with value `''` (such as "Any status") shows that option for an empty value and highlights it when the list opens, wherever it sits in the list.

A column may set `commit(row, text, record)`. When it does, the grid calls that function and does not store the column id, or an id ending in `Id`, on the row. Quantity and rate omit `commit` because those ids are the real fields. A lookup without `commit` still writes the label and `${id}Id`. A lookup with `acceptTyped` calls `commit(row, draft, null)` when Enter is pressed and nothing was picked, so a new name can be typed. Its list ends with `+ New “text”` once a search finds no row labelled exactly that text, and rests on it when nothing matched, so Enter keeps the typed name instead of choosing "---". Without that flag, free text is ignored.

`rowKey` is an optional function. Without it the grid uses `row.id`, then the row index. Pass `rowKey` when `id` means something else, such as a saved database id, and the grid still needs a stable key for a new row.

The `#drawer` slot is a second line under a row. `drawerFor(row)` decides which rows may have one. `drawerRows` is `cursor` (the default, only the current item row while the grid has focus) or `all` (every row `drawerFor` allows, including after focus leaves). Cursor mode also closes the drawer when the totals have focus. A dialog or lookup list opened from the grid keeps the drawer, so focus can return to it. Each drawer row carries `data-drawer-row`, so keyboard moves stay in the drawer that has focus. Focusing a drawer moves the cursor to that row and leaves focus in the drawer.

A list of fewer than 80 rows is drawn in full. A longer list is a window. Arrow keys and PageDown scroll that window to the cursor, so the rest of the list stays reachable.

## Split grid

`DeskSplitDialog` (`split/DeskSplitDialog.vue`) is a sheet dialog with a `DeskGrid` in entry mode. The page passes a target quantity, `exact` or `atMost`, a `policy`, columns, `blank(remaining)`, and optional fillers. `blank` builds a fresh row with the page's defaults only: Enter on the last cell adds that row (`splitNewRow`), never a copy of the row above, so the next row starts empty and Enter on its empty leave cell moves to OK. Carrying a row's values forward (batch, dates, prices) is what a filler does, not a new row. `match` (the default) requires the rows to add up to the target, and `exact` or `atMost` applies only then. Enter stays in the grid and adds a row while the entered quantity is short of the target. When the quantities match, Enter on the last cell moves to OK. `follow` lets the rows set the quantity. The status line reads "Item quantity becomes 12 (was 10)". Enter on the last cell adds a row with an empty quantity, and Enter on that empty quantity moves to OK. Rows with no quantity are dropped. `confirm` edits the same way, then OK asks "Change item quantity from 10 to 12?" through `DeskConfirmDialog`. Enter or Yes accepts. Escape or No returns to the grid. OK stays disabled while a `match` check fails. Escape and Cancel emit `cancel` and do not write the rows. OK is the button. Whether Enter opens a lookup is that column's `opensOnEnter`, described above. Focus moves into the dialog when it opens, and closing it puts focus back on the field that opened it. Escape closes the top dialog, not one below it. `fillRemaining` puts the unassigned quantity on the last empty row, or adds one. `distributeEqually` repeats a chunk until the target is filled (10 with a chunk of 3 is 3, 3, 3, 1). A filler is `{ id, label, fill(target, rows) }`. The page decides what a filler means. `fixedRows` keeps the rows given: Enter never adds one (a page that fixes the source of each row and lets only its details be edited). An optional `beforeDone(rows)` runs on OK before `done`, for saving masters the rows name. OK reads "Saving…" meanwhile; a returned message keeps the dialog open and shows in the bar until the rows change.

`DeskCodeListDialog` is the same idea for one code per row. It opens on the first code cell. Enter on a filled code adds a row. Enter on an empty code moves to OK, and so does Enter once the list already holds `max` codes. A paste of several tokens (newline, comma, or tab) is split and appended. A range is a prefix plus from, to, and a digit width. A repeated code, or more codes than `max`, blocks OK. `max` of 0 means no cap. `compactCodes(codes)` writes a list short for display: consecutive numbers with the same prefix and width read as the first code and how many follow (`SN0222+3, SN0300`). Extra columns can sit beside the code.

`DeskSplitDialog` `allowEmpty`: OK with no row kept is an answer, for a page that holds the quantity elsewhere. `fixedRows`: Enter never adds a row.

## Hosting

`DeskShell` is the standalone host. Both it and the in-app embed host call `useDeskShellLayer()` (`layout/useDeskShellLayer.ts`), which owns the field-move and section-jump keys. A page that builds URLs must not write `/desk` itself. It asks `useDeskBase()` (`src/tenant/router/deskBase.ts`) for a `deskUrl('accounts/new')`, so the same page works under `.../desk` and inside the classic app. See the Ankpal desk's `README.md`.

## Lookup menu

Enter pressed before the list answers the text typed waits for that answer and picks its row; Tab then picks nothing. A row of an older search is never picked. A name typed whole rests on its own row, wherever the search put it. In a box that offers "---", deleting the text clears the value: Enter rests on "---", and Tab or leaving the box clears it too; a box without "---" shows its value again.

A lookup list is drawn on the page, under the cell, using the cell's screen position. A dialog's blur would otherwise shift that list down and to the right. While that list is open, the arrow keys move through it. They do not change the grid row. A lookup can also set `fetch(query)`. When it does, that function returns the rows and the host's `searchLookup` is not called.

**The box shows its model.** A pick is reported (`pick`, `update:modelValue`); a page that does not take it at once (a "Change …?" confirm still open, then Cancel, or a value refused) keeps its model, and on the next tick the box shows that model again. A pick taken later (Keep) shows through the model as usual. So the screen never shows a value the page does not hold.

`DeskLookupConfig` holds only what the box needs: `labelKey`, `valueKey`, `columns`, `minChars`, `opensOnEnter`, `menu`, `fetch`, `acceptTyped`, `blank`, and optional `browseOnFocus`, `localRows`, `onPick`, and `star`. How a query reaches data is the host's business. A host extends the type with its own fields (Ankpal adds `AnkpalLookup` in `src/tenant/data/lookupTypes.ts`) and reads them in the `searchLookup` it passes to `configureDesk`. The framework never reads those fields. When `browseOnFocus` is omitted, an empty box searches if `minChars` is 0. A lookup that returns false waits until the user types. `localRows` are shown first. A box with `browseOnFocus` or `localRows` that already has a value (an edit page, a default party) does not open on focus; Down opens the list on its value (local rows, with the value highlighted; a search for it when there are none), and typing searches. A list that focus opened closes if a value arrives while it loads, so an edit page whose record lands after the first focus shows no list. Grid cells keep opening on Enter. `onPick` runs when a real row is chosen. `star` adds a column: `keys` is read when the list opens, and `toggle` stores or drops the row. Ctrl+D (`lookup-star`) toggles the highlighted row. The list is a light grid that grows with its text. A column (`{ id, header, field }`, `field` a dotted path) may take `hint(row)`: that cell's hover text, such as a total's breakdown.

## Field menus

Right-click menus are one facility, `menu/fieldMenu.ts`. A menu is a `DeskFieldMenu`: `groups()` returns `DeskMenuGroup[]` (`id`, optional `label`, `mode`, `items`) and `choose(groupId, itemId)` runs when a row is picked. `check` groups toggle and stay open. `radio` and `action` groups close the menu. The menu is read each time it draws, so it must read current state.

- `DeskField` takes `menu`, and so does a `DeskColumn` for a cell being edited. It reaches every control: text, number, textarea, select, lookup, and date.
- A date field takes `min` and `max` (ISO, inclusive): its calendar shows the days outside disabled (struck through) and they cannot be picked. A typed date outside is the page's check (it says why, e.g. the financial year).
- A date control has a default menu (`date/dateMenu.ts`: format, typing, auto year, calendar, weekday). A `menu` on a date field or column adds groups after it. Auto year select fills a missing year from the calendar year or the company's selected financial year.
- A lookup shows its own `lookup.menu`, then the field's or column's `menu`.
- A control with no menu keeps the browser menu.
- `mergeDeskMenus(a, b)` joins menus. `createDeskChecklist(prefKey, items, { label })` is a saved `check` group; its `selected()` returns the checked ids. The framework does not know what the ids mean.
- `DeskContextMenu` draws the menu. Up and Down move, Enter or Space picks, Escape closes, and a click outside closes. It claims those keys, so the field underneath does not also act on them.

Which fields a party or product search matches is product code: Ankpal's lists are in `src/tenant/data/partySearch.ts` and `productSearch.ts`. Each menu starts with Search by, then a List section: last 10 picks, the autocomplete cache, and search on type only (on by default, so focus does not call the list API). Browse-on-focus stays available by turning that check off. Those two lookups always show the star column. Starred rows appear on an empty box only when Open cached is checked, and the cache key follows the cache preferences. Other lookups omit the list hooks and keep searching on focus when `minChars` is 0.

## Preferences

Every UI setting goes through a `DeskPrefStore` (`read`, `write`, `readAll`, `replaceAll`; `storage/prefStore.ts`). Without a host store the framework uses `createIndexedDbPrefStore({ dbName })`, which keeps one record, `ui`, in IndexedDB. A host passes its own as `configureDesk({ prefs })`, for example one that loads settings from an API once with `readAll` and sends changes back with `write`. Set it before the first setting is read. Ankpal passes the IndexedDB store with `dbName: 'ankpal-desk-prefs'`, the name saved settings already use.

Entries are keyed by the page or control: a form layout (`voucher:SI:<user id>`), the item-grid corner menu (`voucher-grid:SI`), a checklist (`lookup:party`, with list choices at `lookup:party:list`), hidden grid columns (`grid-columns:<storageKey>`), column widths (`grid-widths:<storageKey>`), middle-column order (`grid-order:<storageKey>`), per-column cell text layout (`grid-text-layout:<storageKey>`), a pivot layout (`pivot:<storageKey>`). Hidden columns and the pivot layout were once in `localStorage` under the bare `storageKey`; that value is copied into the store the first time it is read. `readDeskUi` returns the whole object for a download. `replaceDeskUi` puts a transferred copy back. `readDeskPref` returns null when nothing is saved or the store fails. These values are not cleared on logout.

Shortcuts (`desk.keys.<user id>`), the chosen theme (`desk-theme`), and UI font scale (`desk-font-size`, a percent such as `90`) stay in `localStorage`, because the first paint needs them at once. Font scale is relative to the desk's base size (`DESK_BASE_SCALE`, 0.9 of the browser default, every theme): the size on screen is `deskUiScale` = font size × base, so Default paints at 90%, Small at 81%, Large at 99%. It sets root `rem` and `--desk-ui-scale` on the document; grid chrome, shell toolbar buttons, and `DeskFKeyBar` icons use the scale tokens in `desk-tokens.css`. Font sizes are written in `rem` so they follow; a hardcoded `px` font size does not. Embedded desk shares the same document root as the classic shell.

## Framework or product

| Framework                                                                   | Product (`src/tenant/`)                                                |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Menu mechanism, default date menu, `DeskContextMenu`, `createDeskChecklist` | Which checks exist and what they search: party and product fields  |
| `DeskPrefStore`, the IndexedDB store                                        | Which store is used, its database name, and any server store       |
| `DeskLookupConfig`: how a box looks and behaves                             | `AnkpalLookup`: model, endpoint, where, attributes, `searchLookup` |
| The theme list, `registerDeskTheme`, and `--desk-danger`                    | The Ankpal theme and its CSS                                       |
| `askDeskConfirm` and `DeskConfirmHost`                                      | Which actions confirm, and the words on the question               |
| Page abort, `useDeskLatest`, `deskUuid`, form drafts                        | The HTTP client that sends the signal and the keys, retries, the answers' words, which forms keep drafts |
| `PivotDesigner` and its engine                                              | The fields, their labels and formats, the starting layout, drill   |

**Pivot calculated fields.** "ƒx Calculated field…" in the field pane opens `PivotCalcEditor`: a name, a formula over other number fields (`[Gross profit] / [Taxable value] * 100`; fields by label or id in brackets, numbers, `+ - * /`, brackets), a live check that marks the mistake, field and operator buttons, Number or Percent, and the grand total over the loaded rows. A calculated field lives in the layout (`layout.calculated`, `pivotCalc.ts`) and goes to Values only. Each cell works it out from that cell's own sums, so a group's GP % is its GP over its sales, never a sum of percentages; dividing by zero leaves the cell empty. Totals, subtotals, "show as" shares and the colour scale apply as for any value. `pivotLayoutFields` lists the fields its formula reads (`refs`), so a page that loads only used fields loads those. **Grouped facts.** `PivotDesigner` takes `grouped` (key column ids) when its facts are grouped rows, such as a server's summary: each stands for `__rows` rows, a key's value counts once per row, and a value column brings its sum, count, min and max (`<f>`, `<f>__n`, `<f>__min`, `<f>__max`). Every figure, calculated fields and shares included, comes out as from the rows themselves, as long as a distinct count's field is a key. **Kept data.** `storage/deskDataCache.ts` keeps large page data (one IndexedDB record per key with `savedAt`, at most 40, oldest dropped); unlike `deskPrefs` it is company data, which the host clears at logout. Both it and the draft store use the shared IndexedDB plumbing in `storage/idb.ts`. The host gets `start` (a starting layout, such as a saved pivot's), `remember` (off: never read or write the user's layout) and the `layout` event (the layout on screen, at first and after each change).

## Busy indicator

`DeskBusy` (`layout/DeskBusy.vue`) says something is loading over the content it covers: a moving bar along the top, a chip with the label and the seconds so far, and a light veil over what is already shown. It appears only after 250 ms, so a quick load does not flicker. `DeskGrid` shows it whenever its `loading` prop is on, so every list and report grid has it; a page with no grid wraps its content in `.desk-busy-host` and adds `<DeskBusy :active="…" />`, as the report pivot and the Studio preview do.

## Grid layouts

`grid/layout/` is the list designer. A page gives it a field catalog and its own columns. A user then names layouts, picks fields, and styles each field. The framework draws the grid and returns `DeskGridQueryState`: which fields are on screen, how to sort, and which filters are typed. The page turns that into its own request. The framework does not know qnatk, REST, GraphQL, or any other backend.

Layout tabs on a list carry a pin (`DeskGridLayoutTabs` with `live`, from `layouts.live` and `layouts.togglePin`). Pinned is the default: switching back to a pinned layout shows the rows it last loaded, with no request, as long as its query, sort, filters and page size are unchanged. An unpinned layout loads again on every switch. Rows are kept only while the page is open, so a reload or a new visit loads afresh. Pins are saved with the layouts (`refetch` lists the unpinned ones). A `dynamic` page size keeps its measured rows per page for each layout (`useDeskPageSize({ scope })`), so layouts with different row heights do not reload each other.

A project that already has a list page keeps that fetch. It replaces "always send these columns" with "send what `layouts.query` asks for". Ankpal does that in `src/tenant/data/qnatkGridQuery.ts`. Another project writes the same kind of function against its own API. The catalog, the designer, and the saved layouts stay the same.

### Catalog

`DeskFieldCatalog` is plain JSON. `key` is the dot path of the value in a response row.

```ts
const ITEM_CATALOG: DeskFieldCatalog = {
  relations: [
    { path: 'brand', label: 'Brand' },
    { path: 'aliases', label: 'Aliases', many: true, maxItems: 5 },
  ],
  fields: [
    { key: 'id', label: 'Id', type: 'number', sortable: false, filterable: false },
    { key: 'name', label: 'Name', type: 'text' },
    { key: 'sku', label: 'SKU', type: 'text' },
    { key: 'price', label: 'Price', type: 'currency' },
    { key: 'status', label: 'Status', type: 'text', format: 'statusLabel' },
    { key: 'brand.name', label: 'Brand', type: 'text' },
    { key: 'aliases.alias', label: 'Alias', type: 'text', sortable: false, filterable: false },
  ],
  // Fetched even when no cell shows them. Row actions and the row id belong here.
  always: ['id', 'status'],
  locked: [
    {
      id: 'name',
      header: 'Name',
      pin: 'start',
      lines: [['name']],
      sortField: 'name',
      filterField: 'name',
    },
  ],
};

const ITEM_FORMATTERS: DeskFieldFormatters = {
  statusLabel: (value) => (value === 'live' ? 'Live' : 'Draft'),
};
```

- `type` is `text`, `number`, `currency`, `date`, or `boolean`. `format` names a function in the page's `formatters`. The formatter receives the raw value and the row.
- A `currency` field names where its row's currency lives with `moneyFrom: { code, rate, id?, symbol? }` (row keys). Those keys are fetched with the amount even when no cell shows them. In a cell the face's amount stays on its line and the other currency becomes a small muted line under it. A `number` field can set `decimals: 'qty' | 'money' | n`. `catalogFromColumns` copies both from the page's columns.
- A layout column's `money` is the same view as `moneyView` (`face`, `symbol`, `second`). The designer shows it as a Currency group on any column with a currency field. Left unset, the company amount is on top.
- A `many` relation is a child collection. The designer offers it as comma separated, space separated, one per line, or a small table, at most `maxItems` items per row (default 5). Child fields cannot be a sort field. They can be a filter field only when marked `filterable: true`.
- `always` does not need a cell. The user cannot remove these keys by hiding a column.
- `locked` columns are written like a layout column, with `pin: 'start' | 'end'`. Every designed layout shows them as written. The user cannot edit, move, hide, or remove them, and the column picker does not list them.
- `meta` on a field or relation is opaque. The framework hands it back to the adapter, so a project can store a model name or a join hint there.
- `virtual` marks a field a formatter draws from other values on the row. The shipped layout can show it. The adapter does not select that key.
- A column with `fields: []` becomes a virtual field (`catalogFromColumns`). It takes no filter unless the column says `filterable: true`; then the field keeps the column's type, and the page turns the typed text into a where of its own (a derived filter: the server knows the value, the model has no such column).

The built-in Default layout is shipped from the page's visible `DeskColumn[]` (`shippedLayout`). It is always in the list. The user can edit it; that edit is saved under the id `default`. Reset throws the edit away and shows the shipped columns again. Delete does nothing to it. A column that formats a value puts the keys it reads in `DeskColumn.fields` (`fields: ['brand.name']`). Without that list the shipped layout cannot tell which catalog fields the column uses. A seed column with `textLayoutMenu` keeps that menu when the layout column uses the same id. A layout can carry **row rules** (`rowRules`: a condition, then a row tint grey / red / amber / green / blue, quiet text, struck or bold; the first match wins, at most 5). They are parsed once per layout and fetch the fields they name. A condition can name any catalog field and any `always` key (fetched on every layout), so a page's own rules work before a fuller catalog (the server's model catalog) arrives and the first load asks once. A page ships its own with Default (`useDeskGridLayouts({ shipped: { rowRules } })`, such as system rows grey), so Duplicate keeps them and the designer's Row rules section shows how they work. Themes set the tints with `--desk-row-tint-*`. A named tint (light grey, grey, red, amber, green, blue) follows the theme; a rule's own `color` (`#rrggbb`, the designer's colour picker) does not, and a named tint wins when both are set. A field can take the `avatar` look: a circle with up to two initials before the value, its colour fixed per value. Its `avatarSize` is `small` (the default, inside a text line), `medium` or `large` (about twice small; the designer's Initials size). A long value beside the circle is cut the way its column cuts text ("…", clip or wrap). Conditions can use `today`: business dates read as whole days, so `dueDate < today` and `today - billDate > 45` work, as do date literals (`billDate >= "2027-01-01"`); today is read at most once a minute. A field can show an `icon` (lock, warning, check, clock, star, info, flag) before its value in the value's colour; a rule can set, swap or take it away (`none`). The `bar` look draws a number over a thin bar, its share of the largest value of that field on the page; `DeskLayoutGrid` rescales once per loaded page (`measureBars`), negative values draw in their own colour (`--desk-bar-*`). A field's **Letters** (`case`: capitalize, words, upper, lower) change only how its text shows (`active` reads Active, `words` makes `SUB_GROUP` read Sub Group); rules, filters, copy and export still read the stored value (a span's `text`; `shown` is what the cell draws). A page can ship field looks and row spacing with Default (`useDeskGridLayouts({ shipped: { fieldLooks: { status: { style, rules } }, spacing: 'comfortable' } })`): they sit on the layout as ordinary styles, rules and settings, so Duplicate keeps them. A layout's **row spacing** (compact by default, `comfortable`, `roomy`) adds padding above and below body cells; the virtual row estimate adds the same. A rule (or a style) can **hide the text** (`hideText`): the cell shows only its icon (✓) or nothing, while copy, export and filters still read the value. Icons include `cross`, `dot` and `minus` for two-value fields. The designer's **Two values** section (`twoValues.ts`) writes two ordinary rules for any field holding a positive value or another one: the positive values are typed (`Yes`, `true`, `active`, `Y`…), anything else non-empty is the other side, a blank stays blank; looks: green text / quiet, ✓ / ✗ icons, ✓ only, ✗ only, dots, chips, boxes. A field whose two rules are such a pair opens the section with its values and look again (`twoValuesOf`); rules edited by hand read as none.

### What the user can put on a field

A cell line holds bare keys (`'sku'`), field objects, and list parts. A bare key shows the value only. Saving strips defaults, so an old layout of bare strings still loads.

```ts
{
  id: 'price',
  header: 'Price',
  align: 'right',
  lines: [[
    { field: 'sku', style: { place: 'left' } },
    {
      field: 'price',
      label: 'Price',
      style: { place: 'right', size: 'normal', pad: { top: 2 } },
      rules: [{ op: 'gt', value: '500', tone: 'danger' }],
    },
  ]],
}
```

- **Label** is drawn before that field's value (`Price: 120`). The column header stays the header.
- **Look** is `text`, `chip`, or `box`. **Color** is default, muted, green, amber, red, or blue. **Size** `normal` is the grid's own text. `small` is the quiet second line (such as a converted amount under a price). `large` is slightly bigger. **Bold** is optional.
- **Place** is `left` or `right`. Two fields on one line can sit at opposite ends. The column's Align still aligns the whole cell when no field on that line has its own place.
- **Padding** is top, right, bottom, left, in pixels, each from 0 to 32. The default is 1, 4, 1, 4. A saved field stores a side only when it differs from that default. Every drawn field span uses the default for the sides it does not set.
- **Rules**, at most five. The first match replaces that row's look, color, and bold. Each rule has a `when` condition, for example `sellingPrice > mrp`, `sellingPrice < 5000`, or `mrp > sellingPrice * 2 and this contains "bolt"`. A condition may use catalog fields, `this` (the styled field), numbers, quoted text, `+ - * / ( )`, `and`, `or`, `not`, `between`, `in`, `contains`, `starts`, and `is empty`. Greater and less read the number. Equals and not-equals use the number when both sides are numeric, and the formatted text otherwise. `contains` and `starts` ignore case. The text is parsed against the catalog. It is never run as code, so a name that is not a field is rejected. A saved rule with only `op` and `value` still compares this field. A rule does not change place, size, or padding. Fields a condition reads are fetched with the row even when the cell does not show them. List fields cannot be named.
- Parts on one line with no label, look, color, size, bold, place, or custom padding join into one text run, separated by the column separator (default a space). Any of those settings draws each part on that line as its own span.

In the designer the user selects a column, then clicks or drops fields into that column. Move a field down past the end of its line, or split the line, to open a new line under it. The New line target at the bottom of the cell always appends.

### Page

```vue
<DeskGridLayoutTabs :layouts="layouts.layouts.value" :active="layouts.active.value" @select="layouts.select" />
<DeskGrid
  :key="layouts.gridStorageKey.value"
  :columns="layouts.columns.value"
  :storage-key="layouts.gridStorageKey.value"
  :sort-column="layouts.sortColumn.value"
  :sort-descending="layouts.sortDescending.value"
  :filter-values="layouts.filterValues.value"
  :row-actions="layouts.hideActions.value ? undefined : rowActions"
  :layout-designer="layouts.menu.value"
  @sort="layouts.onSort"
  @filter="layouts.onFilter"
  @update:hidden="layouts.onHidden"
  @layout="designer.onCommand"
/>
<DeskGridDesigner
  v-if="designer.open.value"
  v-model:open="designer.open.value"
  :layout="designer.draft.value"
  :catalog="ITEM_CATALOG"
  :formatters="ITEM_FORMATTERS"
  :sample="rows[0] ?? null"
  :is-new="designer.isNew.value"
  @save="designer.onSave"
  @delete="designer.onDelete"
/>
```

```ts
const layouts = useDeskGridLayouts({
  storageKey: 'items',
  catalog: ITEM_CATALOG,
  columns: () => itemColumns,
  formatters: ITEM_FORMATTERS,
});
const designer = useDeskGridDesigner(layouts);

watch(layouts.query, () => {
  if (layouts.ready.value) void fetchPage();
});
```

Key the grid by `gridStorageKey`. Each layout keeps its own widths, order, and hidden columns, and the grid reads them on mount. `ready` waits for the saved layouts and for the grid's first `update:hidden`, so the first request already leaves out hidden columns. Layouts are saved under `grid-layouts:<storageKey>` as `{ version: 1, active, layouts }`. `kind: 'menu'` lists the layout in the footer menu. `kind: 'tab'` also draws it in `DeskGridLayoutTabs`. New and Duplicate make a `tab` layout; the designer's Show as turns it into a menu entry.

### What a layout opens with

A layout can save one sort and several column filters in `view`, plus `hideActions`:

```ts
{
  id: 'open-orders',
  name: 'Open orders',
  kind: 'tab',
  columns: [/* ... */],
  view: { sort: { column: 'amount', direction: 'desc' }, filters: { status: '= open', date: 'this month' } },
  hideActions: true,
}
```

- `view.sort.column` and the keys of `view.filters` are column ids of that layout, locked columns included. `cleanLayout` keeps a sort only on a column with a `sortField`, and a filter only on a column with a `filterField`. Empty filter text is dropped.
- Filter text uses the filter box syntax (`= x`, `> 200 <= 500`, `this month`). The page's adapter parses it the same way as typed text, and the grid shows it in the filter box through `filter-values`.
- `select`, `save`, Reset, Delete of the active layout, and the first prefs load apply the view. Prefs are part of `ready`, so the first request already carries it. Without a saved sort the list is `id` descending.
- The view holds starting values only. The user can change or clear them; opening the layout again brings them back. The saved layout does not change.
- `hideActions` hides the row actions column. Default can never set it. Enter, double-click, and toolbar actions still work.
- Each row action button carries `data-desk-action="<action name>"` and each context-menu item `data-desk-menu-item="<item id>"`, so tests click them by name (testkit `deskLocators.rowAction`, `deskLocators.menuItem`). Each also carries its row id (`data-desk-field`, see Button ids), and `deskRunRowAction` clicks through it (`deskLocators.rowActionIn` / `rowMenuItem`), so a redraw never lands a click on another row.
- In the designer, "When this layout opens" picks the sort from columns that can sort and the filters from columns that can filter, with the same form as the header filter popup (`DeskFilterEditor`). Removing a column, or clearing its Sort by or Filter on, removes the view entries that used it.

### Export and import

Pass `:list-key="layouts.storageKey"`, `:all-layouts="layouts.layouts.value"`, and `@import-all="designer.onImportAll"` to `DeskGridDesigner` to show Export and Import (`grid/layout/transfer.ts`).

- Export ▾ → **This layout** saves the layout on screen, unsaved edits included. **All layouts** saves every saved layout, Default included under the id `default`.
- The file carries everything a layout holds: columns, looks, starting sort and filters, row rules, spacing, note, hidden actions.
- The file is JSON: `{ format: 'desk-grid-layout', version: 1, list, page, exportedAt, layout | layouts }`. `list` is the storage key. Import refuses a file from another list, a different format or version, damaged JSON, or a file over 256 KB. Fields this list does not have are dropped, and a layout with nothing left is refused.
- A file with one layout loads into the designer in place of the layout being edited. Nothing is saved until Save.
- A file with all layouts asks first. **Overwrite** replaces Default and layouts with the same name (case ignored), keeps their ids, and adds the rest. **Add** keeps everything and adds the file's layouts under new ids; Default comes in as "Default (imported)" and a taken name gets a number. Both save at once through `layouts.replaceAll`.

`layouts.loadedFields` is the set of root field names in `query.selection.fields` (the page query, plus `always`). A row action whose condition reads `status` should stay disabled, and say which field is missing, when that name is not in the set. `always` is how a developer keeps that field loaded without giving it a cell.

### Adapter

`layouts.query` is a `DeskGridQueryState`:

- `layoutId` — the active layout, or `default`.
- `selection` — `{ fields, relations }`. Each relation is the same shape and may set `many: true` and `limit`. It contains only what visible columns, the sort, and active filters read, plus `always`.
- `sort` — `{ field, direction }`, or null for the backend's own order. `field` is a catalog key such as `brand.name`.
- `filters` — `{ field, type, text }`. `text` is what the user typed. The adapter parses it for its API.

A `many` node is a second query, only for the parent ids on that page, at most `limit` children per parent. Joining the children into the page query repeats parent rows and breaks the page limit and the count.

```ts
function itemRequest(state: DeskGridQueryState, page: { limit: number; offset: number }) {
  const brand = state.selection.relations.brand;
  const aliases = state.selection.relations.aliases;
  return {
    page: {
      fields: state.selection.fields,
      include: brand ? { brand: brand.fields } : {},
      sort: state.sort,
      filters: state.filters,
      limit: page.limit,
      offset: page.offset,
    },
    // Fetch after the page returns, with those row ids. Omit when the layout shows no aliases.
    aliases: aliases?.many ? { fields: aliases.fields, limit: aliases.limit ?? 5 } : null,
  };
}
```

A REST adapter can send the page part as:

```
GET /items?fields=id,name,sku,status&include=brand&brand.fields=name&sort=price:desc&filter[sku]=abc&limit=20&offset=0
```

and the aliases as `GET /item-aliases?itemId=1,2,3&fields=alias&limit=5`. Attach the children onto the page rows before the grid renders. The cell reads `aliases.alias` on each row, the same path as the catalog key.

## Form layout

`formLayout/` draws a form as named zones. A zone has sections. A section marked open shows its fields in a grid. Each field is a slot `{ id, span? }`. A missing span is one column. A span greater than 1 sets `grid-column: span` on that slot. A save from before slots listed ids as strings; `resolveFormLayout` reads those as span 1. The designer does not edit span yet. The other sections sit in one wrapping row of summary strips, and one of them can open as a full-width panel under that row. The page draws each field itself through the `#field` slot, so this folder never imports a voucher.

`resolveFormLayout` merges a saved layout with the fields that exist now. Unknown ids are dropped, new ids go back to their default section, and a locked field cannot be hidden. A page can also pass layout options (`DeskLayoutOption`: an id, a label, choices, a default, and an optional `tab`). Without tabs, the designer shows each option as a select under Labels. With a `tabs` prop, the first tab holds Labels, options that name no tab, and the zones. Each later tab lists the options whose `tab` matches. Chosen values stay in the same `options` record. A saved value that is not a choice falls back to the default, and an old save with no options gets the defaults. `useDeskFormLayout` reads and writes that save through `deskPrefs`. `option(id)` returns the current choice, including an unsaved designer change. An option may carry `show(values)`, a rule on the chosen values of the layout's options (the draft's while the designer is open): while it fails, the designer and the automation readout leave the option out and `option(id)` reads its default, so a choice that only matters for another choice (an Enter flow of a two-grid entry) hides with it. A rule reads the values, not other rules or `option()`, so it never reads itself; `shownLayoutOptions` and `layoutOptionValue` in `formLayout/options.ts` apply it. While the designer is open, the form shows the draft. `layoutOptionsOnTab` in `formLayout/options.ts` is the grouping the designer uses.

A form whose fields are fixed (no zones: a document form drawn by its page, such as a payment) still uses `useDeskFormLayout` and `DeskLayoutDesigner` for its options: pass `zones` as `[]` and a layout with no zones. The designer then has no field canvas and no Labels select; every tab, the first too, lists its options as cards, and the dialog focuses the first option. Start it from `optionsOnlyLayout()`. The page declares its options and tabs in one place, reads them with `option(id)`, and gets the same save, automation node and testkit helpers as a voucher.

`useDeskLayoutPanel(form)` (beside `useDeskFormLayout`) is the panel's wiring every page repeats: the toolbar's Form layout button (`form-layout`, action `desk-form-layout`), its handler on the page's layer (opens once the layout is loaded), the open state (opening starts a draft) and `save` (keeps the draft and closes). Bind `open` and `save` to `DeskLayoutDesigner`.

A page can pass `presets` (`DeskLayoutPreset`: id, label, optional tab, and an `options` map). The designer shows them as a Preset select on the matching tab. Choosing one writes each option through the same save as a single choice.

`form/DeskTabs.vue` is the tab strip (role `tablist`). Ctrl+Shift+Left and Ctrl+Shift+Right move between tabs and wrap. The account page and the layout designer both use it. The strip owns those two keys, so the page does not register them again. On a routed page, the outermost strip writes the open tabs to `?tab=outer` and nested strips add segments (`?tab=places/racks`). A refresh opens the same tabs. Dialog-hosted pages and modal layers skip this. Pass `:in-url="false"` when the page owns other query keys or the strip is a wizard that must not jump steps from the URL.

Label styles are Side (label beside the input, 4 columns), Above (caption above, 5 columns), and Placeholder (the label is the empty placeholder and the hover title, 6 columns). In Placeholder style a field can keep its label inside the input. A date always does, because a date input cannot show a placeholder. On a voucher, Branch and Warehouse always do too, because a filled name does not say which of the two it is. The layout designer shows them as "label inside". Columns fall to 3 at 1200px and to 2 at 860px.

`layout/toolbar.ts` (`useDeskToolbar`) adds buttons to the shell's `DeskFKeyBar`. A click runs that action. A button with `icon` is only that picture, and its label is the tooltip. Icons are `layout` and `scan`. A button without an icon shows its label, and a shortcut only when the action has keys. `visible` is an optional function; when it returns false the button stays off the bar. Each call owns its buttons: the next page mounts before the last one unmounts, so both may name a button (`form-layout`) for a moment; the bar shows the newest, and the leaving page takes away only its own. Form layout is the layout icon and has no shortcut.

# Feature development in project

**No id column by default.** A list grid does not show the record `id` (the "Sr" column) unless the task asks for it. The grid's own row-number cell is enough.

**Use desk components first.** A date, select, lookup, currency or check on a page is the desk control (`DeskDateInput`, `DeskCombo`, `DeskLookupBox`, `DeskCurrencyInput`) in a `DeskField`, a `DeskSettingsGrid` cell or a grid column. Never a native `<input type="date">` or a Quasar control. If the desk control misses something, add it to the framework, not to the page. A `date` setting shows the formatted date at rest (per the date display preference) and opens `DeskDateInput` on edit. A corner triangle is the cell's warning, from `column.error`, and is not drawn just because the cell is a date.

If you are an LLM or AI Agent and reading this, be sure that you can identified what is reusable things and make them as framework update so every project gets benefited from that (unless you are said not to touch framework files elsewhere). Any change in grid/fields/dialogon page is possible should be an option in components so they get mature and robust with time.

## First-key commands (`?`)

A key pressed before anything is typed can mean a command instead of typing (`focus/questionKeys.ts`). Both are
keymap actions bound to `?` (`['shift', '?']` in `DESK_EXTRA`); a project switches one off with
`extraBindings: { 'field-help': [] }` (or `'grid-filter-open': []`), and a user may rebind them in the keys dialog.

- `grid-filter-open`: on a `list` / `report` grid or a read-only cell of a grid with `showFilter`, `?` opens the cursor
  column's filter box, focused; Escape or Apply gives the cells their keys back. A grid without filters types the `?`
  into its search.
- `field-help`: only where the page gave a help text. `DeskField` `help` (choice kinds: select, lookup, date, currency,
  file; text, number, password and textarea always type `?`), or `DeskColumn.help` on a grid cell: one text for the
  column, or `(row) => text` per cell (a settings sheet: each setting row its own; `''` / null where a cell has none,
  and there `?` is typed as usual). The help shows under the field or cell; focus stays put; the next key, a click or
  a scroll closes it.
- Settings sheets (`DeskSettingsGrid`): a setting's `hint` (also its label's hover title) is its help: `?` on its value
  shows it; text and number settings type the `?`.
- "Before anything is typed": the box is empty or its whole value is selected (as the desk selects it on arrival); once a
  search is typed, `?` (and Space) are part of it.
- Readers (`window.__desk`, the AI agent, MCP) see the same texts: a field's read has `help`, a grid column `help`
  (its text, or `'by row'`) and each cell of a by-row column its own `help`, a settings row its `hint`.
- Cost: no listener of its own (the grid's and the field's keydown already run), one Map lookup per key; the popover
  is rendered only while open and its code loaded on first use.
