// The built page against demo mode's made-up server (server/demo.ts), on a
// desktop and a phone: the server's state and who's on in words, the altars
// on the map reachable by name, and a restart from the page, which asks for
// the password, says who it will disconnect, and then shows it under way.
// Each project has its own server (playwright.config.ts), so each restart
// below starts from up.

import { expect, test } from '@playwright/test';

test('the state, who is on, and the altars, in words', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Long Night is up.');
  await expect(page.getByText('2 of 16 playing.')).toBeVisible();
  await expect(page.getByText('203.0.113.7:15637')).toBeVisible();
  await expect(page.getByRole('img', { name: /^Flame Altar, / })).toHaveCount(9);
  await expect(page.getByText('blocks built since')).toBeVisible();
});

test('a restart asks for the password, says who it disconnects, then shows it under way', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Restart' }).click();

  const signIn = page.getByRole('dialog');
  await signIn.getByLabel('Password').fill('wrong');
  await signIn.getByRole('button', { name: 'Sign in' }).click();
  await expect(signIn.getByText('That isn’t the password')).toBeVisible();
  await signIn.getByLabel('Password').fill('demo');
  await signIn.getByRole('button', { name: 'Sign in' }).click();

  const confirm = page.getByRole('dialog', { name: 'Restart the server?' });
  await expect(confirm).toContainText('The 2 people playing are disconnected.');
  await confirm.getByRole('button', { name: 'Restart' }).click();

  await expect(page.getByText('Restarting the server…')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Long Night is restarting.');
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
});
