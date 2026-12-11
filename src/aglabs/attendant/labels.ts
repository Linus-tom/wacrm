// AG LABS: handoff timing choices and labels, shared by the server and the
// dashboard (src/aglabs/attendant/auto-resume.ts).

/** Choices shown to the company (minutes; 0 = never). */
export const AUTO_RESUME_CHOICES = [0, 30, 60, 120, 240] as const;
export const REMINDER_CHOICES = [0, 10, 15, 30, 60] as const;

export function isAutoResumeChoice(v: unknown): v is number {
  return typeof v === 'number' && (AUTO_RESUME_CHOICES as readonly number[]).includes(v);
}
export function isReminderChoice(v: unknown): v is number {
  return typeof v === 'number' && (REMINDER_CHOICES as readonly number[]).includes(v);
}

/** "60 min", "2 h". */
export function minutesLabel(minutes: number): string {
  if (minutes < 60 || minutes % 60 !== 0) return `${minutes} min`;
  return `${minutes / 60} h`;
}
