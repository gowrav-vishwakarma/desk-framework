import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Fresh module per test: it reads storage and paints once on load. */
async function load() {
  vi.resetModules();
  return import('../src/theme/themes');
}

const painted = () => document.documentElement.dataset.deskTheme;
const glass = { id: 'host-glass', label: 'Host Glass', swatches: ['#fff', '#eee', '#00f'] } as const;
const fancy = { id: 'host-fancy', label: 'Host Fancy', swatches: ['#fff', '#eee', '#0f0'] } as const;

describe('a host default theme', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.deskTheme;
  });

  it('is Light when the host sets none', async () => {
    const themes = await load();
    expect(painted()).toBe('classic');
    themes.registerDeskTheme(glass);
    expect(painted()).toBe('classic');
  });

  it('paints the host default for a user who never chose, whether it is set before or after the theme is registered', async () => {
    let themes = await load();
    themes.setDeskDefaultTheme(glass.id);
    expect(painted(), 'not registered yet: Light meanwhile').toBe('classic');
    themes.registerDeskTheme(glass);
    expect(painted()).toBe(glass.id);
    expect(themes.deskTheme.value).toBe(glass.id);
    // The other order.
    themes = await load();
    themes.registerDeskTheme(glass);
    themes.setDeskDefaultTheme(glass.id);
    expect(painted()).toBe(glass.id);
    // Nothing is saved: the default is not the user's choice.
    expect(localStorage.getItem('desk-theme')).toBeNull();
  });

  it('never replaces a saved choice, a built-in one or a host theme registered later', async () => {
    localStorage.setItem('desk-theme', 'dark');
    let themes = await load();
    themes.setDeskDefaultTheme(glass.id);
    themes.registerDeskTheme(glass);
    expect(painted()).toBe('dark');

    localStorage.setItem('desk-theme', fancy.id);
    themes = await load();
    themes.setDeskDefaultTheme(glass.id);
    themes.registerDeskTheme(fancy);
    themes.registerDeskTheme(glass);
    expect(painted()).toBe(fancy.id);
    themes = await load();
    themes.setDeskDefaultTheme(glass.id);
    themes.registerDeskTheme(glass);
    themes.registerDeskTheme(fancy);
    expect(painted(), 'the saved theme comes in after the default: it still wins').toBe(fancy.id);
  });

  it('takes over from a saved theme the host no longer has, and a choice made later wins', async () => {
    localStorage.setItem('desk-theme', 'gone');
    const themes = await load();
    themes.setDeskDefaultTheme(glass.id);
    themes.registerDeskTheme(glass);
    expect(painted()).toBe(glass.id);
    themes.applyDeskTheme('sand');
    expect(painted()).toBe('sand');
    themes.setDeskDefaultTheme(glass.id);
    expect(painted()).toBe('sand');
  });
});
