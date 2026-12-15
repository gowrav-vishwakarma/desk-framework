import { afterEach, describe, expect, it } from 'vitest';
import { DESK_ROW_MORE_ACTION, deskLocators, deskRowActionIdIn } from '../src/testkit/locators';
import { DESK_ROW_MORE, deskRowActionId } from '../src/grid/rowActions';

afterEach(() => {
  document.body.innerHTML = '';
});

/** A page with a settings grid and an item grid (two rows, a footer line), as the framework stamps them. */
function page(): void {
  document.body.innerHTML = `
    <div data-desk-path="page:p/settings:inv">
      <table><tr>
        <td data-setting-label="a">A</td><td data-setting="a">1</td>
        <td data-setting-label="b">B</td><td data-setting="b">2</td>
      </tr></table>
      <input id="in-settings" />
    </div>
    <div data-desk-path="page:p/form:form/grid:items">
      <table>
        <tbody>
          <tr><td class="first-col">1</td><td data-cell="0-0" data-col="item">Phone</td><td data-cell="0-1" data-col="qty">5</td></tr>
          <tr><td class="first-col">2</td><td data-cell="1-0" data-col="item">Case</td><td data-cell="1-1" data-col="qty">2</td></tr>
        </tbody>
        <tfoot><tr><td data-foot-line="grand">Grand total</td><td data-foot-line="grand">100</td><td data-foot-line="tax">18</td></tr></tfoot>
      </table>
    </div>
    <div data-desk-path="page:other/grid:items"><table><tbody><tr><td data-cell="0-1" data-col="qty">9</td></tr></tbody></table></div>`;
}
const texts = (selector: string): string[] => [...document.querySelectorAll(selector)].map((el) => el.textContent ?? '');

describe('deskLocators: elements inside a node', () => {
  it('within never matches the node itself, by full or short path', () => {
    page();
    expect(texts(deskLocators.within('page:p/settings:inv', '[data-setting="a"]'))).toEqual(['1']);
    expect(texts(deskLocators.within('settings:inv', '[data-setting="a"]'))).toEqual(['1']);
    expect(document.querySelectorAll(deskLocators.within('settings:inv', '[data-setting="a"]'))[0]?.tagName).toBe('TD');
  });

  it('settingRow is the label and value of one setting, not its neighbour on the same line', () => {
    page();
    expect(texts(deskLocators.settingRow('page:p/settings:inv', 'b'))).toEqual(['B', '2']);
  });

  it('control is the input inside the node only', () => {
    page();
    expect([...document.querySelectorAll(deskLocators.control('settings:inv'))].map((el) => el.id)).toEqual(['in-settings']);
  });

  it('grid cells, rows and footer lines stay inside the named grid', () => {
    page();
    expect(texts(deskLocators.gridCellIn('page:p/form:form/grid:items', 0, 'qty'))).toEqual(['5']);
    expect(texts(deskLocators.gridRowCells('page:p/form:form/grid:items', 1))).toEqual(['Case', '2']);
    expect(texts(deskLocators.footLine('form:form/grid:items', 'grand'))).toEqual(['Grand total', '100']);
  });
});

describe('deskLocators: a row and its actions by the record key', () => {
  it("the testkit's row action id is the framework's, from the grid's full or short path", () => {
    expect(DESK_ROW_MORE_ACTION).toBe(DESK_ROW_MORE);
    for (const grid of ['page:sales-order/grid:desk-cols-Voucher-SO', 'grid:desk-cols-Voucher-SO']) {
      expect(deskRowActionIdIn(grid, 'linkSI', '12')).toBe(deskRowActionId('desk-cols-Voucher-SO', 'linkSI', '12'));
    }
  });

  it('a row and its button stay inside the named grid (a kept-alive window drawing the same list holds the same ids)', () => {
    const grid = (page: string, label: string) => `
      <div data-desk-path="page:${page}/grid:orders"><table><tbody>
        <tr data-desk-row="12"><td class="actions-col"><button data-desk-field="orders-view-12">${label}</button></td></tr>
      </tbody></table></div>`;
    document.body.innerHTML = grid('a', 'A') + grid('b', 'B');
    expect(texts(deskLocators.rowActionIn('page:b/grid:orders', 'view', '12'))).toEqual(['B']);
    expect(texts(deskLocators.within('page:a/grid:orders', deskLocators.row('12')))).toEqual(['A']);
    expect(texts(deskLocators.rowMore)).toEqual([]);
  });

  it('quotes and backslashes in a key are escaped, so the selector stays valid CSS', () => {
    expect(deskLocators.row('a"b\\c')).toBe('tr[data-desk-row="a\\"b\\\\c"]');
  });
});
