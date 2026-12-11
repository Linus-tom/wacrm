// AG LABS: the native agent (auto-reply, drafts, playground) learns the
// company name from the CRM signup (Configurações → Empresa), so "Sobre a
// empresa" only has to say what the business does. Server only.
import type { SupabaseClient } from '@supabase/supabase-js';

/** One line, no instruction-like characters, bounded. */
function clean(name: string) {
  return name.replace(/[\r\n\t`<>[\]{}]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}

/** The company's own instructions with its name in front. Never throws. */
export async function withCompanyName(
  db: SupabaseClient,
  accountId: string,
  prompt: string | null
): Promise<string | null> {
  try {
    const { data } = await db.from('accounts').select('name').eq('id', accountId).maybeSingle();
    const name = clean((data?.name as string | null) ?? '');
    if (!name) return prompt;
    const line = `The business is called "${name}". Use this name when the customer asks who they are talking to.`;
    return prompt?.trim() ? `${line}\n${prompt}` : line;
  } catch {
    return prompt;
  }
}
