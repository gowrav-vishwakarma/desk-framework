import { presetToCombo, type DeskCombo } from './combo';

/** Action id to key list, the same shape as the preset JSON files. An empty list means unbound. */
export type DeskBindings = Record<string, string[]>;

export type DeskBindingSource = 'preset' | 'custom' | 'desk';

/** Desk-only actions with their default keys. Presets and user overrides win over these. */
export const DESK_EXTRA: DeskBindings = {
  'desk-keys': ['ctrl', 'alt', 'k'],
  // The spotlight (spotlight/DeskSpotlight.vue): search pages, settings and actions from anywhere.
  'desk-spotlight': ['ctrl', 'space'],
  'desk-theme': ['ctrl', 'alt', 't'],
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

/** Navigation runs from the shell; everything else runs on a page or dialog. */
export function scopeClass(id: string): 'global' | 'page' {
  return id.startsWith('nav-') || id.startsWith('quick-') || id.startsWith('desk-') ? 'global' : 'page';
}

/** Other actions in the same scope class that already use this combo. */
export function comboConflicts(bindings: DeskBindings, actionId: string, combo: DeskCombo): string[] {
  const scope = scopeClass(actionId);
  return Object.entries(bindings)
    .filter(([id, keys]) => id !== actionId && scopeClass(id) === scope && presetToCombo(keys) === combo)
    .map(([id]) => id);
}
