import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DeskLookupBox from '../src/form/DeskLookupBox.vue';
import { configureDesk } from '../src/host';

/**
 * A search typed before a pick must not run after it: a person who types, picks a row already shown and moves on to
 * the next cell had the list open again behind them (its debounced search still due), and the next cell lost its
 * typing. The pick, and closing the box, drop it.
 */
const groups = [
  { id: 1, name: 'Sundry Debtors' },
  { id: 2, name: 'Sundry Creditors' },
];
const asked: string[] = [];

function box(answersIn = 0) {
  configureDesk({
    presets: {},
    presetLabels: [],
    defaultPreset: '',
    label: (id) => id,
    searchLookup: async (_lookup, query) => {
      asked.push(query);
      if (answersIn) await new Promise((resolve) => setTimeout(resolve, answersIn));
      return groups.filter((g) => g.name.toLowerCase().includes(query.toLowerCase()));
    },
  });
  return mount(DeskLookupBox, {
    props: { modelValue: '', variant: 'grid', lookup: { labelKey: 'name', valueKey: 'id', columns: [{ id: 'name', header: 'Group', field: 'name' }], minChars: 1 } },
    attachTo: document.body,
  });
}

async function type(wrapper: ReturnType<typeof box>, text: string): Promise<void> {
  const input = wrapper.get('input');
  (input.element as HTMLInputElement).value = text;
  await input.trigger('input');
}

afterEach(() => {
  vi.useRealTimers();
  asked.length = 0;
  configureDesk({ presets: {}, presetLabels: [], defaultPreset: '', label: (id) => id });
});

describe('a pick drops the search typed before it', () => {
  it('no search runs after the pick, and the list stays closed', async () => {
    vi.useFakeTimers();
    const wrapper = box();
    await type(wrapper, 'Sundry');
    await vi.advanceTimersByTimeAsync(250);
    expect(asked).toEqual(['Sundry']);
    // More typed (a search due in 200 ms), then a row already shown is picked at once.
    await type(wrapper, 'Sundry Debtors');
    (wrapper.vm as unknown as { automationPick: (hit: Record<string, unknown>) => void }).automationPick(groups[0]!);
    await vi.advanceTimersByTimeAsync(500);
    await flushPromises();
    expect(asked).toEqual(['Sundry']);
    expect((wrapper.vm as unknown as { automationList: () => { open: boolean } }).automationList().open).toBe(false);
    expect(wrapper.emitted('pick')?.[0]).toEqual([groups[0]]);
    wrapper.unmount();
  });

  it('closing the box drops a search still due', async () => {
    vi.useFakeTimers();
    const wrapper = box();
    await type(wrapper, 'Sun');
    wrapper.unmount();
    await vi.advanceTimersByTimeAsync(500);
    expect(asked).toEqual([]);
  });
});

describe('Enter pressed faster than the list answers', () => {
  const enter = (wrapper: ReturnType<typeof box>) => wrapper.get('input').trigger('keydown', { key: 'Enter' });
  const wait = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
    await flushPromises();
  };

  it('picks the row of what was typed, not the one the list still showed (a cashier picked the customer before)', async () => {
    vi.useFakeTimers();
    const wrapper = box();
    await type(wrapper, 'Sundry');
    await wait(250);
    await type(wrapper, 'Sundry Creditors');
    await enter(wrapper);
    await wait(500);
    expect(wrapper.emitted('pick')).toEqual([[groups[1]]]);
    expect(wrapper.emitted('advance')).toEqual([['enter']]);
    expect(asked, 'searched at once, and once').toEqual(['Sundry', 'Sundry Creditors']);
    wrapper.unmount();
  });

  it('a name typed whole is picked wherever the search put it ("Item C" finds "C9 Item A" first, its C too)', async () => {
    vi.useFakeTimers();
    const rows = [{ id: 11, name: 'C9 Item A' }, { id: 12, name: 'C9 Item C' }];
    const wrapper = box();
    configureDesk({ presets: {}, presetLabels: [], defaultPreset: '', label: (id) => id, searchLookup: () => Promise.resolve(rows) });
    await type(wrapper, 'c9 item c');
    await wait(250);
    await enter(wrapper);
    expect(wrapper.emitted('pick')).toEqual([[rows[1]]]);
    wrapper.unmount();
  });

  it('the very first text typed too, before any list is open; Tab at that moment picks nothing of the old list', async () => {
    vi.useFakeTimers();
    const first = box();
    await type(first, 'Creditors');
    await enter(first);
    await wait(500);
    expect(first.emitted('pick')).toEqual([[groups[1]]]);
    first.unmount();

    const tabbed = box();
    await type(tabbed, 'Sundry');
    await wait(250);
    await type(tabbed, 'Sundry Creditors');
    await tabbed.get('input').trigger('keydown', { key: 'Tab' });
    await wait(500);
    expect(tabbed.emitted('pick')).toBeUndefined();
    tabbed.unmount();
  });

  it('typed on, or left with Escape, the waiting Enter is dropped; nothing found picks nothing', async () => {
    vi.useFakeTimers();
    const wrapper = box(100);
    await type(wrapper, 'Debtors');
    await enter(wrapper);
    await type(wrapper, 'Sundry');
    await wait(500);
    await type(wrapper, 'Creditors');
    await enter(wrapper);
    await wrapper.get('input').trigger('keydown', { key: 'Escape' });
    await wait(500);
    await type(wrapper, 'Nobody');
    await enter(wrapper);
    await wait(500);
    expect(wrapper.emitted('pick')).toBeUndefined();
    wrapper.unmount();
  });
});

describe('the list says what it answers', () => {
  /*
   * `data-query` is the text the shown rows answer and `data-loading` is true while a search runs: an Enter during a
   * search waits for its answer, and automation (the testkit's deskPickInCell) picks only once the list answers what was typed.
   */
  it('data-query follows the answered search; data-loading is true while it runs', async () => {
    vi.useFakeTimers();
    let release: (() => void) | null = null;
    configureDesk({
      presets: {},
      presetLabels: [],
      defaultPreset: '',
      label: (id) => id,
      searchLookup: (_lookup, query) =>
        new Promise((resolve) => {
          release = () => resolve(groups.filter((g) => g.name.toLowerCase().includes(query.toLowerCase())));
        }),
    });
    const wrapper = mount(DeskLookupBox, {
      props: { modelValue: '', variant: 'grid', lookup: { labelKey: 'name', valueKey: 'id', columns: [{ id: 'name', header: 'Group', field: 'name' }], minChars: 1 } },
      attachTo: document.body,
    });
    await type(wrapper, 'Debtors');
    await vi.advanceTimersByTimeAsync(250);
    const list = () => document.body.querySelector('.desk-suggest') as HTMLElement;
    expect(list().getAttribute('data-loading')).toBe('true');
    release!();
    await flushPromises();
    expect({ query: list().getAttribute('data-query'), loading: list().getAttribute('data-loading') }).toEqual({ query: 'Debtors', loading: 'false' });
    wrapper.unmount();
  });
});

describe('clearAfterPick on a multiple pick (aliases, tags)', () => {
  function tags(clearAfterPick: boolean) {
    configureDesk({
      presets: {},
      presetLabels: [],
      defaultPreset: '',
      label: (id) => id,
      // Each row is what was typed.
      searchLookup: async (_lookup, query) => (query.trim() ? [{ id: query.trim(), alias: query.trim() }] : []),
    });
    return mount(DeskLookupBox, {
      props: { modelValue: '', variant: 'form', multiple: true, lookup: { labelKey: 'alias', valueKey: 'alias', columns: [{ id: 'alias', header: 'Alias', field: 'alias' }], minChars: 0, clearAfterPick } },
      attachTo: document.body,
    });
  }

  it('empties the box after each pick, so a second value is typed fresh; without it the search stays, selected', async () => {
    vi.useFakeTimers();
    const cleared = tags(true);
    await type(cleared, 'ALONE');
    await vi.advanceTimersByTimeAsync(250);
    await cleared.get('input').trigger('keydown', { key: 'Enter' });
    expect(cleared.emitted('toggle')?.[0]).toEqual([{ id: 'ALONE', alias: 'ALONE' }]);
    expect((cleared.get('input').element as HTMLInputElement).value).toBe('');
    await type(cleared, 'ALTWO');
    await vi.advanceTimersByTimeAsync(250);
    await cleared.get('input').trigger('keydown', { key: 'Enter' });
    expect(cleared.emitted('toggle')?.[1]).toEqual([{ id: 'ALTWO', alias: 'ALTWO' }]);
    cleared.unmount();

    const kept = tags(false);
    await type(kept, 'ALONE');
    await vi.advanceTimersByTimeAsync(250);
    await kept.get('input').trigger('keydown', { key: 'Enter' });
    const input = kept.get('input').element as HTMLInputElement;
    expect(input.value).toBe('ALONE');
    // The search stays for more picks, selected: the next name typed replaces it (a second record was searched as
    // "ALONE" + the new text and found nothing: Ankpal auto-tester c2/12-1).
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 'ALONE'.length]);
    kept.unmount();
  });
});

describe("a column's hint", () => {
  it("is its cell's hover text (a total's breakdown); a row without one has no title", async () => {
    vi.useFakeTimers();
    const rows = [{ id: 1, name: 'Sundry Debtors', stock: { total: 5, where: 'Main 3, Cold 2' } }, { id: 2, name: 'Sundry Creditors', stock: { total: 0 } }];
    configureDesk({ presets: {}, presetLabels: [], defaultPreset: '', label: (id) => id, searchLookup: async () => rows });
    const hint = (row: Record<string, unknown>) => (row.stock as { where?: string }).where ?? '';
    const wrapper = mount(DeskLookupBox, {
      props: { modelValue: '', variant: 'grid', lookup: { labelKey: 'name', valueKey: 'id', columns: [{ id: 'name', header: 'Group', field: 'name' }, { id: 'stock', header: 'Stock', field: 'stock.total', hint }], minChars: 1 } },
      attachTo: document.body,
    });
    await type(wrapper, 'Sundry');
    await vi.advanceTimersByTimeAsync(250);
    await flushPromises();
    const cells = [...document.querySelectorAll('tr.hit td')].map((td) => [td.textContent?.trim(), td.getAttribute('title')]);
    expect(cells).toEqual([['Sundry Debtors', null], ['5', 'Main 3, Cold 2'], ['Sundry Creditors', null], ['0', null]]);
    wrapper.unmount();
  });
});

describe('a value deleted from a box', () => {
  const field = (blank: boolean) => {
    box().unmount();
    return mount(DeskLookupBox, {
      props: { modelValue: 'Sundry Debtors', lookup: { labelKey: 'name', valueKey: 'id', columns: [{ id: 'name', header: 'Group', field: 'name' }], minChars: 0, ...(blank ? { blank: true } : {}) } },
      attachTo: document.body,
    });
  };
  const leave = {
    // The focus goes on with Tab (the page's own work), so the box is left too.
    Tab: async (wrapper: ReturnType<typeof field>) => {
      await wrapper.get('input').trigger('keydown', { key: 'Tab' });
      (wrapper.get('input').element as HTMLInputElement).blur();
      await wrapper.get('input').trigger('blur');
    },
    Enter: (wrapper: ReturnType<typeof field>) => wrapper.get('input').trigger('keydown', { key: 'Enter' }),
    click: (wrapper: ReturnType<typeof field>) => wrapper.get('input').trigger('blur'),
  };
  for (const [how, go] of Object.entries(leave)) {
    it(`and left by ${how}: cleared where the list offers "---", kept where it does not`, async () => {
      vi.useFakeTimers();
      for (const [blank, left] of [[true, ''], [false, 'Sundry Debtors']] as const) {
        const wrapper = field(blank);
        await type(wrapper, '');
        await vi.advanceTimersByTimeAsync(500);
        await flushPromises();
        await go(wrapper);
        await vi.advanceTimersByTimeAsync(500);
        await flushPromises();
        expect([(wrapper.emitted('update:modelValue')?.at(-1) ?? ['Sundry Debtors'])[0], (wrapper.get('input').element as HTMLInputElement).value]).toEqual([left, left]);
        wrapper.unmount();
      }
    });
  }
  it('a box only opened and passed keeps its value', async () => {
    vi.useFakeTimers();
    const wrapper = field(true);
    await wrapper.get('input').trigger('keydown', { key: 'ArrowDown' });
    await vi.advanceTimersByTimeAsync(300);
    await leave.click(wrapper);
    await vi.advanceTimersByTimeAsync(300);
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    wrapper.unmount();
  });
});
