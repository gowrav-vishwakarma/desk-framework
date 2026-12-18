import {
  isDeskDialogTarget,
  type DeskBackDialog,
  type DeskColumn,
  type DeskCursor,
  type DeskDialogWhen,
  type DeskEnterTarget,
  type DeskGridMode,
  type DeskGridRow,
  type DeskNextFocus,
} from './types';

export interface GridKeyInput {
  key: string;
  ctrl: boolean;
  meta: boolean;
  shift: boolean;
  alt: boolean;
}

export interface GridKeyState {
  mode: DeskGridMode;
  rowCount: number;
  colCount: number;
  cursor: DeskCursor;
  editing: boolean;
  pageSize: number;
  /** The column that must be filled before Enter may start another row is empty. */
  blankOnNewRow?: boolean;
  /** `enter`: Tab does what Enter does. `field`: Tab leaves the grid for the next form field. */
  tabFlow?: DeskTabFlow;
  /** The current cell is a dropdown, so the first Enter opens it instead of moving on. */
  dropdown?: boolean;
  /** List mode only: page navigation. Set when the page owns the rows. */
  pagination?: GridPagination;
  /** Entry mode: `start` makes row 0 the entry row. A finished row pushes a new blank one in at the top. */
  newRowAt?: DeskNewRowAt;
  /** The cursor is on the gate column (the one `blankOnNewRow` looks at). */
  onGate?: boolean;
  /** Enter on the last cell leaves the grid instead of adding a row. */
  blockNewRow?: boolean;
  /** The gate column is a number and its value is empty or zero. */
  numberGateEmpty?: boolean;
  /** The grid has a pick column (`pick.ts`): on it now, and whether Space picks from any cell. */
  pick?: { onColumn: boolean; anywhere: boolean };
  /** A search is being typed into the cursor column (its draft holds text): Space is part of it, never a pick. */
  typingFilter?: boolean;
}

export type DeskNewRowAt = 'end' | 'start';

/** 1-based pages, matching the `page` / `pageCount` props on the grid. */
export interface GridPagination {
  page: number;
  pageCount: number;
  loading: boolean;
}

export type DeskTabFlow = 'enter' | 'field';

export type GridKeyAction =
  | { type: 'move'; row: number; col: number; extend: boolean }
  | { type: 'startEdit'; seed?: string }
  | { type: 'commitMove'; row: number; col: number; addRow: boolean }
  | { type: 'cancelEdit' }
  | { type: 'insertRow' }
  | { type: 'deleteRow' }
  | { type: 'copy' }
  | { type: 'paste' }
  | { type: 'fillDown' }
  | { type: 'openRecord' }
  | { type: 'editRecord' }
  | { type: 'exitGrid'; via?: 'tab'; back?: boolean }
  | { type: 'filterKey'; seed?: string; backspace?: boolean; clear?: boolean }
  | { type: 'paginate'; page: number; row: number | 'last'; col: number }
  | { type: 'pick'; value: boolean | 'toggle' }
  | { type: 'pickRows'; value: boolean }
  | { type: 'pickMove'; row: number; col: number }
  | { type: 'none' };

/** The pick keys (`pick.ts`), when the grid has a pick column and no cell is being typed into. */
function resolvePickKey(input: GridKeyInput, state: GridKeyState): GridKeyAction | null {
  const pick = state.pick;
  if (!pick || state.editing || input.alt) return null;
  if (mod(input)) return input.key.toLowerCase() === 'a' ? { type: 'pickRows', value: !input.shift } : null;
  if (input.shift && (input.key === 'ArrowDown' || input.key === 'ArrowUp')) {
    const row = clamp(state.cursor.row + (input.key === 'ArrowDown' ? 1 : -1), Math.max(0, state.rowCount - 1));
    return { type: 'pickMove', row, col: state.cursor.col };
  }
  // Space picks only before a search is typed: "hari bhai" keeps its space (owner 2026-12-15).
  if (input.key === ' ' && state.typingFilter) return null;
  if (input.key === ' ' && (pick.onColumn || pick.anywhere)) return { type: 'pick', value: 'toggle' };
  if (!pick.onColumn) return null;
  const key = input.key.toLowerCase();
  if (key === 'y') return { type: 'pick', value: true };
  if (key === 'n') return { type: 'pick', value: false };
  return null;
}

function mod(input: GridKeyInput): boolean {
  return input.ctrl || input.meta;
}

/** Ctrl+<key> alone (Cmd on a Mac): copy and paste are Ctrl+C and Ctrl+V only, so Ctrl+Shift+C and Ctrl+Alt+C stay free. */
function plainMod(input: GridKeyInput): boolean {
  return mod(input) && !input.shift && !input.alt;
}

function clamp(value: number, max: number): number {
  if (max < 0) return 0;
  return Math.max(0, Math.min(max, value));
}

function move(
  state: GridKeyState,
  row: number,
  col: number,
  extend: boolean,
): GridKeyAction {
  return {
    type: 'move',
    row: clamp(row, Math.max(0, state.rowCount - 1)),
    col: clamp(col, Math.max(0, state.colCount - 1)),
    extend,
  };
}

/** Next cell to the right, wrapping onto the next row. */
export function cellToTheRight(state: GridKeyState): { row: number; col: number; addRow: boolean } {
  const { cursor, colCount, rowCount, mode } = state;
  if (cursor.col < colCount - 1) {
    return { row: cursor.row, col: cursor.col + 1, addRow: false };
  }
  if (mode === 'entry' && state.newRowAt === 'start') {
    // Row 0 is the entry row: finishing it adds a fresh row above. Elsewhere Enter just roams.
    if (cursor.row === 0) return { row: 0, col: 0, addRow: true };
    return { row: cursor.row + 1 < rowCount ? cursor.row + 1 : 0, col: 0, addRow: false };
  }
  const nextRow = cursor.row + 1;
  if (nextRow < rowCount) {
    return { row: nextRow, col: 0, addRow: false };
  }
  if (mode === 'entry') {
    return { row: rowCount, col: 0, addRow: true };
  }
  return { row: cursor.row, col: cursor.col, addRow: false };
}

/** Previous cell, wrapping onto the end of the previous row. The first cell stays put. */
export function cellToTheLeft(state: GridKeyState): { row: number; col: number } {
  const { cursor, colCount } = state;
  if (cursor.col > 0) return { row: cursor.row, col: cursor.col - 1 };
  if (cursor.row > 0) return { row: cursor.row - 1, col: Math.max(0, colCount - 1) };
  return { row: cursor.row, col: cursor.col };
}

/** Shift+Enter and Shift+Tab. The first cell leaves the grid backward. */
function stepBack(state: GridKeyState): GridKeyAction {
  const { cursor } = state;
  if (cursor.row === 0 && cursor.col === 0) return { type: 'exitGrid', back: true };
  const prev = cellToTheLeft(state);
  if (state.editing) return { type: 'commitMove', row: prev.row, col: prev.col, addRow: false };
  return move(state, prev.row, prev.col, false);
}

function isPrintable(input: GridKeyInput): boolean {
  return input.key.length === 1 && !mod(input) && !input.alt;
}

/**
 * List-mode page keys. Arrow at the first/last row flips the page; PageUp/PageDown
 * flip the page. No wrap: keys that run off the first/last page fall through
 * (`null`) so the caller keeps its usual clamped move. `loading` blocks page
 * flips so key auto-repeat cannot queue requests.
 */
function listPageKey(input: GridKeyInput, state: GridKeyState): GridKeyAction | null {
  const pagination = state.pagination;
  if (!pagination) return null;
  const pageKeys = ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp'];
  if (!pageKeys.includes(input.key)) return null;
  if (mod(input) || input.shift || input.alt) return null;
  const { cursor, rowCount } = state;
  const { page, pageCount } = pagination;
  const lastRow = rowCount - 1;

  if (input.key === 'ArrowDown') {
    if (rowCount < 1 || cursor.row < lastRow) return null;
    if (page >= pageCount) return null;
    if (pagination.loading) return { type: 'none' };
    return { type: 'paginate', page: page + 1, row: 0, col: cursor.col };
  }
  if (input.key === 'ArrowUp') {
    if (rowCount < 1 || cursor.row > 0) return null;
    if (page <= 1) return null;
    if (pagination.loading) return { type: 'none' };
    return { type: 'paginate', page: page - 1, row: 'last', col: cursor.col };
  }
  if (input.key === 'PageDown') {
    if (page >= pageCount) return move(state, lastRow, cursor.col, false);
    if (pagination.loading) return { type: 'none' };
    return { type: 'paginate', page: page + 1, row: cursor.row, col: cursor.col };
  }
  // PageUp
  if (page <= 1) return move(state, 0, cursor.col, false);
  if (pagination.loading) return { type: 'none' };
  return { type: 'paginate', page: page - 1, row: cursor.row, col: cursor.col };
}

/**
 * FoxPro / Marg style key map. Enter moves right. List mode Enter opens the row.
 */
export function resolveGridKey(input: GridKeyInput, state: GridKeyState): GridKeyAction {
  const { cursor } = state;
  if (state.colCount === 0) return { type: 'none' };

  if (input.key === 'Escape') {
    if (state.editing) return { type: 'cancelEdit' };
    if (state.mode === 'list') return { type: 'filterKey', clear: true };
    return { type: 'none' };
  }
  const picking = resolvePickKey(input, state);
  if (picking) return picking;
  if (input.key === 'F2' && !state.editing) {
    if (state.mode === 'list') return { type: 'none' };
    return { type: 'startEdit' };
  }
  if (plainMod(input) && input.key.toLowerCase() === 'c') return { type: 'copy' };
  if (plainMod(input) && input.key.toLowerCase() === 'v') {
    if (state.mode === 'list') return { type: 'none' };
    return { type: 'paste' };
  }
  if (mod(input) && input.key.toLowerCase() === 'd' && state.mode === 'entry') {
    return { type: 'fillDown' };
  }
  if ((input.key === 'Insert' || (mod(input) && input.key === 'Insert')) && state.mode === 'entry') {
    return { type: 'insertRow' };
  }
  if (
    state.mode === 'entry' &&
    !state.editing &&
    ((mod(input) && input.key === 'Delete') || input.key === 'Delete')
  ) {
    return { type: 'deleteRow' };
  }

  if (input.key === 'Tab') {
    if (state.tabFlow === 'field') return { type: 'exitGrid', via: 'tab', back: input.shift };
    if (input.shift) return stepBack(state);
    if (state.mode !== 'entry') {
      const next = cellToTheRight(state);
      return move(state, next.row, next.col, false);
    }
    return resolveGridKey({ ...input, key: 'Enter' }, state);
  }

  if (input.key === 'Enter' && input.shift) {
    if (mod(input) || input.alt) return { type: 'none' };
    if (state.mode === 'list') {
      if (cursor.row === 0) return { type: 'exitGrid', back: true };
      if (state.editing) return { type: 'commitMove', row: cursor.row - 1, col: cursor.col, addRow: false };
      return move(state, cursor.row - 1, cursor.col, false);
    }
    return stepBack(state);
  }

  if (input.key === 'Enter') {
    // Ctrl+Enter is the section jump. Alt+Enter (and the other presets' Edit keys) belong to the page.
    if (state.mode === 'list' && (mod(input) || input.alt)) return { type: 'none' };
    if (state.mode === 'list' && !state.editing && !input.shift) {
      return { type: 'openRecord' };
    }
    if (!state.editing && !input.shift && state.dropdown && state.mode === 'entry') {
      return { type: 'startEdit' };
    }
    // An empty gate cell ends data entry: go to the next field, not the next cell of a blank row.
    if (state.mode === 'entry' && !state.editing && state.onGate && state.blankOnNewRow) {
      return { type: 'exitGrid' };
    }
    const next = cellToTheRight(state);
    if (next.addRow && (state.blockNewRow || state.numberGateEmpty)) return { type: 'exitGrid' };
    const leavingRow = next.addRow || next.row !== cursor.row;
    if (leavingRow && state.blankOnNewRow) return { type: 'exitGrid' };
    if (state.editing) {
      return { type: 'commitMove', row: next.row, col: next.col, addRow: next.addRow };
    }
    if (next.addRow) {
      return { type: 'commitMove', row: next.row, col: next.col, addRow: true };
    }
    return move(state, next.row, next.col, false);
  }

  if (state.editing && (input.key === 'ArrowUp' || input.key === 'ArrowDown' || input.key === 'ArrowLeft' || input.key === 'ArrowRight')) {
    const delta = arrowDelta(input.key);
    return {
      type: 'commitMove',
      row: clamp(cursor.row + delta.row, Math.max(0, state.rowCount - 1)),
      col: clamp(cursor.col + delta.col, Math.max(0, state.colCount - 1)),
      addRow: false,
    };
  }

  if (!state.editing && input.key === 'Backspace' && state.mode === 'list') {
    return { type: 'filterKey', backspace: true };
  }

  if (!state.editing && isPrintable(input) && state.mode === 'list') {
    return { type: 'filterKey', seed: input.key };
  }

  if (!state.editing && isPrintable(input) && state.mode !== 'report') {
    return { type: 'startEdit', seed: input.key };
  }

  if (input.key === 'Home') {
    if (mod(input)) return move(state, 0, 0, input.shift);
    return move(state, cursor.row, 0, input.shift);
  }
  if (input.key === 'End') {
    if (mod(input)) return move(state, state.rowCount - 1, state.colCount - 1, input.shift);
    return move(state, cursor.row, state.colCount - 1, input.shift);
  }
  if (
    state.mode === 'list'
    && state.pagination
    && !state.editing
    && (input.key === 'PageDown' || input.key === 'PageUp')
  ) {
    const pageAction = listPageKey(input, state);
    if (pageAction) return pageAction;
  }
  // Alt+PageUp / PageDown belong to the desk (next / previous window), not to the grid.
  if (input.alt && (input.key === 'PageDown' || input.key === 'PageUp')) return { type: 'none' };
  if (input.key === 'PageDown') {
    return move(state, cursor.row + state.pageSize, cursor.col, input.shift);
  }
  if (input.key === 'PageUp') {
    return move(state, cursor.row - state.pageSize, cursor.col, input.shift);
  }

  if (
    state.mode === 'list'
    && state.pagination
    && !state.editing
    && (input.key === 'ArrowDown' || input.key === 'ArrowUp')
  ) {
    const pageAction = listPageKey(input, state);
    if (pageAction) return pageAction;
  }

  const delta = arrowDelta(input.key);
  if (delta.row !== 0 || delta.col !== 0) {
    return move(state, cursor.row + delta.row, cursor.col + delta.col, input.shift);
  }
  return { type: 'none' };
}

/** Where Enter goes after the page hook and the column's `enter` are applied. */
export type CellEnterResult =
  | { type: 'dialog'; dialog: string; returnTo?: string }
  | { type: 'cell'; columnId: string; rowDelta?: number }
  | { type: 'next' };

/**
 * Page hook first, then the column.
 * A dialog opens when `when` says so. The open-dialog shortcut forces it open.
 */
export function resolveCellEnter(
  ctx: { row: DeskGridRow; rowIndex: number; changed: boolean; force: boolean },
  column: DeskColumn,
  nextFocus?: DeskNextFocus,
): CellEnterResult {
  const fromPage = nextFocus?.({ ...ctx, column });
  const target: DeskEnterTarget | null | undefined = fromPage === undefined ? column.enter : fromPage;
  if (!target) return { type: 'next' };
  if (target.type === 'cell') {
    return target.rowDelta === undefined
      ? { type: 'cell', columnId: target.columnId }
      : { type: 'cell', columnId: target.columnId, rowDelta: target.rowDelta };
  }
  if (!isDeskDialogTarget(target)) return { type: 'next' };
  if (!ctx.force && !dialogWanted(target.when, ctx)) return { type: 'next' };
  return target.returnTo === undefined
    ? { type: 'dialog', dialog: target.dialog }
    : { type: 'dialog', dialog: target.dialog, returnTo: target.returnTo };
}

/** Where a dialog cell goes when Shift+Enter lands on it. The page's Enter hook is not asked. */
export type BackLanding = { type: 'none' } | { type: 'dialog'; dialog: string };

/**
 * `select` does nothing. `when` asks the column's own `when` with `changed: false`.
 * The column's `back` wins over the grid. A dialog opened this way returns to this cell.
 */
export function resolveBackLanding(
  column: DeskColumn,
  row: DeskGridRow,
  rowIndex: number,
  gridBack: DeskBackDialog = 'select',
): BackLanding {
  const target = column.enter;
  if (!target || !isDeskDialogTarget(target)) return { type: 'none' };
  if ((target.back ?? gridBack) !== 'when') return { type: 'none' };
  if (!dialogWanted(target.when, { row, rowIndex, changed: false })) return { type: 'none' };
  return { type: 'dialog', dialog: target.dialog };
}

/** `always` opens. `change` opens after an edit. `never` waits for the open-dialog shortcut. A function opens when it returns true. */
function dialogWanted(
  when: DeskDialogWhen | undefined,
  ctx: { row: DeskGridRow; rowIndex: number; changed: boolean },
): boolean {
  if (when === 'never') return false;
  if (when === undefined || when === 'always') return true;
  if (when === 'change') return ctx.changed;
  return when(ctx);
}

function arrowDelta(key: string): { row: number; col: number } {
  if (key === 'ArrowUp') return { row: -1, col: 0 };
  if (key === 'ArrowDown') return { row: 1, col: 0 };
  if (key === 'ArrowLeft') return { row: 0, col: -1 };
  if (key === 'ArrowRight') return { row: 0, col: 1 };
  return { row: 0, col: 0 };
}
