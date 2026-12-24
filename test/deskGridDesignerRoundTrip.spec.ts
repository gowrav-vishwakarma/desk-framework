import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import type { DeskGridLayout } from '../src/grid/layout/types';
import { twoValueRules } from '../src/grid/layout/twoValues';
import type { DeskColumn } from '../src/grid/types';

// The user's saved layouts, as the pref store keeps them between visits (JSON, like the server).
const store = new Map<string, string>();
vi.mock('../src/storage/deskPrefs', async (load) => ({
  ...(await load<object>()),
  readDeskPref: vi.fn((key: string) => Promise.resolve(store.has(key) ? JSON.parse(store.get(key)!) : null)),
  readDeskPrefOrLocal: vi.fn((key: string) => Promise.resolve(store.has(key) ? JSON.parse(store.get(key)!) : null)),
  writeDeskPref: vi.fn((key: string, value: unknown) => Promise.resolve(void store.set(key, JSON.stringify(value)))),
}));

const catalog = {
  relations: [],
  fields: [
    { key: 'id', label: 'Id', type: 'number' as const },
    { key: 'name', label: 'Name', type: 'text' as const },
    { key: 'isPan', label: 'PAN', type: 'boolean' as const },
    { key: 'status', label: 'Status', type: 'text' as const },
  ],
  always: ['id'],
};
const columns: DeskColumn[] = [{ id: 'name', header: 'Name' }];

/** One layout with every setting the designer edits set away from its default. */
const everything: DeskGridLayout = {
  id: 'all',
  name: 'Everything',
  kind: 'tab',
  hideActions: true,
  note: 'Grey rows are system accounts',
  spacing: 'roomy',
  rowRules: [
    { when: 'status = "inactive"', tint: 'amber' },
    { when: 'status = "closed"', color: '#aabbcc' },
  ],
  columns: [
    {
      id: 'who',
      header: 'Who',
      align: 'center',
      hidden: true,
      spill: true,
      repeats: 'dim',
      lines: [[{ field: 'name', label: 'Party', style: { look: 'avatar', avatarSize: 'large', tone: 'info', size: 'large', bold: true, icon: 'star', case: 'upper', place: 'right', hideInCompact: true } }]],
    },
    { id: 'pan', header: 'PAN', lines: [[{ field: 'isPan', rules: twoValueRules('dots', ['Yes', 'Y']) }]] },
  ],
};

async function freshPage() {
  vi.resetModules(); // a new visit: nothing cached in memory, the layouts come from the store
  const { useDeskGridLayouts } = await import('../src/grid/layout/useDeskGridLayouts');
  const { useDeskGridDesigner } = await import('../src/grid/layout/useDeskGridDesigner');
  const { default: DeskGridDesigner } = await import('../src/grid/layout/DeskGridDesigner.vue');
  let api!: { layouts: ReturnType<typeof useDeskGridLayouts>; designer: ReturnType<typeof useDeskGridDesigner> };
  const host = mount(
    defineComponent({
      setup() {
        const layouts = useDeskGridLayouts({ storageKey: 'round-trip', catalog, columns });
        api = { layouts, designer: useDeskGridDesigner(layouts) };
        return () => null;
      },
    }),
  );
  await flushPromises();
  return { ...api, host, DeskGridDesigner };
}

// The designer is a dialog on the page body.
function at(id: string): HTMLInputElement {
  const found = document.querySelector<HTMLInputElement>(`[data-desk-field="${id}"]`);
  if (!found) throw new Error(`no ${id} in the designer`);
  return found;
}
const button = (_wrapper: unknown, id: string) => at(id).textContent?.trim() ?? '';
const input = (_wrapper: unknown, id: string) => at(id);
async function click(element: Element): Promise<void> {
  element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await flushPromises();
}
async function focus(id: string): Promise<void> {
  at(id).dispatchEvent(new FocusEvent('focus'));
  await flushPromises();
}
const parts = () => [...document.querySelectorAll('.desk-grid-designer-part')];

describe('layout designer: every setting saved, reloaded and opened again shows as saved', () => {
  it('layout, row rules, column, field style, avatar size, two values and field rules all come back in the designer', async () => {
    const first = await freshPage();
    await first.designer.onSave(everything);
    first.host.unmount();

    const page = await freshPage();
    await page.layouts.select('all');
    page.designer.onCommand({ action: 'edit' });
    const wrapper = mount(page.DeskGridDesigner, {
      props: { layout: page.designer.draft.value, catalog, isNew: false, open: true },
      attachTo: document.body,
    });
    await flushPromises();

    // The layout's own settings.
    expect(input(wrapper, 'grid-layout-name').value).toBe('Everything');
    expect(at('grid-layout-note').value).toBe('Grey rows are system accounts');
    expect(input(wrapper, 'grid-layout-hide-actions').checked).toBe(true);
    expect(button(wrapper, 'grid-layout-spacing')).toBe('Roomy');
    expect(input(wrapper, 'grid-layout-row-rule-when-0').value).toBe('status = "inactive"');
    expect(button(wrapper, 'grid-layout-row-rule-tint-0')).toMatch(/amber/i);
    expect(input(wrapper, 'grid-layout-row-rule-when-1').value).toBe('status = "closed"');
    expect(input(wrapper, 'grid-layout-row-rule-color-1').value).toBe('#aabbcc');

    // The column, then its field's style.
    await focus('grid-layout-head-who');
    expect(input(wrapper, 'grid-layout-head-who').value).toBe('Who');
    expect(button(wrapper, 'grid-layout-align')).toMatch(/center/i);
    expect(input(wrapper, 'grid-layout-column-hidden').checked).toBe(true);
    expect(input(wrapper, 'grid-layout-column-spill').checked).toBe(true);
    expect(button(wrapper, 'grid-layout-column-repeats')).toBe('Show it dimmed');
    await click(parts()[0]!);
    expect(input(wrapper, 'grid-layout-field-label').value).toBe('Party');
    expect(button(wrapper, 'grid-layout-look')).toBe('Initials avatar');
    expect(button(wrapper, 'grid-layout-avatar-size')).toBe('Large');
    expect(button(wrapper, 'grid-layout-tone')).toBe('Blue');
    expect(button(wrapper, 'grid-layout-size')).toBe('Large');
    expect(button(wrapper, 'grid-layout-place')).toBe('Right');
    expect(button(wrapper, 'grid-layout-icon')).toBe('Star');
    expect(button(wrapper, 'grid-layout-case')).toBe('UPPER');
    const bold = at('grid-layout-case').closest('.desk-grid-studio-pair')?.querySelector<HTMLInputElement>('.desk-grid-designer-checks input[type=checkbox]');
    expect(bold?.checked).toBe(true);
    expect(at('grid-layout-hide-in-compact').checked).toBe(true);

    // The two-values field: the section opens with its values and look; its rules show below.
    await focus('grid-layout-head-pan');
    await click(parts()[1]!);
    expect(input(wrapper, 'grid-layout-two-values').value).toBe('Yes, Y');
    expect(button(wrapper, 'grid-layout-two-values-look')).toBe('● green / red dot with the text');
    expect(input(wrapper, 'grid-layout-rule-when-0').value).toBe('this in ("Yes", "Y")');
    expect(button(wrapper, 'grid-layout-rule-tone-0')).toBe('Green');
    expect(button(wrapper, 'grid-layout-rule-icon-0')).toBe('Dot');
    expect(input(wrapper, 'grid-layout-rule-when-1').value).toBe('this is not empty');
    expect(button(wrapper, 'grid-layout-rule-tone-1')).toBe('Red');
    wrapper.unmount();
    page.host.unmount();
  });

  it('a new layout and a copy of Default open as a tab', async () => {
    const page = await freshPage();
    expect(page.layouts.blank().kind).toBe('tab');
    expect(page.layouts.duplicate()).toMatchObject({ kind: 'tab', name: expect.stringMatching(/^Copy of /) });
    page.designer.onCommand({ action: 'new' });
    const wrapper = mount(page.DeskGridDesigner, { props: { layout: page.designer.draft.value, catalog, isNew: true, open: true }, attachTo: document.body });
    await flushPromises();
    expect(button(wrapper, 'grid-layout-kind')).toMatch(/tab/i);
    wrapper.unmount();
    page.host.unmount();
  });
});
