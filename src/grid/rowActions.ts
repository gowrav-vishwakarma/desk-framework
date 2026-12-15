import type { DeskRowAction } from './types';

/** Same partition as classic SingleRecordActions: buttons first, menu entries under ⋮. */
export function splitRowActions(actions: readonly DeskRowAction[]): {
  buttons: DeskRowAction[];
  menu: DeskRowAction[];
} {
  const buttons: DeskRowAction[] = [];
  const menu: DeskRowAction[] = [];
  for (const action of actions) {
    if (action.displayMode === 'menu') menu.push(action);
    else buttons.push(action);
  }
  return { buttons, menu };
}

/** Resolve display mode from a page override or action metadata. */
export function resolveRowActionDisplayMode(
  name: string,
  actionDisplayMode: string | undefined,
  rowDisplay?: Record<string, 'btngroup' | 'menu'>,
): 'btngroup' | 'menu' {
  const override = rowDisplay?.[name];
  if (override) return override;
  return actionDisplayMode === 'menu' ? 'menu' : 'btngroup';
}

/** The ⋮ ("More actions") opener's part in its row id: `deskRowActionId(grid, DESK_ROW_MORE, key)`. */
export const DESK_ROW_MORE = 'row-more';

/**
 * A row action's button id (`data-desk-field`), unique on the page: `<grid name>-<action>-<row key>`
 * (`desk-cols-Voucher-SO-linkSI-12`; the ⋮ opener `…-row-more-12`). The same id marks the action's item in the ⋮ menu,
 * so a test reaches the exact row and button by the record's key, never by matching cell text.
 * The testkit builds the same id (`deskLocators.rowActionIn`); a unit spec keeps the two equal.
 */
export function deskRowActionId(grid: string, action: string, rowKey: string): string {
  return `${grid}-${action}-${rowKey}`;
}
