import { describe, expect, it } from 'vitest';
import { ASSISTENTE_NAV, withModuleNav } from './nav';

describe('withModuleNav', () => {
  it('põe os módulos logo depois de Conversas', () => {
    const hrefs = withModuleNav(ASSISTENTE_NAV, ['agenda'], (item) => item).map((i) => i.href);
    expect(hrefs.slice(0, 3)).toEqual(['/inicio', '/inbox', '/agenda']);
  });
  it('mantém o menu sem módulos', () => {
    expect(withModuleNav(ASSISTENTE_NAV, [], (item) => item)).toBe(ASSISTENTE_NAV);
  });
});
