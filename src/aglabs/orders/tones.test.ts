import { describe, expect, it } from 'vitest';
import { ORDER_STATUSES, type OrderStatus } from './domain';
import { orderTone, STATUS_TONE, TONES } from './tones';

describe('cores das etapas', () => {
  it('cada etapa aberta tem uma cor própria', () => {
    const open = (Object.keys(ORDER_STATUSES) as OrderStatus[]).filter((s) => s !== 'concluido' && s !== 'cancelado');
    const buttons = open.map((s) => TONES[STATUS_TONE[s]].button);
    expect(new Set(buttons).size).toBe(open.length);
  });

  it('alteração pendente vem antes da etapa, exceto em pedido encerrado', () => {
    expect(orderTone('confirmado', true)).toBe('change');
    expect(orderTone('confirmado', false)).toBe('accepted');
    expect(orderTone('concluido', true)).toBe('done');
  });
});
