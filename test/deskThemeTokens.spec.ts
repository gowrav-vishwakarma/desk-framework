import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The theme shape tokens (desk-tokens.css, THEME-SHAPE-TOKENS) are optional: no theme has to set them, so every rule
 * reading one must carry today's look as its fallback, and the documented list must match what the CSS reads.
 */
const SRC = join(__dirname, '..', 'src');
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.(css|vue)$/.test(name) ? [path] : [];
  });
const tokensCss = readFileSync(join(SRC, 'theme', 'desk-tokens.css'), 'utf8');
const block = /THEME-SHAPE-TOKENS[\s\S]*?\*\//.exec(tokensCss)?.[0] ?? '';
const documented = new Set(block.match(/--desk-[a-z0-9-]+/g) ?? []);
const sources = files(SRC).map((path) => readFileSync(path, 'utf8'));

describe('theme shape tokens', () => {
  it('lists the tokens', () => {
    expect(documented.size).toBeGreaterThan(80);
  });

  it('are set by no theme in the framework (each rule carries its own fallback)', () => {
    for (const token of documented) expect(tokensCss, token).not.toMatch(new RegExp(`^\\s*${token}\\s*:`, 'm'));
  });

  it('are read only with a fallback', () => {
    const bare = sources.flatMap((text) => [...text.matchAll(/var\((--desk-[a-z0-9-]+)\)/g)].map((m) => m[1]!)).filter((token) => documented.has(token));
    expect(bare).toEqual([]);
  });

  it('are each read somewhere in the framework', () => {
    const read = new Set(sources.flatMap((text) => [...text.matchAll(/var\((--desk-[a-z0-9-]+),/g)].map((m) => m[1]!)));
    for (const token of documented) expect(read.has(token), token).toBe(true);
  });
});

describe('chrome blur', () => {
  // A backdrop filter on the bar makes it a backdrop root: menus opened inside it could blur only the bar.
  const shell = readFileSync(join(SRC, 'layout', 'DeskShell.vue'), 'utf8');
  const rule = (selector: string): string => new RegExp(`^${selector.replace(/[.:]/g, '\\$&')} \\{([^}]*)\\}`, 'm').exec(shell)?.[1] ?? '';

  it('sits on a layer behind the top bar, never on the bar itself', () => {
    expect(rule('.desk-top')).not.toBe('');
    expect(rule('.desk-top')).not.toMatch(/backdrop-filter/);
    expect(rule('.desk-top::before')).toMatch(/backdrop-filter: blur\(var\(--desk-chrome-blur, 0px\)\)/);
    expect(rule('.desk-top::before')).toMatch(/z-index: -1/);
  });

  it('sits on a layer behind a menu list, so its submenus blur the page too', () => {
    const flyout = readFileSync(join(SRC, 'layout', 'DeskMenuFlyout.vue'), 'utf8');
    const own = (selector: string): string => new RegExp(`^${selector.replace(/[.:]/g, '\\$&')} \\{([^}]*)\\}`, 'm').exec(flyout)?.[1] ?? '';
    expect(own('.desk-flyout')).toMatch(/z-index: 40/);
    expect(own('.desk-flyout')).not.toMatch(/backdrop-filter/);
    expect(own('.desk-flyout::before')).toMatch(/backdrop-filter: blur\(var\(--desk-popup-blur, var\(--desk-chrome-blur, 0px\)\)\)/);
  });
});
