// AG LABS: Tom's direct questions about the company's modules. Each module
// recognises its own explicit reads and answers from the CRM, without the
// AI provider (docs/aglabs/MODULOS.md). Returns null when no module claims
// the message, so Tom handles it as usual. Server only.
import type { AccountContext } from '@/lib/auth/account';
import { answerAgendaQuestion, parseAgendaQuestion } from '@/aglabs/agenda/tom';
import { answerOrderQuestion, parseOrderQuestion } from '@/aglabs/orders/tom';

export async function answerModuleQuestion(
  account: AccountContext,
  text: string,
  focusConversationId: string | null = null
): Promise<string | null> {
  const order = parseOrderQuestion(text);
  if (order) return answerOrderQuestion(account, order, focusConversationId);
  const agenda = parseAgendaQuestion(text);
  if (agenda) return answerAgendaQuestion(account, agenda);
  return null;
}
