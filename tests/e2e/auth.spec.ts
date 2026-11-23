import { test, expect } from '@playwright/test'

test.describe('已登入', () => {
  test('可進入我的課程頁而不被導回登入頁', async ({ page }) => {
    await page.goto('/myCourses')
    await expect(page).toHaveURL(/\/myCourses/)
  })
})

test.describe('未登入', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('進入我的課程頁會被導向登入頁', async ({ page }) => {
    // 開發環境下會導向入口站的本機登入頁（如 superbox.localhost:3000/login）
    await page.goto('/myCourses')
    await page.waitForURL(/(superbox|easylearn)\.localhost:3000\/login/)
  })
})
