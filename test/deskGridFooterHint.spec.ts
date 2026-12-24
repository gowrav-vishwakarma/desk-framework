import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import DeskGrid from '../src/grid/DeskGrid.vue';

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

function grid(props: Record<string, unknown>) {
  vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  return mount(DeskGrid, { props: { rows: [{ id: 1, name: 'Pen' }], columns: [{ id: 'name', header: 'Name' }], ...props } });
}

describe('grid footer hint', () => {
  it('says nothing by default in entry and list grids (keys are the user\u2019s own); a page that sets one shows it', () => {
    for (const mode of ['entry', 'list'] as const) {
      const plain = grid({ mode });
      expect(plain.get('.footer-end').text(), mode).toBe('');
      plain.unmount();
      const said = grid({ mode, hint: 'Scan a code and press Enter' });
      expect(said.get('.footer-end').text(), mode).toBe('Scan a code and press Enter');
      said.unmount();
    }
  });
});
