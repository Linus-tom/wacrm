import { expect, test } from '@playwright/test';
import { ACCOUNT, COOKIE, PROFILE, cookieValue, session } from './fixtures.mjs';

function deferred() {
  let release;
  const promise = new Promise((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

async function fixture(
  page,
  baseURL,
  {
    mode = 'assistente',
    role = 'owner',
    completed = false,
    failed = false,
    holdProfile,
    holdAi,
    slowAuth,
    storageBlocked = false,
  } = {}
) {
  const currentSession = session();
  await page
    .context()
    .addCookies([
      { name: COOKIE, value: cookieValue(currentSession), url: baseURL },
    ]);
  await page.addInitScript(
    ({ mode, storageBlocked }) => {
      localStorage.setItem('aglabs-ui-mode', mode);
      if (storageBlocked) {
        const setItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
          if (key.startsWith('aglabs-onboarding-later:'))
            throw new Error('fixture: blocked storage write');
          return setItem.call(this, key, value);
        };
      }
      // Record content even if it mounts for a single paint, then disappears.
      window.bootstrapSeen = { home: false, sidebar: false };
      new MutationObserver(() => {
        window.bootstrapSeen.home ||=
          !!document.querySelector('#home-greeting');
        window.bootstrapSeen.sidebar ||=
          !!document.querySelector('#wacrm-sidebar');
      }).observe(document, { subtree: true, childList: true });
    },
    { mode, storageBlocked }
  );
  const counts = {
    profile: 0,
    setupWhatsApp: 0,
    ai: 0,
    overview: 0,
    attemptsToLogin: 0,
    refresh: 0,
  };
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.origin === baseURL && url.pathname === '/login')
      counts.attemptsToLogin++;
  });
  if (slowAuth) {
    // Middleware gets the original valid cookie. Only the browser SDK sees an
    // expired cookie, so refreshing can be paused past the old 3s timeout.
    await page.addInitScript(
      ({ name, value }) => {
        const cookie = Object.getOwnPropertyDescriptor(
          Document.prototype,
          'cookie'
        );
        let expired = true;
        Object.defineProperty(document, 'cookie', {
          get() {
            const stored = cookie.get.call(this);
            return expired
              ? stored.replace(new RegExp(`${name}=[^;]+`), `${name}=${value}`)
              : stored;
          },
          set(next) {
            if (next.startsWith(`${name}=`)) expired = false;
            cookie.set.call(this, next);
          },
        });
      },
      { name: COOKIE, value: cookieValue(session({ expired: true })) }
    );
    await page.route('**/auth/v1/token?**', async (route) => {
      counts.refresh++;
      await slowAuth.promise;
      await route.fulfill({ json: currentSession });
    });
  }

  await page.route('**/rest/v1/**', async (route) => {
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case '/rest/v1/profiles':
        counts.profile++;
        await holdProfile?.promise;
        return route.fulfill({ json: [{ ...PROFILE, account_role: role }] });
      case '/rest/v1/accounts':
        return route.fulfill({ json: [ACCOUNT] });
      case '/rest/v1/aglabs_assistant':
        return route.fulfill({
          json: completed
            ? [{ name: 'Tom', onboarding_completed_at: '2026-01-01T00:00:00Z' }]
            : [],
        });
      case '/rest/v1/whatsapp_config':
        // Advanced mode still checks the WhatsApp provider for its health alert.
        // Count only the connection-status read used by onboarding.
        if (url.searchParams.get('select') === 'status') counts.setupWhatsApp++;
        return route.fulfill({ json: [] });
      case '/rest/v1/rpc/dashboard_overview':
        counts.overview++;
        return route.fulfill({ json: null });
      default:
        return route.fulfill({ json: [] });
    }
  });
  await page.route('**/api/ai/config', async (route) => {
    counts.ai++;
    await holdAi?.promise;
    return route.fulfill(
      failed
        ? { status: 500, json: { error: 'fixture failure' } }
        : { json: { configured: false } }
    );
  });
  await page.route('**/api/evolution/health', (route) =>
    route.fulfill({ json: {} })
  );
  await page.route('**/api/aglabs/sales', (route) =>
    route.fulfill({ json: null })
  );
  return counts;
}

const wizard = (page) =>
  page.getByRole('heading', { name: /Qual é a sua empresa/ });
const home = (page) =>
  page.getByRole('heading', { name: /O que temos para hoje, Loja Fictícia/ });

test('slow auth and setup reaches wizard without intermediate screens or duplicate requests', async ({
  page,
  baseURL,
}) => {
  const slowAuth = deferred();
  const holdAi = deferred();
  const counts = await fixture(page, baseURL, { slowAuth, holdAi });
  await page.goto('/dashboard');
  await expect.poll(() => counts.refresh).toBe(1);
  try {
    // Exceed the previous false-signed-out deadline while the SDK refreshes.
    await expect(
      page.getByText('Carregando...', { exact: true })
    ).toBeVisible();
    await new Promise((resolve) => setTimeout(resolve, 3200));
    expect(counts.attemptsToLogin).toBe(0);
    expect(counts.profile).toBe(0);
  } finally {
    slowAuth.release();
  }
  await expect.poll(() => counts.ai).toBe(1);
  expect(counts.overview).toBe(0);
  await expect.poll(() => counts.setupWhatsApp).toBe(1);
  holdAi.release();
  await expect(page).toHaveURL(/\/bem-vindo$/);
  await expect(wizard(page)).toBeVisible();
  expect(await page.evaluate(() => window.bootstrapSeen)).toMatchObject({
    home: false,
    sidebar: false,
  });
  expect(counts).toMatchObject({
    attemptsToLogin: 0,
    profile: 1,
    ai: 1,
    overview: 0,
    setupWhatsApp: 1,
  });
  if (process.env.ONBOARDING_SCREENSHOTS) {
    await page.screenshot({
      path: `${process.env.ONBOARDING_SCREENSHOTS}/onboarding-wizard.png`,
    });
  }
  await page.getByRole('button', { name: 'Fazer depois' }).click();
  await expect(home(page)).toBeVisible();
  expect(counts).toMatchObject({ ai: 1, setupWhatsApp: 1 });
  if (process.env.ONBOARDING_SCREENSHOTS) {
    await page.screenshot({
      path: `${process.env.ONBOARDING_SCREENSHOTS}/onboarding-return-home.png`,
    });
  }
  await expect
    .poll(() =>
      page.evaluate(
        (key) => localStorage.getItem(key),
        `aglabs-onboarding-later:${ACCOUNT.id}`
      )
    )
    .toBe('1');
});

test('signed-out visitors still return to login', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login$/);
  await expect(wizard(page)).toHaveCount(0);
  await expect(home(page)).toHaveCount(0);
});

test('advanced mode keeps the dashboard and does not start the onboarding reads', async ({
  page,
  baseURL,
}) => {
  const holdProfile = deferred();
  const counts = await fixture(page, baseURL, {
    mode: 'avancado',
    holdProfile,
  });
  await page.goto('/dashboard');
  await expect.poll(() => counts.profile).toBe(1);
  expect(counts.overview).toBe(0);
  holdProfile.release();
  await expect.poll(() => counts.overview).toBeGreaterThan(0);
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(counts).toMatchObject({ profile: 1, ai: 0, setupWhatsApp: 0 });
});

test('explicit overview link remains in place without assistant setup queries', async ({
  page,
  baseURL,
}) => {
  const counts = await fixture(page, baseURL);
  await page.goto('/dashboard?visao=geral');
  await expect.poll(() => counts.overview).toBeGreaterThan(0);
  await expect(page).toHaveURL(/\/dashboard\?visao=geral$/);
  expect(counts).toMatchObject({ ai: 0, setupWhatsApp: 0 });
});

test('a member visiting the wizard directly returns home, without onboarding queries', async ({
  page,
  baseURL,
}) => {
  const counts = await fixture(page, baseURL, { role: 'agent' });
  await page.goto('/bem-vindo');
  await expect(home(page)).toBeVisible();
  await expect(page).toHaveURL(/\/inicio$/);
  expect(counts).toMatchObject({ profile: 1, ai: 0, setupWhatsApp: 0 });
});

test('completed setup keeps home and reads AI configuration only once', async ({
  page,
  baseURL,
}) => {
  const holdAi = deferred();
  const counts = await fixture(page, baseURL, { completed: true, holdAi });
  await page.goto('/dashboard');
  try {
    await expect(home(page)).toBeVisible();
    await expect(page).toHaveURL(/\/inicio$/);
    await expect.poll(() => counts.ai).toBe(1);
    await expect.poll(() => counts.setupWhatsApp).toBe(1);
    expect(counts.profile).toBe(1);
  } finally {
    holdAi.release();
  }
});

test('failed setup read leaves home usable instead of starting the wizard', async ({
  page,
  baseURL,
}) => {
  await fixture(page, baseURL, { failed: true });
  await page.goto('/inicio');
  await expect(home(page)).toBeVisible();
  await expect(page).toHaveURL(/\/inicio$/);
});

test('snooze works during this app session if writing storage is blocked', async ({
  page,
  baseURL,
}) => {
  const counts = await fixture(page, baseURL, { storageBlocked: true });
  await page.goto('/bem-vindo');
  await expect(wizard(page)).toBeVisible();
  await page.getByRole('button', { name: 'Fazer depois' }).click();
  await expect(home(page)).toBeVisible();
  await expect(page).toHaveURL(/\/inicio$/);
  expect(counts).toMatchObject({ ai: 1, setupWhatsApp: 1 });
});
