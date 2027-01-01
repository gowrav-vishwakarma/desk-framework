import { describe, expect, it } from 'vitest';
import { defineComponent, nextTick, reactive, ref } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import { deskLeaveAsked, useDeskDirty } from '../src/form/leaveGuard';
import DeskSettingsGrid from '../src/grid/DeskSettingsGrid.vue';
import DeskSheetDialog from '../src/form/DeskSheetDialog.vue';
import { sectionRows } from '../src/grid/settings';
import type { DeskSettingsRowView } from '../src/testkit/settings';

describe('sheet dialog', () => {
  it('Enter on the last cell focuses Save, and Save emits save', async () => {
    const saved: string[] = [];
    const Harness = defineComponent({
      components: { DeskSheetDialog },
      setup() {
        const open = ref(true);
        const state = reactive<Record<string, unknown>>({ a: '' });
        const rows = sectionRows('f', 'Fields', [{ key: 'a', label: 'A', editor: 'text' }]);
        return {
          open,
          rows,
          read: (key: string) => state[key],
          onSave: () => saved.push('save'),
        };
      },
      template: `<DeskSheetDialog v-model:open="open" title="Director" subtitle="Add" :rows="rows" :read="read" @save="onSave" />`,
    });
    const wrapper = mount(Harness, { attachTo: document.body });
    await nextTick();
    const heading = document.body.querySelector('.desk-sheet-head h3');
    expect(heading?.textContent).toBe('Director — Add');
    const grid = document.body.querySelector('.table-content');
    if (!(grid instanceof HTMLElement)) throw new Error('grid missing');
    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await nextTick();
    const input = document.body.querySelector('.desk-sheet-body input');
    if (!(input instanceof HTMLInputElement)) throw new Error('editor missing');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flushPromises();
    const save = document.body.querySelector('[data-desk-field="sheet-save"]');
    expect(document.activeElement).toBe(save);
    if (!(save instanceof HTMLButtonElement)) throw new Error('save missing');
    save.click();
    expect(saved).toEqual(['save']);
    wrapper.unmount();
  });

  it('the cursor is scrolled into view as it moves; Space opens a choice', async () => {
    const seen: (string | null)[] = [];
    const proto = Element.prototype as { scrollIntoView?: unknown };
    const before = proto.scrollIntoView;
    proto.scrollIntoView = function (this: Element) { seen.push(this.getAttribute('data-setting')); };
    const Harness = defineComponent({
      components: { DeskSettingsGrid },
      setup: () => ({
        rows: sectionRows('f', 'Fields', [
          { key: 'a', label: 'A', editor: 'text' },
          { key: 'b', label: 'B', editor: 'select', options: [{ label: 'One', value: '1' }, { label: 'Two', value: '2' }] },
        ]),
        read: () => '1',
      }),
      template: `<DeskSettingsGrid :rows="rows" :read="read" />`,
    });
    const wrapper = mount(Harness, { attachTo: document.body });
    await nextTick();
    const grid = wrapper.get('.table-content');
    await grid.trigger('keydown', { key: 'Tab' });
    await nextTick();
    expect(seen.at(-1)).toBe('b');
    expect(wrapper.find('.desk-combo').exists()).toBe(false);
    await grid.trigger('keydown', { key: ' ' });
    await nextTick();
    expect(wrapper.find('.desk-combo').exists()).toBe(true);
    wrapper.unmount();
    proto.scrollIntoView = before;
  });

  it('the close button runs beforeClose and stays open when that says no', async () => {
    let asked = 0;
    const Harness = defineComponent({
      components: { DeskSheetDialog },
      setup() {
        const open = ref(true);
        const rows = sectionRows('f', 'Fields', [{ key: 'a', label: 'A', editor: 'text' }]);
        return {
          open,
          rows,
          read: () => '',
          beforeClose: () => {
            asked += 1;
            return false;
          },
        };
      },
      template: `<DeskSheetDialog v-model:open="open" title="Director" :rows="rows" :read="read" :before-close="beforeClose" />`,
    });
    const wrapper = mount(Harness, { attachTo: document.body });
    await nextTick();
    const close = document.body.querySelector('[aria-label="Close"]');
    if (!(close instanceof HTMLButtonElement)) throw new Error('close missing');
    close.click();
    await flushPromises();
    expect(asked).toBe(1);
    expect(document.body.querySelector('.desk-sheet-head')).not.toBeNull();
    wrapper.unmount();
  });
});

describe('settings sheet marks', () => {
  it('shows a chevron on a dropdown and a search mark on a lookup', () => {
    const wrapper = mount(DeskSettingsGrid, {
      attachTo: document.body,
      props: {
        rows: sectionRows('s', 'Section', [
          { key: 'kind', label: 'Kind', editor: 'select', options: [{ label: 'A', value: 'a' }] },
          { key: 'who', label: 'Who', editor: 'lookup', lookup: { labelKey: 'name', valueKey: 'id', columns: [] } },
          { key: 'note', label: 'Note', editor: 'text' },
        ]),
        read: () => '',
      },
    });
    expect(wrapper.get('[data-setting="kind"]').classes()).toContain('marker-select');
    expect(wrapper.get('[data-setting="who"]').classes()).toContain('marker-lookup');
    expect(wrapper.get('[data-setting="note"]').find('.desk-affix').exists()).toBe(false);
    wrapper.unmount();
  });
});

describe('settings sheet link to one setting', () => {
  // The spotlight opens a settings page at `?setting=<key>`: the cursor lands there, not on the first cell; a grid
  // that does not show that key keeps its first cell (a page may hold several grids).
  const rows = sectionRows('s', 'Section', [
    { key: 'first', label: 'First', editor: 'text' },
    { key: 'second', label: 'Second', editor: 'text' },
    { key: 'itemSettings.warehouse', label: 'Warehouse', editor: 'check' },
  ]);
  async function at(query: Record<string, string>) {
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/s', component: { render: () => null } }] });
    await router.push({ path: '/s', query });
    return mount(DeskSettingsGrid, { attachTo: document.body, global: { plugins: [router] }, props: { rows, read: () => '' } });
  }

  it('puts the cursor on the linked setting', async () => {
    const wrapper = await at({ setting: 'itemSettings.warehouse' });
    await nextTick();
    expect(wrapper.get('[data-setting="itemSettings.warehouse"]').classes()).toContain('desk-set-current');
    expect(wrapper.get('[data-setting="first"]').classes()).not.toContain('desk-set-current');
    wrapper.unmount();
  });

  it('follows a later link on its own page (an unsaved page is not asked about), takes it out of the address, and the same link works again', async () => {
    const Page = defineComponent({
      components: { DeskSettingsGrid },
      setup() {
        useDeskDirty(() => true);
        return { rows, read: () => '' };
      },
      template: '<DeskSettingsGrid :rows="rows" :read="read" />',
    });
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/s', component: Page }, { path: '/other', component: { render: () => null } }] });
    await router.push('/s');
    const wrapper = mount(RouterView, { attachTo: document.body, global: { plugins: [router] } });
    await flushPromises();
    const current = () => wrapper.find('.desk-set-current').attributes('data-setting');
    expect(current()).toBe('first');
    for (const key of ['itemSettings.warehouse', 'second', 'itemSettings.warehouse']) {
      await router.push({ path: '/s', query: { setting: key } });
      await flushPromises();
      expect(current()).toBe(key);
      // A one-time instruction: gone from the address, so the next identical link is a change again.
      expect(router.currentRoute.value.query).toEqual({});
    }
    expect(deskLeaveAsked.value).toBe(false);
    wrapper.unmount();
  });

  it('starts on the first cell without a link, or with a link to a setting it does not show', async () => {
    for (const query of [{}, { setting: 'elsewhere' }]) {
      const wrapper = await at(query);
      await nextTick();
      expect(wrapper.get('[data-setting="first"]').classes()).toContain('desk-set-current');
      wrapper.unmount();
    }
  });
});

describe('settings sheet long values', () => {
  it('cuts a long value in the middle and keeps the full text on the cell', async () => {
    const long = `${'a'.repeat(20)}MIDDLE${'b'.repeat(30)}`;
    const wrapper = mount(DeskSettingsGrid, {
      attachTo: document.body,
      props: {
        rows: sectionRows('s', 'Section', [{ key: 'key', label: 'Passkey', editor: 'text' }]),
        read: () => long,
      },
    });
    await nextTick();
    const cell = wrapper.get('[data-setting="key"]');
    expect(cell.text()).toBe(`${'a'.repeat(20)}MIDD…${'b'.repeat(23)}`);
    expect(cell.attributes('title')).toBe(long);
    wrapper.unmount();
  });

  it('a read-only value is shown whole (it wraps onto more lines), an editable one beside it still cut; the cell is marked read-only', async () => {
    const long = `stock (buy and resell), below %: 5, above %: 5, if outside the range: refuse — its partner type`;
    const wrapper = mount(DeskSettingsGrid, {
      attachTo: document.body,
      props: {
        rows: sectionRows('s', 'Section', [
          { key: 'shown', label: 'Price to the downline', editor: 'text', readonly: true },
          { key: 'typed', label: 'Notes', editor: 'text' },
        ]),
        read: () => long,
      },
    });
    await nextTick();
    expect(wrapper.get('[data-setting="shown"]').text()).toBe(long);
    expect(wrapper.get('[data-setting="shown"]').classes()).toContain('desk-set-readonly');
    expect(wrapper.get('[data-setting="typed"]').text()).toContain('…');
    wrapper.unmount();
  });
});

describe('settings sheet number places', () => {
  it('a number row with decimals shows exactly those places at rest; without, as stored; an empty value stays empty', () => {
    const values: Record<string, unknown> = { price: 1250.5, plain: 1250.5, none: '' };
    const wrapper = mount(DeskSettingsGrid, {
      attachTo: document.body,
      props: {
        rows: sectionRows('s', 'Section', [
          { key: 'price', label: 'Price', editor: 'number', decimals: 3 },
          { key: 'plain', label: 'Plain', editor: 'number' },
          { key: 'none', label: 'None', editor: 'number', decimals: 2 },
        ]),
        read: (key: string) => values[key],
      },
    });
    expect(wrapper.get('[data-setting="price"]').text()).toContain('1250.500');
    expect(wrapper.get('[data-setting="plain"]').text()).toContain('1250.5');
    expect(wrapper.get('[data-setting="plain"]').text()).not.toContain('1250.50');
    expect(wrapper.get('[data-setting="none"]').text().trim()).toBe('');
    wrapper.unmount();
  });
});

describe('settings sheet month rows', () => {
  async function typeInto(wrapper: ReturnType<typeof mount>, typed: string): Promise<HTMLInputElement> {
    const grid = wrapper.element.querySelector('.table-content') ?? wrapper.element;
    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await nextTick();
    const input = wrapper.element.querySelector('[data-setting="expiry"] input');
    if (!(input instanceof HTMLInputElement)) throw new Error('editor missing');
    const opened = input.value;
    input.value = typed;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flushPromises();
    input.dataset.opened = opened;
    return input;
  }

  function mountMonth(value: string) {
    const changes: Array<[string, unknown]> = [];
    const state = reactive<Record<string, unknown>>({ expiry: value });
    const wrapper = mount(DeskSettingsGrid, {
      attachTo: document.body,
      props: {
        rows: sectionRows('s', 'Section', [{ key: 'expiry', label: 'Expiry', editor: 'month' }]),
        read: (key: string) => state[key],
        onChange: (key: string, next: unknown) => {
          changes.push([key, next]);
          state[key] = next;
        },
      },
    });
    return { wrapper, changes, state };
  }

  it('shows a stored month as `Mar 2027`, opens with that face, and keeps a typed `3/28` as the 1st of the month', async () => {
    const { wrapper, changes } = mountMonth('2027-03-01');
    expect(wrapper.get('[data-setting="expiry"]').text()).toContain('Mar 2027');
    const input = await typeInto(wrapper, '3/28');
    expect(input.dataset.opened).toBe('Mar 2027');
    expect(changes).toEqual([['expiry', '2028-03-01']]);
    await nextTick();
    expect(wrapper.get('[data-setting="expiry"]').text()).toContain('Mar 2028');
    wrapper.unmount();
  });

  it('text that is not a month changes nothing; emptied, it is cleared to null', async () => {
    const { wrapper, changes } = mountMonth('2027-03-01');
    await typeInto(wrapper, '13/2027');
    expect(changes).toEqual([]);
    await typeInto(wrapper, '');
    expect(changes).toEqual([['expiry', null]]);
    wrapper.unmount();
  });

  const months = () => [...document.querySelectorAll<HTMLButtonElement>('.desk-calendar-pop .desk-calendar-months button')];
  const key = (input: HTMLInputElement, name: string) => input.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));

  it('the calendar mark (a button, month rows only) opens the editor on the twelve months of the stored year; a month picked is kept as its 1st', async () => {
    const changes: Array<[string, unknown]> = [];
    const state = reactive<Record<string, unknown>>({ made: '2026-09-01', note: 'x', due: '2026-12-18' });
    const wrapper = mount(DeskSettingsGrid, {
      attachTo: document.body,
      props: {
        rows: sectionRows('s', 'Section', [
          { key: 'made', label: 'Manufactured', editor: 'month' },
          { key: 'note', label: 'Note', editor: 'text' },
          { key: 'due', label: 'Due', editor: 'date' },
        ]),
        read: (k: string) => state[k],
        onChange: (k: string, next: unknown) => {
          changes.push([k, next]);
          state[k] = next;
        },
      },
    });
    // Decoys: a text and a date row show no month mark.
    expect(wrapper.findAll('[data-setting="note"] .desk-affix, [data-setting="due"] [data-desk-action="due-pick-date"]')).toHaveLength(0);
    const mark = wrapper.get('[data-setting="made"] button.desk-affix');
    expect(mark.attributes('data-desk-action')).toBe('made-pick-date');
    await mark.trigger('mousedown');
    await flushPromises();
    expect(months().map((b) => b.textContent?.trim())).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
    expect(document.querySelector('.desk-calendar-pop .desk-calendar-head strong')?.textContent).toBe('2026');
    expect(months().find((b) => b.classList.contains('on'))?.textContent?.trim()).toBe('Sep');
    months()[0]!.click();
    await nextTick();
    const input = wrapper.get<HTMLInputElement>('[data-setting="made"] input').element;
    key(input, 'Enter');
    await flushPromises();
    expect(changes).toEqual([['made', '2026-01-01']]);
    expect(wrapper.get('[data-setting="made"]').text()).toContain('Jan 2026');
    wrapper.unmount();
  });

  it('F4 opens the calendar on the month typed; Right, Down, PageDown move a month, three, a year (Mar 2027 to Jul 2028); Escape closes it, Enter keeps the month', async () => {
    const { wrapper, changes } = mountMonth('');
    const grid = wrapper.element.querySelector('.table-content') ?? wrapper.element;
    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await nextTick();
    const input = wrapper.get<HTMLInputElement>('[data-setting="expiry"] input').element;
    input.value = '03/2027';
    input.dispatchEvent(new Event('input'));
    expect(months(), 'closed until asked').toHaveLength(0);
    key(input, 'F4');
    await flushPromises();
    expect(months().find((b) => b.classList.contains('on'))?.textContent?.trim()).toBe('Mar');
    for (const name of ['ArrowRight', 'ArrowDown', 'PageDown']) key(input, name);
    await nextTick();
    expect(input.value).toBe('Jul 2028');
    expect(document.querySelector('.desk-calendar-pop .desk-calendar-head strong')?.textContent).toBe('2028');
    key(input, 'Escape');
    await nextTick();
    expect(months(), 'Escape closes the calendar, the editor stays').toHaveLength(0);
    expect(changes).toEqual([]);
    key(input, 'Enter');
    await flushPromises();
    expect(changes).toEqual([['expiry', '2028-07-01']]);
    wrapper.unmount();
  });
});

describe('settings sheet automation rows', () => {
  it('each row reports what the testkit row view declares: label, editor, value, shown, required, readonly, hint, options, issue', async () => {
    const { configureDesk } = await import('../src/host');
    const { liveDeskNodes } = await import('../src/automation/registry');
    configureDesk({ presets: {}, presetLabels: [], defaultPreset: '', label: (id) => id, automation: { enabled: () => true } as never });
    const wrapper = mount(DeskSettingsGrid, {
      attachTo: document.body,
      props: {
        rows: sectionRows('s', 'Section', [
          { key: 'on', label: 'On', editor: 'check' },
          { key: 'kind', label: 'Kind', editor: 'select', readonly: true, hint: 'locked', options: [{ label: 'A', value: 'a' }] },
        ]),
        read: (key: string) => (key === 'on' ? true : 'a'),
      },
    });
    await nextTick();
    const sheet = liveDeskNodes().find((node) => node.kind === 'settings');
    const rows = (sheet?.spec.read?.({} as never) as { rows: DeskSettingsRowView[] }).rows;
    const byKey = Object.fromEntries(rows.map((row) => [row.key, row]));
    expect(byKey.on).toMatchObject({ label: 'On', editor: 'check', value: true, readonly: false, required: false });
    expect(byKey.kind).toMatchObject({ label: 'Kind', editor: 'select', value: 'a', readonly: true, hint: 'locked', options: ['A'] });
    wrapper.unmount();
  });
});
