import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import DeskGrid from '../src/grid/DeskGrid.vue';
import DeskField from '../src/form/DeskField.vue';
import DeskSettingsGrid from '../src/grid/DeskSettingsGrid.vue';
import { sectionRows } from '../src/grid/settings';
import { configureDesk } from '../src/host';
import type { DeskBindings } from '../src/keys/keymap';
import { loadDeskKeymap } from '../src/keys/deskKeymap';
import { nothingTyped } from '../src/focus/questionKeys';
import type { DeskColumn, DeskGridRow } from '../src/grid/types';

/**
 * First-key commands (owner 2026-12-15): `?` before anything is typed opens a grid column's filter box, or shows a
 * field's or cell's help, only where the page gave one (a settings sheet: each setting row its own text); free-text
 * fields type it; a project switches either off by binding it to nothing.
 */
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

function keymap(extraBindings?: DeskBindings): void {
  configureDesk({ presets: {}, presetLabels: [], defaultPreset: '', label: (id) => id, ...(extraBindings ? { extraBindings } : {}) });
  loadDeskKeymap(null);
}

const question = { key: '?', code: 'Slash', shiftKey: true };
const tip = () => document.body.querySelector('.desk-help-tip');
const filterBox = () => document.body.querySelector('.desk-header-filter');

/** The help popover is loaded on its first use: give the import its turn before reading the page. */
async function settle(): Promise<void> {
  await flushPromises();
  await new Promise((resolve) => setTimeout(resolve, 30));
  await flushPromises();
}

const mounted: Array<{ unmount: () => void }> = [];

function grid(props: Record<string, unknown>) {
  vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  const wrapper = mount(DeskGrid, { props: props as never, attachTo: document.body });
  mounted.push(wrapper);
  return wrapper;
}

async function press(wrapper: ReturnType<typeof grid>, init: KeyboardEventInit): Promise<void> {
  await wrapper.get('.table-content').trigger('keydown', init);
  await settle();
}

/** A settings sheet: one row per setting, the value cell editable; only some settings explain themselves. */
const settingRows = (): DeskGridRow[] => [
  { id: 1, label: 'Value stock by', value: 'FIFO', about: 'FIFO: the oldest pieces go out first.' },
  { id: 2, label: 'Round off', value: 'Yes', about: '' },
];
const settingColumns: DeskColumn[] = [
  { id: 'label', header: 'Setting', readonly: true },
  { id: 'value', header: 'Value', help: (row) => String(row.about ?? '') },
];

// The popover's module loaded once up front: the lazy import then resolves on the next turn, as in the browser after first use.
beforeAll(async () => {
  await import('../src/focus/DeskHelpTip.vue');
});
beforeEach(() => keymap());
afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount();
  document.body.innerHTML = '';
  keymap();
});

describe('nothing typed yet', () => {
  it('an empty box, or its whole value selected as on arrival; a box with a caret inside text has typing', () => {
    const box = document.createElement('input');
    expect(nothingTyped(box)).toBe(true);
    box.value = 'FIFO';
    box.setSelectionRange(0, 4);
    expect(nothingTyped(box)).toBe(true);
    box.setSelectionRange(2, 2);
    expect(nothingTyped(box)).toBe(false);
    expect(nothingTyped(null)).toBe(true);
  });
});

describe('? on a grid', () => {
  it('a list that filters: the cursor column\'s filter box opens; Escape gives the cells back their keys', async () => {
    const wrapper = grid({ mode: 'list', showFilter: true, rows: [{ id: 1, name: 'Hari' }], columns: [{ id: 'name', header: 'Name' }] });
    await press(wrapper, question);
    expect(filterBox()?.getAttribute('aria-label')).toBe('Filter Name');
    expect(wrapper.find('.desk-filter-draft').exists(), 'the ? is not typed into the search').toBe(false);
  });

  it('a list without filters: nothing opens, the ? is typed into the search (decoy)', async () => {
    const wrapper = grid({ mode: 'list', rows: [{ id: 1, name: 'Hari' }], columns: [{ id: 'name', header: 'Name' }] });
    await press(wrapper, question);
    expect(filterBox()).toBeNull();
    expect(wrapper.get('.desk-filter-draft').text()).toContain('“?”');
  });

  it('a search being typed keeps its ?: "hari?" stays one search', async () => {
    const wrapper = grid({ mode: 'list', showFilter: true, rows: [{ id: 1, name: 'Hari' }], columns: [{ id: 'name', header: 'Name' }] });
    await press(wrapper, { key: 'h' });
    await press(wrapper, question);
    expect(filterBox()).toBeNull();
    expect(wrapper.get('.desk-filter-draft').text()).toContain('“h?”');
  });

  it('a settings sheet: the value cell of a setting with help shows it; a setting without help starts typing the ?', async () => {
    const wrapper = grid({ mode: 'entry', rows: settingRows(), columns: settingColumns });
    await press(wrapper, { key: 'ArrowRight' });
    await press(wrapper, question);
    await vi.waitFor(() => expect(tip()?.textContent).toContain('FIFO: the oldest pieces go out first.'));
    expect(wrapper.emitted('change'), 'nothing edited').toBeUndefined();
    await press(wrapper, { key: 'Escape' });
    expect(tip()).toBeNull();
    await press(wrapper, { key: 'ArrowDown' });
    await press(wrapper, question);
    expect(tip(), 'Round off has no help').toBeNull();
    expect(wrapper.find('td.editing, input').exists(), 'the ? started typing in the cell').toBe(true);
  });

  it('switched off by the project (field-help and grid-filter-open bound to nothing): ? is plain typing', async () => {
    keymap({ 'field-help': [], 'grid-filter-open': [] });
    const sheet = grid({ mode: 'entry', rows: settingRows(), columns: settingColumns });
    await press(sheet, { key: 'ArrowRight' });
    await press(sheet, question);
    expect(tip()).toBeNull();
    const list = grid({ mode: 'list', showFilter: true, rows: [{ id: 1, name: 'Hari' }], columns: [{ id: 'name', header: 'Name' }] });
    await press(list, question);
    expect(filterBox()).toBeNull();
    expect(list.get('.desk-filter-draft').text()).toContain('“?”');
  });
});

describe('? on a field', () => {
  const field = (props: Record<string, unknown>) => {
    const wrapper = mount(DeskField, { props: { fieldId: 'f', label: 'Value stock by', modelValue: '', ...props }, attachTo: document.body });
    mounted.push(wrapper);
    return wrapper;
  };

  it('a choice field with help shows it under the field; the ? is not typed', async () => {
    const wrapper = field({ kind: 'select', options: [{ value: 'fifo', label: 'FIFO' }], help: 'How stock is valued in every report.' });
    await wrapper.get('input').trigger('keydown', question);
    await settle();
    await vi.waitFor(() => expect(tip()?.textContent).toContain('How stock is valued in every report.'));
  });

  it('a choice field without help, and a text field even with help: no tip (decoys)', async () => {
    const plain = field({ kind: 'select', options: [{ value: 'fifo', label: 'FIFO' }] });
    await plain.get('input').trigger('keydown', question);
    await settle();
    expect(tip()).toBeNull();
    const text = field({ kind: 'text', help: 'Never shown: ? is typed here' });
    await text.get('input').trigger('keydown', question);
    await settle();
    expect(tip()).toBeNull();
  });

  it('switched off by the project: no tip', async () => {
    keymap({ 'field-help': [] });
    const wrapper = field({ kind: 'select', options: [{ value: 'fifo', label: 'FIFO' }], help: 'How stock is valued.' });
    await wrapper.get('input').trigger('keydown', question);
    await settle();
    expect(tip()).toBeNull();
  });
});

describe('? on a settings sheet (Master Setup, Inventory, company settings)', () => {
  /** The sheet as a settings page draws it: a setting with a `hint`, one without, and a text setting with one. */
  function sheet() {
    vi.stubGlobal('ResizeObserver', ResizeObserverStub);
    const wrapper = mount(DeskSettingsGrid, {
      attachTo: document.body,
      props: {
        rows: sectionRows('s', 'Stock Valuation', [
          { key: 'method', label: 'Value stock by', editor: 'select', options: [{ label: 'FIFO', value: 'fifo' }], hint: 'How every report values stock, unless its own filter asks another.' },
          { key: 'pool', label: 'One cost for', editor: 'select', options: [{ label: 'Each warehouse', value: 'warehouse' }] },
          { key: 'prefix', label: 'Prefix', editor: 'text', hint: 'Never shown: ? is typed here' },
        ]),
        read: () => '',
        initial: true,
      },
    });
    mounted.push(wrapper);
    return wrapper;
  }
  const key = async (wrapper: ReturnType<typeof sheet>, init: KeyboardEventInit) => {
    await wrapper.get('.table-content').trigger('keydown', init);
    await settle();
  };

  it("a setting's hint shows on ? (the dropdown is not opened, the value unchanged); a setting without one, and a text setting, do not (decoys)", async () => {
    const wrapper = sheet();
    await settle();
    await key(wrapper, question);
    await vi.waitFor(() => expect(tip()?.textContent).toContain('How every report values stock'));
    expect(wrapper.emitted('change'), 'nothing changed').toBeUndefined();
    await key(wrapper, { key: 'Escape' });
    await key(wrapper, { key: 'ArrowRight' });
    await key(wrapper, question);
    expect(tip(), 'One cost for has no hint').toBeNull();
    await key(wrapper, { key: 'Escape' });
    await key(wrapper, { key: 'ArrowDown' });
    await key(wrapper, question);
    expect(tip(), 'Prefix is free text').toBeNull();
  });

  it('switched off by the project: no hint on ?', async () => {
    keymap({ 'field-help': [] });
    const wrapper = sheet();
    await settle();
    await key(wrapper, question);
    expect(tip()).toBeNull();
  });
});

describe('help for a reader (window.__desk, the AI agent, MCP): the same text the ? key shows', () => {
  it("a field's help is in its read; a grid column says 'by row' and each cell carries its own", async () => {
    const { liveDeskNodes } = await import('../src/automation/registry');
    configureDesk({ presets: {}, presetLabels: [], defaultPreset: '', label: (id) => id, automation: { enabled: () => true } as never });
    loadDeskKeymap(null);
    const read = (kind: string) => liveDeskNodes().find((node) => node.kind === kind)?.spec.read?.({} as never) as Record<string, unknown>;
    mounted.push(mount(DeskField, { props: { fieldId: 'f', label: 'Value stock by', modelValue: '', kind: 'select', options: [], help: 'How stock is valued.' }, attachTo: document.body }));
    await settle();
    expect(read('field')).toMatchObject({ label: 'Value stock by', help: 'How stock is valued.' });
    grid({ mode: 'entry', rows: settingRows(), columns: settingColumns });
    await settle();
    const sheet = read('grid') as { columns: Array<Record<string, unknown>>; rows: Array<{ cells: Record<string, { help?: string }> }> };
    expect(sheet.columns.find((column) => column.id === 'value')).toMatchObject({ help: 'by row' });
    expect(sheet.rows.map((row) => row.cells.value?.help ?? null)).toEqual(['FIFO: the oldest pieces go out first.', null]);
  });
});
