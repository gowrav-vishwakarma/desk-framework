import { installDeskDriver, type DeskDriver } from '../driver';
import type { AgentTool } from './runtime';

/**
 * The desk page tools every agent can use, named as the AI side declares them (aitalk-nexus `desk_automation`,
 * `execution="client"`): each a call into the page driver (`window.__desk`). Levels: `read` changes nothing,
 * `navigate` changes the page shown, `fill` changes what is typed. None commits: a save, post, cancel, confirm or
 * delete an agent reaches is refused by the gate (`gate.ts`).
 */

const text = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : value == null ? fallback : typeof value === 'number' || typeof value === 'boolean' ? String(value) : fallback);
const num = (value: unknown, fallback: number): number => {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  return Number.isFinite(n) ? n : fallback;
};

/** A driver call by dotted name (`keys.press`); the desk's answer when automation is off. */
async function drive(method: string, ...args: unknown[]): Promise<unknown> {
  const driver = installDeskDriver();
  if (!driver) return { ok: false, error: 'desk automation is off on this page' };
  const fn = method.split('.').reduce<unknown>((target, part) => (target as Record<string, unknown> | undefined)?.[part], driver as DeskDriver);
  if (typeof fn !== 'function') return { ok: false, error: `the desk driver has no ${method}` };
  return await (fn as (...a: unknown[]) => unknown)(...args);
}

export function deskCoreTools(): AgentTool[] {
  return [
    { name: 'desk_help', level: 'read', run: () => drive('help') },
    { name: 'desk_snapshot', level: 'read', run: (a) => drive('snapshot', { path: text(a.path) || undefined, depth: a.depth, rows: a.rows }) },
    { name: 'desk_describe', level: 'read', run: (a) => drive('describe', text(a.path) || undefined) },
    { name: 'desk_read', level: 'read', run: (a) => drive('read', text(a.path), a.rows) },
    { name: 'desk_rows', level: 'read', run: (a) => drive('rows', text(a.path) || 'top', { offset: a.offset, limit: a.limit, columns: a.columns, match: a.match, keys: a.keys, format: a.format }) },
    { name: 'desk_fields', level: 'read', run: (a) => drive('fields', text(a.path) || 'top') },
    { name: 'desk_targets', level: 'read', run: () => drive('targets') },
    { name: 'desk_wait_idle', level: 'read', run: () => drive('waitIdle') },
    { name: 'desk_audit', level: 'read', run: () => drive('audit') },
    { name: 'desk_events', level: 'read', run: (a) => drive('events.since', num(a.since, 0)) },
    { name: 'desk_navigate', level: 'navigate', run: (a) => drive('navigate', text(a.target)) },
    { name: 'desk_act', level: 'fill', run: (a) => drive('act', text(a.path), text(a.op), a.args ?? {}) },
    { name: 'desk_fill', level: 'fill', run: (a) => drive('fill', text(a.path), a.value) },
    { name: 'desk_fill_form', level: 'fill', run: (a) => drive('fillForm', text(a.path), a.values ?? {}) },
    { name: 'desk_press', level: 'fill', run: (a) => drive('keys.press', text(a.combo)) },
    { name: 'desk_type', level: 'fill', run: (a) => drive('keys.type', text(a.text)) },
  ];
}
