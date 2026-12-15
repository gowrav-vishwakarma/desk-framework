import { defineAsyncComponent } from 'vue';
import { keyInputOf, toCombo } from '../keys/combo';
import { deskActionsFor } from '../keys/deskKeymap';

/**
 * First-key commands (owner 2026-12-15): a key pressed before anything is typed does something else than typing.
 * `?` by default, through the keymap so a project or a user can rebind or switch one off (`extraBindings` / a preset
 * with `[]`):
 * - `grid-filter-open`: on a list, report or read-only cell of a grid that filters, the column's filter box, focused;
 * - `field-help`: on a choice field (select, lookup, date, currency, file) or an editable grid cell, its `help` text.
 * Free-text inputs (text, number, password, textarea) never take them: `?` may be what is typed there.
 */
export type DeskQuestionAction = 'grid-filter-open' | 'field-help';

/** The key event is bound to `action` (one Map lookup; no listener of its own). */
export function isQuestionKey(event: KeyboardEvent, action: DeskQuestionAction): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return false;
  const combo = toCombo(keyInputOf(event));
  return combo !== null && deskActionsFor(combo).includes(action);
}

/** Nothing typed yet in the box: it is empty, or its whole value is selected (as the desk selects it on arrival). */
export function nothingTyped(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return true;
  const { value, selectionStart, selectionEnd } = target;
  return value === '' || (selectionStart === 0 && selectionEnd === value.length);
}

/** Field kinds that are free text: the help key is typed there, never a command. */
export const FREE_TEXT_KINDS: ReadonlySet<string> = new Set(['text', 'number', 'password', 'textarea']);

/** The help popover, loaded on its first use. */
export const DeskHelpTip = defineAsyncComponent(() => import('./DeskHelpTip.vue'));
