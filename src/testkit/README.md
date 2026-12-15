# Desk testkit

Node-side helpers for driving a desk framework app from Playwright, Vitest or an agent. It has **no runtime
imports**: it never loads the app. It talks to the page only through `window.__desk`, the driver in
`../automation/`.

**Two kinds of helper.** A plain name acts as a person does: it finds what to click with the selectors in `locators.ts` and clicks or types (`deskRunRowAction`). A `…Direct` name does the same through the driver's ops (`act`, `fill`, `answer`), which is fast: use it for steps a person-like test has already covered, so later specs do not pay for typing again. Reading (`deskSettingsRows`, `deskRowActionStates`, `snapshot`) always goes through the driver.

| File | What it gives |
| --- | --- |
| `client.ts` | `createDeskClient(page)`: `snapshot`, `describe`, `read`, `act`, `fill`, `fillForm`, `press`, `navigate`, `audit`, `sets`, `prefs`. `act` on an op a person does with a click (an op with a `target`: press a header, dialog or F-key button, answer a dialog) is a **real pointer click** on that element (the driver marks it, Playwright clicks it), so it fails when the button is hidden, disabled or covered by a dialog, as for a person; other ops run in the page and are refused when an open dialog covers their node. `navigate` is refused while a dialog is open. |
| `grid.ts` | `deskGrid`, `deskPageSize`, `deskCountRows`, `deskFindRow`, `deskExpectNoRow` (after a delete: filters the column until the list answers without the row), `deskActions`, `deskRowActionStates` (a row's actions as `{ name: enabled }`), `deskRunRowAction` (as a person: the row by the text it shows — waited for, its column filtered when it is not on screen — or by `{ key }`; its key read once (`deskRowKeyShowing`), then the row's own action button or ⋮ then the menu item clicked by their row ids, then the confirm's Yes/No), `deskFilterColumn` (as a person: type in a column's filter box, Enter), `deskOffers` / `deskWithholds` / `deskToolbarOffers` (the one rule for "is the user offered this action": a disabled or undrawn action is withheld, a button or a menu item is offered — change it here when the desk's display choice changes), `deskRunRowActionDirect` (the same through the driver's ops, for a step a person-like test already covered), `deskClickCell` (as a person: scroll the grid just enough to see the cell between the sticky header and pinned totals, then click its middle; every cell helper clicks through it), `deskPickInCell` (as a person: click a grid cell by row and column id, type, pick the lookup row showing the text; `exact` picks only a row showing it as whole words, so "SMEs" never takes "MSMEs" — `showsWords`), `deskEditCell` (the one to use: edits any cell as a person, by the editor the grid reports — text/number/date typed, select/check chosen by label, lookup picked, a multiple lookup picks each and moves on), `deskEnterRow` (a whole line in an entry grid: the blank row, then each column in order through `deskEditCell`, the row followed by its key; a grid inside a dialog keeps that dialog as its host, only a dialog opened after it is answered), `deskTypeInCell` (a text cell: click, type, Tab to commit), `deskChooseInCell` (a select or check cell: click, type the label, Enter), `deskPickManyInCell` (a multi-select cell: pick each row, then move on; the keys are `DESK_MULTI_PICK_KEYS`, the one place to change when the desk lets the user choose Enter/Tab or Space/Enter). The column id and the expected count come from the caller. |
| `menuBar.ts` | `deskMenuBarPick` (as a person through a `DeskMenuBar`, such as a desk footer: click the top menu by label or index, open each level by hovering its item, click the last; labels match at their own level only, so a branch and a warehouse may share a name; a top menu already open is not clicked again; `pace` pauses after each level for recordings; `show` hovers the last item and leaves the menu open). `deskLocators.shellMenuBar` is the shell's main bar. |
| `windows.ts` | Desk windows as a person drives them: `deskSwitchWindow` (click the taskbar entry; the one on screen minimizes), `deskWindowKey` (`next` / `prev` Alt+PageDown / PageUp, a number Ctrl+Alt+n, `minimize`, `close`, `reload` Ctrl+R), `deskReloadWindow` (click the age pill: that window only loads again), `deskCloseWindow` (hover, click ×; a window with changes asks), `deskWindowAge` / `deskWindowAgeState` (the pill's "5 min" and `fresh` / `warn` / `stale`); `deskWindowsMode` (on / off for the page loaded now); reads `deskWindows` / `deskWindow` (by title or id) through `__desk.windows.list`; `deskWindowLocators`. A window opens from the menu (`deskMenuBarPick` on `deskLocators.shellMenuBar`) or `navigate` (a menu pick while windows are on). A runner turns windows on or off with `window.__DESK_WINDOWS__` in an init script (`?deskWindows=1` also works). |
| `tabs.ts` | `deskOpenTab` (as a person: click the tab's button inside the tabs node, wait until it is the open tab; a page that asks first leaves it where it was), `deskOpenTabDirect` (the driver's `select` op), `deskTabIds` (the tabs offered now: they come and go with settings, so specs read them). |
| `formLayout.ts` | `deskLayoutOptions` (a form layout node's options by designer tab: id, label, value, default, choices; options come and go with settings, so read them), `deskLayoutOption` (one option's value), `deskChooseLayoutOptions` (as a person: click the page's `form-layout` toolbar button, open each option's designer tab, click `layout-option-<id>`, click the choice by its label, Save with `layout-save`). |
| `locators.ts` | `deskLocators`, CSS for what a person clicks: `node` (`data-desk-node` / `data-desk-path`), `field` (`data-desk-field`), `rowAction` (`data-desk-action`), `rowMore` (any row's ⋮, by its id), `row(key)` (`data-desk-row`), `rowActionIn(grid, action, key)` / `rowMenuItem(grid, action, key)` (one row's button, ⋮ (`DESK_ROW_MORE_ACTION`) or ⋮ menu item by its row id `<grid name>-<action>-<row key>`, built by `deskRowActionIdIn`, equal to the framework's `deskRowActionId`), `menuItem` (`data-desk-menu-item`), `gridRow`, `gridCell(row, column)` (`data-cell` + `data-col`), `filterCell(column)` (`data-filter`), `cellValue`, and inside one node (`within(path, inner)`, never the node itself: `node()` is a selector list): `control`, `settingRow(settings, key)` (label and value, `data-setting-label` / `data-setting`), `gridCellIn(grid, row, column)`, `gridRowCells(grid, row)`, `footLine(grid, id)` (`data-foot-line`), for a ring or a click on exactly that part, `lookupActive`, `tab`, `pane`, `toolbar(id)` (a page toolbar button), `layoutChoice` (a choice of an open layout option), pivot wells. Helpers that act click and type on these. |
| `settings.ts` | `deskSettingsRows` (a settings sheet's rows by key: label, value, shown, editor, required, readonly, hint, options, issue), `deskSettingsIssues` (its problems by key), `deskFormValues` + `deskFormDiff` (the round trip: capture every row and grid before a save, reopen, list what differs — lookups by their shown text), `deskFormWith` (the form a save should leave: the load-time capture plus exactly the changes, minus rows a switch closed up; diff it with the form read after save and reload, so a save that moves any other value fails). |
| `user.ts` | `createDeskUser(client)`: strict steps (`go`, `fillForm`, `save`, `answer`, `rows`, `invalid`). A refused op throws with the page's reason. |
| `fixtures.ts` | `deskFixtureDefs()` for `test.extend`: turns automation on before the page loads. |
| `conformance.ts` | `runDeskConformance(client)`: the screen is drivable (audit rules: every control in a node, named surfaces, unique paths, and button ids of at least two words naming their thing and action (`charge-add-new`; never one word like `save`, nor only generic words like `add-new`), unique among the buttons reachable at once; the rule is `deskButtonIdProblem` in `automation/audit.ts`, and `test/deskButtonIds.spec.ts` checks the framework's own templates with it). |
| `scenario.ts` | `defineScenarioSuite`, `runScenario`, `deskProperty` (seeded), `screenChecklist` (names a done screen that navigates the document away, then `again` reopens the desk), `runIntegritySweep`. |
| `mcp.ts` | `deskMcpTools(client)`: the driver as agent tools (same surface as the in-app Support AI). |

```ts
import { test as base } from '@playwright/test';
import { deskFixtureDefs, type DeskFixtures } from '@desk/framework/testkit';

export const test = base.extend<DeskFixtures>(deskFixtureDefs());

test('open the account list', async ({ page, user, desk }) => {
  await page.goto('/tenant/1/1');
  await user.go('account-list');
  const rows = await user.rows('grid:account-list-grid');
  expect(rows.length).toBeGreaterThan(0);
});
```

Nothing here is specific to a product. A product's own helpers (voucher steps, company setup, SQL) live in its own
test project and build on these.

A list grid exposes `pageSize` (`{ size: 50 }`); `deskPageSize` runs that op. `deskCountRows` checks one page against a total the caller already knows: the page shows `min(total, size)` rows and the paginator reports `total` (server lists page; they are never read all at once).

**Dialogs.** A confirm (`deskConfirm`) has `confirm-yes` / `confirm-no`; a danger action focuses No, so Enter backs out. The leave guard (a form with unsaved changes) has `leave-keep` / `leave-save` / `leave-lose`. A person clicks them (`deskLocators.field('confirm-yes')`); the fast form is the dialog's `answer` op (`client.act('top', 'answer', { choice: 'yes' | 'no' | 'keep' | 'save' | 'lose' })`).

**Form problems.** `deskSettingsIssues(client, sheet)` and a field's `issue` (snapshot) read what the form shows under each field; problems no field can show are in the form's header strip (`.desk-form-issue`) or toasts, per `form/issueDisplay.ts`.
`deskFindRow(client, grid, columnId, text)` filters that column and returns the row.
`deskActions` reads that row's actions: by the row index from `deskFindRow`, or by `{ key }` (sent to the grid as `{ key }`, because a numeric string is read as an index).

Ankpal adds a `session` set adapter (`sets.apply` part `session`) that overwrites the open company's settings
and license in the Pinia auth store. It is compiled only when the app is built or served with `E2E_API_URL`
set (`DESK_E2E_SESSION` is `1`). A production bundle leaves it out. The auto-tester calls it through
`src/session-overrides.ts`.
