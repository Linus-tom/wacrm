export const USER = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'onboarding@example.invalid',
  aud: 'authenticated',
  role: 'authenticated',
  app_metadata: {},
  user_metadata: {},
  created_at: '2026-01-01T00:00:00Z',
};
export const ACCOUNT = {
  id: '00000000-0000-4000-8000-000000000002',
  name: 'Loja Fictícia',
  default_currency: 'BRL',
};
export const PROFILE = {
  id: '00000000-0000-4000-8000-000000000003',
  full_name: 'Pessoa Fictícia',
  email: USER.email,
  beta_features: [],
  account_id: ACCOUNT.id,
  account_role: 'owner',
};
const encode = (value) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

export function session({ expired = false } = {}) {
  const expires_at = Math.floor(Date.now() / 1000) + (expired ? -120 : 3600);
  return {
    // Fixture transport only: no real JWT or signing material.
    access_token: `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: USER.id, exp: expires_at, role: USER.role })}.Zml4dHVyZQ`,
    refresh_token: 'fixture-refresh',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at,
    user: USER,
  };
}

export const COOKIE = 'sb-127-auth-token';
export const cookieValue = (session) => `base64-${encode(session)}`;
