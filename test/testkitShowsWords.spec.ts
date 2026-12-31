import { describe, expect, it } from 'vitest';
import { showsWords } from '../src/testkit/grid';

describe('testkit showsWords: an exact lookup pick', () => {
  it('finds the text as whole words only', () => {
    expect(showsWords('smes 4800', 'smes')).toBe(true);
    expect(showsWords('msmes 12000', 'smes')).toBe(false);
    expect(showsWords('mobile app 2400', 'mobile app')).toBe(true);
    expect(showsWords('5% gst', '5%')).toBe(true);
    expect(showsWords('0.25% gst', '5%')).toBe(false);
    expect(showsWords('plan (smes)', 'smes')).toBe(true);
  });
});

describe('testkit deskPressCombo: preset keys as pressed', () => {
  it('names the physical key after the modifiers, in a fixed order', async () => {
    const { deskPressCombo } = await import('../src/testkit/keys');
    expect(deskPressCombo(['ctrl', 'shift', 'g'])).toBe('Control+Shift+KeyG');
    expect(deskPressCombo(['alt', 'ctrl', 'b'])).toBe('Control+Alt+KeyB');
    expect(deskPressCombo(['alt', 'f7'])).toBe('Alt+F7');
    expect(deskPressCombo(['alt', '4'])).toBe('Alt+Digit4');
    expect(deskPressCombo(['shift', 'alt', 'enter'])).toBe('Shift+Alt+Enter');
    expect(deskPressCombo([])).toBeNull();
    expect(() => deskPressCombo(['ctrl', '?'])).toThrow(/no physical key/);
  });
});

describe('testkit waits: the machine time factor and the dialog answer', () => {
  it('scales every upper limit by the factor the app sets, never below 1', async () => {
    const { deskLimit, deskTimeFactor, setDeskTimeFactor } = await import('../src/testkit/timing');
    expect(deskLimit(5_000)).toBe(5_000);
    setDeskTimeFactor(2.5);
    expect(deskLimit(5_000)).toBe(12_500);
    setDeskTimeFactor(0.5);
    expect(deskTimeFactor()).toBe(1);
    setDeskTimeFactor(Number.NaN);
    expect(deskTimeFactor()).toBe(1);
  });

  /** A client whose question opens after `opensAfter` reads of the top, and records the answers pressed. */
  function clientWithQuestion(opensAfter: number, refused?: string) {
    const outcome = { ok: !refused, error: refused, changed: [], opened: [], closed: [], focus: null, issues: [], toasts: [] };
    let reads = 0;
    const answered: unknown[] = [];
    const asked = { path: 'dialog:notice', name: 'notice', title: 'RCM series picked', message: '', details: ['A: unregistered'], reasons: [], fields: [], answers: [] };
    const client = {
      describe: async () => ({ kind: (reads += 1) > opensAfter ? 'dialog' : 'page', path: '', name: '', ops: [], children: [] }),
      dialog: async () => (reads > opensAfter ? asked : null),
      act: async (path: string, op: string, args: unknown) => (answered.push([path, op, args]), outcome),
      waitIdle: async () => undefined,
    };
    return { client: client as unknown as import('../src/testkit/client').DeskClient, answered };
  }

  it('deskAnswer waits for a question still opening, answers it on top and returns what was asked', async () => {
    const { deskAnswer } = await import('../src/testkit/dialog');
    const { client, answered } = clientWithQuestion(2);
    const asked = await deskAnswer(client, 'ok');
    expect(asked.title).toBe('RCM series picked');
    expect(answered).toEqual([['top', 'answer', { choice: 'ok' }]]);
  });

  it('deskAnswer fails when no question opens, and when the answer is refused', async () => {
    const { deskAnswer, deskUntilDialog } = await import('../src/testkit/dialog');
    const none = clientWithQuestion(Number.POSITIVE_INFINITY);
    expect(await deskUntilDialog(none.client, 150)).toBeNull();
    await expect(deskAnswer(none.client, 'yes', 150)).rejects.toThrow(/no question on screen to answer yes/);
    expect(none.answered).toEqual([]);
    const refused = clientWithQuestion(0, 'no such answer');
    await expect(deskAnswer(refused.client, 'save')).rejects.toThrow('answer save to RCM series picked failed: no such answer');
  });
});
