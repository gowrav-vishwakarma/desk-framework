import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import DeskMenuFlyout from '../src/layout/DeskMenuFlyout.vue';
import type { DeskMenuNode } from '../src/menu/deskMenu';
import { DESK_MENU_ICONS } from '../src/menu/menuIcons';

/**
 * A row shown but refused carries its kind as a class and its icon at the end, and still opens (the page says why):
 * `permission` a padlock, `plan` a tag, `unavailable` (not offered yet, Ankpal's pages still to build) a clock.
 */
describe('refused menu rows', () => {
  const items: DeskMenuNode[] = [
    { label: 'Ledger', route: 'ledger' },
    { label: 'Users', route: 'users', refused: 'permission', hint: 'Not permitted' },
    { label: 'GSTR-1', route: 'gstr1', refused: 'plan', hint: 'Not in your plan' },
    { label: 'Dashboard', route: 'dashboard', refused: 'unavailable', hint: 'Not built yet' },
  ];

  it('each kind has its class, icon and hint; a plain row none', () => {
    const rows = mount(DeskMenuFlyout, { props: { items, path: [] } }).findAll('.desk-flyout-row > button');
    expect(rows.map((row) => row.classes().find((name) => name.startsWith('desk-menu-refused-')) ?? '')).toEqual(['', 'desk-menu-refused-permission', 'desk-menu-refused-plan', 'desk-menu-refused-unavailable']);
    expect(rows.map((row) => row.find('.desk-flyout-refused').exists() ? row.find('.desk-flyout-refused path').attributes('d') : '')).toEqual(['', DESK_MENU_ICONS.lock, DESK_MENU_ICONS.plan, DESK_MENU_ICONS.clock]);
    expect(rows[3]!.attributes('title')).toBe('Not built yet');
  });

  it('a refused row still opens its page', async () => {
    const flyout = mount(DeskMenuFlyout, { props: { items, path: [] } });
    await flyout.findAll('.desk-flyout-row > button')[3]!.trigger('click');
    expect(flyout.emitted('pick')).toEqual([['dashboard']]);
  });
});
