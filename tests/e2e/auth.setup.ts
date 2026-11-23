import { test as setup, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'

const AUTH_FILE = 'tests/e2e/.auth/user.json'

/**
 * 登入並儲存登入狀態。
 *
 * 流程對應 app/components/login/LoginContent.vue 與 auth store 的 performSiteRedirect：
 * 1. 直接呼叫入口站 /login API 取得 token 與 student（不走 UI，避免跨網域跳轉）
 * 2. 以 ?token=&user=<base64> 進入 localhost，由 brand.global.ts 執行 loginWithToken
 * 3. 將 pinia 寫入的 cookie 存成 storageState，供其他測試沿用
 *
 * 環境變數（放在 .env.e2e）：
 * - E2E_PID    學生身分證（必填）
 * - E2E_PW     密碼（必填）
 * - E2E_BRAND  superbox | easylearn（預設 superbox）
 * - E2E_SITE_ID 分站 1~10，不可為 7（預設 1，固定分站讓測試結果可重現）
 */
setup('登入並儲存登入狀態', async ({ page, request }) => {
  const pid = process.env.E2E_PID
  const pw = process.env.E2E_PW
  if (!pid || !pw) {
    throw new Error('缺少 E2E_PID / E2E_PW，請在 .env.e2e 設定測試帳號')
  }

  const brand = process.env.E2E_BRAND === 'easylearn' ? 'easylearn' : 'superbox'
  const siteId = Number(process.env.E2E_SITE_ID ?? 1)

  // 1. 呼叫登入 API（production，使用入口站網域）
  const res = await request.post(`https://${brand}.aivod.com.tw/backend/api/login`, {
    data: {
      studentpid: pid.toUpperCase(),
      studentpw: pw,
      uuid: randomUUID(),
      prodkind: brand === 'easylearn' ? 'C' : 'B',
      client: 'web',
    },
  })
  expect(res.ok(), `登入 API HTTP 狀態：${res.status()}`).toBeTruthy()
  const data = await res.json()
  expect(data.error_code, `登入失敗：${data.message}`).toBe(0)

  const { student, token } = data

  // 2. 組出與 performSiteRedirect 相同格式的 user 參數
  const user = {
    studentpid: student.studentpid,
    name: student.name,
    check: student.check,
    depcode: student.depcode,
    branch: student.branch,
    website: brand,
    siteId,
  }
  const userBase64 = Buffer.from(encodeURIComponent(JSON.stringify(user))).toString('base64')

  await page.goto(`/?token=${encodeURIComponent(token)}&user=${encodeURIComponent(userBase64)}`)

  // 3. 登入成功會被導向 /myCourses（baseURL 為分站子網域）
  await page.waitForURL('**/myCourses', { timeout: 60_000 })

  await page.context().storageState({ path: AUTH_FILE })
})
