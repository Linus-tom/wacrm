// Google Agenda connector settings. Secrets stay on the server; nothing here is
// imported by client components.
export const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
] as const;

export type GoogleEndpoints = {
  auth: string;
  token: string;
  revoke: string;
  api: string;
};

/** GOOGLE_CALENDAR_FAKE_BASE_URL points every endpoint at a local fake server.
 * It exists for automated tests only and must never be set in production. */
export function googleEndpoints(): GoogleEndpoints {
  const fake = process.env.GOOGLE_CALENDAR_FAKE_BASE_URL?.replace(/\/+$/, '');
  if (fake)
    return {
      auth: `${fake}/o/oauth2/v2/auth`,
      token: `${fake}/token`,
      revoke: `${fake}/revoke`,
      api: `${fake}/calendar/v3`,
    };
  return {
    auth: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    revoke: 'https://oauth2.googleapis.com/revoke',
    api: 'https://www.googleapis.com/calendar/v3',
  };
}

export function googleClient(): { id: string; secret: string } | null {
  const id = process.env.GOOGLE_CALENDAR_CLIENT_ID?.trim();
  const secret = process.env.GOOGLE_CALENDAR_CLIENT_SECRET?.trim();
  return id && secret ? { id, secret } : null;
}

export function siteUrl(): string | null {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function callbackUrl(): string | null {
  const site = siteUrl();
  return site ? `${site}/api/aglabs/agenda/google/callback` : null;
}

/** Connector available: OAuth client and public site URL configured. */
export function googleConfigured() {
  return Boolean(googleClient() && callbackUrl());
}
