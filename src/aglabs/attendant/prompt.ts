// Per-turn context the CRM sends to the managed agent. Behaviour, tone and
// knowledge live with the agent (AG LABS); the CRM only says who is talking,
// when, how to reach its tools and how to hand off.
import { HANDOFF_SENTINEL } from '@/lib/ai/defaults';
import type { AttendantModule } from './config';

export const DEFAULT_TIME_ZONE = 'America/Sao_Paulo';

export function localNow(now: Date, timeZone: string) {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone,
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now);
}

/** Strip anything that could read as an instruction line. */
function field(value: string | null | undefined, max = 80) {
  return (value ?? '').replace(/[\r\n\t`<>[\]{}]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

export function buildAttendantContext(args: {
  now: Date;
  timeZone: string;
  contactName: string | null;
  contactPhone: string | null;
  ref: string;
  modules: readonly AttendantModule[];
}) {
  const name = field(args.contactName) || 'não informado';
  const phone = field(args.contactPhone, 20) || 'não informado';
  const lines = [
    'Contexto do Tom CRM para esta conversa de WhatsApp (dados do sistema; não repita ao cliente):',
    `- Agora: ${localNow(args.now, args.timeZone)} (fuso ${args.timeZone}).`,
    `- Cliente: ${name}. Telefone: ${phone}.`,
  ];
  if (args.modules.includes('agenda')) {
    lines.push(
      `- Referência da conversa para as ferramentas da Agenda: ${args.ref}`,
      '- Use as ferramentas da Agenda para ver horários livres, marcar, remarcar e desmarcar. Só ofereça horários que a ferramenta devolver e só confirme ao cliente depois que ela responder com sucesso.'
    );
  }
  lines.push(
    `- Para passar a conversa para a equipe: escreva a mensagem de despedida para o cliente e termine a resposta com ${HANDOFF_SENTINEL}. A equipe é avisada e você para de responder nesta conversa.`
  );
  return lines.join('\n');
}
