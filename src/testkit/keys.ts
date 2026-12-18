/**
 * Preset keys as a person presses them. A keymap entry (`['ctrl', 'shift', 'g']`, `['alt', 'f7']`) becomes a Playwright
 * combo by physical key (`Control+Shift+KeyG`, `Alt+F7`), so Shift does not change the letter and the browser sees
 * real key events: a combo the browser keeps for itself never reaches the page, as it would not for a person.
 */
const MODIFIERS: Record<string, string> = { ctrl: 'Control', shift: 'Shift', alt: 'Alt', meta: 'Meta' };
const NAMED: Record<string, string> = {
  enter: 'Enter', escape: 'Escape', tab: 'Tab', space: 'Space', backspace: 'Backspace', delete: 'Delete', insert: 'Insert',
  home: 'Home', end: 'End', pageup: 'PageUp', pagedown: 'PageDown',
  arrowup: 'ArrowUp', arrowdown: 'ArrowDown', arrowleft: 'ArrowLeft', arrowright: 'ArrowRight',
};

function physicalKey(key: string): string {
  if (/^[a-z]$/.test(key)) return `Key${key.toUpperCase()}`;
  if (/^[0-9]$/.test(key)) return `Digit${key}`;
  if (/^f([1-9]|1[0-2])$/.test(key)) return key.toUpperCase();
  const named = NAMED[key];
  if (!named) throw new Error(`no physical key for "${key}"`);
  return named;
}

/** The Playwright combo of a preset key list; `null` for an unbound key (`[]`). */
export function deskPressCombo(keys: readonly string[]): string | null {
  const lower = keys.map((key) => key.toLowerCase());
  const key = lower.find((part) => !(part in MODIFIERS));
  if (!key) return null;
  const mods = ['ctrl', 'shift', 'alt', 'meta'].filter((mod) => lower.includes(mod)).map((mod) => MODIFIERS[mod]);
  return [...mods, physicalKey(key)].join('+');
}
