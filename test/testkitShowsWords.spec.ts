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
