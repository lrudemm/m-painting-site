import { test, expect } from '@playwright/test';

// Key user flow: a visitor fills in the contact form for a commission and sends it.
// The server saves the inquiry, and the page shows a confirmation message.
test('a visitor sends a commission inquiry and sees the confirmation', async ({ page }) => {
  await page.goto('/form.html');

  await page.getByLabel('Full Name').fill('Test Visitor');
  await page.getByLabel('Email Address').fill('visitor@example.com');
  await page.getByLabel('Phone Number').fill('555-123-4567');
  await page.getByLabel('Commission a Painting').check();
  await page.getByLabel('Preferred Medium').selectOption('oil');
  await page.getByLabel('Estimated Size').fill('16x20');
  await page.getByLabel('Message').fill('I would like a harbor scene for my living room.');

  await page.getByRole('button', { name: 'Send Inquiry' }).click();

  // Web-first assertion: Playwright retries until the text appears, so no fixed sleep is needed.
  await expect(page.getByRole('status')).toContainText(
    'Thank you! Your commission request has been received'
  );
  await expect(page.getByRole('status')).toBeVisible();
});
