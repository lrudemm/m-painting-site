import { test, expect } from '@playwright/test';

// Key user flow 1: a customer creates an account, signs out, and signs back in.
test('a customer registers, signs out, and signs back in', async ({ page }) => {
  const email = `customer-${Date.now()}@test.local`;

  await page.goto('/account.html');
  const register = page.locator('#registerForm');
  await register.getByLabel('Name', { exact: true }).fill('E2E Customer');
  await register.getByLabel('Email', { exact: true }).fill(email);
  await register.getByLabel(/^Password/).fill('longenough');
  await register.getByRole('button', { name: 'Create account' }).click();

  await expect(page.getByRole('heading', { name: 'Welcome, E2E Customer' })).toBeVisible();

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.locator('#loginForm')).toBeVisible();

  const login = page.locator('#loginForm');
  await login.getByLabel('Email', { exact: true }).fill(email);
  await login.getByLabel('Password', { exact: true }).fill('longenough');
  await login.getByRole('button', { name: 'Sign in' }).click();

  await expect(page.getByRole('heading', { name: 'Welcome, E2E Customer' })).toBeVisible();
});

// Key user flow 2: the admin signs in, adds a painting, and sees it in the gallery.
test('the admin signs in, adds a painting, and it appears in the gallery', async ({ page }) => {
  const title = `E2E Harbor ${Date.now()}`;

  await page.goto('/admin.html');
  await page.locator('#adminEmail').fill('admin@test.local');
  await page.locator('#adminPassword').fill('e2e-admin-pass');
  await page.locator('#loginForm').getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('#adminSignedIn')).toBeVisible();

  await page.goto('/add-painting.html');
  await page.locator('#title').fill(title);
  await page.locator('#medium').fill('Oil on canvas');
  await page.locator('#width').fill('16');
  await page.locator('#height').fill('20');
  await page.locator('#price').fill('650');
  await page.getByRole('button', { name: 'Add Painting' }).click();

  await page.goto('/gallery.html');
  await expect(page.getByText(title)).toBeVisible();
});
