// AG LABS: isolated browser regressions with synthetic fixtures, not the
// deployed-app suite. Never reuse a server (including a live CRM).
import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const CRM = 'http://127.0.0.1:38752';
const SUPABASE = 'http://127.0.0.1:38753';
const production = process.env.ONBOARDING_PRODUCTION === '1';

export default defineConfig({
  testDir: './onboarding',
  timeout: 90_000,
  workers: 1,
  expect: { timeout: 25_000 },
  use: {
    baseURL: CRM,
    locale: 'pt-BR',
    launchOptions: process.env.CHROMIUM_PATH
      ? { executablePath: process.env.CHROMIUM_PATH }
      : {},
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'node onboarding/fake-supabase.mjs',
      url: SUPABASE,
      reuseExistingServer: false,
    },
    {
      command: production
        ? 'node .next/standalone/server.js'
        : 'npm run dev -- --hostname 127.0.0.1 --port 38752',
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      url: `${CRM}/login`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        HOSTNAME: '127.0.0.1',
        PORT: '38752',
        NEXT_TELEMETRY_DISABLED: '1',
        NEXT_PUBLIC_APP_LOCALE: 'pt',
        NEXT_PUBLIC_SUPABASE_URL: SUPABASE,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'fixture-anon',
        ENCRYPTION_KEY: '0'.repeat(64),
        META_APP_SECRET: 'fixture-secret',
      },
    },
  ],
});
