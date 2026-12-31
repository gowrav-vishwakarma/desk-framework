import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import DeskGrid from '../src/grid/DeskGrid.vue';
import { createDeskDriver } from '../src/automation/driver';
import { configureDesk, deskHost } from '../src/host';
import DeskCellBlocks from '../src/grid/DeskCellBlocks.vue';
import { blocksText, cellBlocks, cleanLayout, cloneLayout, shippedLayout, wordsText } from '../src/grid/layout/compile';
import type { DeskFieldCatalog } from '../src/grid/layout/types';
import { DESK_TWO_VALUE_LOOKS, twoValueList, twoValueRules, twoValuesOf, type DeskTwoValueLook } from '../src/grid/layout/twoValues';
import DeskGridTwoValues from '../src/grid/layout/DeskGridTwoValues.vue';

const accounts: DeskFieldCatalog = {
  relations: [],
  fields: [
    { key: 'name', label: 'Name', type: 'text' },
    { key: 'status', label: 'Status', type: 'text' },
  ],
  always: ['id'],
};
const columns = [
  { id: 'name', header: 'Name' },
  { id: 'status', header: 'Status' },
];
const statusLook = {
  status: {
    style: { case: 'capitalize' as const },
    rules: [
      { when: 'this = "active"', tone: 'success' as const },
      { when: 'this = "inactive"', tone: 'danger' as const },
      { when: 'alert(1)', tone: 'danger' as const },
    ],
  },
};

describe('letter case and shipped field looks', () => {
  it('Default carries the page field look on that field only, cleaned; a copy keeps it', () => {
    const shipped = shippedLayout(columns, accounts, { fieldLooks: statusLook });
    expect(shipped.columns.map((column) => column.lines)).toEqual([
      [['name']],
      [[{ field: 'status', style: { case: 'capitalize' }, rules: [{ when: 'this = "active"', tone: 'success' }, { when: 'this = "inactive"', tone: 'danger' }] }]],
    ]);
    expect(shippedLayout(columns, accounts).columns[1]?.lines).toEqual([['status']]);
    const copy = cleanLayout({ ...cloneLayout(shipped), id: 'copy', name: 'Copy' }, accounts);
    expect(copy.columns[1]?.lines).toEqual(shipped.columns[1]?.lines);
  });

  it('status reads green when active, red when inactive, plain otherwise; rules and copy see the stored text', () => {
    const status = shippedLayout(columns, accounts, { fieldLooks: statusLook }).columns[1]!;
    const draw = (value: unknown) => cellBlocks(status, { id: 1, status: value }, accounts)[0];
    expect(draw('active')).toEqual({ kind: 'line', spans: [{ text: 'active', tone: 'success', case: 'capitalize' }] });
    expect(draw('inactive')).toEqual({ kind: 'line', spans: [{ text: 'inactive', tone: 'danger', case: 'capitalize' }] });
    expect(draw('blocked')).toEqual({ kind: 'line', spans: [{ text: 'blocked', case: 'capitalize' }] });
    expect(blocksText([draw('active')!])).toBe('active');
  });

  it('cleaning keeps known cases only; the cell carries the class', () => {
    const cleaned = cleanLayout({ id: 'x', name: 'X', kind: 'menu', columns: [{ id: 'status', header: 'S', lines: [[{ field: 'status', style: { case: 'shout' as never } }]] }] }, accounts);
    expect(cleaned.columns[0]?.lines[0]?.[0]).toBe('status');
    const wrapper = mount(DeskCellBlocks, { props: { blocks: [{ kind: 'line', spans: [{ text: 'active', case: 'capitalize' }] }] } });
    expect(wrapper.get('.desk-cell-span').classes()).toContain('is-case-capitalize');
  });

  it('words: a stored code reads as words on screen; copy, rules and the stored text stay as stored', () => {
    expect(['SUB_GROUP', 'LIABILITY', 'major__head', ' DEBIT ', 'BS', 'ūber_düsseldorf'].map(wordsText)).toEqual([
      'Sub Group', 'Liability', 'Major Head', 'Debit', 'Bs', 'Ūber Düsseldorf',
    ]);
    const groups: DeskFieldCatalog = { relations: [], fields: [{ key: 'type', label: 'Type', type: 'text' }], always: ['id'] };
    const type = shippedLayout([{ id: 'type', header: 'Type' }], groups, {
      fieldLooks: { type: { style: { look: 'chip', case: 'words' }, rules: [{ when: 'this = "SUB_GROUP"', tone: 'info' }] } },
    }).columns[0]!;
    const [line] = cellBlocks(type, { id: 1, type: 'SUB_GROUP' }, groups);
    expect(line).toEqual({ kind: 'line', spans: [{ text: 'SUB_GROUP', shown: 'Sub Group', look: 'chip', tone: 'info', case: 'words' }] });
    expect(blocksText([line!])).toBe('SUB_GROUP');
    const wrapper = mount(DeskCellBlocks, { props: { blocks: [line!] } });
    expect(wrapper.get('.desk-cell-span').text()).toBe('Sub Group');
  });

  it('an avatar on worded text takes its initials from the words', () => {
    const groups: DeskFieldCatalog = { relations: [], fields: [{ key: 'type', label: 'Type', type: 'text' }], always: ['id'] };
    const type = shippedLayout([{ id: 'type', header: 'Type' }], groups, { fieldLooks: { type: { style: { look: 'avatar', case: 'words' } } } }).columns[0]!;
    expect(cellBlocks(type, { id: 1, type: 'SUB_GROUP' }, groups)[0]).toMatchObject({ spans: [{ avatar: { initials: 'SG' } }] });
  });

  it('an avatar is small unless medium or large is asked; a size without the avatar look or an unknown one is dropped', () => {
    const drawn = (style: Record<string, unknown>) => {
      const name = shippedLayout(columns, accounts, { fieldLooks: { name: { style } } }).columns[0]!;
      return cellBlocks(name, { id: 1, name: 'Ravi Kumar', status: 'active' }, accounts)[0];
    };
    expect(drawn({ look: 'avatar' })).toEqual({ kind: 'line', spans: [{ text: 'Ravi Kumar', look: 'avatar', avatar: { initials: 'RK', hue: expect.any(Number) } }] });
    expect(drawn({ look: 'avatar', avatarSize: 'small' })).toEqual(drawn({ look: 'avatar' }));
    expect(drawn({ look: 'avatar', avatarSize: 'medium' })).toMatchObject({ spans: [{ avatar: { initials: 'RK', size: 'medium' } }] });
    expect(drawn({ look: 'avatar', avatarSize: 'large' })).toMatchObject({ spans: [{ avatar: { initials: 'RK', size: 'large' } }] });
    expect(drawn({ look: 'avatar', avatarSize: 'huge' })).toEqual(drawn({ look: 'avatar' }));
    expect(drawn({ look: 'chip', avatarSize: 'large' })).toEqual({ kind: 'line', spans: [{ text: 'Ravi Kumar', look: 'chip' }] });
    const name = shippedLayout(columns, accounts, { fieldLooks: { name: { style: { look: 'avatar', avatarSize: 'large' } } } }).columns[0]!;
    const wrapper = mount(DeskCellBlocks, { props: { blocks: cellBlocks(name, { id: 1, name: 'Ravi Kumar' }, accounts) } });
    expect(wrapper.get('.desk-cell-avatar').classes()).toEqual(['desk-cell-avatar', 'is-large']);
    expect(blocksText(cellBlocks(name, { id: 1, name: 'Ravi Kumar' }, accounts))).toBe('Ravi Kumar');
  });
});

describe('two values: any positive values, a ready look, ordinary rules', () => {
  const flags: DeskFieldCatalog = {
    relations: [],
    fields: [
      { key: 'isPan', label: 'PAN', type: 'boolean' },
      { key: 'state', label: 'State', type: 'text' },
    ],
    always: ['id'],
  };
  const draw = (key: 'isPan' | 'state', look: DeskTwoValueLook, positives: string[], value: unknown) => {
    const layout = shippedLayout([{ id: key, header: key }], flags, { fieldLooks: { [key]: { rules: twoValueRules(look, positives) } } });
    return cellBlocks(layout.columns[0]!, { id: 1, [key]: value }, flags)[0];
  };

  it('a Yes / No field: tick for Yes, blank for No, nothing for an empty value; copy reads Yes and No', () => {
    const yes = draw('isPan', 'tick-only', ['Yes'], true)!;
    const no = draw('isPan', 'tick-only', ['Yes'], false)!;
    expect(yes).toEqual({ kind: 'line', spans: [{ text: 'Yes', shown: '', tone: 'success', icon: 'check' }] });
    expect(no).toEqual({ kind: 'line', spans: [{ text: 'No', shown: '' }] });
    expect([blocksText([yes]), blocksText([no])]).toEqual(['Yes', 'No']);
    expect(draw('isPan', 'tick-only', ['Yes'], null)).toBeUndefined();
    const wrapper = mount(DeskCellBlocks, { props: { blocks: [yes] } });
    expect(wrapper.find('.desk-cell-icon.is-check').exists()).toBe(true);
    expect(wrapper.get('.desk-cell-span').text()).toBe('');
  });

  it('any values count as positive (active, Y, true); every other value is the other side', () => {
    const positives = twoValueList(' active , Y,, true, active ');
    expect(positives).toEqual(['active', 'Y', 'true']);
    expect(['active', 'Y', 'true', 'inactive', 'N'].map((value) => draw('state', 'ticks', positives, value)?.kind === 'line' && (draw('state', 'ticks', positives, value) as { spans: { icon?: string }[] }).spans[0]!.icon)).toEqual([
      'check', 'check', 'check', 'cross', 'cross',
    ]);
    expect(draw('state', 'chips', positives, 'inactive')).toEqual({ kind: 'line', spans: [{ text: 'inactive', look: 'chip', tone: 'danger' }] });
    expect(draw('state', 'dots', positives, 'active')).toEqual({ kind: 'line', spans: [{ text: 'active', tone: 'success', icon: 'dot' }] });
  });

  it('every look writes two rules that survive cleaning, positives quoted safely; none without positives', () => {
    for (const { value } of DESK_TWO_VALUE_LOOKS) {
      const rules = twoValueRules(value, ['Yes', 'say "hi"']);
      expect(rules, value).toHaveLength(2);
      const layout = cleanLayout({ id: 'x', name: 'X', kind: 'menu', columns: [{ id: 'state', header: 'S', lines: [[{ field: 'state', rules }]] }] }, flags);
      expect(layout.columns[0]!.lines[0]![0], value).toMatchObject({ rules: rules.map((rule) => expect.objectContaining({ when: rule.when })) });
    }
    expect(twoValueRules('ticks', ['say "hi"'])[0]!.when).toBe('this in ("say \\"hi\\"")');
    expect(twoValueRules('ticks', [])).toEqual([]);
  });
});

describe('row spacing', () => {
  it('a layout keeps comfortable or roomy, drops anything else; Default ships it and a copy keeps it', () => {
    const base = { id: 'x', name: 'X', kind: 'menu' as const, columns: [{ id: 'name', header: 'N', lines: [['name']] }] };
    expect(cleanLayout({ ...base, spacing: 'roomy' }, accounts).spacing).toBe('roomy');
    expect(cleanLayout({ ...base, spacing: 'huge' as never }, accounts).spacing).toBeUndefined();
    const shipped = shippedLayout(columns, accounts, { spacing: 'comfortable' });
    expect(shipped.spacing).toBe('comfortable');
    expect(cloneLayout(shipped).spacing).toBe('comfortable');
    expect(shippedLayout(columns, accounts).spacing).toBeUndefined();
  });
});

describe('two values: a saved layout opens with its values again', () => {
  const flags: DeskFieldCatalog = { relations: [], fields: [{ key: 'state', label: 'State', type: 'text' }, { key: 'isPan', label: 'PAN', type: 'boolean' }], always: ['id'] };
  const saved = (rules: ReturnType<typeof twoValueRules>) => {
    const layout = cleanLayout({ id: 'x', name: 'X', kind: 'menu', columns: [{ id: 'state', header: 'S', lines: [[{ field: 'state', rules }]] }] }, flags);
    const stored = JSON.parse(JSON.stringify(layout)) as typeof layout; // as the layout store keeps it
    const part = stored.columns[0]!.lines[0]![0] as { rules?: ReturnType<typeof twoValueRules> };
    return part.rules ?? [];
  };

  it('every look and its positive values read back from the saved rules, quotes and all', () => {
    for (const { value } of DESK_TWO_VALUE_LOOKS) {
      expect(twoValuesOf(saved(twoValueRules(value, ['active', 'Y', 'say "hi"']))), value).toEqual({ look: value, positives: ['active', 'Y', 'say "hi"'] });
    }
  });

  it('rules not written by Two values (edited, one rule, a third rule) read as none', () => {
    const rules = twoValueRules('ticks', ['Yes']);
    expect(twoValuesOf(undefined)).toBeNull();
    expect(twoValuesOf([rules[0]!])).toBeNull();
    expect(twoValuesOf([...rules, { when: 'this = "x"', tone: 'info' }])).toBeNull();
    expect(twoValuesOf([{ ...rules[0]!, tone: 'info' }, rules[1]!])).toBeNull();
    expect(twoValuesOf([rules[0]!, { ...rules[1]!, when: 'this = "No"' }])).toBeNull();
  });

  it('the designer section opens prefilled with the saved values and look; another field starts afresh', async () => {
    const wrapper = mount(DeskGridTwoValues, { props: { fieldKey: 'state', boolean: false, rules: saved(twoValueRules('dots', ['active', 'Y'])) } });
    expect(wrapper.get('details').attributes('open')).toBeDefined();
    expect((wrapper.get('[data-desk-field="grid-layout-two-values"]').element as HTMLInputElement).value).toBe('active, Y');
    expect(wrapper.text()).toContain('applied');
    await wrapper.get('[data-desk-field="grid-layout-two-values-apply"]').trigger('click');
    expect(wrapper.emitted('update:rules')![0]![0]).toEqual(twoValueRules('dots', ['active', 'Y']));
    await wrapper.setProps({ fieldKey: 'isPan', boolean: true, rules: [] });
    expect((wrapper.get('[data-desk-field="grid-layout-two-values"]').element as HTMLInputElement).value).toBe('Yes');
    expect(wrapper.get('details').attributes('open')).toBeUndefined();
    await wrapper.get('[data-desk-field="grid-layout-two-values-apply"]').trigger('click');
    expect(wrapper.emitted('update:rules')![1]![0]).toEqual(twoValueRules('tick-only', ['Yes']));
  });
});

describe('what a reader sees in a cell', () => {
  it('a dropdown cell reads its option label, as on screen; its value stays the stored one', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    const before = deskHost();
    configureDesk({ ...before, automation: { ...before.automation, enabled: () => true } });
    const options = [{ value: 'Y', label: 'Yes' }, { value: 'N', label: 'No' }];
    const wrapper = mount(DeskGrid, { props: { mode: 'entry', fieldId: 'lines', rows: [{ id: 1, rcm: 'Y', note: 'Rent' }], columns: [{ id: 'rcm', header: 'RCM', editor: 'select', options }, { id: 'note', header: 'Note' }] }, attachTo: document.body });
    await flushPromises();
    try {
      const read = createDeskDriver().read('grid:lines') as { rows: Array<{ cells: Record<string, { value: unknown; shown: string }> }> };
      expect(read.rows[0]!.cells.rcm).toMatchObject({ value: 'Y', shown: 'Yes' });
      expect(read.rows[0]!.cells.note).toMatchObject({ value: 'Rent', shown: 'Rent' });
    } finally {
      wrapper.unmount();
      configureDesk(before);
    }
  });
});
