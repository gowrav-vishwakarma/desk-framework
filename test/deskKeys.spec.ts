import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { formatCombo, isBrowserKeptCombo, mayDispatch, presetToCombo, releaseReservedDeskCombo, toCombo, type DeskKeyInput } from '../src/keys/combo';
import { comboConflicts, DESK_EXTRA, indexBindings, keyLevel, keysMayShare, mergeBindings } from '../src/keys/keymap';
import { configureDesk } from '../src/host';
import { applyDeskKeyChange, deskActionsFor, deskBindingRows, deskKeyChange, deskPresetId, loadDeskKeymap, setDeskBindings, setDeskPreset } from '../src/keys/deskKeymap';
import {
  addDeskFields,
  addDeskHandlers,
  createDeskLayer,
  deskLayers,
  popDeskLayer,
  pushDeskLayer,
  resolveLayerHandler,
  type DeskLayer,
} from '../src/keys/layers';
import { ALT_IDLE, altTapKeyDown, altTapKeyUp } from '../src/keys/altTap';
import {
  focusLateInitial,
  focusLayerInitial,
  focusNextDeskField,
  focusPrevDeskField,
  rememberDeskFocus,
  resolveDeskEnter,
  resolveDeskPrev,
} from '../src/focus/useDeskFocus';
import { resolveGridKey, type GridKeyInput, type GridKeyState } from '../src/grid/keyboard';

function key(input: Partial<DeskKeyInput> & { key: string }): DeskKeyInput {
  return { ctrl: false, shift: false, alt: false, meta: false, ...input };
}

describe('desk combos', () => {
  it('normalises modifier order and uses the physical key for letters and digits', () => {
    expect(toCombo(key({ key: 'S', code: 'KeyS', shift: true, ctrl: true }))).toBe('ctrl+shift+s');
    expect(toCombo(key({ key: '¡', code: 'Digit1', alt: true }))).toBe('alt+1');
    expect(toCombo(key({ key: 'F8', code: 'F8' }))).toBe('f8');
    // A key the browser cannot name (Chrome + IBus on Linux: Ctrl+Space) is read from its physical code; an unnamed key
    // with no known code stays as it came and matches nothing.
    expect(toCombo(key({ key: 'Unidentified', code: 'Space', ctrl: true }))).toBe('ctrl+space');
    expect(toCombo(key({ key: 'Unidentified', code: 'NumpadEnter', ctrl: true }))).toBe('ctrl+enter');
    expect(toCombo(key({ key: 'Unidentified', code: 'IntlRo', ctrl: true }))).toBe('ctrl+unidentified');
    expect(toCombo(key({ key: 'Control', ctrl: true }))).toBeNull();
  });

  it('reads preset arrays in any order and treats an empty array as unbound', () => {
    expect(presetToCombo(['s', 'ctrl'])).toBe('ctrl+s');
    expect(presetToCombo(['alt', 'shift', 'f10'])).toBe('shift+alt+f10');
    expect(presetToCombo([])).toBeNull();
    expect(formatCombo('ctrl+shift+f8', false)).toBe('Ctrl+Shift+F8');
    expect(formatCombo('ctrl+arrowleft', true)).toBe('Cmd+Left');
    expect(toCombo(key({ key: 'ArrowLeft', meta: true }), true)).toBe('ctrl+arrowleft');
    expect(toCombo(key({ key: 'ArrowLeft', meta: true }), false)).toBe('meta+arrowleft');
  });

  it('skips bare keys and clipboard keys while typing, but not function keys or Ctrl+S', () => {
    expect(mayDispatch('delete', true)).toBe(false);
    expect(mayDispatch('delete', false)).toBe(true);
    expect(mayDispatch('f8', true)).toBe(true);
    expect(mayDispatch('ctrl+s', true)).toBe(true);
    expect(mayDispatch('ctrl+x', true)).toBe(false);
    expect(mayDispatch('ctrl+r', false)).toBe(false);
  });

  it('takes a reserved combo only while it is released (Ctrl+R with windows on)', () => {
    let on = true;
    const undo = releaseReservedDeskCombo('ctrl+r', () => on);
    expect(mayDispatch('ctrl+r', false)).toBe(true);
    expect(mayDispatch('ctrl+r', true)).toBe(true);
    expect(mayDispatch('ctrl+shift+r', false)).toBe(false);
    on = false;
    expect(mayDispatch('ctrl+r', false)).toBe(false);
    on = true;
    undo();
    expect(mayDispatch('ctrl+r', false)).toBe(false);
  });
});

describe('desk keymap', () => {
  const preset = { 'action-save': ['f12'], 'action-print': ['alt', 'p'], 'nav-purchase-invoice-register-list': ['alt', 'p'] };

  it('lets a custom binding win and an empty custom binding unbind', () => {
    const bindings = mergeBindings(preset, { 'action-save': ['ctrl', 'a'], 'action-print': [] });
    const index = indexBindings(bindings);
    expect(index.get('ctrl+a')).toEqual(['action-save']);
    expect(index.get('f12')).toBeUndefined();
    expect(index.get('alt+p')).toEqual(['nav-purchase-invoice-register-list']);
    expect(index.get('ctrl+alt+k')).toEqual(['desk-keys']);
    const deskOnly = indexBindings(mergeBindings({}, {}));
    expect(deskOnly.get('ctrl+enter')).toEqual(['grid-cell-dialog', 'desk-jump']);
    expect(deskOnly.get('ctrl+arrowdown')).toEqual(['desk-move-down']);
  });

  it('brings the window whose tab shows n with Ctrl+n, clear of the presets\u2019 Alt+n quick entries and the browser\u2019s Ctrl+W', () => {
    const deskOnly = indexBindings(mergeBindings({ 'quick-sales-invoice': ['alt', '1'] }, {}));
    expect(deskOnly.get('ctrl+1')).toEqual(['desk-window-1']);
    expect(deskOnly.get('ctrl+9')).toEqual(['desk-window-9']);
    expect(deskOnly.get('alt+1')).toEqual(['quick-sales-invoice']);
    // Chrome never hands Ctrl+W to a page: closing stays on Ctrl+Alt+W.
    expect(deskOnly.get('ctrl+w')).toBeUndefined();
    expect(deskOnly.get('ctrl+alt+w')).toEqual(['desk-window-close']);
  });

  it('keeps every action that shares a preset combo', () => {
    expect(indexBindings(mergeBindings(preset, {})).get('alt+p')).toEqual(['action-print', 'nav-purchase-invoice-register-list']);
  });

  // Rule changed 2026-12-18 (owner): a page key and a key that works everywhere may not share a combo, or on that page
  // the everywhere key is never reached (Alt+P: Print and Purchase register). A field key may share with either.
  it('reports a conflict inside one level, and between a page key and an everywhere key; a field key shares', () => {
    const bindings = mergeBindings(preset, {});
    expect(comboConflicts(bindings, 'action-print', 'alt+p')).toEqual(['nav-purchase-invoice-register-list']);
    expect(comboConflicts({ ...bindings, 'action-export': ['alt', 'p'] }, 'action-print', 'alt+p')).toEqual(['nav-purchase-invoice-register-list', 'action-export']);
    // Ctrl+Enter: the line dialog in a grid cell, the section jump everywhere else.
    expect(comboConflicts(mergeBindings({}, {}), 'desk-jump', 'ctrl+enter')).toEqual([]);
    // Shift+?: the column filter on a grid, a field's help elsewhere; they never hold focus together.
    expect(keysMayShare('grid-filter-open', 'field-help')).toBe(true);
    expect(keysMayShare('file-remove', 'lookup-star')).toBe(false);
    expect(keysMayShare('lookup-star', 'action-delete')).toBe(true);
  });

  it('places every key: field keys inside their field, menu, quick, window and move keys everywhere, the rest on the page', () => {
    expect(keyLevel('lookup-star')).toBe('field');
    expect(keyLevel('nav-ledger-list')).toBe('global');
    expect(keyLevel('quick-sales-invoice')).toBe('global');
    expect(keyLevel('desk-move-up')).toBe('global');
    expect(keyLevel('action-new')).toBe('page');
    // The framework's own keys never clash with each other.
    const own = mergeBindings({}, {});
    for (const [id, keys] of Object.entries(DESK_EXTRA)) expect(comboConflicts(own, id, presetToCombo(keys)!), id).toEqual([]);
  });

  it('knows the combos the browser or the system keeps (Cmd on a Mac reads as Ctrl), and binds none of them itself', () => {
    for (const combo of ['ctrl+w', 'ctrl+t', 'ctrl+n', 'ctrl+shift+w', 'ctrl+shift+n', 'ctrl+tab', 'alt+f4', 'ctrl+alt+t', 'ctrl+alt+l', 'ctrl+alt+f2', 'ctrl+alt+arrowleft']) expect(isBrowserKeptCombo(combo), combo).toBe(true);
    expect(isBrowserKeptCombo('ctrl+alt+w')).toBe(false);
    for (const keys of Object.values(DESK_EXTRA)) expect(isBrowserKeptCombo(presetToCombo(keys)!), keys.join('+')).toBe(false);
  });
});

describe('desk keymap presets', () => {
  afterEach(() => configureDesk({ presets: {}, presetLabels: [], defaultPreset: '', label: (id) => id }));

  it('fetches only the preset in use, once; desk keys work before it arrives; a move is one change', async () => {
    const tally = vi.fn(async () => ({ default: { 'action-save': ['ctrl', 'a'] } }));
    const busy = vi.fn(async () => ({ 'action-save': ['f2'] }));
    configureDesk({ presets: { tally, busy }, presetLabels: [], defaultPreset: 'tally', label: (id) => id, keyNote: (id) => (id === 'action-save' ? 'Saves' : '') });
    const loading = loadDeskKeymap(null);
    expect(deskActionsFor('ctrl+alt+k')).toEqual(['desk-keys']);
    expect(deskActionsFor('ctrl+a')).toEqual([]);
    await loading;
    expect(deskActionsFor('ctrl+a')).toEqual(['action-save']);
    expect(busy).not.toHaveBeenCalled();
    await setDeskPreset('busy');
    await setDeskPreset('tally');
    expect(tally).toHaveBeenCalledTimes(1);
    expect(busy).toHaveBeenCalledTimes(1);
    expect(deskPresetId()).toBe('tally');
    setDeskBindings({ 'action-print': ['ctrl', 'a'], 'action-save': [] });
    expect(deskActionsFor('ctrl+a')).toEqual(['action-print']);
    const save = deskBindingRows().find((row) => row.id === 'action-save');
    expect(save).toMatchObject({ keys: '', level: 'page', source: 'custom', note: 'Saves' });
  });

  it('uses a preset given as bindings at once, before the load resolves', () => {
    configureDesk({ presets: { p: { 'action-save': ['f2'] } }, presetLabels: [], defaultPreset: 'p', label: (id) => id });
    void loadDeskKeymap(null);
    expect(deskActionsFor('f2')).toEqual(['action-save']);
  });

  it('leaves out the keys a desk does not offer, in the keymap and the keys dialog', async () => {
    configureDesk({ presets: { p: { 'nav-ledger-list': ['alt', 'l'], 'action-save': ['f2'] } }, presetLabels: [], defaultPreset: 'p', label: (id) => id, offers: (id) => !id.startsWith('nav-') });
    await loadDeskKeymap(null);
    expect(deskActionsFor('alt+l')).toEqual([]);
    expect(deskActionsFor('f2')).toEqual(['action-save']);
    expect(deskBindingRows().some((row) => row.id === 'nav-ledger-list')).toBe(false);
  });

  it('refuses a combo the browser keeps, takes one from a key it may not share with, leaves a field key its combo', async () => {
    configureDesk({ presets: { p: { 'action-print': ['alt', 'p'], 'nav-ledger-list': ['alt', 'l'] } }, presetLabels: [], defaultPreset: 'p', label: (id) => id });
    await loadDeskKeymap(null);
    expect(deskKeyChange('action-print', 'ctrl+w')).toEqual({ refused: 'browser' });
    const change = deskKeyChange('action-print', 'alt+l');
    expect(change).toEqual({ refused: null, takesFrom: ['nav-ledger-list'] });
    if (!change.refused) applyDeskKeyChange('action-print', 'alt+l', change.takesFrom);
    expect(deskActionsFor('alt+l')).toEqual(['action-print']);
    expect(deskBindingRows().find((row) => row.id === 'nav-ledger-list')?.keys).toBe('');
    // Ctrl+D in a lookup stars the row; on the page it may still be Delete.
    expect(deskKeyChange('action-delete', 'ctrl+d')).toEqual({ refused: null, takesFrom: [] });
  });
});

describe('desk layers', () => {
  function layer(modal: boolean, handlers: Record<string, () => void>): DeskLayer {
    const created = createDeskLayer(modal);
    addDeskHandlers(created, handlers);
    return created;
  }

  it('runs the innermost handler for any of the combo ids', () => {
    const shell = layer(false, { 'nav-purchase-invoice-register-list': vi.fn() });
    const page = layer(false, { 'action-print': vi.fn() });
    expect(resolveLayerHandler([shell, page], ['action-print', 'nav-purchase-invoice-register-list'])).toBe(page.handlers.get('action-print')?.[0]);
    expect(resolveLayerHandler([shell], ['action-print', 'nav-purchase-invoice-register-list'])).toBe(shell.handlers.get('nav-purchase-invoice-register-list')?.[0]);
  });

  it('lets a page edit action win over the shell jump on the same keys', () => {
    const shell = layer(false, { 'desk-jump': vi.fn() });
    const page = layer(false, { 'action-edit': vi.fn() });
    expect(resolveLayerHandler([shell, page], ['grid-cell-dialog', 'desk-jump', 'action-edit'])).toBe(page.handlers.get('action-edit')?.[0]);
  });

  it('blocks page and shell handlers below a dialog unless marked always', () => {
    const shell = createDeskLayer();
    const keys = { run: vi.fn(), always: true };
    addDeskHandlers(shell, { 'nav-sales-invoice-add': vi.fn(), 'desk-keys': keys });
    const page = layer(false, { 'action-save': vi.fn() });
    const dialog = layer(true, {});
    expect(resolveLayerHandler([shell, page, dialog], ['action-save'])).toBeNull();
    expect(resolveLayerHandler([shell, page, dialog], ['nav-sales-invoice-add'])).toBeNull();
    expect(resolveLayerHandler([shell, page, dialog], ['desk-keys'])).toBe(keys);
  });

  it('removes only the handlers a registration added', () => {
    const page = createDeskLayer();
    const first = vi.fn();
    const second = vi.fn();
    const dispose = addDeskHandlers(page, { 'action-save': first });
    addDeskHandlers(page, { 'action-save': second });
    dispose();
    expect(page.handlers.get('action-save')?.map((handler) => handler.run)).toEqual([second]);
  });

  it('two handlers for one action: the newest runs, one that does not apply now passes the key on, removing the newest gives it back', () => {
    const page = createDeskLayer();
    const panel = vi.fn();
    const grid = vi.fn();
    let gridSearch = false;
    addDeskHandlers(page, { 'action-filter': panel });
    const gone = addDeskHandlers(page, { 'action-filter': { run: grid, when: () => gridSearch } });
    resolveLayerHandler([page], ['action-filter'])?.run();
    expect([panel.mock.calls.length, grid.mock.calls.length]).toEqual([1, 0]);
    gridSearch = true;
    resolveLayerHandler([page], ['action-filter'])?.run();
    expect([panel.mock.calls.length, grid.mock.calls.length]).toEqual([1, 1]);
    gone();
    resolveLayerHandler([page], ['action-filter'])?.run();
    expect(panel.mock.calls.length).toBe(2);
  });
});

describe('desk alt tap', () => {
  const alt = key({ key: 'Alt', alt: true });

  it('arms on a clean tap and hands the next letter to the menu', () => {
    let state = altTapKeyDown(ALT_IDLE, alt, true).state;
    const up = altTapKeyUp(state, key({ key: 'Alt' }), true);
    expect(up.consume).toBe(true);
    state = up.state;
    expect(state.armed).toBe(true);
    const letter = altTapKeyDown(state, key({ key: 's', code: 'KeyS' }), true);
    expect(letter.letter).toBe('s');
    expect(letter.state.armed).toBe(false);
  });

  it('does not arm after an Alt combo, and never arms while a dialog is open', () => {
    let state = altTapKeyDown(ALT_IDLE, alt, true).state;
    state = altTapKeyDown(state, key({ key: 's', code: 'KeyS', alt: true }), true).state;
    expect(altTapKeyUp(state, key({ key: 'Alt' }), true).state.armed).toBe(false);
    const held = altTapKeyDown(ALT_IDLE, alt, false).state;
    expect(altTapKeyUp(held, key({ key: 'Alt' }), false).state.armed).toBe(false);
  });

  it('disarms on Escape and swallows it', () => {
    const armed = { holding: false, clean: false, armed: true };
    const step = altTapKeyDown(armed, key({ key: 'Escape' }), true);
    expect(step.consume).toBe(true);
    expect(step.state.armed).toBe(false);
  });
});

describe('desk focus order', () => {
  const ids = ['name', 'gstin', 'pan', 'contacts', 'bank'];
  const can = (id: string) => id !== 'gstin';

  it('follows onTab when given, else the Enter path', () => {
    expect(resolveDeskEnter(ids, 'name', undefined, can)).toBe('pan');
    expect(resolveDeskEnter(ids, 'name', 'bank', can)).toBe('bank');
  });

  it('goes back to the previous focusable field', () => {
    expect(resolveDeskPrev(ids, 'pan', can)).toBe('name');
    expect(resolveDeskPrev(ids, 'name', can)).toBeNull();
  });
});

describe('desk layer focus in the DOM', () => {
  beforeAll(() => {
    // happy-dom has no layout; treat every attached node as shown.
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (this: HTMLElement) {
      return (this.isConnected ? [{}] : []) as unknown as DOMRectList;
    });
  });

  afterEach(() => {
    for (const layer of [...deskLayers()]) popDeskLayer(layer);
    document.body.innerHTML = '';
  });

  function mount(html: string, modal = false): DeskLayer {
    const root = document.createElement('div');
    root.setAttribute('data-desk-layer', '');
    root.innerHTML = html;
    const parent = deskLayers().at(-1)?.root ?? document.body;
    parent.appendChild(root);
    const layer = createDeskLayer(modal);
    layer.root = root;
    pushDeskLayer(layer);
    return layer;
  }

  const focused = () => document.activeElement?.getAttribute('data-desk-field');

  it('skips a read-only or disabled field', () => {
    mount('<input data-desk-field="branch" /><input data-desk-field="warehouse" readonly /><button type="button" data-desk-field="gst" disabled></button><input data-desk-field="party" />');
    focusNextDeskField('branch');
    expect(focused()).toBe('party');
    focusPrevDeskField('party');
    expect(focused()).toBe('branch');
  });

  it('stops on a read-only field that opens a dialog', () => {
    mount('<input data-desk-field="delivery" /><input data-desk-field="shipTo" readonly data-desk-opens /><input data-desk-field="route" />');
    focusNextDeskField('delivery');
    expect(focused()).toBe('shipTo');
    focusNextDeskField('shipTo');
    expect(focused()).toBe('route');
    focusPrevDeskField('route');
    expect(focused()).toBe('shipTo');
  });

  it('moves Enter inside the dialog and accepts on the last field', () => {
    mount('<input data-desk-field="branch" /><input data-desk-field="party" />');
    const dialog = mount('<input data-desk-field="param-uom" /><input data-desk-field="param-bcn" />', true);
    const accept = vi.fn();
    dialog.onAccept = accept;
    focusNextDeskField('param-uom');
    expect(focused()).toBe('param-bcn');
    focusNextDeskField('param-bcn');
    expect(accept).toHaveBeenCalledOnce();
    expect(focused()).toBe('param-bcn');
  });

  it('wraps Tab and Shift+Tab inside a dialog', () => {
    mount('<input data-desk-field="branch" />');
    mount('<input data-desk-field="a" /><input data-desk-field="b" />', true);
    focusNextDeskField('b', 'tab');
    expect(focused()).toBe('a');
    focusPrevDeskField('a');
    expect(focused()).toBe('b');
  });

  it('uses onTab for Tab and onEnter for Enter', () => {
    const page = mount('<input data-desk-field="country" /><input data-desk-field="gstin" /><input data-desk-field="bank" />');
    addDeskFields(page, [{ id: 'country', onTab: 'bank' }]);
    focusNextDeskField('country', 'tab');
    expect(focused()).toBe('bank');
    focusNextDeskField('country');
    expect(focused()).toBe('gstin');
  });

  it('focuses a grid-only page on its first cell', () => {
    const page = mount('<div data-desk-field="grid-1" tabindex="0"></div>');
    const focusGrid = vi.fn(() => true);
    addDeskFields(page, [{ id: 'grid-1', focus: focusGrid }]);
    expect(focusLayerInitial(page)).toBe(true);
    expect(focusGrid).toHaveBeenCalledOnce();
  });

  it('lets fields before a grid win, unless the grid is marked initial', () => {
    const page = mount('<input data-desk-field="name" /><div data-desk-field="grid-2" tabindex="0"></div>');
    focusLayerInitial(page);
    expect(focused()).toBe('name');
    page.root?.querySelector('[data-desk-field="grid-2"]')?.setAttribute('data-desk-initial', '');
    focusLayerInitial(page);
    expect(focused()).toBe('grid-2');
  });

  it('a grid marked initial that mounts after the page opened takes the first focus from where the pass put it', () => {
    const page = mount('<div data-desk-field="tabs" tabindex="0"></div><div class="pane"></div>');
    focusLayerInitial(page);
    expect(focused()).toBe('tabs');
    page.root?.querySelector('.pane')?.insertAdjacentHTML('beforeend', '<div data-desk-field="sheet" tabindex="0" data-desk-initial></div>');
    expect(focusLateInitial(page, 'sheet')).toBe(true);
    expect(focused()).toBe('sheet');
  });

  it('a late initial does not take focus once the user moved, nor under a dialog, nor over a named initialFocus', () => {
    const page = mount('<input data-desk-field="name" /><input data-desk-field="code" /><div data-desk-field="sheet" tabindex="0"></div>');
    focusLayerInitial(page);
    expect(focused()).toBe('name');
    // The user moved to Code (focusin reports it, as the dispatcher does).
    const code = page.root!.querySelector<HTMLElement>('[data-desk-field="code"]')!;
    code.focus();
    rememberDeskFocus(code);
    expect(focusLateInitial(page, 'sheet')).toBe(false);
    expect(focused()).toBe('code');

    const other = mount('<input data-desk-field="first" /><div data-desk-field="late" tabindex="0"></div>');
    focusLayerInitial(other);
    mount('<input data-desk-field="dialog-field" />', true);
    expect(focusLateInitial(other, 'late')).toBe(false);
  });

  it('a late initial gives way to the initialFocus the page names', () => {
    const page = mount('<input data-desk-field="email" /><div data-desk-field="sheet" tabindex="0"></div>');
    page.initialFocus = 'email';
    focusLayerInitial(page);
    expect(focusLateInitial(page, 'sheet')).toBe(false);
    expect(focused()).toBe('email');
  });

  it('skips a grid with auto focus disabled and honours disableInitialFocus', () => {
    const page = mount('<div data-desk-field="grid-3" tabindex="0" data-desk-noauto></div><input data-desk-field="note" />');
    focusLayerInitial(page);
    expect(focused()).toBe('note');
    (document.activeElement as HTMLElement).blur();
    page.disableInitialFocus = true;
    expect(focusLayerInitial(page)).toBe(false);
  });
});

describe('desk grid tab flow', () => {
  const state: GridKeyState = { mode: 'entry', rowCount: 2, colCount: 3, cursor: { row: 0, col: 1 }, editing: false, pageSize: 10 };
  const tab = (shift = false): GridKeyInput => ({ key: 'Tab', ctrl: false, meta: false, shift, alt: false });
  const enter: GridKeyInput = { key: 'Enter', ctrl: false, meta: false, shift: false, alt: false };

  it('treats Tab like Enter by default', () => {
    expect(resolveGridKey(tab(), state)).toEqual(resolveGridKey(enter, state));
    const last = { ...state, cursor: { row: 1, col: 2 } };
    expect(resolveGridKey(tab(), last)).toEqual(resolveGridKey(enter, last));
  });

  it('moves left on Shift+Tab and wraps to the previous row', () => {
    expect(resolveGridKey(tab(true), { ...state, cursor: { row: 1, col: 0 } })).toEqual({ type: 'move', row: 0, col: 2, extend: false });
  });

  it('copies and pastes on Ctrl+C / Ctrl+V only: Ctrl+Shift+C and Ctrl+Alt+C stay free for other keys (2026-12-18)', () => {
    const ctrl = (key: string, more: Partial<GridKeyInput> = {}): GridKeyInput => ({ key, ctrl: true, meta: false, shift: false, alt: false, ...more });
    expect(resolveGridKey(ctrl('c'), state)).toEqual({ type: 'copy' });
    expect(resolveGridKey({ ...ctrl('c'), ctrl: false, meta: true }, state)).toEqual({ type: 'copy' });
    expect(resolveGridKey(ctrl('v'), state)).toEqual({ type: 'paste' });
    for (const more of [{ shift: true }, { alt: true }]) {
      expect(resolveGridKey(ctrl('C', more), state).type).not.toBe('copy');
      expect(resolveGridKey(ctrl('V', more), state).type).not.toBe('paste');
    }
  });

  it('leaves the grid on Tab when tabFlow is field', () => {
    expect(resolveGridKey(tab(), { ...state, tabFlow: 'field' })).toEqual({ type: 'exitGrid', via: 'tab', back: false });
    expect(resolveGridKey(tab(true), { ...state, tabFlow: 'field' })).toEqual({ type: 'exitGrid', via: 'tab', back: true });
  });

  it('moves to the next cell on a list instead of opening the row', () => {
    expect(resolveGridKey(tab(), { ...state, mode: 'list' })).toEqual({ type: 'move', row: 0, col: 2, extend: false });
  });
});
