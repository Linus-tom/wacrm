import { test, expect } from '@playwright/test';

// Only local form edits and mocked AI/knowledge reads. Never save settings.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('aglabs-ui-mode', 'assistente'));
  await page.route('**/api/ai/config', route => route.fulfill({ json: {
    configured: true, has_key: true, provider: 'chatgpt', model: 'gpt-5.6-luna',
    system_prompt: 'Empresa de teste. Atendimento cordial.', auto_reply_enabled: false,
  } }));
  await page.route('**/api/aglabs/ai/chatgpt', route => route.fulfill({ json: {
    connected: true, email: null, model: 'gpt-5.6-luna',
    models: ['gpt-5.6-luna', 'gpt-5.4-mini', 'gpt-5.4'],
  } }));
  await page.route('**/api/ai/knowledge', route => route.fulfill({ json: { documents: [] } }));
});

async function grows(field) {
  await field.fill('');
  const small = await field.boundingBox();
  expect(small.height).toBeLessThan(150);
  await field.fill(Array(18).fill('Uma linha de contexto.').join('\n'));
  await expect.poll(async () => (await field.boundingBox()).height).toBeGreaterThan(small.height + 100);
  await field.fill('');
  await expect.poll(async () => (await field.boundingBox()).height).toBeLessThan(150);
}

test('IA: título legível, seletor abaixo e lista abre para baixo', async ({ page }) => {
  await page.goto('/assistente?painel=1');
  await page.getByRole('button', { name: /^IA / }).click();
  const title = page.getByText('ChatGPT (assinatura)', { exact: true });
  const model = page.getByRole('combobox', { name: 'Modelo', exact: true });
  await expect(model).toBeVisible();
  expect((await model.boundingBox()).y).toBeGreaterThan((await title.boundingBox()).y);
  expect(await title.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await model.click();
  const popup = page.locator('[data-slot="select-content"]');
  await expect(popup).toBeVisible();
  expect((await popup.boundingBox()).y).toBeGreaterThanOrEqual((await model.boundingBox()).y + (await model.boundingBox()).height);
  await page.keyboard.press('Escape');
});

test('Sobre a empresa não tem status Escrito e cresce conforme o texto', async ({ page }) => {
  await page.goto('/assistente?painel=1');
  await expect(page.getByText('Escrito', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Sobre a empresa', exact: true }).click();
  await grows(page.locator('#aglabs-tom-about'));
});

test('Atendimento: instruções expansíveis e ação fora da área vazia', async ({ page }) => {
  await page.goto('/agente');
  await page.getByRole('button', { name: 'Configurações', exact: true }).click();
  await page.getByRole('button', { name: /^Instruções/ }).click();
  await grows(page.locator('#aglabs-agent-instructions'));
  await page.getByRole('button', { name: 'Voltar', exact: true }).click();
  await page.getByRole('button', { name: /^Base de conhecimento/ }).click();
  const empty = page.getByText('Nenhum documento ainda.', { exact: true });
  await expect(empty).toBeVisible();
  const box = await empty.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(90);
  expect(await empty.evaluate(el => parseFloat(getComputedStyle(el).paddingLeft))).toBeGreaterThanOrEqual(12);
  const add = page.getByRole('button', { name: /Adicionar documento/ });
  expect((await add.boundingBox()).y).toBeGreaterThanOrEqual(box.y + box.height);
});
