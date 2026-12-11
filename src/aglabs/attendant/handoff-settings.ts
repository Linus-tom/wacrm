// AG LABS: the company's Transferências (migration 9036), the same for the
// native agent and for a managed one (Bia, Jasmim…): when a forgotten
// handoff comes back to the AI and when the team is reminded of it. Stored
// on aglabs_assistant; a company without that row uses the defaults.
import type { SupabaseClient } from '@supabase/supabase-js';

export interface HandoffSettings {
  /** The AI takes a handed-off conversation back after this long without the team (0 = never). */
  autoResumeMinutes: number;
  /** The team is reminded of an unanswered handoff after this long (0 = never). */
  reminderMinutes: number;
}

export const DEFAULT_HANDOFF: HandoffSettings = { autoResumeMinutes: 60, reminderMinutes: 15 };

type Row = { account_id: string; handoff_auto_resume_minutes: number | null; handoff_reminder_minutes: number | null };

function fromRow(row: Row | null | undefined): HandoffSettings {
  return {
    autoResumeMinutes: row?.handoff_auto_resume_minutes ?? DEFAULT_HANDOFF.autoResumeMinutes,
    reminderMinutes: row?.handoff_reminder_minutes ?? DEFAULT_HANDOFF.reminderMinutes,
  };
}

const COLUMNS = 'account_id,handoff_auto_resume_minutes,handoff_reminder_minutes';

export async function loadHandoffSettings(db: SupabaseClient, accountId: string): Promise<HandoffSettings> {
  const { data, error } = await db.from('aglabs_assistant').select(COLUMNS).eq('account_id', accountId).maybeSingle();
  if (error) throw error;
  return fromRow(data as Row | null);
}

/** Settings of several companies at once (the reminder cron). */
export async function loadHandoffSettingsFor(
  db: SupabaseClient,
  accountIds: string[]
): Promise<Map<string, HandoffSettings>> {
  const out = new Map<string, HandoffSettings>();
  if (accountIds.length === 0) return out;
  const { data, error } = await db.from('aglabs_assistant').select(COLUMNS).in('account_id', accountIds);
  if (error) throw error;
  const rows = new Map(((data ?? []) as Row[]).map((r) => [r.account_id, r]));
  for (const id of accountIds) out.set(id, fromRow(rows.get(id)));
  return out;
}
