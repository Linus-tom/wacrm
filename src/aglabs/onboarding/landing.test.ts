import { describe, expect, it } from 'vitest';
import { resolveLanding } from './landing';

const firstLogin = {
  session: 'signed-in',
  ready: true,
  assistenteEntry: true,
  assistenteHomeRedirect: '/inicio',
  entryReady: true,
  startWizard: true,
} as const;

describe('authenticated landing', () => {
  it('only sends a settled, signed-out session to login', () => {
    expect(resolveLanding({ ...firstLogin, session: 'checking' })).toEqual({
      kind: 'wait',
    });
    expect(resolveLanding({ ...firstLogin, session: 'signed-out' })).toEqual({
      kind: 'replace',
      href: '/login',
    });
  });

  it('waits for mode, membership and relevant setup reads', () => {
    expect(resolveLanding({ ...firstLogin, ready: false })).toEqual({
      kind: 'wait',
    });
    expect(resolveLanding({ ...firstLogin, entryReady: false })).toEqual({
      kind: 'wait',
    });
  });

  it('reaches the wizard directly on first login', () => {
    expect(resolveLanding(firstLogin)).toEqual({
      kind: 'replace',
      href: '/bem-vindo',
    });
  });

  it('lands at Início when a wizard should not auto-start', () => {
    const returning = { ...firstLogin, startWizard: false };
    expect(resolveLanding(returning)).toEqual({
      kind: 'replace',
      href: '/inicio',
    });
    expect(
      resolveLanding({ ...returning, assistenteHomeRedirect: null })
    ).toEqual({ kind: 'render' });
  });

  it('does not gate other routes (Avançado, Visão geral or direct links) on setup', () => {
    expect(
      resolveLanding({
        ...firstLogin,
        assistenteEntry: false,
        entryReady: false,
      })
    ).toEqual({ kind: 'render' });
  });
});
