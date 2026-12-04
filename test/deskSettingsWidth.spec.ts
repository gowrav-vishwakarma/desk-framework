import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(__dirname, '../src/theme/desk-grid.css'), 'utf8');
const block = (selector: string) => new RegExp(`(^|\\n)${selector.replace(/\./g, '\\.')}\\s*\\{([^}]*)\\}`).exec(css)?.[2] ?? '';

describe('a settings grid fits its box (a version form in a dialog was cut off at the right)', () => {
  it('the settings table is 100% wide by a rule at least as specific as the grids’ max-content one', () => {
    expect(block('.desk-grid .systable')).toMatch(/width:\s*max-content/);
    expect(block('.desk-grid .systable.desk-settings-table')).toMatch(/width:\s*100%/);
    expect(block('.desk-grid .systable.desk-settings-table')).toMatch(/table-layout:\s*fixed/);
  });

  it('a read-only value wraps (white-space normal, its row grows), as the label column does', () => {
    expect(block('.desk-grid .systable td.desk-settings-value.desk-set-readonly')).toMatch(/white-space:\s*normal/);
    expect(block('.desk-grid .systable td.desk-settings-value.desk-set-readonly')).toMatch(/height:\s*auto/);
    expect(block('.desk-grid .systable td.desk-settings-value.desk-set-readonly .desk-cell-value')).toMatch(/white-space:\s*normal/);
  });
});
