import { deskHost } from '../host';
import type { DeskColumn, DeskGridMode, DeskGridRow } from './types';

/**
 * Row picking (a grid's one `pick: true` column): which rows the next action takes (post these parties, link these
 * lines). A pick is a selection, not an edit: it works in every mode, read-only grids included, and is kept by row id
 * (`v-model:picked`) or, without that model, on the row's own field. Keys: Y picks, N unpicks, Space toggles on the
 * pick column (a double-click too; a single click only moves there), or on any cell when `pickOnSpace` (on by default
 * when picking is all the grid does); Shift+Up/Down picks while moving; Ctrl+A / Ctrl+Shift+A pick / unpick the rows
 * shown.
 */
export type DeskRowId = string | number;

/**
 * How the pick mark is drawn. Only the look: the keys, clicks and counts above are the same in all of them. The CSS is
 * in `theme/desk-grid.css`; any other name is the project's own look, drawn by its CSS (README, Picking rows).
 */
export type DeskPickLook = 'box' | 'box-outline' | 'circle' | 'circle-outline' | 'tick' | 'tick-only' | (string & {});

/** The framework's looks, for a project's own chooser. */
export const DESK_PICK_LOOKS: readonly { value: DeskPickLook; label: string }[] = [
  { value: 'box', label: 'Checkbox' },
  { value: 'box-outline', label: 'Checkbox, outlined tick' },
  { value: 'circle', label: 'Circle, solid tick when picked' },
  { value: 'circle-outline', label: 'Circle, outlined tick when picked' },
  { value: 'tick', label: 'Tick, faint until picked' },
  { value: 'tick-only', label: 'Tick, blank until picked' },
];

/** The pick cell's classes: the column's own look, else the project's (`configureDesk({ pickLook })`), else the box. */
export function pickClasses(column: DeskColumn): string[] {
  const look = column.pickLook ?? deskHost().pickLook?.() ?? 'box';
  return look === 'box' ? ['is-pick'] : ['is-pick', 'is-pick-icon', `is-pick-look-${look}`];
}

/** The grid's pick column; two are a mistake in the page's columns. */
export function pickColumnOf(columns: readonly DeskColumn[]): DeskColumn | null {
  const picks = columns.filter((column) => column.pick === true);
  if (picks.length > 1) throw new Error(`a grid has one pick column, these are ${picks.length}: ${picks.map((c) => c.id).join(', ')}`);
  return picks[0] ?? null;
}

/**
 * Space picks from any cell unless the page says (`pickOnSpace`): on when picking is all the grid does (a list or report
 * grid, or an entry grid whose other columns are all read-only), off where Space may be typed into a cell.
 */
export function spacePicks(mode: DeskGridMode, columns: readonly DeskColumn[], pick: DeskColumn | null, asked?: boolean | null): boolean {
  if (!pick) return false;
  if (asked !== undefined && asked !== null) return asked;
  return mode !== 'entry' || columns.every((column) => column === pick || column.readonly === true);
}

/** The row's id for `v-model:picked`: rows picked by model need an `id` (without the model, picks live on the row). */
export function rowIdOf(row: DeskGridRow): DeskRowId {
  const id = row.id;
  if (typeof id === 'string' || typeof id === 'number') return id;
  throw new Error('v-model:picked needs an id on every row (row.id); without ids, keep the pick on the row field');
}

/** Why a row may not be picked now (null: it may): the page's `pickable`, then the `pickMax` cap. */
export function pickRefusal(
  row: DeskGridRow,
  options: { pickable?: (row: DeskGridRow) => true | string; pickMax?: number; pickedCount: number },
): string | null {
  const own = options.pickable?.(row);
  if (typeof own === 'string') return own;
  if (options.pickMax !== undefined && options.pickedCount >= options.pickMax) return `Only ${options.pickMax} can be picked`;
  return null;
}

/** The picked ids after setting these rows to `value` (order kept, no repeats). */
export function nextPicked(picked: readonly DeskRowId[], ids: readonly DeskRowId[], value: boolean): DeskRowId[] {
  if (!value) {
    const drop = new Set(ids);
    return picked.filter((id) => !drop.has(id));
  }
  const have = new Set(picked);
  return [...picked, ...ids.filter((id) => !have.has(id))];
}

/** The header of the pick column: its label and how many are picked ("Pick · 3"). */
export function pickHeader(label: string, count: number): string {
  return count > 0 ? `${label} · ${count}` : label;
}
