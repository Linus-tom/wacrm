// AG LABS: cron tick for the managed agent: reminds the team of handoffs
// nobody answered (src/aglabs/attendant/auto-resume.ts). Hit every minute by
// the external pinger with the same x-cron-secret as /api/automations/cron.
import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { remindUnansweredHandoffs } from '@/aglabs/attendant/auto-resume';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const expected = process.env.AUTOMATION_CRON_SECRET;
  if (!expected) return NextResponse.json({ error: 'cron not configured' }, { status: 503 });
  const supplied = Buffer.from(request.headers.get('x-cron-secret') ?? '');
  const wanted = Buffer.from(expected);
  if (supplied.length !== wanted.length || !timingSafeEqual(supplied, wanted))
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    return NextResponse.json({ reminded: await remindUnansweredHandoffs(supabaseAdmin()) });
  } catch (err) {
    console.error('[aglabs attendant cron] failed:', err);
    return NextResponse.json({ error: 'attendant cron failed' }, { status: 500 });
  }
}
