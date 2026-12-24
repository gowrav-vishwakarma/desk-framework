import { evalRule, parseRule, type RuleAst, type RuleScalar } from './ruleExpr';
import { DESK_ROW_RULES_MAX, type DeskRowRule, type DeskRowTint } from './types';

const TINTS = new Set<DeskRowTint>(['grey', 'red', 'amber', 'green', 'blue']);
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
    if (rule.muted === true) next.muted = true;
    if (rule.strike === true) next.strike = true;
    if (rule.bold === true) next.bold = true;
    if (next.tint || next.muted || next.strike || next.bold) out.push(next);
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
  if (rule.muted) classes.push('desk-row-muted');
  if (rule.strike) classes.push('desk-row-strike');
  if (rule.bold) classes.push('desk-row-bold');
  return classes.join(' ');
}

/**
 * A row's classes from cleaned rules. The rules are parsed here once; each row then costs one
 * check per rule up to the first match. Undefined when there are no rules.
 */
export function rowClassFor<Row>(
  rules: readonly DeskRowRule[],
  allowed: readonly string[],
  scalar: (row: Row, key: string) => RuleScalar,
): ((row: Row) => string) | undefined {
  const ready = rules
    .map((rule) => ({ ast: parseRule(rule.when, allowed).ast, classes: rowRuleClasses(rule) }))
    .filter((item): item is { ast: RuleAst; classes: string } => Boolean(item.ast));
  if (ready.length === 0) return undefined;
  return (row) => {
    const field = (key: string): RuleScalar => scalar(row, key);
    // A row rule has no `this`: it reads as empty, so only named fields decide.
    const env = { self: { num: Number.NaN, text: '' }, field };
    return ready.find((item) => evalRule(item.ast, env))?.classes ?? '';
  };
}
