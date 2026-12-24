import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import DeskSpotlight from '../src/spotlight/DeskSpotlight.vue';
import { createFuzzySpotlightRanker, withinOneEdit, wordScore } from '../src/spotlight/fuzzyRanker';
import { deskSpotlightBoost, deskSpotlightGroups, deskSpotlightOpen, openDeskSpotlight, type DeskSpotlightItem } from '../src/spotlight/spotlight';
import type { DeskSpotlightEntry } from '../src/spotlight/types';
import { indexBindings, mergeBindings } from '../src/keys/keymap';

const entry = (id: string, label: string, more: Partial<DeskSpotlightEntry> = {}): DeskSpotlightEntry => ({ id, kind: 'page', label, open: () => undefined, ...more });

// A menu the size of a real one in miniature, with decoys that share letters or one word with the queries.
const PAGES: DeskSpotlightItem[] = [
  entry('r-salesman-sales', 'Salesman wise Sales Report', { path: 'Studio Reports / Sales' }),
  entry('r-sales-register', 'Sales Register Report', { path: 'Studio Reports / Sales' }),
  entry('r-salesman-commission', 'Salesman Commission Report', { path: 'Studio Reports / Salesman' }),
  entry('salesman', 'Salesman', { path: 'Masters / Salesman & Commission', about: 'Create and edit salesmen' }),
  entry('r-purchase-register', 'Purchase Register Report', { path: 'Studio Reports / Purchase' }),
  entry('sales-invoice', 'Sales Invoice', { path: 'Sales' }),
  entry('warehouse', 'Warehouse Management', { path: 'Settings', about: 'Create warehouses under a branch', related: ['branches'] }),
  entry('branches', 'Company Setup › Branches', { path: 'Settings', about: 'Create a branch' }),
  entry('software', 'Software Updates', { path: 'Settings' }),
].map((item) => ({ group: 'Pages', entry: item }));
const SETTINGS: DeskSpotlightItem[] = [
  entry('s-valuation-pool', 'Valuation pool', { kind: 'setting', path: 'Settings / Master Setup › Inventory Setup', about: 'Each warehouse, each branch or the whole company' }),
  entry('s-addon-warehouse', 'Warehouse', { kind: 'setting', path: 'Settings / Addon Setup' }),
].map((item) => ({ group: 'Settings', entry: item }));
const ALL = [...PAGES, ...SETTINGS];

function ranked(query: string, options: Parameters<typeof createFuzzySpotlightRanker>[0] = {}): string[] {
  const ranker = createFuzzySpotlightRanker(options);
  ranker.prepare(ALL.map((item) => item.entry));
  return ranker.rank(query, 30).map((hit) => hit.entry.id);
}

describe('desk spotlight: the fuzzy ranker', () => {
  it('finds "sales report man" as the salesman sales report first, the other sales reports after, never purchase', () => {
    const ids = ranked('sales report man');
    expect(ids[0]).toBe('r-salesman-sales');
    expect(ids).toEqual(expect.arrayContaining(['r-sales-register', 'r-salesman-commission']));
    // Missing one of three words: shown after the full matches while the list is short.
    expect(ids).toContain('salesman');
    expect(ids.indexOf('salesman')).toBeGreaterThan(ids.indexOf('r-salesman-commission'));
    // Decoys: one word only ("report", "sales") is not enough.
    expect(ids).not.toContain('r-purchase-register');
    expect(ids).not.toContain('sales-invoice');
  });

  it('finds the warehouse pages and settings by name, description, typo, short letters and synonym; never "software"', () => {
    const exact = ranked('warehouse');
    expect(exact).toEqual(expect.arrayContaining(['warehouse', 's-addon-warehouse', 's-valuation-pool']));
    expect(exact).not.toContain('software');
    // The label counts more than the description: the valuation pool (only its description says warehouse) comes last.
    expect(exact.indexOf('s-valuation-pool')).toBeGreaterThan(exact.indexOf('warehouse'));
    expect(ranked('warehose')).toContain('warehouse');
    expect(ranked('warehos')).toContain('warehouse');
    expect(ranked('whs')).toContain('warehouse');
    expect(ranked('godown')).toEqual([]);
    expect(ranked('godown', { synonyms: { warehouse: ['godown'] } })).toEqual(expect.arrayContaining(['warehouse', 's-addon-warehouse']));
  });

  it('matches across the label’s words and marks the matched letters for bold', () => {
    const ranker = createFuzzySpotlightRanker();
    ranker.prepare([entry('a', 'Sales Man Report')]);
    const [hit] = ranker.rank('salesman', 5);
    expect(hit?.entry.id).toBe('a');
    ranker.prepare([entry('b', 'Salesman wise Sales Report')]);
    const [marked] = ranker.rank('sales report', 5);
    const label = 'Salesman wise Sales Report';
    expect(marked!.marks.map(([start, end]) => label.slice(start, end))).toEqual(['Sales', 'Sales', 'Report']);
  });

  it('puts a starred or lately opened entry first among equal matches', () => {
    const saved = { stars: ['r-sales-register'], recent: [] };
    const ids = ranked('register', { boost: (id) => deskSpotlightBoost(saved, id) });
    expect(ids[0]).toBe('r-sales-register');
    const recent = { stars: [], recent: ['r-purchase-register'] };
    expect(ranked('register', { boost: (id) => deskSpotlightBoost(recent, id) })[0]).toBe('r-purchase-register');
  });

  it('scores words: whole, start, inside, one typo, letters in order', () => {
    expect(wordScore('sales', 'sales')).toBe(1);
    // A plural is the word itself, both ways; a longer ending is not ("warehouseman" is a start, lower).
    expect(wordScore('warehouse', 'warehouses')).toBe(1);
    expect(wordScore('boxes', 'box')).toBe(1);
    expect(wordScore('warehouse', 'warehouseman')).toBe(0.9);
    expect(wordScore('sal', 'salesman')).toBe(0.9);
    expect(wordScore('man', 'salesman')).toBe(0.6);
    expect(wordScore('ledgre', 'ledger')).toBe(0.55);
    expect(wordScore('whs', 'warehouse')).toBe(0.35);
    expect(wordScore('xyz', 'warehouse')).toBe(0);
    expect(withinOneEdit('warehose', 'warehouse')).toBe(true);
    expect(withinOneEdit('wrehose', 'warehouse')).toBe(false);
    expect(withinOneEdit('ledgre', 'ledger')).toBe(true);
    expect(withinOneEdit('lgdeer', 'ledger')).toBe(false);
  });
});

describe('desk spotlight: short codes', () => {
  // Decoys: labels that start with a code's letters (POS, Picklist, Size) or hold them in order (Scan), another "New …",
  // a setting with the same letters, and a starred one.
  const vouchers = [
    entry('pos', 'POS'),
    entry('picklist', 'Picklist'),
    entry('size', 'Size Setup'),
    entry('scan', 'Scan'),
    entry('si', 'Sales Invoice', { codes: ['SI'] }),
    entry('po', 'Purchase Order', { codes: ['PO'] }),
    entry('pi', 'Purchase Invoice', { codes: ['PI'] }),
    entry('scn', 'Sales Notes', { codes: ['SCN', 'SDN', 'CN', 'DN'] }),
    // A list named longer than its "New …" row still comes first.
    entry('st', 'Create Stock Transfer', { codes: ['ST'] }),
    entry('new-st', 'New Stock Transfer', { kind: 'action', codes: ['ST'] }),
    entry('new-contra', 'New Contra', { kind: 'action' }),
    entry('new-si', 'New Sales Invoice', { kind: 'action', codes: ['SI'] }),
    entry('new-po', 'New Purchase Order', { kind: 'action', codes: ['PO'] }),
    entry('new-pi', 'New Purchase Invoice', { kind: 'action', codes: ['PI'] }),
    entry('new-scn', 'New Sales Credit Note', { kind: 'action', codes: ['SCN', 'CN'] }),
    entry('new-sdn', 'New Sales Debit Note', { kind: 'action', codes: ['SDN', 'DN'] }),
    entry('s-si', 'SI Prefix', { kind: 'setting' }),
  ];
  const own = createFuzzySpotlightRanker({ boost: (id) => (id === 'pos' || id === 'new-contra' ? 2.3 : 0) });
  own.prepare(vouchers);
  const order = (query: string) => own.rank(query, 30).map((hit) => hit.entry.id);

  it('a code with a space after it, or beside another word in either order and any case, leads', () => {
    const wanted: [string, string[]][] = [
      ['si ', ['si', 'new-si']],
      ['PO ', ['po', 'new-po']],
      ['pi ', ['pi', 'new-pi']],
      ['cn ', ['scn', 'new-scn']],
      ['sdn ', ['scn', 'new-sdn']],
      ['st ', ['st', 'new-st']],
    ];
    for (const [query, ids] of wanted) expect(order(query).slice(0, 2), query).toEqual(ids);
    // Both words match one entry: only it, with no near misses ("New Contra", starred, has just "new").
    for (const [code, id] of [['si', 'new-si'], ['po', 'new-po'], ['pi', 'new-pi'], ['scn', 'new-scn'], ['dn', 'new-sdn']]) {
      for (const query of [`new ${code}`, `${code} new`, `${code} new `, `NEW ${code!.toUpperCase()}`]) expect(order(query), query).toEqual([id]);
    }
  });

  it('a word still being typed is no code yet, and a code whose other words do not match leads nothing', () => {
    expect(order('po')[0]).toBe('pos');
    expect(order('pi')[0]).toBe('picklist');
    expect(order('po')).toContain('po');
    // "contra si": no invoice has "contra", so the entry named by the full word stays first.
    expect(order('contra si')[0]).toBe('new-contra');
    // A kind word still picks the kind.
    expect(order('si setting')[0]).toBe('s-si');
  });
});

describe('desk spotlight: a code whose page the user does not have', () => {
  // No QC or SC page; decoys are other "New …" rows, a label starting with the code's letters, a code starting with them.
  const items = [
    entry('scheme', 'Scheme'),
    entry('qc-setup', 'Quality Control Setup', { keywords: ['qc'] }),
    entry('new-mo', 'New Material Out', { kind: 'action', codes: ['JWO'] }),
    entry('new-scn', 'New Sales Credit Note', { kind: 'action', codes: ['SCN'] }),
  ];

  it('finds nothing but whole-word matches; other words and codes in use are as before', () => {
    const own = createFuzzySpotlightRanker({ codes: ['QC', 'SC', 'JWO', 'SCN'] });
    own.prepare(items);
    const order = (query: string) => own.rank(query, 30).map((hit) => hit.entry.id);
    for (const query of ['new qc', 'qc new', 'new sc', 'NEW SC ', 'sc ']) expect(order(query), query).toEqual([]);
    expect(order('qc ')).toEqual(['qc-setup']);
    expect(order('new jwo')).toEqual(['new-mo']);
    expect(order('new scn')).toEqual(['new-scn']);
    // Still being typed, and no code at all: near matches as ever.
    expect(order('sc')).toContain('scheme');
    expect(order('new xyz')).toContain('new-mo');
    // The page arrives (a later source, another company's menu): the code finds it.
    own.prepare([...items, entry('new-qc', 'New Quality Control', { kind: 'action', codes: ['QC'] })]);
    expect(order('new qc')).toEqual(['new-qc']);
  });

  it('the box says "Nothing matches" above the ask row, and not when something matches', async () => {
    const ask = (query: string): DeskSpotlightEntry => entry('ask', `Ask: ${query}`, { kind: 'ask' });
    const wrapper = mount(DeskSpotlight, { props: { sources: [{ label: 'All', entries: () => items, tail: ask }], codes: ['QC'] }, attachTo: document.body });
    openDeskSpotlight();
    await flushPromises();
    const type = async (words: string) => {
      const input = document.querySelector<HTMLInputElement>('.desk-spotlight-input')!;
      input.value = words;
      input.dispatchEvent(new Event('input'));
      await flushPromises();
      return {
        says: document.querySelector('.desk-spotlight-empty')?.textContent ?? '',
        rows: [...document.querySelectorAll('[data-desk-spotlight]')].map((row) => row.getAttribute('data-desk-spotlight')),
      };
    };
    expect(await type('new qc')).toEqual({ says: 'Nothing matches', rows: ['ask'] });
    expect(await type('new jwo')).toEqual({ says: '', rows: ['new-mo', 'ask'] });
    expect(await type('')).toEqual({ says: 'Type to search pages, settings and actions', rows: [] });
    deskSpotlightOpen.value = false;
    wrapper.unmount();
  });
});

describe('desk spotlight: what it lists', () => {
  const ranker = createFuzzySpotlightRanker();
  ranker.prepare(ALL.map((item) => item.entry));

  it('lists starred, then recent, with nothing typed (ids no longer offered are skipped)', () => {
    const groups = deskSpotlightGroups('', ALL, ranker, { stars: ['sales-invoice'], recent: ['warehouse', 'sales-invoice', 'gone'] });
    expect(groups.map((group) => [group.label, group.hits.map((hit) => hit.entry.id)])).toEqual([
      ['Starred', ['sales-invoice']],
      ['Recent', ['warehouse']],
    ]);
  });

  it('groups hits by source, the best group first, then the related pages the top hits name', () => {
    const groups = deskSpotlightGroups('warehouse', ALL, ranker, { stars: [], recent: [] });
    // The setting named just "Warehouse" is the nearest match (whole label), so its group leads.
    expect(groups.map((group) => group.label)).toEqual(['Settings', 'Pages', 'Related']);
    expect(groups[0]!.hits[0]!.entry.id).toBe('s-addon-warehouse');
    expect(groups[2]!.hits.map((hit) => hit.entry.id)).toEqual(['branches']);
  });

  it('of equal matches lists the page (where a thing is made) before the settings of the same name', () => {
    // As Ankpal's "godown": the Places tab "Warehouses" against many settings named "Warehouse" (decoys, alike).
    const items: DeskSpotlightItem[] = [
      ...['Preferences › Sales', 'Preferences › Purchase', 'Addon Setup'].map((path, at) => ({ group: 'Settings', entry: entry(`s-${at}`, 'Warehouse', { kind: 'setting', path }) })),
      { group: 'Pages', entry: entry('places-warehouses', 'Warehouses', { path: 'Settings / Company Setup › Places' }) },
    ];
    const own = createFuzzySpotlightRanker({ synonyms: { warehouse: ['godown'] } });
    own.prepare(items.map((item) => item.entry));
    for (const query of ['warehouse', 'godown']) {
      const groups = deskSpotlightGroups(query, items, own, { stars: [], recent: [] });
      expect(groups.map((group) => group.label)).toEqual(['Pages', 'Settings']);
      expect(groups[1]!.hits).toHaveLength(3);
    }
  });

  it('lists settings after everything else, unless one is exactly what was typed or "setting" is typed', () => {
    // Pages and settings that share words (decoys both ways): settings are changed rarely, so they wait at the end.
    const items: DeskSpotlightItem[] = [
      { group: 'Pages', entry: entry('salesman-list', 'Salesman', { path: 'Masters' }) },
      { group: 'Pages', entry: entry('sales-invoice', 'Sales Invoice', { path: 'Sales' }) },
      { group: 'Settings', entry: entry('s-salesman', 'Salesman', { kind: 'setting', trail: 'Preferences › Sales', path: 'Settings' }) },
      { group: 'Settings', entry: entry('s-invoice-no', 'Invoice Number', { kind: 'setting', trail: 'Preferences › Sales', path: 'Settings' }) },
      { group: 'Settings', entry: entry('s-batches', 'Manage Batches', { kind: 'setting', trail: 'Master Setup › Inventory Setup', path: 'Settings' }) },
    ];
    const own = createFuzzySpotlightRanker();
    own.prepare(items.map((item) => item.entry));
    const order = (query: string) => own.rank(query, 30).map((hit) => hit.entry.id);
    expect(order('invoice')).toEqual(['sales-invoice', 's-invoice-no']);
    // Exactly a setting's name (plural or not, any order): it takes its place among the rest.
    expect(order('batch manage')[0]).toBe('s-batches');
    expect(order('salesman')).toEqual(['salesman-list', 's-salesman']);
    // "setting" typed beside other words: settings first, the word itself not searched.
    expect(order('salesman setting')).toEqual(['s-salesman', 'salesman-list']);
    expect(order('settings invoice')[0]).toBe('s-invoice-no');
    // The trail is searched as the path: "inventory" finds the setting under Inventory Setup.
    expect(order('inventory setting')).toEqual(['s-batches']);
  });

  it('opens with Ctrl+Space, a desk key free in the presets', () => {
    const index = indexBindings(mergeBindings({ 'quick-sales-invoice': ['alt', '1'] }, {}));
    expect(index.get('ctrl+space')).toEqual(['desk-spotlight']);
  });
});
