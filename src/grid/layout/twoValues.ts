import type { DeskStyleRule } from './types';

/** Ready looks for a field that holds one of two kinds of value (Yes / No, true / false, active / any other). */
export type DeskTwoValueLook = 'text' | 'ticks' | 'tick-only' | 'cross-only' | 'dots' | 'chips' | 'boxes';

export const DESK_TWO_VALUE_LOOKS: readonly { value: DeskTwoValueLook; label: string }[] = [
  { value: 'text', label: 'Green text, other quiet' },
  { value: 'ticks', label: '✓ green, ✗ red (icons only)' },
  { value: 'tick-only', label: '✓ green, other blank' },
  { value: 'cross-only', label: '✗ red, other blank' },
  { value: 'dots', label: '● green / red dot with the text' },
  { value: 'chips', label: 'Green / red chips' },
  { value: 'boxes', label: 'Green / red boxes' },
];

const SIDES: Readonly<Record<DeskTwoValueLook, readonly [Omit<DeskStyleRule, 'when'>, Omit<DeskStyleRule, 'when'>]>> = {
  text: [{ tone: 'success' }, { tone: 'muted' }],
  ticks: [{ tone: 'success', icon: 'check', hideText: true }, { tone: 'danger', icon: 'cross', hideText: true }],
  'tick-only': [{ tone: 'success', icon: 'check', hideText: true }, { hideText: true }],
  'cross-only': [{ hideText: true }, { tone: 'danger', icon: 'cross', hideText: true }],
  dots: [{ tone: 'success', icon: 'dot' }, { tone: 'danger', icon: 'dot' }],
  chips: [{ look: 'chip', tone: 'success' }, { look: 'chip', tone: 'danger' }],
  boxes: [{ look: 'box', tone: 'success' }, { look: 'box', tone: 'danger' }],
};

/** The values typed as one list (`Yes, Y, true`): trimmed, blanks and repeats dropped. */
export function twoValueList(text: string): string[] {
  return [...new Set(text.split(',').map((item) => item.trim()).filter(Boolean))].slice(0, 10);
}

function quoted(value: string): string {
  return `"${value.slice(0, 80).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/**
 * Two ordinary rules for the look: the positive values first, then any other non-empty value. A
 * blank stays blank. The designer writes them in place of the field's rules; they stay editable.
 */
export function twoValueRules(look: DeskTwoValueLook, positives: readonly string[]): DeskStyleRule[] {
  if (!positives.length) return [];
  const [yes, no] = SIDES[look];
  return [
    { when: `this in (${positives.map(quoted).join(', ')})`, ...yes },
    { when: 'this is not empty', ...no },
  ];
}
