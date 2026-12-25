import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DeskGrid from '../src/grid/DeskGrid.vue';
import type { DeskColumn } from '../src/grid/types';
import { configureDesk, deskHost } from '../src/host';

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
const host = deskHost();
enableAutoUnmount(afterEach);

const COLUMNS: DeskColumn[] = [
  { id: 'pick', header: 'Pick', width: 60, pick: true },
  { id: 'number', header: 'Number', width: 100 },
  { id: 'party', header: 'Party', width: 100 },
  { id: 'total', header: 'Total', width: 100, type: 'number' },
  { id: 'note', header: 'Note', width: 100, defaultHidden: true },
];
let prefs: Map<string, unknown>;

async function grid(more: Record<string, unknown> = {}) {
  const wrapper = mount(DeskGrid, {
    props: { mode: 'list', showFilter: true, storageKey: 'orders', columns: COLUMNS, rows: [{ id: 1, number: 'A', party: 'P', total: 5 }], rowActions: () => [], ...more },
    attachTo: document.body,
  });
  await flushPromises();
  const order = () => wrapper.findAll('th[data-desk-col-id]').map((head) => head.attributes('data-desk-col-id'));
  const head = (id: string) => wrapper.get(`th[data-desk-col-id="${id}"]`);
  /** Button down on `from`, moved to `x` over `over`, up; then the click the browser sends after it. */
  const drag = async (from: Element, x: number, over: Element | null) => {
    document.elementFromPoint = () => over;
    from.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: 0, button: 0 }));
    document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: x }));
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: x }));
    from.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await new Promise((done) => setTimeout(done));
    await flushPromises();
  };
  const menuItem = async (label: string) => {
    if (!wrapper.find('[role="menu"]').exists()) await wrapper.get('th.first-col').trigger('click');
    return wrapper.findAll('[role="menu"] button').find((item) => item.text().endsWith(label))!;
  };
  return { wrapper, order, head, drag, menuItem };
}

describe('the columns a user arranges', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', ResizeObserverStub);
    prefs = new Map();
    configureDesk({
      ...host,
      prefs: {
        read: <T,>(key: string) => Promise.resolve((prefs.get(key) ?? null) as T | null),
        write: (key, value) => {
          prefs.set(key, JSON.parse(JSON.stringify(value)));
          return Promise.resolve();
        },
        readAll: () => Promise.resolve(Object.fromEntries(prefs)),
        replaceAll: () => Promise.resolve(),
      },
    });
  });
  afterEach(() => {
    configureDesk(host);
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('dragging a header moves its column and does not sort; a click sorts; the order comes back', async () => {
    const { wrapper, order, head, drag } = await grid();
    expect(order()).toEqual(['pick', 'number', 'party', 'total']);
    // jsdom has no layout: every header is 0 wide at 0, so the pointer is past the middle of the one it is over.
    await drag(head('number').element, 40, head('party').element);
    expect(order()).toEqual(['pick', 'party', 'number', 'total']);
    expect(wrapper.emitted('sort')).toBeUndefined();
    // The hand shakes a little: still a click.
    await drag(head('number').element, 2, head('total').element);
    expect(wrapper.emitted('sort')).toEqual([['number']]);
    expect(order()).toEqual(['pick', 'party', 'number', 'total']);
    // Pick neither moves nor gives its place.
    await drag(head('pick').element, 40, head('total').element);
    await drag(head('total').element, 40, head('pick').element);
    expect(order()).toEqual(['pick', 'party', 'number', 'total']);
    wrapper.unmount();
    expect((await grid()).order()).toEqual(['pick', 'party', 'number', 'total']);
  });

  it('resizing a column does not sort; the next click does, even right after the grid is gone', async () => {
    const { wrapper, head, drag } = await grid();
    await drag(head('party').get('.desk-col-resize-handle').element, 27, null);
    // 27 screen pixels at the default 90% scale.
    expect(prefs.get('grid-widths:orders')).toEqual({ party: 130 });
    expect(wrapper.emitted('sort')).toBeUndefined();
    await head('party').trigger('click');
    expect(wrapper.emitted('sort')).toEqual([['party']]);
    const clicked = vi.fn();
    const button = document.body.appendChild(document.createElement('button'));
    button.addEventListener('click', clicked);
    wrapper.unmount();
    button.click();
    expect(clicked).toHaveBeenCalledOnce();
  });

  it('Move left / Move right step over the columns on screen', async () => {
    const { order, head } = await grid();
    const step = async (id: string, label: string) => {
      await head(id).trigger('contextmenu');
      const item = [...document.querySelectorAll<HTMLButtonElement>('.desk-header-column-menu button')].find((button) => button.textContent?.trim() === label)!;
      const off = item.disabled;
      item.click();
      await flushPromises();
      return off;
    };
    expect(await step('total', 'Move left')).toBe(false);
    expect(order()).toEqual(['pick', 'number', 'total', 'party']);
    expect(await step('number', 'Move right')).toBe(false);
    expect(order()).toEqual(['pick', 'total', 'number', 'party']);
    expect(await step('total', 'Move left')).toBe(true);
    expect(await step('party', 'Move right')).toBe(true);
    expect(order()).toEqual(['pick', 'total', 'number', 'party']);
  });

  it('Reset columns: off while nothing changed; then shown, order and widths are the page’s again, saved too', async () => {
    const { wrapper, order, head, drag, menuItem } = await grid();
    expect((await menuItem('Reset columns')).attributes('disabled')).toBeDefined();
    await (await menuItem('Party')).trigger('click');
    await (await menuItem('Note')).trigger('click');
    await drag(head('number').element, 40, head('total').element);
    await drag(head('total').get('.desk-col-resize-handle').element, 30, null);
    expect(order()).toEqual(['pick', 'total', 'number', 'note']);
    await (await menuItem('Reset columns')).trigger('click');
    expect(wrapper.find('.desk-grid-menu').exists(), 'the menu closes with it').toBe(false);
    expect(order()).toEqual(['pick', 'number', 'party', 'total']);
    expect((await menuItem('Reset columns')).attributes('disabled')).toBeDefined();
    wrapper.unmount();
    expect((await grid()).order()).toEqual(['pick', 'number', 'party', 'total']);
    expect(prefs.get('grid-widths:orders')).toEqual({});
  });

  it('the ≡ menu closes on a press outside the grid or on its rows, and on ≡ again; a choice in it keeps it open', async () => {
    const { wrapper, menuItem } = await grid();
    const outside = document.body.appendChild(document.createElement('button'));
    const open = () => wrapper.find('[role="menu"]').exists();
    const press = async (node: Element) => {
      node.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      await flushPromises();
    };
    for (const node of [outside, wrapper.get('td[data-cell="0-1"]').element, wrapper.get('th.first-col').element]) {
      await press((await menuItem('Party')).element);
      expect(open()).toBe(true);
      await press(node);
      expect(open()).toBe(false);
    }
  });

  it('columns the page reorders (the layout designer) win over an order dragged before; columns that load late do not lose it', async () => {
    const { wrapper, order, head, drag } = await grid();
    await drag(head('number').element, 40, head('party').element);
    const [pick, number, party, total, note] = COLUMNS as [DeskColumn, DeskColumn, DeskColumn, DeskColumn, DeskColumn];
    await wrapper.setProps({ columns: [pick, number, total] });
    await wrapper.setProps({ columns: COLUMNS });
    expect(order()).toEqual(['pick', 'party', 'number', 'total']);
    await wrapper.setProps({ columns: [pick, total, number, party, note] });
    expect(order()).toEqual(['pick', 'total', 'number', 'party']);
  });

  it('an entry grid, column groups and a grid that remembers nothing do not move columns', async () => {
    for (const more of [{ mode: 'entry' }, { storageKey: '' }, { columns: COLUMNS.map((column) => ({ ...column, group: 'G' })) }]) {
      const { wrapper, order, head, drag } = await grid(more);
      const before = order();
      await drag(head('number').element, 40, head('total').element);
      expect(order(), JSON.stringify(more).slice(0, 40)).toEqual(before);
      wrapper.unmount();
    }
  });
});
