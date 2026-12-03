import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import DeskShell from '../src/layout/DeskShell.vue';

/** Quasar's layout parts as plain wrappers: the spec checks the shell's own attribute. */
const stubs = { 'q-layout': { template: '<div class="q-layout-stub"><slot /></div>' }, 'q-header': { template: '<header><slot /></header>' }, 'q-page-container': { template: '<main><slot /></main>' } };

describe('DeskShell tint', () => {
  it('names the app part on the shell (an admin or partner panel); no tint, no attribute', () => {
    const tinted = mount(DeskShell, { props: { tint: 'partner' }, global: { stubs } });
    expect(tinted.find('.q-layout-stub').attributes('data-desk-tint')).toBe('partner');
    tinted.unmount();
    const plain = mount(DeskShell, { global: { stubs } });
    expect(plain.find('.q-layout-stub').attributes('data-desk-tint')).toBeUndefined();
    plain.unmount();
  });
});
