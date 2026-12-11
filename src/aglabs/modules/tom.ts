// AG LABS: Tom's direct questions about the company's modules. Each module
// recognises its own explicit reads (and the Agenda its reschedule request)
// and answers from the CRM, without the AI provider (docs/aglabs/MODULOS.md).
// Returns null when no module claims the message, so Tom handles it as
// usual. Server only.
import type { AccountContext } from '@/lib/auth/account';
import {
  answerAgendaQuestion,
  answerRescheduleRequest,
  parseAgendaQuestion,
  parseRescheduleRequest,
  type ModuleAnswer,
} from '@/aglabs/agenda/tom';
import { answerOrderQuestion, parseOrderQuestion } from '@/aglabs/orders/tom';

export type { ModuleAnswer };

export async function answerModuleQuestion(
  account: AccountContext,
  text: string,
  focusConversationId: string | null = null
): Promise<ModuleAnswer | null> {
  const order = parseOrderQuestion(text);
  if (order) return { reply: await answerOrderQuestion(account, order, focusConversationId), actions: [] };
  const reschedule = parseRescheduleRequest(text);
  if (reschedule) return answerRescheduleRequest(account, reschedule);
  const agenda = parseAgendaQuestion(text);
  if (agenda) return { reply: await answerAgendaQuestion(account, agenda), actions: [] };
  return null;
}
