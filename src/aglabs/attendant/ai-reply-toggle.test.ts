import { describe, expect, it } from 'vitest';
import { toggleHint } from './ai-reply-toggle';

describe('toggleHint', () => {
  it('explains Assumir while the agent answers', () => {
    expect(toggleHint({ paused: false, agentName: 'Bia', autoResumeMinutes: 60 })).toBe(
      'Bia está respondendo esta conversa sozinha. Assumir pausa a IA aqui e passa a conversa para você.'
    );
  });

  it('shows the handoff note and when the agent comes back', () => {
    expect(
      toggleHint({ paused: true, agentName: 'Bia', autoResumeMinutes: 60, handoffSummary: 'Pedido para hoje.' })
    ).toBe(
      'Bia está pausada nesta conversa. Pedido para hoje. Volta a responder sozinha se a equipe ficar 1 h sem escrever e o cliente mandar mensagem. Retomar devolve agora.'
    );
  });

  it('native AI never comes back on its own', () => {
    expect(toggleHint({ paused: true, agentName: null, autoResumeMinutes: null })).toBe(
      'A IA está pausada nesta conversa. Retomar IA devolve a conversa agora.'
    );
  });
});
