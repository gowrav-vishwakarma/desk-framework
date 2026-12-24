import { evalRule, parseRule, type RuleAst, type RuleScalar } from './ruleExpr';
import { DESK_ROW_RULES_MAX, type DeskRowRule, type DeskRowTint } from './types';

const TINTS = new Set<DeskRowTint>(['light-grey', 'grey', 'red', 'amber', 'green', 'blue']);
const HEX = /^#[0-9a-f]{6}$/i;
const WHEN_MAX = 240;

/** Rules that parse against `allowed` and change something, at most `DESK_ROW_RULES_MAX`. */
export function cleanRowRules(rules: unknown, allowed: readonly string[]): DeskRowRule[] {
  if (!Array.isArray(rules)) return [];
  const out: DeskRowRule[] = [];
  for (const rule of rules as Partial<DeskRowRule>[]) {
    if (out.length >= DESK_ROW_RULES_MAX) break;
    const when = typeof rule?.when === 'string' ? rule.when.trim().slice(0, WHEN_MAX) : '';
    if (!when || !parseRule(when, allowed).ok) continue;
    const next: DeskRowRule = { when };
    if (rule.tint && TINTS.has(rule.tint)) next.tint = rule.tint;
    else if (typeof rule.color === 'string' && HEX.test(rule.color)) next.color = rule.color.toLowerCase();
    if (rule.muted === true) next.muted = true;
    if (rule.strike === true) next.strike = true;
    if (rule.bold === true) next.bold = true;
    if (next.tint || next.color || next.muted || next.strike || next.bold) out.push(next);
  }
  return out;
}

/** Fields the rules read, so the list fetches them even when no cell shows them. */
export function rowRuleKeys(rules: readonly DeskRowRule[], allowed: readonly string[]): string[] {
  return [...new Set(rules.flatMap((rule) => parseRule(rule.when, allowed).fields))];
}

/** The classes the first matching rule gives a row. */
export function rowRuleClasses(rule: DeskRowRule): string {
  const classes: string[] = [];
  if (rule.tint) classes.push(`desk-row-tint-${rule.tint}`);
  else if (rule.color) classes.push('desk-row-tint-custom');
  if (rule.muted) classes.push('desk-row-muted');
  if (rule.strike) classes.push('desk-row-strike');
  if (rule.bold) classes.push('desk-row-bold');
  return classes.join(' ');
}

/** A row's look from the first matching rule: its classes, and its own colour as a style. */
export interface DeskRowLook {
  rowClass: (row: Record<string, unknown>) => string;
  rowStyle: (row: Record<string, unknown>) => Record<string, string> | undefined;
}

/**
 * The rows' look from cleaned rules. Parsed here once; each row then costs one check per rule up
 * to the first match. Undefined when there are no rules.
 */
export function rowLookFor(
  rules: readonly DeskRowRule[],
  allowed: readonly string[],
  scalar: (row: Record<string, unknown>, key: string) => RuleScalar,
): DeskRowLook | undefined {
  const ready = rules
    .map((rule) => ({ ast: parseRule(rule.when, allowed).ast, classes: rowRuleClasses(rule), color: rule.tint ? undefined : rule.color }))
    .filter((item): item is { ast: RuleAst; classes: string; color: string | undefined } => Boolean(item.ast));
  if (ready.length === 0) return undefined;
  const match = (row: Record<string, unknown>) => {
    // A row rule has no `this`: it reads as empty, so only named fields decide.
    const env = { self: { num: Number.NaN, text: '' }, field: (key: string): RuleScalar => scalar(row, key) };
    return ready.find((item) => evalRule(item.ast, env));
  };
  const withColor = ready.some((item) => item.color);
  return {
    rowClass: (row) => match(row)?.classes ?? '',
    // Only layouts with an own colour pay for the second check.
    rowStyle: (row) => {
      if (!withColor) return undefined;
      const color = match(row)?.color;
      return color ? { '--desk-row-custom': color } : undefined;
    },
  };
}
