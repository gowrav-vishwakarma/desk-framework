import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import DeskFilterPanel from '../src/filter/DeskFilterPanel.vue';
import type { DeskFilterSpec, DeskFilterValues } from '../src/filter/types';
import { commitEditorsBefore, commitOpenEditors, registerOpenEditor } from '../src/form/openEditors';
import DeskField from '../src/form/DeskField.vue';
import DeskForm from '../src/form/DeskForm.vue';
import DeskGrid from '../src/grid/DeskGrid.vue';
import DeskSettingsGrid from '../src/grid/DeskSettingsGrid.vue';
import { singleSettingRow } from '../src/grid/settings';
import { configureDesk } from '../src/host';
import { loadDeskKeymap } from '../src/keys/deskKeymap';
import { installDeskKeys } from '../src/keys/dispatcher';
import { provideDeskLayer } from '../src/keys/useDeskLayer';

describe('desk open editors', () => {
  it('writes every open editor, and none after it is released', () => {
    const grid = vi.fn();
    const header = vi.fn();
    const releaseGrid = registerOpenEditor(grid);
    const releaseHeader = registerOpenEditor(header);
    commitOpenEditors();
    expect(grid).toHaveBeenCalledTimes(1);
    expect(header).toHaveBeenCalledTimes(1);
    releaseGrid();
    releaseHeader();
    commitOpenEditors();
    expect(grid).toHaveBeenCalledTimes(1);
  });

  it('writes before save or OK, and leaves the editor alone for cancel, close and moves', () => {
    const commit = vi.fn();
    const release = registerOpenEditor(commit);
    commitEditorsBefore(['action-save', 'action-save-form']);
    expect(commit).toHaveBeenCalledTimes(1);
    commitEditorsBefore(['settlement-config']);
    expect(commit).toHaveBeenCalledTimes(2);
    commitEditorsBefore(['action-cancel']);
    commitEditorsBefore(['dialog-close']);
    commitEditorsBefore(['desk-move-down']);
    commitEditorsBefore(['desk-tab-next']);
    expect(commit).toHaveBeenCalledTimes(2);
    release();
  });

  it('keeps going when one editor throws', () => {
    const bad = registerOpenEditor(() => {
      throw new Error('broken');
    });
    const good = vi.fn();
    const releaseGood = registerOpenEditor(good);
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    commitOpenEditors();
    expect(good).toHaveBeenCalledTimes(1);
    spy.mockRestore();
    bad();
    releaseGood();
  });
});

enableAutoUnmount(afterEach);

/** Ctrl+S (or OK) while the last thing typed is still in its box: what is saved is what the box shows. */
describe('a date or month typed without Enter is written by Ctrl+S', () => {
  let uninstall: () => void = () => undefined;
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class { observe(): void {} unobserve(): void {} disconnect(): void {} });
    configureDesk({ presets: {}, presetLabels: [], defaultPreset: '', label: (id) => id, extraBindings: { 'action-save': ['ctrl', 's'], 'action-filter': ['ctrl', 'f'] } });
    loadDeskKeymap(null);
    uninstall = installDeskKeys();
  });
  afterEach(() => {
    uninstall();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  async function press(init: KeyboardEventInit): Promise<void> {
    (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
    await flushPromises();
  }

  /** As a person types: the first key opens a grid cell, the rest go into its box. */
  async function type(text: string): Promise<void> {
    for (const char of text) {
      if (document.activeElement instanceof HTMLInputElement) {
        const box = document.activeElement;
        const whole = box.selectionStart === 0 && box.selectionEnd === box.value.length;
        box.value = whole ? char : box.value + char;
        box.dispatchEvent(new Event('input', { bubbles: true }));
        await flushPromises();
      } else await press({ key: char });
    }
  }
  const save = () => press({ key: 's', code: 'KeyS', ctrlKey: true });

  /** A page whose Ctrl+S keeps what `read` gives at that moment. */
  function page(render: () => ReturnType<typeof h>, read: () => unknown) {
    const saved: unknown[] = [];
    mount(
      defineComponent({
        setup() {
          const root = ref<HTMLElement | null>(null);
          provideDeskLayer({ root, disableInitialFocus: () => true, handlers: { 'action-save': () => void saved.push(read()) } });
          return () => h('div', { ref: root }, [render()]);
        },
      }),
      { attachTo: document.body },
    );
    return saved;
  }

  it.each([
    ['date', '01122026', '2026-12-01'],
    ['month', '03/2027', '2027-03-01'],
  ] as const)('settings row, %s', async (editor, text, stored) => {
    const value = ref<unknown>('2026-04-01');
    const saved = page(
      () =>
        h(DeskSettingsGrid, {
          fieldId: 'rows',
          initial: true,
          rows: [singleSettingRow('from', { key: 'from', label: 'From', editor })],
          read: () => value.value,
          onChange: (_key: string, next: unknown) => (value.value = next),
        }),
      () => value.value,
    );
    await flushPromises();
    document.querySelector<HTMLElement>('[data-desk-field="rows"]')?.focus();
    await flushPromises();
    await type(text);
    await save();
    expect(saved).toEqual([stored]);
  });

  it.each([
    ['date', '01122026', '2026-12-01'],
    ['month', '03/2027', '2027-03-01'],
  ] as const)('item grid cell, %s', async (editor, text, stored) => {
    const rows = ref<Record<string, unknown>[]>([{ id: 1, on: '2026-04-01' }]);
    const saved = page(
      () => h(DeskGrid, { mode: 'entry', rows: rows.value as never, columns: [{ id: 'on', header: 'On', width: 120, editor }], 'onUpdate:rows': (next: unknown) => (rows.value = next as never) } as never),
      () => rows.value[0]?.on,
    );
    await flushPromises();
    document.querySelector('td[data-cell="0-0"]')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    await flushPromises();
    await type(text);
    await save();
    document.querySelector('td[data-cell="0-0"]')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    await flushPromises();
    await type('99');
    await save();
    expect(saved).toEqual([stored, stored]);
  });

  it('form field, date', async () => {
    const value = ref<string | null>('2026-04-01');
    const saved = page(
      () => h(DeskForm, { onSave: () => undefined }, () => h(DeskField, { label: 'Bill date', fieldId: 'billDate', kind: 'date', modelValue: value.value, 'onUpdate:modelValue': (next: unknown) => (value.value = next as string) } as never)),
      () => value.value,
    );
    await flushPromises();
    document.querySelector<HTMLInputElement>('#billDate')?.focus();
    await flushPromises();
    await type('01122026');
    await save();
    expect(saved).toEqual(['2026-12-01']);
  });

  it('report filter: Ctrl+F, a date, Ctrl+S applies that date; text that is no date leaves the old one', async () => {
    const spec: DeskFilterSpec = {
      fields: [
        { key: 'from', label: 'From', editor: 'date' },
        { key: 'to', label: 'To', editor: 'date' },
      ],
      defaults: () => ({ from: '', to: '' }),
      phrases: [],
    };
    const values = ref<DeskFilterValues>({ from: '2026-04-01', to: '2026-12-25' });
    page(() => h(DeskFilterPanel, { spec: spec as never, values: values.value, 'onUpdate:values': (next: DeskFilterValues) => (values.value = next) } as never), () => null);
    await flushPromises();
    for (const [text, from] of [['01122026', '2026-12-01'], ['99', '2026-12-01']] as const) {
      await press({ key: 'f', code: 'KeyF', ctrlKey: true });
      document.querySelector<HTMLElement>('[data-desk-field="desk-filter"]')?.focus();
      await flushPromises();
      await type(text);
      await save();
      expect(values.value).toEqual({ from, to: '2026-12-25' });
    }
  });
});
