import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Fresh modules per test: both read storage and paint once on load. */
async function load() {
  vi.resetModules();
  const themes = await import('../src/theme/themes');
  const size = await import('../src/theme/deskFontSize');
  return { ...themes, ...size };
}

const root = () => document.documentElement;

describe('a theme with its own base size', () => {
  beforeEach(() => {
    localStorage.clear();
    root().style.fontSize = '';
    root().style.removeProperty('--desk-ui-scale');
  });

  it('paints its base size as the Default, with every preset on top of it', async () => {
    const desk = await load();
    desk.registerDeskTheme({ id: 'compact', label: 'Compact', swatches: ['#fff', '#eee', '#08c'], scale: 0.9 });
    desk.applyDeskTheme('compact');
    expect(desk.deskFontSizePercent.value).toBe(100);
    expect(root().style.fontSize).toBe('90%');
    expect(root().style.getPropertyValue('--desk-ui-scale')).toBe('0.9');

    desk.applyDeskFontSizePreset('small');
    expect(desk.deskFontSizePercent.value).toBe(90);
    expect(desk.deskUiScale.value).toBeCloseTo(0.81);
    expect(root().style.fontSize).toBe('81%');

    desk.applyDeskFontSizePreset('large');
    expect(root().style.fontSize).toBe('99%');
  });

  it('leaves the browser default for a theme without one', async () => {
    const desk = await load();
    desk.registerDeskTheme({ id: 'compact', label: 'Compact', swatches: ['#fff', '#eee', '#08c'], scale: 0.9 });
    desk.applyDeskTheme('compact');
    desk.applyDeskTheme('dark');
    expect(desk.deskThemeScale.value).toBe(1);
    expect(root().style.fontSize).toBe('');
    expect(root().style.getPropertyValue('--desk-ui-scale')).toBe('1');
    desk.applyDeskFontSizePreset('small');
    expect(root().style.fontSize).toBe('90%');
  });

  it('applies the base size of a saved theme the host registers after load', async () => {
    localStorage.setItem('desk-theme', 'compact');
    localStorage.setItem('desk-font-size', '110');
    const desk = await load();
    expect(desk.deskTheme.value).toBe('classic');
    expect(root().style.fontSize).toBe('110%');
    desk.registerDeskTheme({ id: 'compact', label: 'Compact', swatches: ['#fff', '#eee', '#08c'], scale: 0.9 });
    expect(desk.deskTheme.value).toBe('compact');
    expect(root().style.fontSize).toBe('99%');
  });

  it('ignores a base size that is not a positive number', async () => {
    const desk = await load();
    desk.registerDeskTheme({ id: 'odd', label: 'Odd', swatches: ['#fff', '#eee', '#08c'], scale: 0 });
    desk.applyDeskTheme('odd');
    expect(desk.deskThemeScale.value).toBe(1);
    expect(root().style.fontSize).toBe('');
  });
});
