import { parseDateFilter } from '../filter/dateFilter';
import { parseNumberFilter } from '../filter/numberFilter';
import { headerFilterKind, type HeaderFilterKind } from './headerFilter';
import type { DeskColumn } from './types';

/**
 * What a column's filter box may do, asked by everything that offers one: the filter row, typing on a cell, the header
 * menu, the filter key and the layouts. A box the list would ignore is never offered.
 */

/** The column takes a filter. A pick column and a value the row derives (`fields: []`) take none unless they say so. */
export function columnFilterEnabled(column: DeskColumn | null | undefined): boolean {
  if (!column) return false;
  if (column.filterable !== undefined) return column.filterable;
  return !column.pick && column.fields?.length !== 0;
}

/** Which filter syntax the column's box takes: its stored type when that differs from how the cell shows it. */
export function columnFilterKind(column: DeskColumn): HeaderFilterKind {
  return headerFilterKind(column.filterAs ?? column.type);
}

/** Why this text cannot filter the column (words in a number column, a half-typed range), or null when it can. */
export function columnFilterProblem(column: DeskColumn, text: string): string | null {
  if (!text.trim() || column.filterChoices || column.filterCheck === null) return null;
  if (column.filterCheck) return column.filterCheck(text);
  const kind = columnFilterKind(column);
  if (kind === 'number' && parseNumberFilter(text) === 'wait') return 'Enter a number, such as 500, > 500 or 100..500';
  if (kind === 'date' && parseDateFilter(text) === 'wait') return 'Enter a date, such as today, this month or > 15 oct';
  return null;
}

/** The column the filter key goes to: the one at `at`, else the nearest that filters, the right side first. */
export function nearestFilterColumn<C extends DeskColumn>(columns: readonly C[], at: number): C | null {
  for (let step = 0; step < columns.length; step += 1) {
    for (const column of [columns[at + step], columns[at - step]]) {
      if (columnFilterEnabled(column)) return column ?? null;
    }
  }
  return null;
}
