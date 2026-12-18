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
