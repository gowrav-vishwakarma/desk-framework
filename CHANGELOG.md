# Changelog: desk framework

Append only: oldest first, each change an app can see or use added at the end under its date, in the same commit as the change. An app that updates reads from the date it last updated. **Do:** marks what an app has to do or check. The how-to of each feature is in [`README.md`](README.md) (section in brackets) or [`docs/reports.md`](docs/reports.md). Small fixes, and anything before the first date, are in `git log -- src`.

## 2026-12-01 to 2026-12-09

- Files: upload on pick, thumbnails, viewer, gallery [Files]. `deskFilePath(value)` is the path a one-file value sends.
- Realtime client and system notices [Realtime and system notices].
- AI agents that can fill but never save [AI agents].
- Picking rows with `v-model:picked` [Picking rows]. Shell tint [Shell tint].
- `emptyText` for blank cells; the month editor; `decimals` on a settings-grid number.
- A derived column (`fields: []`) can filter with `filterable: true`.
- **Do:** `vue` 3.5.45 or later.

## 2026-12-14 to 2026-12-17

- **Desk windows** (opt-in, `installDeskWindows`): each menu pick opens its own window, with a taskbar and data age [Desk windows].
- Effects levels (off / light / full) [Effects levels]. `setDeskDefaultTheme`: the host's theme for users who never chose one. **Do:** every theme's base size is 90%; check a screen that depends on pixel sizes.
- `?` on a cell opens its filter or shows its help [First-key commands].
- Number and currency fields take numbers only as typed [Shaping what is typed]. Dates take `min` and `max`.
- Every row button has an id (`deskRowActionId`). Dialogs say what they ask, for tests and the AI (`deskDialog`).
- Controlled runs: watch a test step by step [Controlled runs].
- Reports: "today" is the user's day, not the UTC day.

## 2026-12-18

- **Spotlight (Ctrl+Space):** search pages, settings and actions from anywhere [Spotlight].
- Keys: three levels (field, page, everywhere), `offers` names the keys a desk has, combos the browser or system keeps are refused. **Do:** `action-form-save` is now `action-save-form`; the theme key is Ctrl+Shift+Alt+T.
- `withForm` form parts: sections saved by the form's own Save.
- Left / Right move between a dialog's buttons. Month calendar for month rows and cells.

## 2026-12-24

- Grid layouts in the designer: row rules (tint a row, own colour), data bars, initials circle in three sizes, field icons, letters (capitalise, words), row spacing, Two values (ticks, chips, dots) [Grid layouts]. A page ships its own look with Default.
- Rule conditions know `today` and whole-day dates (`dueDate < today`).
- Compact rows, the user's switch for dense tables [Compact rows].
- Looks for the pick mark, for a project or one grid [Picking rows].
- Theme shape tokens (card, grid, buttons, inputs, menus, popups), all optional; `--desk-form-label-width` for side labels.
- Spotlight: short codes lead (`si`, `new si`) [Spotlight]. Windows: `pageQuery` names query keys that make another page.
- **Do:** the grid footer shows no key hint by default now; a page that wants one passes `hint`.

## 2026-12-25

- **Lists come back as they were** after a reload or after opening a record: column filters, sort, applied panel [Filters kept on a reload]. Layout lists and reports have it on their own; a page with only a panel adds one line (`useDeskKeptFilter`). **Do:** pass `draftScope` in `configureDesk` (nothing is kept without it) and call `clearDeskKept()` at logout; an app's own menu or home tile opens a page with `openDeskPageFresh(router, target)`, so it starts clean.
- A list that opens with filters waits for field types that load after it: **Do:** pass `catalogReady` to `useDeskGridLayouts` when the catalog is joined with the server's.
- The grid footer names the filtered columns, with a Clear button.
- **Columns move by dragging the header** (a grip shows on hover; or Move left / Move right in its menu); the order is saved with the list, and Reset columns puts everything back [Column resize and reorder]. On by default for `list` and `report` grids with a `storageKey`; `:reorder-columns="false"` turns it off.
- A third header click clears the sort. Resizing a column never sorts. The ≡ menu closes on a click outside. **Do:** a page with its own sort handler uses `applyDeskGridSort` and passes `sort-column` / `sort-descending`, or its third click does nothing.
- A form left twice in a row (Cancel, then a menu pick before the list came) opens the second page: "Lose changes" no longer leaves the user on the form.
- Lists offer a filter or a sort only where it works; wrong text says why [Columns that do not filter or sort].
- A pick-list choice can stand for rows with no value: `filterChoices: [{ value, label, unset: true }]`.
- **Ctrl+S or a dialog's OK takes a date or month still being typed** (no Enter yet), in a form field, an item cell, a settings row and the report filter; before, a form field saved its old date. Text that is no date leaves the old value. An app's own box that holds its text until Enter uses `useOpenEditor` (`form/openEditors.ts`); open editors are written newest first.
- An exported layout carries its row rules and row spacing.
- Report column filters send "not equal" (`$ne`, `$notILike`, `$notBetween`). **Do:** update `@ops/framework` too: older versions ignore them.
