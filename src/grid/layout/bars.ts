/**
 * The `bar` look: a number drawn with a thin bar, as long as its share of the largest value of
 * that field on the page. The page's largest values are read once per loaded page.
 */
import type { DeskCellPart, DeskGridLayout } from './types';

function numberOf(raw: unknown): number {
  if (typeof raw === 'number') return raw;
  if (typeof raw === 'string' && raw.trim() !== '') return Number(raw.replace(/,/g, ''));
  return Number.NaN;
}

function barKey(part: DeskCellPart): string | null {
  if (typeof part !== 'object' || !('field' in part)) return null;
  if (part.style?.look === 'bar' || (part.rules ?? []).some((rule) => rule.look === 'bar')) return part.field;
  return null;
}

/** Fields the layout draws as bars, by its own look or a rule's. */
export function barFieldKeys(layout: DeskGridLayout | null | undefined): string[] {
  if (!layout) return [];
  const keys = new Set<string>();
  for (const column of layout.columns) for (const line of column.lines) for (const part of line) {
    const key = barKey(part);
    if (key) keys.add(key);
  }
  return [...keys];
}

/** The largest size (ignoring sign) of each bar field on these rows. A field with no number stays out. */
export function barScaleOf(
  keys: readonly string[],
  rows: readonly Record<string, unknown>[],
  read: (row: Record<string, unknown>, key: string) => unknown,
): ReadonlyMap<string, number> {
  const scale = new Map<string, number>();
  for (const key of keys) {
    let max = 0;
    for (const row of rows) {
      const value = Math.abs(numberOf(read(row, key)));
      if (Number.isFinite(value) && value > max) max = value;
    }
    if (max > 0) scale.set(key, max);
  }
  return scale;
}

/** The value's share of the largest, -1 to 1 (negative values keep their sign). Undefined when there is nothing to scale. */
export function barFraction(raw: unknown, max: number | undefined): number | undefined {
  if (!max) return undefined;
  const value = numberOf(raw);
  if (!Number.isFinite(value)) return undefined;
  return Math.max(-1, Math.min(1, Math.round((value / max) * 1000) / 1000));
}

/** Two scales with the same fields and values, so a reload with the same figures draws nothing again. */
export function sameBarScale(a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>): boolean {
  if (a.size !== b.size) return false;
  for (const [key, value] of a) if (b.get(key) !== value) return false;
  return true;
}
