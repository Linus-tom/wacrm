import { expect, test } from '@playwright/test';

// Requires an isolated test account with the Agenda flag and one active professional.
// Never saves the draft: a read/write test with synthetic bookings belongs in a disposable DB.
test('expediente abre em painel separado sem deslocar a semana', async ({
  page,
}) => {
  test.skip(
    process.env.E2E_AGENDA !== '1',
    'Requer Agenda provisionada para a conta de teste.'
  );
  await page.addInitScript(() =>
    localStorage.setItem('aglabs-ui-mode', 'assistente')
  );
  await page.goto('/agenda');
  const trigger = page.getByRole('button', { name: 'Expediente', exact: true });
  await expect(trigger).toBeVisible();
  const day = page.locator('article').first();
  await expect(day).toBeVisible();
  const before = await day.boundingBox();
  await trigger.click();
  const panel = page.getByRole('dialog', { name: 'Configurar expediente' });
  await expect(panel).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Configurar expediente' })
  ).toBeFocused();
  expect(await day.boundingBox()).toEqual(before);
  await expect(
    panel.getByRole('button', { name: 'Salvar expediente' })
  ).toBeInViewport();

  const sunday = panel.getByRole('group', { name: 'Domingo' });
  const shifts = sunday.getByRole('textbox');
  const initial = await shifts.count();
  await sunday
    .getByRole('button', { name: 'Adicionar turno: Domingo' })
    .click();
  await expect(shifts).toHaveCount(initial + 2);
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(shifts).toHaveCount(initial);
});
