import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { auditDesk } from '../src/automation/audit';

describe('desk audit: controls outside a node', () => {
  let rects: typeof HTMLElement.prototype.getClientRects;
  beforeEach(() => {
    rects = HTMLElement.prototype.getClientRects;
    // happy-dom lays nothing out: every element counts as shown.
    HTMLElement.prototype.getClientRects = () => [{}] as unknown as DOMRectList;
  });
  afterEach(() => {
    HTMLElement.prototype.getClientRects = rects;
    document.body.innerHTML = '';
  });

  it("a lookup's suggestion list is its field's (its ☆ buttons are not findings); a loose button still is", () => {
    document.body.innerHTML = `
      <div data-desk-path="page:x/form:f"><input aria-label="Party" /></div>
      <div class="desk-suggest"><table><tr><td>Shah</td><td><button class="star-btn">☆</button></td></tr></table></div>
      <button aria-label="Stray">x</button>`;
    expect(auditDesk().filter((f) => f.rule === 'outside-node').map((f) => f.detail)).toEqual(['button Stray']);
  });

  it('row action buttons are checked by their row ids: one without its id, or two rows sharing one, is a finding', () => {
    const row = (key: string, more: string | null) => `
      <tr data-desk-row="${key}"><td>${key}</td><td class="actions-col">
        <button data-desk-action="edit" data-desk-field="grid-orders-edit-${key}">edit</button>
        <button class="desk-row-actions-more" aria-label="More actions"${more === null ? '' : ` data-desk-field="${more}"`}>⋮</button>
      </td></tr>`;
    document.body.innerHTML = `<div data-desk-path="page:x/grid:orders"><table><tbody>${row('1', 'orders-row-more-1')}${row('2', 'orders-row-more-2')}</tbody></table></div>`;
    const ids = () => auditDesk().filter((f) => f.rule === 'button-id' || f.rule === 'duplicate-id');
    expect(ids(), 'every row button with its own row id: clean').toEqual([]);
    document.body.innerHTML = `<div data-desk-path="page:x/grid:orders"><table><tbody>${row('1', 'orders-row-more-1')}${row('2', 'orders-row-more-1')}${row('3', null)}</tbody></table></div>`;
    expect(ids().map((f) => [f.rule, f.path, f.detail])).toEqual([
      ['button-id', 'page:x/grid:orders', 'row button "more-actions" has no row id (data-desk-field <grid>-<action>-<row key>)'],
      ['duplicate-id', 'page:x/grid:orders', '2 buttons reachable at once share the id "orders-row-more-1"'],
    ]);
  });
});
