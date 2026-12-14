import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deskEffectsFromSignals } from '../src/theme/deskEffects';

/** Fresh module per test: it reads storage and paints once on load. */
async function load() {
  vi.resetModules();
  return import('../src/theme/deskEffects');
}

const root = () => document.documentElement;

describe('desk effects suggestion', () => {
  it('suggests Full on a strong machine and says why', () => {
    const out = deskEffectsFromSignals({ cores: 8, memoryGb: 8, frameMs: 16.7, softwareGpu: false });
    expect(out.level).toBe('full');
    expect(out.reasons).toEqual(['This machine has room for every effect']);
  });

  it('suggests Light on a middling machine', () => {
    expect(deskEffectsFromSignals({ cores: 4, memoryGb: 8 }).level).toBe('light');
    expect(deskEffectsFromSignals({ cores: 8, memoryGb: 4 }).level).toBe('light');
    expect(deskEffectsFromSignals({ cores: 8, frameMs: 25 }).level).toBe('light');
    expect(deskEffectsFromSignals({ cores: 8, reducedTransparency: true }).level).toBe('light');
  });

  it('suggests Off on a weak machine or when the system asks for it', () => {
    expect(deskEffectsFromSignals({ cores: 2 }).level).toBe('off');
    expect(deskEffectsFromSignals({ memoryGb: 2 }).level).toBe('off');
    expect(deskEffectsFromSignals({ softwareGpu: true }).level).toBe('off');
    expect(deskEffectsFromSignals({ frameMs: 50 }).level).toBe('off');
    expect(deskEffectsFromSignals({ reducedMotion: true }).level).toBe('off');
    expect(deskEffectsFromSignals({ saveData: true }).level).toBe('off');
  });

  it('takes the lowest cap and lists every reason', () => {
    const out = deskEffectsFromSignals({ cores: 4, softwareGpu: true, reducedTransparency: true });
    expect(out.level).toBe('off');
    expect(out.reasons).toEqual(['No graphics card in use (software drawing)', '4 processor cores', 'The system asks for less transparency']);
  });

  it('does not lower the level for signals the browser does not give', () => {
    expect(deskEffectsFromSignals({}).level).toBe('full');
  });
});

describe('desk effects level', () => {
  beforeEach(() => {
    localStorage.clear();
    delete root().dataset.deskEffects;
  });

  it('follows the suggestion by default and paints it on the document', async () => {
    const desk = await load();
    expect(desk.deskEffectsChoice.value).toBe('auto');
    expect(root().dataset.deskEffects).toBe(desk.deskEffectsSuggestion.value.level);
  });

  it('keeps a picked level over the suggestion, across loads', async () => {
    let desk = await load();
    expect(desk.applyDeskEffects('off')).toBe('off');
    expect(root().dataset.deskEffects).toBe('off');
    desk = await load();
    expect(desk.deskEffectsChoice.value).toBe('off');
    expect(root().dataset.deskEffects).toBe('off');
    desk.applyDeskEffects('full');
    expect(root().dataset.deskEffects).toBe('full');
    desk.applyDeskEffects('auto');
    expect(root().dataset.deskEffects).toBe(desk.deskEffectsSuggestion.value.level);
  });

  it('falls back to auto for a stored value it does not know', async () => {
    localStorage.setItem('desk-effects', 'sparkle');
    const desk = await load();
    expect(desk.deskEffectsChoice.value).toBe('auto');
  });
});
