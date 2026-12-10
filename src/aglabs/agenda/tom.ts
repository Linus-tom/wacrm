// AG LABS: Tom answers direct Agenda questions ("agenda de hoje") from the
// CRM itself, like the Pedidos queries: appointments never go to the
// company's AI provider. Recognises only explicit reads. Server only.
import type { AccountContext } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { canUseModule } from '@/aglabs/modules/account-modules';
import { addDays, civilDate, civilKey, dateInZone, dayBoundary, parsePolicy } from './policy';
import { localParts } from './time';

export type AgendaQuestion = { kind: 'day'; offset: number } | { kind: 'date'; day: string } | { kind: 'next' };

const DEFAULT_ZONE = 'America/Sao_Paulo';
const MAX_ROWS = 30;
const NEXT_DAYS = 30;
const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

function normalize(text: string) {
  return text
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[?.!]+$/, '')
    .replace(/\s+/g, ' ');
}

export function parseAgendaQuestion(text: string, today = ''): AgendaQuestion | null {
  const q = normalize(text);
  if (q.length > 60) return null;
  if (/^(?:\/agenda|agenda|minha agenda|(?:a )?agenda (?:de )?hoje|(?:os )?agendamentos (?:de )?hoje|(?:quem|o que) (?:tem|temos) (?:na agenda )?hoje)$/.test(q))
    return { kind: 'day', offset: 0 };
  if (/^(?:(?:a )?agenda|(?:os )?agendamentos|(?:quem|o que) (?:tem|temos)(?: na agenda)?) (?:de |para )?amanha$/.test(q))
    return { kind: 'day', offset: 1 };
  if (/^(?:\/proximos|proximos agendamentos|proximos horarios(?: marcados)?)$/.test(q)) return { kind: 'next' };
  const date = /^(?:\/agenda|(?:a )?agenda|(?:os )?agendamentos) (?:de |do dia |dia )?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(q);
  if (date) {
    const year = date[3] ?? (today.slice(0, 4) || String(new Date().getUTCFullYear()));
    const day = `${year}-${date[2].padStart(2, '0')}-${date[1].padStart(2, '0')}`;
    return civilDate(day) === null ? null : { kind: 'date', day };
  }
  return null;
}

type Row = {
  starts_at: string;
  ends_at: string;
  kind: string;
  title: string | null;
  professional_id: string;
  contact: { name: string | null; phone: string | null } | null;
};

function label(day: string) {
  const ms = civilDate(day)!;
  const [, m, d] = day.split('-');
  return `${WEEKDAYS[new Date(ms).getUTCDay()]}, ${d}/${m}`;
}

function line(row: Row, zone: string, names: Map<string, string> | null) {
  const start = localParts(Date.parse(row.starts_at), zone);
  const end = localParts(Date.parse(row.ends_at), zone);
  const who =
    row.kind === 'block'
      ? `Ocupado${row.title ? ` (${row.title})` : ''}`
      : row.contact?.name || row.contact?.phone || row.title || 'Cliente';
  const pro = names ? ` · ${names.get(row.professional_id) ?? ''}` : '';
  return { day: start.date, text: `- ${start.time}–${end.time} ${who}${pro}` };
}

/** Text answer for Tom. Agent role and the module grant are required. */
export async function answerAgendaQuestion(
  account: AccountContext,
  question: AgendaQuestion,
  now = Date.now()
): Promise<string> {
  if (!(await canUseModule(account, 'agenda'))) return 'A Agenda não está disponível para sua conta.';
  const db = supabaseAdmin();
  const pros = await db
    .from('aglabs_agenda_professionals')
    .select('id,display_name,scheduling_policy')
    .eq('account_id', account.accountId)
    .eq('active', true)
    .order('display_name')
    .limit(50);
  if (pros.error) return 'Não consegui consultar a Agenda agora. Tente novamente.';
  if (!pros.data.length) return 'A Agenda ainda não tem profissionais ativas.';
  const zone = parsePolicy(pros.data[0].scheduling_policy)?.timeZone ?? DEFAULT_ZONE;
  const names = pros.data.length > 1 ? new Map(pros.data.map((p) => [p.id as string, p.display_name as string])) : null;

  const today = dateInZone(now, zone);
  let from: number;
  let to: number;
  let title: string;
  if (question.kind === 'next') {
    from = now;
    to = dayBoundary(addDays(civilDate(today)!, NEXT_DAYS), zone);
    title = 'Próximos agendamentos';
  } else {
    const day = question.kind === 'date' ? question.day : civilKey(addDays(civilDate(today)!, question.offset));
    from = dayBoundary(civilDate(day)!, zone);
    to = dayBoundary(addDays(civilDate(day)!, 1), zone);
    const tomorrow = civilKey(addDays(civilDate(today)!, 1));
    const relative = day === today ? 'hoje' : day === tomorrow ? 'amanhã' : null;
    title = relative ? `Agenda de ${relative} (${label(day)})` : `Agenda de ${label(day)}`;
  }

  const result = await db
    .from('aglabs_agenda_reservations')
    .select('starts_at,ends_at,kind,title,professional_id,contact:contacts(name,phone)')
    .eq('account_id', account.accountId)
    .in('professional_id', pros.data.map((p) => p.id))
    .is('cancelled_at', null)
    .gt('ends_at', new Date(from).toISOString())
    .lt('starts_at', new Date(to).toISOString())
    .order('starts_at')
    .limit(MAX_ROWS + 1);
  if (result.error) return 'Não consegui consultar a Agenda agora. Tente novamente.';
  const rows = (result.data as unknown as Row[]).filter((r) => question.kind !== 'next' || r.kind === 'booking');
  if (!rows.length) return `${title}: nenhum horário marcado.`;

  const lines: string[] = [];
  let lastDay = '';
  for (const row of rows.slice(0, MAX_ROWS)) {
    const { day, text } = line(row, zone, names);
    if (question.kind === 'next' && day !== lastDay) lines.push(`${label(day)}:`);
    lastDay = day;
    lines.push(text);
  }
  const more = rows.length > MAX_ROWS ? '\nHá mais horários na aba Agenda.' : '';
  return `${title}:\n${lines.join('\n')}${more}`;
}
