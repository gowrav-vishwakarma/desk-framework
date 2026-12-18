import { focusDeskToward } from './useDeskFocus';

/**
 * A dialog's buttons are fields like any other (owner 2026-12-18): a plain Left / Right on a button that is a desk field
 * (`data-desk-field` on the button itself) moves to the nearest field that way, the same move as Ctrl+Left / Right
 * (`focusDeskToward`: shown and enabled fields only, no wrap). Ctrl+Arrow stays the app's own move and Ctrl+Shift+Arrow
 * the tab keys: neither is taken here. A key a widget already used (`defaultPrevented`) is left alone, and a button
 * inside a field (a grid's cell button) is the field's. Returns whether it moved focus.
 */
export function moveFromDialogButton(event: KeyboardEvent, panel: HTMLElement): boolean {
  if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return false;
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return false;
  const button = event.target;
  if (!(button instanceof HTMLButtonElement) || !panel.contains(button) || !button.hasAttribute('data-desk-field')) return false;
  if (!focusDeskToward(event.key === 'ArrowRight' ? 'right' : 'left', button.getAttribute('data-desk-field') ?? undefined)) return false;
  event.preventDefault();
  return true;
}
