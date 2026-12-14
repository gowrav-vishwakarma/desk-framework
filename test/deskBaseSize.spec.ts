import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Fresh module per test: it reads storage and paints once on load. */
async function load() {
  vi.resetModules();
  return import('../src/theme/deskFontSize');
}

const root = () => document.documentElement;

describe('desk base size', () => {
  beforeEach(() => {
    localStorage.clear();
    root().style.fontSize = '';
    root().style.removeProperty('--desk-ui-scale');
  });

  it('paints Default at 90% of the browser size on first load', async () => {
    const desk = await load();
    expect(desk.DESK_BASE_SCALE).toBe(0.9);
    expect(desk.deskFontSizePercent.value).toBe(100);
    expect(root().style.fontSize).toBe('90%');
    expect(root().style.getPropertyValue('--desk-ui-scale')).toBe('0.9');
  });

  it('puts every preset and a custom size on top of the base', async () => {
    const desk = await load();
    desk.applyDeskFontSizePreset('small');
    expect(desk.deskUiScale.value).toBeCloseTo(0.81);
    expect(root().style.fontSize).toBe('81%');
    desk.applyDeskFontSizePreset('xsmall');
    expect(root().style.fontSize).toBe('72%');
    desk.applyDeskFontSizePreset('large');
    expect(root().style.fontSize).toBe('99%');
    desk.applyDeskFontSize(125);
    expect(root().style.fontSize).toBe('112.5%');
  });

  it('keeps the base for every theme', async () => {
    const desk = await load();
    const themes = await import('../src/theme/themes');
    for (const id of ['classic', 'dark', 'night']) {
      themes.applyDeskTheme(id);
      expect(root().style.fontSize).toBe('90%');
    }
  });

  it('paints a saved font size on the base', async () => {
    localStorage.setItem('desk-font-size', '110');
    const desk = await load();
    expect(desk.deskFontSizePercent.value).toBe(110);
    expect(root().style.fontSize).toBe('99%');
  });
});
