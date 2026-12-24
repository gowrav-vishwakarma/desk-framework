import { readFileSync } from 'node:fs';
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** A new visit: the module reads the kept choice and paints once on load. */
async function visit() {
  vi.resetModules();
  const compact = await import('../src/theme/deskCompact');
  const { default: Section } = await import('../src/layout/DeskThemeCompactSection.vue');
  const compile = await import('../src/grid/layout/compile');
  return { ...compact, Section, ...compile };
}
const painted = () => document.documentElement.hasAttribute('data-desk-compact');

describe('compact rows', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-desk-compact');
  });

  it('is off until the user ticks it in the theme menu, is kept for the next visit, and unticks again', async () => {
    let page = await visit();
    expect([page.deskCompact.value, painted()]).toEqual([false, false]);
    let row = mount(page.Section);
    expect(row.attributes('aria-checked')).toBe('false');
    await row.trigger('click');
    expect([page.deskCompact.value, painted(), row.attributes('aria-checked'), row.get('.tick').text()]).toEqual([true, true, 'true', '✓']);

    document.documentElement.removeAttribute('data-desk-compact');
    page = await visit();
    expect([page.deskCompact.value, painted()]).toEqual([true, true]);
    row = mount(page.Section);
    await row.trigger('click');
    page = await visit();
    expect([page.deskCompact.value, painted()]).toEqual([false, false]);
  });

  it("leaves out only fields marked for it: a Default's second line goes, a second currency's line stays, copy keeps both", async () => {
    const page = await visit();
    const catalog = {
      relations: [],
      fields: [
        { key: 'name', label: 'Name', type: 'text' as const },
        { key: 'type', label: 'Type', type: 'text' as const },
      ],
      always: [],
    };
    const layout = page.shippedLayout([{ id: 'name', header: 'Name', captionField: 'type' }], catalog);
    const blocks = page.cellBlocks(layout.columns[0]!, { id: 1, name: 'Loans', type: 'GROUP' }, catalog);
    expect(blocks).toHaveLength(2);
    const caption = blocks[1]!;
    if (caption.kind !== 'line') throw new Error('the second line is a styled line');
    expect(page.spanClass(caption.spans[0]!)).toContain('is-hidden-in-compact');
    expect([page.blockLineCount(blocks), page.blockLineCount(blocks, true)]).toEqual([2, 1]);
    expect(page.blocksText(blocks)).toContain('GROUP');

    const money = [{ kind: 'text' as const, text: '₹ 8,300.00' }, { kind: 'line' as const, spans: [{ text: '$ 100.00', size: 'small' as const, tone: 'muted' as const }] }];
    expect(page.blockLineCount(money, true)).toBe(2);
  });

  it('every rule that makes rows roomier is written for rows that are not compact', () => {
    const css = readFileSync('src/theme/desk-grid.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const selectors = [...css.matchAll(/([^{}]+)\{/g)].map((match) => match[1]!.trim());
    const roomier = selectors.filter((selector) => /is-spacing-|desk-cell-avatar[^,]*\.is-(medium|large)/.test(selector));
    expect(roomier.length).toBeGreaterThanOrEqual(7);
    for (const selector of roomier) expect(selector).toMatch(/^:root:not\(\[data-desk-compact\]\) /);
  });
});
