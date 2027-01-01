import { deskUntilDialog } from './dialog';
import { deskLimit } from './timing';
import { expectOk } from './user';
import type { DeskClient } from './client';
import { DESK_ROW_MORE_ACTION, deskLocators } from './locators';
import type { DeskUserPage } from './types';

/**
 * A row as the grid draws it. `cells` is keyed by the column id the page gave that column.
 * `index` is the row's place in the loaded list. `key` is whatever the page uses as the row id.
 */
export interface DeskShownRow {
  index?: number;
  key?: string;
  cells?: Record<string, { shown?: string; value?: unknown }>;
}

export interface DeskGridView {
  rowCount?: number;
  itemCount?: number | null;
  loading?: boolean;
  pageSize?: number;
  pageSizeChoice?: number | string | null;
  rows?: DeskShownRow[];
}

/** One action on a row, as the grid reports it. */
export interface DeskActionState {
  name: string;
  label?: string;
  enabled: boolean;
  reason?: string;
}

function gridPaths(children: string[]): string[] {
  return children.filter((child) => /(^|\/)grid:/.test(child));
}

/**
 * The grid under a node. With one grid, that grid. With several, pass `name` (`items` or `grid:items`).
 * Throws when there is no grid, or more than one and `name` is missing, so a spec does not bind the wrong list.
 */
export async function deskGrid(client: DeskClient, pick?: { within?: string; name?: string }): Promise<string> {
  const within = pick?.within ?? 'top';
  const described = await client.describe(within);
  const grids = gridPaths(described.children ?? []);
  const wanted = pick?.name;
  const named = wanted
    ? grids.filter((child) => child === wanted || child.endsWith(`/${wanted}`) || child.endsWith(`grid:${wanted}`))
    : grids;
  if (named.length === 1) return named[0]!;
  if (named.length === 0) {
    throw new Error(`no grid under ${within}. children: ${described.children.join(', ') || '(none)'}`);
  }
  throw new Error(`more than one grid under ${within}: ${named.join(', ')}. Pass { name }.`);
}

/** Shown text of one cell. The column id is the page's, not a fixed name. */
export function deskCellShown(row: DeskShownRow, column: string): string {
  return row.cells?.[column]?.shown ?? '';
}

/**
 * Set the footer page size. `size` must be one the grid offers (`20`, `50`, `'dynamic'`, `'all'`…).
 * A grid refuses a size it does not offer and names the ones it does.
 */
export async function deskPageSize(client: DeskClient, grid: string, size: number | 'dynamic' | 'infinite' | 'all'): Promise<void> {
  expectOk(await client.act(grid, 'pageSize', { size }), `page size ${String(size)} on ${grid}`);
  await client.waitIdle();
}

/** Wait until the grid has finished loading and is showing `expected` rows. */
export async function deskUntilRowCount(client: DeskClient, grid: string, expected: number, timeoutMs = 20_000): Promise<void> {
  const deadline = Date.now() + deskLimit(timeoutMs);
  let last = -1;
  let reported: number | null = null;
  while (Date.now() < deadline) {
    await client.waitIdle();
    const read = await client.read<DeskGridView>(grid);
    last = Number(read.rowCount);
    reported = typeof read.itemCount === 'number' ? read.itemCount : null;
    if (read.loading !== true && last === expected) return;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  const footer = reported === null ? '' : ` The list reports ${reported}.`;
  throw new Error(`the grid is showing ${last} rows; expected ${expected}.${footer}`);
}

/**
 * A list's rows against `total`: the paginator reports `total` (the server count) and a page of `pageSize` shows
 * `min(total, pageSize)` rows. Server lists page (the ops list bridge never reads them all), so the count is the check.
 */
export async function deskCountRows(
  client: DeskClient,
  grid: string,
  total: number,
  pageSize: number = 50,
): Promise<void> {
  await deskPageSize(client, grid, pageSize);
  await deskUntilRowCount(client, grid, Math.min(total, pageSize));
  const read = await client.read<DeskGridView>(grid);
  if (read.itemCount !== total) throw new Error(`the list reports ${String(read.itemCount)} rows; expected ${total}`);
}

/**
 * Filter one column, then return the loaded row whose shown text equals `text`.
 * `column` is that grid's column id. This replaces the rows on screen with the filter.
 */
export async function deskFindRow(client: DeskClient, grid: string, column: string, text: string, timeoutMs = 15_000): Promise<DeskShownRow> {
  expectOk(await client.act(grid, 'filter', { col: column, text }), `filter ${column} on ${grid}`);
  const deadline = Date.now() + deskLimit(timeoutMs);
  let last: DeskShownRow[] = [];
  while (Date.now() < deadline) {
    await client.waitIdle();
    const read = await client.read<DeskGridView>(grid, { offset: 0, limit: 20 });
    last = read.rows ?? [];
    const hit = last.find((row) => deskCellShown(row, column) === text);
    if (hit) return hit;
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`no row with ${column} ${JSON.stringify(text)}. rows: ${JSON.stringify(last)}`);
}

/**
 * The grid no longer shows a row whose `column` equals `text` (after a delete): filters the column, as a user would to
 * look for it, until the list answers without it. Throws with the rows still shown.
 */
export async function deskExpectNoRow(client: DeskClient, grid: string, column: string, text: string, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + deskLimit(timeoutMs);
  let last: DeskShownRow[] = [];
  while (Date.now() < deadline) {
    expectOk(await client.act(grid, 'filter', { col: column, text }), `filter ${column} on ${grid}`);
    await client.waitIdle();
    last = (await client.read<DeskGridView>(grid, { offset: 0, limit: 20 })).rows ?? [];
    if (!last.some((row) => deskCellShown(row, column) === text)) return;
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`the grid still shows ${column} ${JSON.stringify(text)}. rows: ${JSON.stringify(last)}`);
}

/**
 * Actions of a loaded row: the row from `deskFindRow` (its `index`, the loaded place), or `{ key }`, the record's key
 * (sent as `{ key }`, so a numeric key is never read as an index).
 */
export async function deskActions(client: DeskClient, grid: string, row: { index?: number; key?: string }): Promise<DeskActionState[]> {
  const spec = typeof row.index === 'number' ? row.index : row.key !== undefined ? { key: row.key } : null;
  if (spec === null) throw new Error('deskActions needs the row index from the grid read, or the row key');
  const outcome = expectOk(await client.act(grid, 'rowActions', { row: spec }), `row actions on ${grid}`);
  return (outcome.result ?? []) as DeskActionState[];
}

/** The actions of the row whose `column` shows `text`, as `{ name: enabled }` (find, then read its actions). */
export async function deskRowActionStates(client: DeskClient, grid: string, column: string, text: string): Promise<Record<string, boolean>> {
  const row = await deskFindRow(client, grid, column, text);
  return Object.fromEntries((await deskActions(client, grid, row)).map((action) => [action.name, action.enabled]));
}

/**
 * Filter a list column as a person does: click its filter box, type, Enter.
 */
export async function deskFilterColumn(page: DeskUserPage, client: DeskClient, grid: string, column: string, text: string): Promise<void> {
  const box = page.locator(deskLocators.node(grid)).first().locator(`${deskLocators.filterCell(column)} input`).first();
  await box.click();
  await box.press('ControlOrMeta+a');
  await box.pressSequentially(text, { delay: 20 });
  await box.press('Enter');
  await client.waitIdle();
  // A list answers its filter a moment later (a server page): wait until the rows on screen are the filtered ones (each
  // showing the text in that column) or the list is empty, so the caller never reads the rows of the previous filter.
  const wanted = text.trim().toLowerCase();
  const deadline = Date.now() + deskLimit(10_000);
  while (Date.now() < deadline) {
    const view = await client.read<DeskGridView>(grid).catch(() => null);
    const rows = view?.rows ?? [];
    if (view && !view.loading && rows.every((row) => deskCellShown(row, column).toLowerCase().includes(wanted))) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

/**
 * Run a row action as a person does: on the row, click the action's button (or ⋮, then the menu item), then answer
 * the confirm it opens by clicking `confirm-yes` (or `confirm-no` with `answer: 'no'`). An action without a confirm
 * runs at once.
 * - `row` is the text the row shows (a person's way: with `column`, only that column's cells; when the row is not on
 *   screen the column is filtered for it first, `deskFilterColumn`), or `{ key }`, the record's key (`data-desk-row`,
 *   the `key` of `deskFindRow`), when the caller has it.
 * Answers the words of the question it answered (its dialog's text), or null when the action asked nothing.
 * Either way the row's key is resolved once and every click goes through that row's own ids
 * (`deskLocators.rowActionIn` / `rowMenuItem`), so a list that redraws between finding and clicking never lands the
 * click on another row.
 */
export async function deskRunRowAction(
  page: DeskUserPage,
  client: DeskClient,
  grid: string,
  row: string | { key: string },
  action: string,
  options: { answer?: 'yes' | 'no'; column?: string } = {},
): Promise<string | null> {
  const answer = options.answer ?? 'yes';
  await client.waitIdle();
  const key = typeof row === 'string' ? await deskRowKeyShowing(page, client, grid, row, options.column) : row.key;
  const tr = page.locator(deskLocators.within(grid, deskLocators.row(key))).first();
  await tr.waitFor({ state: 'attached', timeout: deskLimit(3000) }).catch(() => {
    throw new Error(`no row with key ${JSON.stringify(key)} on screen in ${grid}`);
  });
  const button = page.locator(deskLocators.rowActionIn(grid, action, key)).first();
  if (await button.count()) await button.click({ timeout: deskLimit(5000) });
  else {
    await page.locator(deskLocators.rowActionIn(grid, DESK_ROW_MORE_ACTION, key)).first().click({ timeout: deskLimit(5000) });
    await page.locator(deskLocators.rowMenuItem(grid, action, key)).first().click({ timeout: deskLimit(5000) });
  }
  await client.waitIdle();
  // An action that confirms opens its dialog a moment after the click: wait for it (`isVisible` does not wait), or a
  // late dialog is left for someone else to answer and the action runs after the caller has moved on.
  const confirm = page.locator(deskLocators.field(answer === 'yes' ? 'confirm-yes' : 'confirm-no')).first();
  const asked = await confirm
    .waitFor({ state: 'visible', timeout: deskLimit(2000) })
    .then(() => true)
    .catch(() => false);
  if (!asked) return null;
  const words = (await confirm.evaluate((el) => (el.closest('[role="dialog"]') ?? el.closest('.q-dialog'))?.textContent ?? '')).replace(/\s+/g, ' ').trim();
  await confirm.click();
  await client.waitIdle();
  return words;
}

/**
 * The key (`data-desk-row`) of the row whose cells show `text`, as a person finds it: waited for; when it is not on
 * screen and `column` is given, the column is filtered for it first (`deskFilterColumn`).
 */
export async function deskRowKeyShowing(page: DeskUserPage, client: DeskClient, grid: string, text: string, column?: string): Promise<string> {
  const find = () =>
    page
      .locator(deskLocators.node(grid))
      .first()
      // With a column, only that column's cells: "HO" is a warehouse's name and another row's branch.
      .locator(column ? `td[data-col="${column}"] ${deskLocators.cellValue}` : deskLocators.cellValue)
      .filter({ hasText: new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`) })
      .first()
      .locator('xpath=ancestor::tr[1]');
  let row = find();
  if ((await row.count()) === 0 && column) {
    await deskFilterColumn(page, client, grid, column, text);
    row = find();
  }
  const shownBy = Date.now() + deskLimit(3_000);
  while ((await row.count()) === 0 && Date.now() < shownBy) await new Promise((resolve) => setTimeout(resolve, 100));
  if ((await row.count()) === 0) throw new Error(`no row showing ${JSON.stringify(text)} on screen in ${grid}`);
  const key = await row.evaluate((element) => element.getAttribute('data-desk-row') ?? '');
  if (!key) throw new Error(`the row showing ${JSON.stringify(text)} in ${grid} has no data-desk-row key`);
  return key;
}

/**
 * The fast form of `deskRunRowAction`, for a step a person-like test has already covered: the grid's `runRowAction`
 * op on the row, then the confirm answered through the dialog's `answer` op.
 */
export async function deskRunRowActionDirect(
  client: DeskClient,
  grid: string,
  column: string,
  text: string,
  action: string,
  answer: 'yes' | 'no' = 'yes',
): Promise<void> {
  const row = await deskFindRow(client, grid, column, text);
  if (typeof row.index !== 'number') throw new Error(`no row index for ${text}`);
  expectOk(await client.act(grid, 'runRowAction', { row: row.index, name: action }), `row action ${action} on ${text}`);
  await client.waitIdle();
  if ((await client.describe('top')).kind === 'dialog') {
    expectOk(await client.act('top', 'answer', { choice: answer }), `answer ${answer} to ${action}`);
    await client.waitIdle();
  }
}

/**
 * Click a grid cell where a person sees it. A grid scrolls under a sticky header and pinned totals; a person scrolls
 * the grid just enough to see the cell between them and clicks its middle. (A plain locator click scrolls the cell to
 * the grid's edge, under the header or the totals, and then cannot click it.) A list a field left open over the grid
 * (a lookup's suggestions, the currency list) is closed with Escape first. Throws when the cell stays covered.
 */
export async function deskClickCell(page: DeskUserPage, grid: string, row: number, column: string): Promise<void> {
  const cell = page.locator(deskLocators.node(grid)).first().locator(deskLocators.gridCell(row, column)).first();
  await cell.waitFor({ state: 'visible', timeout: deskLimit(5000) });
  const aim = () =>
    cell.evaluate((el) => {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      let host: HTMLElement | null = el.parentElement;
      while (host && !(/(auto|scroll)/.test(getComputedStyle(host).overflowY) && host.scrollHeight > host.clientHeight)) host = host.parentElement;
      if (host) {
        const box = host.getBoundingClientRect();
        const head = host.querySelector('thead')?.getBoundingClientRect().height ?? 0;
        const footCell = host.querySelector('tfoot td');
        const pinned = !el.closest('tfoot') && footCell instanceof HTMLElement && getComputedStyle(footCell).position === 'sticky';
        const foot = pinned ? host.querySelector('tfoot')!.getBoundingClientRect().height : 0;
        const shown = el.getBoundingClientRect();
        const top = box.top + head;
        const bottom = box.bottom - foot;
        if (shown.top < top) host.scrollTop -= top - shown.top;
        else if (shown.bottom > bottom) host.scrollTop += Math.min(shown.bottom - bottom, shown.top - top);
      }
      const box = el.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      const hit = document.elementFromPoint(x, y);
      return {
        x,
        y,
        clear: hit !== null && (hit === el || el.contains(hit)),
        // A list a field opened on focus (a lookup's suggestions, the currency list) is drawn in the body, outside every
        // desk node, and may lie over the grid; a dialog or the page itself is a node.
        popup: hit !== null && hit.closest('[data-desk-path]') === null,
        covering: hit ? `${hit.tagName.toLowerCase()}.${String(hit.className)}` : 'nothing on screen',
        // The grid draws a cell's editor over the cell: the focused editor there is this cell's own, already open.
        editing: hit !== null && hit === document.activeElement && el.closest('[data-desk-path]')?.contains(hit) === true,
      };
    });
  let point = await aim();
  if (point.editing) return;
  if (!point.clear && point.popup) {
    // A person closes the list first.
    await page.keyboard.press('Escape');
    point = await aim();
  }
  if (!point.clear) throw new Error(`${grid} row ${row} ${column}: the cell is covered (by ${point.covering})`);
  await page.mouse.click(point.x, point.y);
}

/**
 * Type into a grid cell's lookup as a person does and pick the row showing `text`: click the cell (row index, column
 * id), type (the first key opens the editor), wait for the list, move down to the row that shows `text`, Enter. Throws when the list has no such row.
 * `exact`: only a row showing `text` as whole words ("SMEs" never picks "MSMEs"); by default a row containing it.
 */
export async function deskPickInCell(
  page: DeskUserPage,
  client: DeskClient,
  grid: string,
  row: number,
  column: string,
  text: string,
  timeoutMs = 8000,
  pickKey = 'Enter',
  exact = false,
): Promise<void> {
  const cell = page.locator(deskLocators.node(grid)).first().locator(deskLocators.gridCell(row, column)).first();
  const wanted = text.toLowerCase();
  // The cell's value as the grid holds it: a pick that was taken changes it, whatever the cell shows (a name, a count).
  const valueOf = async () => {
    const view = await client.read<DeskGridView>(grid, { offset: row, limit: 1 }).catch(() => null);
    return JSON.stringify(view?.rows?.find((r) => r.index === row)?.cells?.[column]?.value ?? view?.rows?.[0]?.cells?.[column]?.value ?? null);
  };
  // A multi-select (serials, chips) ticks a row per pick and commits the cell when it is left: one pick, no retry (a
  // second Enter on a ticked row would untick it).
  const multiple = (await gridColumn(client, grid, column).catch(() => null))?.multiple === true;
  for (let attempt = 0; attempt < (multiple ? 1 : 2); attempt += 1) {
    const before = await valueOf();
    await deskClickCell(page, grid, row, column);
    // Typing on the cell opens its editor with the first key, as for a person; the rest follows the focus.
    await cell.pressSequentially(text, { delay: 20 });
    if (!(await pickWhenAnswered(page, client, wanted, timeoutMs, pickKey, exact))) break;
    if (multiple) return;
    // A single pick changes the cell's value: a key that came while the list was searching is not taken (on a slow
    // machine), the value stays as it was, and the pick is made again from a clean cell.
    if ((await valueOf()) !== before || (await cell.innerText()).toLowerCase().includes(wanted)) return;
    await page.keyboard.press('Escape');
    await client.waitIdle();
  }
  throw new Error(`no lookup row showing ${JSON.stringify(text)} in ${grid} row ${row} ${column}`);
}

/**
 * Wait until the open lookup answers the typed text (`data-query`, not `data-loading`; a list that never searches, such
 * as local rows, is read after a short wait), then move the highlight to the row showing it and pick. False when no row
 * showed it before the deadline.
 */
async function pickWhenAnswered(page: DeskUserPage, client: DeskClient, wanted: string, timeoutMs: number, pickKey: string, exact = false): Promise<boolean> {
  const shows = (shown: string): boolean => (exact ? showsWords(shown, wanted) : shown.includes(wanted));
  const deadline = Date.now() + deskLimit(timeoutMs);
  const answeredBy = Date.now() + deskLimit(Math.min(3000, timeoutMs));
  const list = page.locator(deskLocators.lookupList).first();
  for (let moves = 0; Date.now() < deadline; ) {
    const state = (await list.count())
      ? await list.evaluate((el) => ({ query: (el.getAttribute('data-query') ?? '').toLowerCase(), loading: el.getAttribute('data-loading') === 'true' }))
      : null;
    const answered = state !== null && !state.loading && (state.query === wanted || Date.now() > answeredBy);
    const active = page.locator(deskLocators.lookupActive).first();
    if (answered && (await active.count())) {
      const shown = (await active.innerText()).replace(/\s+/g, ' ').trim().toLowerCase();
      if (shows(shown) && !shown.includes('searching')) {
        await page.keyboard.press(pickKey);
        await client.waitIdle();
        return true;
      }
      if (moves < 20 && !shown.includes('searching')) {
        await page.keyboard.press('ArrowDown');
        moves += 1;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

/** Whether `shown` holds `wanted` as whole words (both lower case): "smes" in "smes 4800", not in "msmes 12000". */
export function showsWords(shown: string, wanted: string): boolean {
  const escaped = wanted.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[\\s,;:|/()-])${escaped}($|[\\s,;:|/()-])`).test(shown);
}

/**
 * The keys of a multi-select lookup (several rows picked, the list stays open): which picks a row and which leaves the
 * cell. Today Enter picks and Tab (or ← →) moves on; a desk setting is planned to offer Space to pick and Enter to move
 * on: then only this changes, every spec picks through `deskPickManyInCell`.
 */
export const DESK_MULTI_PICK_KEYS = { pick: 'Enter', moveOn: 'Tab' };

/**
 * Pick several rows in a grid cell's multi-select lookup as a person does: for each text, type it and pick the row
 * showing it; then leave the cell to the next one.
 */
export async function deskPickManyInCell(page: DeskUserPage, client: DeskClient, grid: string, row: number, column: string, texts: readonly string[], timeoutMs = 8000): Promise<void> {
  for (const text of texts) await deskPickInCell(page, client, grid, row, column, text, timeoutMs, DESK_MULTI_PICK_KEYS.pick);
  await page.keyboard.press(DESK_MULTI_PICK_KEYS.moveOn);
  await client.waitIdle();
}

/** A grid column as the automation state shows it: its editor kind and whether its lookup picks several rows. */
interface DeskGridColumnView {
  id: string;
  editor: string;
  multiple?: boolean;
  /** The dialog the cell opens, and when (`change`: after an edit; `never`: only on its key). */
  dialog?: string;
  when?: string;
}

async function gridColumn(client: DeskClient, grid: string, column: string): Promise<DeskGridColumnView> {
  const snap = (await client.snapshot({ path: grid, depth: 1 })) as Array<{ state?: { columns?: DeskGridColumnView[] } }>;
  const found = snap[0]?.state?.columns?.find((c) => c.id === column);
  if (!found) throw new Error(`${grid} has no column ${column}`);
  return found;
}

/**
 * Choose a grid cell's option (a select or a Yes/No check) as a person does: click the cell, type the option's label
 * (the first key opens the editor and filters the options), Enter picks it and moves on.
 */
export async function deskChooseInCell(page: DeskUserPage, client: DeskClient, grid: string, row: number, column: string, label: string): Promise<void> {
  const cell = page.locator(deskLocators.node(grid)).first().locator(deskLocators.gridCell(row, column)).first();
  await deskClickCell(page, grid, row, column);
  await cell.pressSequentially(label, { delay: 20 });
  await page.keyboard.press('Enter');
  await client.waitIdle();
}

/**
 * Edit a grid cell as a person does, whatever its editor (read from the grid): a text, number or date is typed and
 * committed; a select or check is chosen by its label; a lookup is picked by the row showing the text; a lookup that
 * picks several takes each text, then moves on. Specs name the value, not the editor: a column that changes editor
 * keeps its specs.
 */
export async function deskEditCell(page: DeskUserPage, client: DeskClient, grid: string, row: number, column: string, value: string | readonly string[]): Promise<void> {
  const view = await gridColumn(client, grid, column);
  const values = typeof value === 'string' ? [value] : value;
  if (view.editor === 'lookup' && view.multiple) return deskPickManyInCell(page, client, grid, row, column, values);
  const one = values[0] ?? '';
  if (view.editor === 'lookup') return deskPickInCell(page, client, grid, row, column, one);
  if (view.editor === 'select' || view.editor === 'check') return deskChooseInCell(page, client, grid, row, column, one);
  return deskTypeInCell(page, client, grid, row, column, one);
}

/**
 * Type into a grid cell's text editor as a person does: click the cell (row index, column id) and type (the first key
 * opens the editor and replaces what the cell held); Tab commits and moves on.
 */
export async function deskTypeInCell(page: DeskUserPage, client: DeskClient, grid: string, row: number, column: string, text: string): Promise<void> {
  const cell = page.locator(deskLocators.node(grid)).first().locator(deskLocators.gridCell(row, column)).first();
  await deskClickCell(page, grid, row, column);
  await cell.pressSequentially(text, { delay: 20 });
  await page.keyboard.press('Tab');
  await client.waitIdle();
}

/**
 * Whether the user is offered an action, from a row's or a toolbar's action states (`deskRowActionStates`): the one
 * rule every check uses. Today an action the user may not run is either disabled or not drawn, and an action may sit
 * in the button group or in the ⋮ menu: all of that is "withheld" / "offered" here, so when the desk's display choice
 * changes (a setting to hide or disable, buttons or menu) only this function does.
 */
export function deskOffers(states: Record<string, boolean | undefined>, action: string): boolean {
  return states[action] === true;
}

/** The opposite of `deskOffers`: the action is disabled or not drawn at all. */
export function deskWithholds(states: Record<string, boolean | undefined>, action: string): boolean {
  return !deskOffers(states, action);
}

/**
 * Whether the page offers a toolbar button (Add New is `add-new`): the page's `actions` lists only buttons drawn and
 * enabled, so "offered" is "listed" (the same rule as `deskOffers`).
 */
export async function deskToolbarOffers(client: DeskClient, id: string): Promise<boolean> {
  const listed = (await client.act('top', 'actions')) as { result?: { buttons?: Array<{ id?: string; label?: string }> } };
  return (listed.result?.buttons ?? []).some((button) => button.id === id || button.label === id);
}

/**
 * Enter one line in an entry grid as a person does: take the blank row (the one whose `blankColumn` is empty, where
 * the grid keeps its new row), then edit each column in the order given with `deskEditCell` (typed, chosen or picked
 * by the column's editor). The row is followed by its key, so a grid that puts the next blank row first still edits
 * the same line. A dialog a cell opens goes to `onDialog` (the caller knows what to answer); without it the step fails
 * naming the dialog. Returns the line's row index once entered.
 */
export async function deskEnterRow(
  page: DeskUserPage,
  client: DeskClient,
  grid: string,
  values: Readonly<Record<string, string | readonly string[]>>,
  options: {
    blankColumn: string;
    /** A cell may open a dialog (a variants box after the quantity): called with its path to answer it as a person would. */
    onDialog?: (dialog: string, column: string) => Promise<void>;
  },
): Promise<number> {
  const rowsNow = async () => (await client.read<DeskGridView>(grid, { offset: 0, limit: 500 })).rows ?? [];
  // A grid inside a dialog (a bill opened over its list) has that dialog on top already: only a dialog opened after it
  // is one the line's cell opened.
  const host = (await client.describe('top')).path;
  const blank = (await rowsNow()).find((row) => String(row.cells?.[options.blankColumn]?.value ?? '') === '');
  if (!blank || typeof blank.index !== 'number') throw new Error(`${grid} has no blank row (empty ${options.blankColumn}) to enter a line in`);
  let index = blank.index;
  for (const [column, value] of Object.entries(values)) {
    const found = blank.key ? (await rowsNow()).find((row) => row.key === blank.key) : undefined;
    if (typeof found?.index === 'number') index = found.index;
    await deskEditCell(page, client, grid, index, column, value);
    // A column that opens a dialog after an edit (the grid says so) gets a moment for it to appear, as a person waits.
    const view = await gridColumn(client, grid, column);
    if (view.dialog && view.when !== 'never') await deskUntilDialog(client, 1500);
    for (let answered = 0; answered < 4; answered += 1) {
      const top = await client.describe('top');
      if (top.kind !== 'dialog' || top.path === host) break;
      if (!options.onDialog) throw new Error(`${grid} ${column} opened ${top.path}; pass onDialog to answer it`);
      await options.onDialog(top.path, column);
      await client.waitIdle();
    }
  }
  return index;
}
