import { presetToCombo, type DeskCombo } from './combo';

/** Action id to key list, the same shape as the preset JSON files. An empty list means unbound. */
export type DeskBindings = Record<string, string[]>;

export type DeskBindingSource = 'preset' | 'custom' | 'desk';

/** Desk-only actions with their default keys. Presets and user overrides win over these. */
export const DESK_EXTRA: DeskBindings = {
  'desk-keys': ['ctrl', 'alt', 'k'],
  // The spotlight (spotlight/DeskSpotlight.vue): search pages, settings and actions from anywhere.
  'desk-spotlight': ['ctrl', 'space'],
  // Not Ctrl+Alt+T: a Linux desktop opens a terminal on it.
  'desk-theme': ['ctrl', 'shift', 'alt', 't'],
  'grid-cell-dialog': ['ctrl', 'enter'],
  'lookup-star': ['ctrl', 'd'],
  'file-view': ['space'],
  // First-key commands (`focus/questionKeys.ts`): `?` before anything is typed. A project switches one off with `[]`.
  'grid-filter-open': ['shift', '?'],
  'field-help': ['shift', '?'],
  'file-remove': ['delete'],
  'file-move-back': ['alt', 'arrowleft'],
  'file-move-on': ['alt', 'arrowright'],
  'desk-jump': ['ctrl', 'enter'],
  'desk-move-up': ['ctrl', 'arrowup'],
  'desk-move-down': ['ctrl', 'arrowdown'],
  'desk-move-left': ['ctrl', 'arrowleft'],
  'desk-move-right': ['ctrl', 'arrowright'],
  'desk-tab-prev': ['ctrl', 'shift', 'arrowleft'],
  'desk-tab-next': ['ctrl', 'shift', 'arrowright'],
  // Desk windows (windows/deskWindows.ts); unused while windows are off.
  'desk-window-next': ['alt', 'pagedown'],
  'desk-window-prev': ['alt', 'pageup'],
  'desk-window-minimize': ['ctrl', 'alt', 'm'],
  'desk-window-close': ['ctrl', 'alt', 'w'],
  // Ctrl+R reloads the window on screen, not the whole desk; with windows off it stays the browser's reload.
  'desk-window-refresh': ['ctrl', 'r'],
  // Ctrl+1..9: the window whose tab shows that number; the same key twice quickly asks to close it. Alt+1..4 are the
  // presets' quick entries; Ctrl+W, Ctrl+T and Ctrl+N stay the browser's (Chrome never hands them to a page), so closing
  // is Ctrl+Alt+W or a double Ctrl+number.
  ...Object.fromEntries(Array.from({ length: 9 }, (_, index) => [`desk-window-${index + 1}`, ['ctrl', String(index + 1)]])),
};

/** Framework keys, then the host's own action keys, then the preset, then the user's overrides. */
export function mergeBindings(preset: DeskBindings, overrides: DeskBindings, host: DeskBindings = {}): DeskBindings {
  return { ...DESK_EXTRA, ...host, ...preset, ...overrides };
}

/** Combo to the action ids bound to it, in binding order. Built once per keymap change. */
export function indexBindings(bindings: DeskBindings): Map<DeskCombo, string[]> {
  const index = new Map<DeskCombo, string[]>();
  for (const [id, keys] of Object.entries(bindings)) {
    const combo = presetToCombo(keys);
    if (!combo) continue;
    const ids = index.get(combo);
    if (ids) ids.push(id);
    else index.set(combo, [id]);
  }
  return index;
}

export function bindingSource(id: string, overrides: DeskBindings, host: DeskBindings = {}): DeskBindingSource {
  if (id in overrides) return 'custom';
  if (id in DESK_EXTRA || id in host) return 'desk';
  return 'preset';
}

/**
 * Where a key acts, in the order a key press reaches them:
 * - `field`: the focused field, grid or lookup handles it first (a lookup's own keys, a grid's line dialog);
 * - `page`: the page or dialog on top (Save, New, Edit; a lookup with an editor runs New and Edit on its own row);
 * - `global`: the shell, from anywhere (menu pages, quick entries, windows, search).
 */
export type DeskKeyLevel = 'field' | 'page' | 'global';

/** The framework's field keys: they act only inside their field, grid or lookup. */
export const DESK_FIELD_KEYS: ReadonlySet<string> = new Set([
  'grid-cell-dialog',
  'lookup-star',
  'file-view',
  'grid-filter-open',
  'field-help',
  'file-remove',
  'file-move-back',
  'file-move-on',
]);

/**
 * Field keys that share a combo by design: they act in places that never hold focus together (the column filter on a
 * grid, the help of a field), so one press never reaches both.
 */
export const DESK_SHARED_FIELD_KEYS: readonly (readonly string[])[] = [['grid-filter-open', 'field-help']];

export function keyLevel(id: string): DeskKeyLevel {
  if (DESK_FIELD_KEYS.has(id)) return 'field';
  return id.startsWith('nav-') || id.startsWith('quick-') || id.startsWith('desk-') ? 'global' : 'page';
}

/**
 * Whether two keys may share a combo. A field key may share with a page or global key: inside its field it acts, and
 * the other key works everywhere else. A page key and a global key may not: on that page the global key would never
 * be reached. Two keys of one level may not, except field keys that never hold focus together.
 */
export function keysMayShare(a: string, b: string): boolean {
  const levelA = keyLevel(a);
  const levelB = keyLevel(b);
  if (levelA !== levelB) return levelA === 'field' || levelB === 'field';
  return levelA === 'field' && DESK_SHARED_FIELD_KEYS.some((group) => group.includes(a) && group.includes(b));
}

/** Other keys bound to this combo that may not share it with `actionId`. */
export function comboConflicts(bindings: DeskBindings, actionId: string, combo: DeskCombo): string[] {
  return Object.entries(bindings)
    .filter(([id, keys]) => id !== actionId && presetToCombo(keys) === combo && !keysMayShare(id, actionId))
    .map(([id]) => id);
}
