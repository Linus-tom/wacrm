import { describe, expect, it } from 'vitest';
import { toggleHint } from './ai-reply-toggle';

describe('toggleHint', () => {
  it('explains Assumir while the agent answers', () => {
    expect(toggleHint({ paused: false, agentName: 'Bia', autoResumeMinutes: 60 })).toBe(
      'Bia está atendendo esta conversa. Assumir pausa a IA aqui e passa a conversa para você.'
    );
  });

  it('shows the handoff note and when the agent comes back', () => {
    expect(
      toggleHint({ paused: true, agentName: 'Bia', autoResumeMinutes: 60, handoffSummary: 'Pedido para hoje.' })
    ).toBe(
      'Bia em pausa nesta conversa. Pedido para hoje. Volta a atender se a equipe ficar 1 h sem escrever e o cliente mandar mensagem. Retomar IA devolve a conversa agora.'
    );
  });

  it('without automatic return, only Retomar brings it back', () => {
    expect(toggleHint({ paused: true, agentName: 'Atendimento', autoResumeMinutes: 0 })).toBe(
      'Atendimento em pausa nesta conversa. Retomar IA devolve a conversa agora.'
    );
  });
});
