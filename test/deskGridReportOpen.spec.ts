import { describe, expect, it } from 'vitest';
import { resolveGridKey, type GridKeyInput, type GridKeyState } from '../src/grid/keyboard';

const enter = (extra: Partial<GridKeyInput> = {}): GridKeyInput => ({ key: 'Enter', ctrl: false, meta: false, shift: false, alt: false, ...extra });
const report: GridKeyState = { mode: 'report', rowCount: 5, colCount: 4, cursor: { row: 2, col: 1 }, editing: false, pageSize: 12 };

describe('a report whose rows open (openOnEnter)', () => {
  it('Enter opens the row, as in a list; without the option Enter moves on as before', () => {
    expect(resolveGridKey(enter(), { ...report, openOnEnter: true })).toEqual({ type: 'openRecord' });
    expect(resolveGridKey(enter(), report).type).not.toBe('openRecord');
  });

  it('Shift+Enter still steps back, and an entry grid never opens on Enter', () => {
    expect(resolveGridKey(enter({ shift: true }), { ...report, openOnEnter: true }).type).not.toBe('openRecord');
    expect(resolveGridKey(enter(), { ...report, mode: 'entry', openOnEnter: true }).type).not.toBe('openRecord');
  });
});
