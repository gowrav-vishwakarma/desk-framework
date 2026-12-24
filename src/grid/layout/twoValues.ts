import type { DeskStyleRule } from './types';
import { ruleSource } from './ruleExpr';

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

const STYLE_KEYS = ['look', 'tone', 'icon', 'hideText', 'bold'] as const;

function sameSide(rule: DeskStyleRule, side: Omit<DeskStyleRule, 'when'>): boolean {
  return STYLE_KEYS.every((key) => (rule[key] ?? undefined) === (side[key] ?? undefined));
}

/**
 * The look and positive values of rules `twoValueRules` wrote, so the designer opens with them
 * again; null when the field's rules are anything else (edited by hand, a third rule).
 */
export function twoValuesOf(rules: readonly DeskStyleRule[] | undefined): { look: DeskTwoValueLook; positives: string[] } | null {
  if (rules?.length !== 2) return null;
  const [first, second] = rules as [DeskStyleRule, DeskStyleRule];
  if (ruleSource(second).trim() !== 'this is not empty') return null;
  const list = /^this in \((.*)\)$/s.exec(ruleSource(first).trim());
  if (!list) return null;
  const positives = [...list[1]!.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((match) => match[1]!.replace(/\\(.)/g, '$1'));
  if (!positives.length) return null;
  const look = DESK_TWO_VALUE_LOOKS.find((choice) => sameSide(first, SIDES[choice.value][0]) && sameSide(second, SIDES[choice.value][1]))?.value;
  return look ? { look, positives } : null;
}
