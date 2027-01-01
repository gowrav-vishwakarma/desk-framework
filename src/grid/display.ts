import type { DeskColumn, DeskGridRow, DeskLookupConfig, DeskSelectOption, DeskSummary } from './types';
import { currencyLines, formatDeskNumber, placesFor, roundDeskDecimal } from '../currency/money';
import { formatDeskDate, formatDeskMonth, monthDay, parseDeskDate, parseDeskMonth, parseMonthAsDay, splitIso, type DeskMonthDay } from '../date/deskDate';
import { dateParseOptions, datePrefs, ensureDatePrefs } from '../date/datePrefs';
import { blocksText } from './layout/compile';

function formatRawValue(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'boolean') return raw ? 'Yes' : 'No';
  if (typeof raw === 'number') return Number.isFinite(raw) ? String(raw) : '';
  if (typeof raw === 'string') return raw;
  if (typeof raw === 'object' && 'name' in raw) {
    const name = (raw as { name?: unknown }).name;
    return typeof name === 'string' ? name : '';
  }
  return '';
}

export function cellText(column: DeskColumn, row: DeskGridRow): string {
  if (column.blocks) return blocksText(column.blocks(row));
  const raw = column.relation
    ? (row[column.relation.as] as Record<string, unknown> | undefined)?.[column.relation.field]
    : row[column.id];
  if (column.emptyText !== undefined && (raw === null || raw === undefined || raw === '')) return column.emptyText;
  if (column.format) return column.format(raw, row);
  const money = currencyLines(column, row);
  if (money) return money.primary;
  if (column.decimals !== undefined) return formatDeskNumber(raw, column.decimals);
  if ((column.type === 'month' || column.editor === 'month') && typeof raw === 'string') return formatDeskMonth(raw);
  if ((column.type === 'date' || column.editor === 'date') && typeof raw === 'string') {
    ensureDatePrefs();
    return formatDeskDate(raw, datePrefs.value.show);
  }
  return formatRawValue(raw);
}

/**
 * A totals or foot line's value under a column, shown as a body cell of that column shows it: the column's own format,
 * a layout column's blocks (its catalog field's places, money or named formatter), its money or quantity places, its
 * date format. A report's server totals came out raw (`42500.000000000000`) because a layout column has no `format`, only
 * blocks. Blocks that show nothing on the line (they read other fields) leave the raw value.
 */
export function footText(column: DeskColumn, line: DeskGridRow): string {
  const value = line[column.id];
  if (value === undefined || value === null || value === '') return '';
  if (column.format) return column.format(value, line);
  if (column.blocks) return blocksText(column.blocks(line)) || formatRawValue(value);
  if (column.relation) return formatRawValue(value);
  return cellText(column, line);
}

/** Value an editor should open with. A formatted face, such as an applied rate, stays on screen only. */
export function editorText(column: DeskColumn, row: DeskGridRow): string {
  if (!column.editor) return cellText(column, row);
  const raw = row[column.id];
  if ((column.editor === 'date' || column.type === 'date') && typeof raw === 'string') return raw;
  if ((column.editor === 'month' || column.type === 'month') && typeof raw === 'string') return formatDeskMonth(raw);
  if (typeof raw === 'number') return Number.isFinite(raw) ? String(raw) : '';
  if (typeof raw === 'string') return raw;
  // A lookup whose stored face is empty still opens on the formatted value (batch on `batch`).
  if (column.editor === 'lookup' && column.format) return column.format(raw, row);
  if (raw === null || raw === undefined) return '';
  return cellText(column, row);
}

/** The list for the row being edited. A function lookup is how a column searches per line. */
export function resolveColumnLookup(column: DeskColumn, row: DeskGridRow | undefined): DeskLookupConfig | undefined {
  const lookup = column.lookup;
  if (!lookup) return undefined;
  if (typeof lookup === 'function') return row ? lookup(row) : undefined;
  return lookup;
}

const BLANK_OPTION: DeskSelectOption = { label: '---', value: '' };

/** "---" stores null. `next` moves on. `exit` leaves the grid. */
export function afterBlankMove(column: DeskColumn, row: DeskGridRow): 'next' | 'exit' {
  const choice = column.afterBlank;
  if (typeof choice === 'function') return choice(row);
  return choice === 'exit' ? 'exit' : 'next';
}

export function columnOptions(column: DeskColumn, row: DeskGridRow | undefined): DeskSelectOption[] {
  const options = !column.options ? [] : typeof column.options === 'function' ? (row ? column.options(row) : []) : column.options;
  if (!column.blank || (column.editor ?? column.type) === 'check') return options;
  if (options.some((option) => option.value === '')) return options;
  return [BLANK_OPTION, ...options];
}

/** Label shown in a resting dropdown cell. The stored value stays what the editor commits. */
export function optionLabel(column: DeskColumn, row: DeskGridRow): string {
  // Lookup / format / layout cells keep their value off `column.id` (rack, bin, nested names).
  if (column.blocks || column.format || column.lookup) return cellText(column, row);
  const raw = row[column.id];
  const text = raw === null || raw === undefined ? '' : cellText(column, row);
  const option = columnOptions(column, row).find((item) => item.value === text);
  if (option) return option.label;
  return text;
}

/**
 * Enter on a resting lookup, select, or check.
 * The column decides first. A lookup config is the fallback. A select or check opens unless told not to.
 */
export function cellOpensOnEnter(column: DeskColumn, row: DeskGridRow): boolean {
  if (isReadonly(column, row)) return false;
  const kind = column.editor || column.type;
  const isLookup = kind === 'lookup' || Boolean(column.lookup);
  if (kind !== 'check' && kind !== 'select' && !isLookup) return false;
  if (kind === 'select' && columnOptions(column, row).length <= 1) return false;
  const choice = column.opensOnEnter;
  if (typeof choice === 'function') return choice(row);
  if (typeof choice === 'boolean') return choice;
  if (isLookup) return resolveColumnLookup(column, row)?.opensOnEnter === true;
  return true;
}

export function isReadonly(column: DeskColumn, row: DeskGridRow): boolean {
  if (typeof column.readonly === 'function') return column.readonly(row);
  return column.readonly === true;
}

export function summaryValue(kind: DeskSummary, values: number[]): number {
  if (values.length === 0) return 0;
  if (kind === 'count') return values.length;
  if (kind === 'min') return Math.min(...values);
  if (kind === 'max') return Math.max(...values);
  const total = values.reduce((sum, value) => sum + value, 0);
  if (kind === 'avg') return total / values.length;
  return total;
}

export function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Number(value))) {
    return Number(value);
  }
  return null;
}

/**
 * What was typed, as its editor keeps it. `day`: the day a typed month stands for (a column's or setting's `monthDay`);
 * `stored`: what the cell held, kept when a month cell is left on the same month.
 */
export function parseEditorValue(kind: string | undefined, text: string, day?: DeskMonthDay, stored?: unknown): unknown {
  if (kind === 'number' || kind === 'currency') {
    if (text.trim() === '') return null;
    const value = Number(text);
    return Number.isFinite(value) ? value : text;
  }
  if (kind === 'check') return text === 'Yes' || text === 'Y' || text === '1' || text.toLowerCase() === 'true';
  if (kind === 'month') {
    const trimmed = text.trim();
    if (trimmed === '') return null;
    const month = parseDeskMonth(trimmed);
    if (month === null || !day) return month ?? trimmed;
    return typeof stored === 'string' && parseDeskMonth(stored) === month ? stored : monthDay(month, day);
  }
  if (kind === 'date') {
    const trimmed = text.trim();
    if (trimmed === '') return null;
    return (day && parseMonthAsDay(trimmed, day)) || (parseDeskDate(trimmed, dateParseOptions()) ?? trimmed);
  }
  return text;
}

/** Text left in a date or month cell that is no date: the cell keeps what it had. */
export function isUnreadDate(kind: string | undefined, value: unknown): boolean {
  if (value === null) return false;
  if (kind === 'date') return splitIso(String(value)) === null;
  return kind === 'month' && parseDeskMonth(String(value)) === null;
}

export { currencyCaption } from '../currency/money';

/**
 * What a typed value is kept as in its column: a number column with `decimals` keeps it at its places (the company's
 * quantity / rate places), so the screen never holds digits that will not be saved (Ankpal decision 16: 1.23456 typed
 * with 3 places is 1.235). Anything else as it is.
 */
/**
 * The text a column's `commit` receives for a written value: the typed text, a number (a number editor's value, already at
 * the column's places) as its digits, '' for a blank cell or a picked record (the record comes as `commit`'s third argument).
 */
export function commitText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

export function typedCellValue(column: Pick<DeskColumn, 'decimals'>, value: unknown): unknown {
  if (column.decimals === undefined || typeof value !== 'number' || !Number.isFinite(value)) return value;
  return roundDeskDecimal(value, placesFor(column.decimals));
}
