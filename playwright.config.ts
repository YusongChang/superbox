import { defineConfig, devices } from '@playwright/test'

// 載入 E2E 專用環境變數（帳密等，已被 .gitignore 的 .env.* 忽略）
// 檔案不存在時不中斷，由 auth.setup.ts 檢查必要變數並給出明確錯誤
try {
  process.loadEnvFile('.env.e2e')
} catch {
  // ignore
}

const AUTH_FILE = 'tests/e2e/.auth/user.json'

// 使用分站子網域（*.localhost 會解析到本機），與實際登入後的跳轉行為一致。
// 純 localhost 的根路徑會在 SSR 被導向 /login，無法以 ?token= 登入。
const brand = process.env.E2E_BRAND === 'easylearn' ? 'easylearn' : 'superbox'
const siteId = process.env.E2E_SITE_ID ?? '1'
const BASE_URL = `http://${brand}${siteId}.localhost:3000`

export default defineConfig({
  testDir: 'tests/e2e',
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    // 預設 headless；需要看到瀏覽器視窗時使用 `pnpm test:e2e --headed`
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    // 先登入並存下登入狀態
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    {
      name: 'chromium',
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'], storageState: AUTH_FILE },
    },
  ],
  webServer: {
    command: 'pnpm dev',
    url: 'http://localhost:3000',
    reuseExistingServer: true,
    timeout: 120_000,
  },
})
