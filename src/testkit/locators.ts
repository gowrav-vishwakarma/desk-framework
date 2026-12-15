/** A value inside a quoted CSS attribute selector: quotes and backslashes escaped. */
function cssString(value: string): string {
  return value.replace(/["\\]/g, '\\$&');
}

/** The ⋮ opener's action part in a row id (the framework's `DESK_ROW_MORE`). */
export const DESK_ROW_MORE_ACTION = 'row-more';

/**
 * A row action's id as the framework stamps it (`grid/rowActions.ts` `deskRowActionId`), from the grid's path:
 * the grid's name is the path's last `grid:` part. The testkit has no runtime imports, so it builds the id itself;
 * a unit spec keeps the two equal.
 */
export function deskRowActionIdIn(grid: string, action: string, key: string): string {
  const name = (grid.split('/').pop() ?? grid).replace(/^grid:/, '');
  return `${name}-${action}-${key}`;
}

/**
 * Selectors for the DOM the framework stamps on every registered node (`data-desk-node`, `data-desk-path`).
 * They are plain CSS strings, so they work with Playwright's `page.locator`, Testing Library and `querySelector`.
 */
export const deskLocators = {
  /** The element a node draws, by full or short path: `deskLocators.node('form:account/field:name')`. */
  node: (path: string): string => `[data-desk-path="${path}"], [data-desk-path$="/${path}"]`,
  /** Every node of one kind: `deskLocators.kind('dialog')`. */
  kind: (kind: string): string => `[data-desk-node^="${kind}:"]`,
  /**
   * Elements inside a node: `within('settings:inventory', '[data-setting="x"]')`. `node()` is a selector list (full or
   * short path), so a plain `${node(path)} inner` would match the node itself through the list's first half.
   */
  within: (path: string, inner: string): string => `:is(${deskLocators.node(path)}) :is(${inner})`,
  /** The control inside a field node: the input, select or button the user types into. */
  control: (path: string): string => deskLocators.within(path, '[data-desk-field], input, textarea'),
  /** One setting of a settings grid: its label and value cells (ring both as one row). */
  settingRow: (settings: string, key: string): string =>
    deskLocators.within(settings, `[data-setting="${key}"], [data-setting-label="${key}"]`),
  /** One cell of one grid, by row index and column id. */
  gridCellIn: (grid: string, row: number, column: string): string => deskLocators.within(grid, deskLocators.gridCell(row, column)),
  /** Every cell of one body row of a grid (row number cell aside): together they are the row as drawn. */
  gridRowCells: (grid: string, row: number): string => deskLocators.within(grid, `td[data-cell^="${row}-"]`),
  /** A footer line of a grid (a total, the grand total) by its id: its label and amount cells. */
  footLine: (grid: string, id: string): string => deskLocators.within(grid, `[data-foot-line="${id}"]`),
  /** A layer such as a dialog drawn on top. */
  topLayer: '[data-desk-layer]:last-of-type',
  /** A tab button and its pane. */
  tab: (id: string): string => `[data-desk-tab="${id}"]`,
  pane: (id: string): string => `[data-desk-pane="${id}"]`,
  /** A pivot well (`filters`, `columns`, `rows`, `values`). */
  pivotWell: (area: string): string => `[data-desk-pivot-well="${area}"]`,
  /** A control by its stable id, as the page names it (`data-desk-field`). */
  field: (id: string): string => `[data-desk-field="${cssString(id)}"]`,
  /** A row's action button by action name (`edit`, `delete`, `deactivateCharge`), inside that row. */
  rowAction: (name: string): string => `[data-desk-action="${name}"]`,
  /** A row's "More actions" (⋮) button, inside that row (its id `<grid>-row-more-<row key>`, any row's). */
  rowMore: '[data-desk-field*="-row-more-"]',
  /** A grid body row by its record key (`data-desk-row`, the `key` the grid's `rows` / `read` report). */
  row: (key: string): string => `tr[data-desk-row="${cssString(key)}"]`,
  /**
   * One row's action button, ⋮ opener (`action` = `DESK_ROW_MORE`, 'row-more') or ⋮ menu item, by its page-wide id,
   * inside that grid: `rowActionIn('page:sales-order/grid:desk-cols-Voucher-SO', 'linkSI', '12')`. The id is the
   * framework's `deskRowActionId` (`<grid name>-<action>-<row key>`), so a redraw can never land the click on another row.
   */
  rowActionIn: (grid: string, action: string, key: string): string => deskLocators.within(grid, deskLocators.field(deskRowActionIdIn(grid, action, key))),
  /** The open ⋮ menu's item for one row's action (the menu is drawn on `<body>`, outside the grid). */
  rowMenuItem: (grid: string, action: string, key: string): string =>
    `.desk-context-menu [data-desk-field="${cssString(deskRowActionIdIn(grid, action, key))}"]`,
  /** An item of the open context menu by its id. */
  menuItem: (id: string): string => `.desk-context-menu [data-desk-menu-item="${id}"]`,
  /** The shell's main menu bar (`DeskShell` header). */
  shellMenuBar: '.desk-top',
  /** A `DeskMenuBar`'s top buttons (inside the bar's container). */
  menuBarTop: '.desk-menu-item > button',
  /** A grid row (body) and the text of its cells. */
  gridRow: 'tbody tr',
  /** A grid cell by row index and column id (`data-cell` starts with the row, `data-col` is the column). */
  gridCell: (row: number, column: string): string => `td[data-col="${column}"][data-cell^="${row}-"]`,
  /** A column's filter box in the grid's filter row. */
  filterCell: (column: string): string => `td[data-filter="${column}"]`,
  /** The highlighted row of an open lookup list. */
  lookupActive: '.desk-suggest tr.hit.active',
  /** An open lookup list: `data-query` the text its rows answer, `data-loading` while it searches. */
  lookupList: '.desk-suggest',
  cellValue: '.desk-cell-value',
  /** A page toolbar button by its id (`form-layout`). */
  toolbar: (id: string): string => `[data-desk-toolbar="${id}"]`,
  /** A choice in the open list of a form layout option (the designer's select). */
  layoutChoice: '.desk-designer-menu button',
} as const;
