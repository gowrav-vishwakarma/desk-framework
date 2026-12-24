import { ref } from 'vue';

/**
 * Compact rows: the user's own switch for dense tables, as a spreadsheet draws them. Off by default.
 *
 * It changes how grids are drawn, never what a layout says: with `data-desk-compact` on the document, the rules that
 * make rows roomier (a layout's row spacing, medium and large initials, a theme's own cell padding) do not apply, and
 * fields marked `hideInCompact` are not drawn. Turned off, every layout is as it was saved.
 */
const STORAGE_KEY = 'desk-compact';

/** Compact rows are on. */
export const deskCompact = ref(false);

function paint(): void {
  if (typeof document === 'undefined') return;
  document.documentElement.toggleAttribute('data-desk-compact', deskCompact.value);
}

/** Keep the choice for the next load and paint it now. */
export function applyDeskCompact(on: boolean): void {
  deskCompact.value = on;
  try {
    localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    // A private window keeps the choice until reload.
  }
  paint();
}

function paintStoredCompact(): void {
  try {
    deskCompact.value = localStorage.getItem(STORAGE_KEY) === 'on';
  } catch {
    deskCompact.value = false;
  }
  paint();
}

if (typeof document !== 'undefined') paintStoredCompact();
