import { defineComponent, ref } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import DeskDialog from '../src/form/DeskDialog.vue';
import { configureDesk } from '../src/host';
import { installDeskKeys } from '../src/keys/dispatcher';
import { loadDeskKeymap } from '../src/keys/deskKeymap';
import { useDeskShellLayer } from '../src/layout/useDeskShellLayer';

/**
 * A dialog's buttons are fields like any other (owner 2026-12-18): a plain Left / Right on one moves to the nearest
 * field that way, through the same move as Ctrl+Left / Right (`focusDeskToward`): a disabled or hidden button is passed
 * over, and the ends do not wrap. Ctrl+Left / Right stays the app's own move (through the key dispatcher, never taken by
 * the dialog), and Ctrl+Shift+Left / Right the tab keys. A plain arrow in a text field moves its caret, never focus.
 * Layout is stubbed: `data-col` places each node on one row.
 */
let uninstall: () => void = () => undefined;
beforeAll(() => {
  configureDesk({ presets: {}, presetLabels: [], defaultPreset: '', label: (id) => id });
  loadDeskKeymap(null);
  uninstall = installDeskKeys();
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (this: HTMLElement) {
    return (this.isConnected && this.style.display !== 'none' ? [{}] : []) as unknown as DOMRectList;
  });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return new DOMRect(Number(this.getAttribute('data-col') ?? 0) * 120, 0, 100, 22);
  });
});
afterAll(() => {
  uninstall();
  vi.restoreAllMocks();
});
afterEach(() => {
  document.body.innerHTML = '';
});

const focused = () => (document.activeElement as HTMLElement | null)?.getAttribute('data-desk-field') ?? null;
const node = (id: string) => document.body.querySelector<HTMLElement>(`[data-desk-field="${id}"]`)!;
/** A key pressed on the focused element; whether anything used it. */
const press = (key: string, extra: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra });
  document.activeElement?.dispatchEvent(event);
  return event.defaultPrevented;
};

const Host = defineComponent({
  components: { DeskDialog },
  template: `
    <DeskDialog v-model:open="open" initial-focus="ok">
      <input data-desk-field="note" data-col="0" />
      <button type="button" data-desk-field="ok" data-col="1">OK</button>
      <button type="button" data-desk-field="off" data-col="2" disabled>Off</button>
      <button type="button" data-desk-field="hidden" data-col="3" style="display: none">Hidden</button>
      <button type="button" data-desk-field="clear" data-col="4">Clear</button>
      <button type="button" data-desk-field="cancel" data-col="5">Cancel</button>
    </DeskDialog>
  `,
  setup() {
    useDeskShellLayer();
    return { open: ref(true) };
  },
});

describe("a dialog's buttons by keys", () => {
  it('Left / Right go button to button as Ctrl+Left / Right do, passing over disabled and hidden ones, without wrapping', async () => {
    const host = mount(Host, { attachTo: document.body });
    await flushPromises();
    node('ok').focus();

    const seen: Array<string | null> = [];
    for (const [key, extra] of [['ArrowRight', {}], ['ArrowRight', {}], ['ArrowRight', {}], ['ArrowLeft', {}], ['ArrowLeft', { ctrlKey: true }], ['ArrowRight', { ctrlKey: true }]] as const) {
      press(key, extra);
      seen.push(focused());
    }
    // ok → clear (off, hidden passed over) → cancel → cancel (the end: no wrap) → clear → ok (Ctrl, the app's move) → clear (Ctrl)
    expect(seen).toEqual(['clear', 'cancel', 'cancel', 'clear', 'ok', 'clear']);
    host.unmount();
  });

  it("Ctrl+Left from the first button reaches the dialog's field (the app's move); there a plain arrow is the caret's", async () => {
    const host = mount(Host, { attachTo: document.body });
    await flushPromises();
    node('ok').focus();
    press('ArrowLeft', { ctrlKey: true });
    expect(focused()).toBe('note');
    expect([press('ArrowRight'), focused()]).toEqual([false, 'note']);
    host.unmount();
  });

  it('Ctrl+Shift+Left / Right (the tab keys) and Alt+Left / Right are not a button move', async () => {
    const host = mount(Host, { attachTo: document.body });
    await flushPromises();
    node('clear').focus();
    press('ArrowLeft', { ctrlKey: true, shiftKey: true });
    press('ArrowRight', { ctrlKey: true, shiftKey: true });
    press('ArrowLeft', { altKey: true });
    expect(focused()).toBe('clear');
    host.unmount();
  });
});
