import { test, expect } from '@playwright/test'

test('首頁可以開啟', async ({ page }) => {
  const response = await page.goto('/')
  expect(response?.status()).toBeLessThan(500)
  await expect(page.locator('body')).toBeVisible()
})
