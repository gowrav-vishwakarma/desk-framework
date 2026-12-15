import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { configureDesk } from '../src/host';
import { answerDeskConfirm, askDeskConfirm, deskConfirmAsked } from '../src/form/confirm';
import DeskConfirmHost from '../src/form/DeskConfirmHost.vue';

afterEach(() => {
  if (deskConfirmAsked.value) answerDeskConfirm(false);
  document.body.innerHTML = '';
});

function field(id: string): HTMLButtonElement {
  const found = document.body.querySelector(`[data-desk-field="${id}"]`);
  if (!(found instanceof HTMLButtonElement)) throw new Error(`missing ${id}`);
  return found;
}

describe('askDeskConfirm', () => {
  it('resolves true for OK and false for Cancel', async () => {
    const host = mount(DeskConfirmHost, { attachTo: document.body });

    const yes = askDeskConfirm({ title: 'Share', message: 'Send it?', okLabel: 'Send', cancelLabel: 'Cancel' });
    await flushPromises();
    expect(document.body.textContent).toContain('Send it?');
    field('confirm-yes').click();
    await expect(yes).resolves.toBe(true);

    const no = askDeskConfirm({ title: 'Share', message: 'Send it?' });
    await flushPromises();
    field('confirm-no').click();
    await expect(no).resolves.toBe(false);
    host.unmount();
  });

  it('focuses Cancel and marks OK as danger', async () => {
    const host = mount(DeskConfirmHost, { attachTo: document.body });
    const pending = askDeskConfirm({
      title: 'Delete Record',
      message: 'Delete Record ?',
      okLabel: 'Delete',
      cancelLabel: 'Cancel',
      tone: 'danger',
    });
    await flushPromises();
    expect(field('confirm-yes').classList.contains('desk-tone-danger')).toBe(true);
    expect(document.activeElement).toBe(field('confirm-no'));
    field('confirm-no').click();
    await expect(pending).resolves.toBe(false);
    host.unmount();
  });

  it('shows detail lines', async () => {
    const host = mount(DeskConfirmHost, { attachTo: document.body });
    const pending = askDeskConfirm({ title: 'Confirm', message: 'Go ahead?', details: ['Open trip', 'Unpaid dues'] });
    await flushPromises();
    expect(document.body.textContent).toContain('Open trip');
    expect(document.body.textContent).toContain('Unpaid dues');
    field('confirm-no').click();
    await pending;
    host.unmount();
  });

  it('resolves a second ask as false while one is open', async () => {
    const first = askDeskConfirm({ title: 'A', message: 'First' });
    await expect(askDeskConfirm({ title: 'B', message: 'Second' })).resolves.toBe(false);
    answerDeskConfirm(true);
    await expect(first).resolves.toBe(true);
  });
});

describe('what a question dialog says, for a test, an agent or the Support AI (dialogSays.ts)', () => {
  beforeEach(() => configureDesk({ presets: {}, presetLabels: [], defaultPreset: '', label: (id) => id, automation: { enabled: () => true } as never }));
  afterEach(() => configureDesk({ presets: {}, presetLabels: [], defaultPreset: '', label: (id) => id }));
  const top = async () => { const r = (await import('../src/automation/driver')).createDeskDriver().read('top') as Record<string, unknown>; if (r.ok === false) throw new Error(JSON.stringify(r)); return r; };

  it("a confirm reads as the person sees it, plus why it asks (the server's codes) and what each answer does: Yes commits (an agent may not press it), No backs out", async () => {
    const host = mount(DeskConfirmHost, { attachTo: document.body });
    const asked = askDeskConfirm({
      title: 'Save the note?',
      message: 'This changes:',
      details: ['Line 1: no purchase to re-cost: the difference stays in purchases', 'Line 2: stock goes short'],
      reasons: [{ code: 'rate_note_in_purchases', message: 'Line 1: no purchase to re-cost: the difference stays in purchases' }, { code: 'negative_stock', message: 'Line 2: stock goes short' }],
      okLabel: 'Go ahead',
      tone: 'danger',
    });
    await flushPromises();
    expect(await top()).toMatchObject({
      title: 'Save the note?',
      message: 'This changes:',
      details: ['Line 1: no purchase to re-cost: the difference stays in purchases', 'Line 2: stock goes short'],
      reasons: [{ code: 'rate_note_in_purchases' }, { code: 'negative_stock' }],
      fields: [],
      answers: [
        { id: 'confirm-yes', text: 'Go ahead', enabled: true, choices: ['ok', 'yes'], commits: true, agentMay: false },
        { id: 'confirm-no', text: 'Cancel', enabled: true, choices: ['cancel', 'no'], commits: false, agentMay: true },
      ],
    });
    field('confirm-no').click();
    await expect(asked).resolves.toBe(false);
    host.unmount();
  });

  it('a question asking values reads each with what is typed now; with no reasons the list is empty', async () => {
    const { askDeskInput } = await import('../src/form/confirm');
    const host = mount(DeskConfirmHost, { attachTo: document.body });
    const asked = askDeskInput({ title: 'Cancel Voucher', message: 'Why?', fields: [{ id: 'cancelReason', label: 'Reason', kind: 'textarea', required: true }] });
    await flushPromises();
    const box = document.body.querySelector('textarea') as HTMLTextAreaElement;
    box.value = 'Entered twice';
    box.dispatchEvent(new Event('input'));
    await flushPromises();
    expect(await top()).toMatchObject({ message: 'Why?', reasons: [], fields: [{ id: 'cancelReason', label: 'Reason', kind: 'textarea', required: true, value: 'Entered twice' }] });
    field('confirm-no').click();
    await asked;
    host.unmount();
  });

  it('the leave guard says its words; Save commits, Keep editing and Lose changes do not', async () => {
    const { default: DeskLeaveDialog } = await import('../src/form/DeskLeaveDialog.vue');
    const { askDeskLeave, answerDeskLeave, pushDeskDirty } = await import('../src/form/leaveGuard');
    const host = mount(DeskLeaveDialog, { attachTo: document.body });
    const clean = pushDeskDirty(() => true, () => async () => true);
    const asked = askDeskLeave();
    await flushPromises();
    expect(await top()).toMatchObject({
      message: 'This page has changes that are not saved. Save them now, keep editing, or lose them.',
      answers: [
        { id: 'leave-keep', choices: ['keep'], commits: false, agentMay: true },
        { id: 'leave-save', choices: ['save'], commits: true, agentMay: false },
        { id: 'leave-lose', choices: ['lose'], commits: false, agentMay: true },
      ],
    });
    answerDeskLeave(false);
    await asked;
    clean();
    host.unmount();
  });

  it('a system notice says its words and lines; OK only dismisses it (answer ok presses it)', async () => {
    const { deskNotices, showDeskNotice } = await import('../src/form/notice');
    const { default: DeskNoticeHost } = await import('../src/form/DeskNoticeHost.vue');
    deskNotices.value = [];
    const host = mount(DeskNoticeHost, { attachTo: document.body });
    showDeskNotice({ id: 'settings', title: 'Settings changed', message: 'Meera changed 1 setting', details: ['Qty decimals'] });
    await flushPromises();
    expect(await top()).toMatchObject({ title: 'Settings changed', message: 'Meera changed 1 setting', details: ['Qty decimals'], answers: [{ id: 'notice-ok', choices: ['ok'], commits: false, agentMay: true }] });
    deskNotices.value = [];
    host.unmount();
  });

  it("the testkit's deskDialog (and the agents' desk_dialog) gives the question on screen with its path, or null when none is open", async () => {
    const { installDeskDriver } = await import('../src/automation/driver');
    const { createDeskClient, deskDialog, deskDialogReasons, deskMcpTools } = await import('../src/testkit');
    installDeskDriver();
    const client = createDeskClient({ evaluate: (fn: (arg: unknown) => unknown, arg: unknown) => Promise.resolve(fn(arg)) } as never);
    const host = mount(DeskConfirmHost, { attachTo: document.body });
    expect(await deskDialog(client)).toBeNull();
    const asked = askDeskConfirm({ title: 'Save the note?', message: 'This changes:', details: ['Line 1: stays in purchases'], reasons: [{ code: 'rate_note_in_purchases', message: 'Line 1: stays in purchases' }] });
    await flushPromises();
    const view = await deskDialog(client);
    expect(view).toMatchObject({ title: 'Save the note?', message: 'This changes:', details: ['Line 1: stays in purchases'], answers: [{ id: 'confirm-yes', commits: true }, { id: 'confirm-no', commits: false }] });
    expect(view?.path).toMatch(/^dialog:/);
    expect(view).not.toHaveProperty('fields');
    expect(await deskDialogReasons(client)).toEqual(['rate_note_in_purchases']);
    const tool = deskMcpTools(client).find((t) => t.name === 'desk_dialog');
    expect(await tool?.run({})).toEqual(view);
    expect((await client.act(view!.path, 'answer', { choice: 'no' })).ok).toBe(true);
    await expect(asked).resolves.toBe(false);
    await flushPromises();
    expect(await deskDialogReasons(client)).toEqual([]);
    host.unmount();
  });

  it('answers from buttons alone: each choice names the first button the dialog has; a button no choice names keeps its id', async () => {
    const { deskDialogAnswers } = await import('../src/form/dialogSays');
    expect(deskDialogAnswers([{ id: 'sheet-save', text: 'Save', enabled: true }, { id: 'sheet-cancel', text: 'Cancel', enabled: true }, { id: 'sheet-print', text: 'Print', enabled: false }], ['sheet-save'])).toEqual([
      { id: 'sheet-save', text: 'Save', enabled: true, choices: ['save'], commits: true, agentMay: false },
      { id: 'sheet-cancel', text: 'Cancel', enabled: true, choices: ['cancel'], commits: false, agentMay: true },
      { id: 'sheet-print', text: 'Print', enabled: false, choices: [], commits: false, agentMay: true },
    ]);
  });
});

describe('askDeskInput', () => {
  it('asks its fields with the question: OK with a required one empty stays open and says so; typed, it resolves the values; Cancel resolves null', async () => {
    const { askDeskInput } = await import('../src/form/confirm');
    const host = mount(DeskConfirmHost, { attachTo: document.body });
    const asked = askDeskInput({ title: 'Cancel Voucher', message: 'Cancellation reason is required', fields: [{ id: 'cancelReason', label: 'Cancellation reason', kind: 'textarea', required: true }], okLabel: 'Cancel Voucher' });
    await flushPromises();
    const box = document.body.querySelector('textarea');
    if (!(box instanceof HTMLTextAreaElement)) throw new Error('no reason box');
    field('confirm-yes').click();
    await flushPromises();
    expect(document.body.textContent).toContain('Cancellation reason: required');
    expect(deskConfirmAsked.value).not.toBeNull();
    box.value = 'Wrong batch';
    box.dispatchEvent(new Event('input'));
    await flushPromises();
    field('confirm-yes').click();
    await expect(asked).resolves.toEqual({ cancelReason: 'Wrong batch' });

    // A choice is drawn by DeskField too (its options): left empty it stays null.
    const chosen = askDeskInput({ title: 'Close', message: 'How?', fields: [{ id: 'mode', label: 'Mode', kind: 'select', options: [{ value: 'full', label: 'Full' }] }, { id: 'on', label: 'On', kind: 'date' }] });
    await flushPromises();
    expect(document.body.querySelector('[data-desk-field="confirm-mode"], #confirm-mode')).not.toBeNull();
    field('confirm-yes').click();
    await expect(chosen).resolves.toEqual({ mode: null, on: null });

    const dropped = askDeskInput({ title: 'Cancel Voucher', message: 'Why?', fields: [{ id: 'cancelReason', label: 'Reason' }] });
    await flushPromises();
    field('confirm-no').click();
    await expect(dropped).resolves.toBeNull();
    host.unmount();
  });
});

describe('system notices', () => {
  it('one at a time; a notice of the same id merges (message replaced, details added once); OK shows the next', async () => {
    const { deskNotices, dismissDeskNotice, showDeskNotice } = await import('../src/form/notice');
    deskNotices.value = [];
    showDeskNotice({ id: 'settings', title: 'Settings changed', message: 'Meera changed 1 setting', details: ['Qty decimals'] });
    showDeskNotice({ id: 'other', title: 'Other', message: 'x' });
    showDeskNotice({ id: 'settings', title: 'Settings changed', message: 'Meera changed 2 settings', details: ['Qty decimals', 'Rate decimals'] });
    expect(deskNotices.value.map((n) => n.id)).toEqual(['settings', 'other']);
    expect(deskNotices.value[0]).toMatchObject({ message: 'Meera changed 2 settings', details: ['Qty decimals', 'Rate decimals'] });
    dismissDeskNotice();
    expect(deskNotices.value.map((n) => n.id)).toEqual(['other']);
    dismissDeskNotice();
    expect(deskNotices.value).toEqual([]);
  });

  it('runs its onClose once closed (the latest one when merged)', async () => {
    const { deskNotices, dismissDeskNotice, showDeskNotice } = await import('../src/form/notice');
    deskNotices.value = [];
    const ran: string[] = [];
    showDeskNotice({ id: 'reload', title: 'Reload', message: 'm', onClose: () => ran.push('first') });
    showDeskNotice({ id: 'reload', title: 'Reload', message: 'm', onClose: () => ran.push('latest') });
    expect(ran).toEqual([]);
    dismissDeskNotice();
    expect(ran).toEqual(['latest']);
  });
});
