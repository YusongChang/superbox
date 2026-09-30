# 看課頁強化 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 看課頁改為播放優先、精簡 API 請求、正式版不暴露 API 網址，並補齊浮水印防竄改漏洞。

**Architecture:** 兩個新的純函式模組（`app/utils/apiPolicy.ts`、`app/composables/useWatermarkGuard.ts`）作為凍結契約。先在 Wave 0 定義介面，Wave 1 實作並以單元測試鎖定；之後各元件只「使用」這兩個模組。看課頁把播放網址之外的資料全部移到背景載入，失敗就略過。

**Tech Stack:** Nuxt 4、Vue 3 `<script setup>`、Pinia、axios、Video.js 8、Vitest 4（nuxt 環境 + happy-dom）。

**Spec:** `docs/superpowers/specs/2026-09-30-player-hardening-design.md`（執行者必須同時閱讀）

## Global Constraints

- timeout 數值：`critical: 8000`、`background: 5000`、`ai: 30000`（毫秒）。
- 重試：只在網路錯誤或逾時時重試 1 次；有 HTTP response 的錯誤與業務錯誤（`error_code !== 0`）一律不重試。
- 浮水印時程：顯示 3 分鐘、隱藏 10 分鐘；切換點前後 grace 2000ms；顯示後需穩定 2000ms 才開始偵測；watchdog 門檻 5000ms + 5000ms。
- 浮水印門檻：`font-size < 10px`、渲染寬 `< 20px` 或高 `< 8px`、`opacity < 0.1`、邊界容許 20px。
- 合法浮水印顏色只有 `rgba(255, 255, 255, 0.38)` 與 `rgba(255, 163, 3, 0.61)`。
- 快取新鮮期：播放紀錄與置頂公告都是 5 分鐘。
- 程式碼註解與 UI 文字使用繁體中文；Prettier：無分號、單引號、trailing comma、寬 100（沿用各檔案現有風格）。
- 套件管理器是 pnpm（有 `pnpm-lock.yaml`），不可產生 `package-lock.json`。
- 執行者（subagent）**不 commit**；每個 wave 合併驗證通過後由主代理 commit。
- 每個執行者只能修改自己 **Files** 清單內的檔案。

## Review Focus

以下是規格隱含、但各任務的單元測試不容易涵蓋、最可能讓使用者受影響的情況（依可能性排序）。能寫測試的已經加到對應任務裡，其餘列入手動驗證。

1. **快速連續切換影片**：字幕改為不 await 之後，舊影片的字幕、大綱、筆記回應晚到，不能覆蓋目前影片的資料。→ 由 Task 13 的測試負責（useSubtitles、CourseOutline）。
2. **背景分頁或休眠喚醒後回來**：計時器被節流，不能誤判為竄改而把正在看課的使用者登出。→ Task 5 測試 `expectedWatermarkState` 的 grace；Task 12 的 watchdog 採兩段式判定；並列入手動驗證 M3。
3. **播放紀錄 API 失敗**：不能清空本地剛儲存的進度，也不能讓影片無法播放。→ Task 7 的測試負責。
4. **網路斷線或逾時一次**：播放網址要自動重試一次；後端回 404（未上架）或 `error_code` 錯誤時不重試，原有提示照常顯示。→ Task 3 的測試負責。
5. **浮水印正常高亮與換位**：前 5 秒的橘色、每次出現時的隨機位置與 1 秒 transition 都不能被誤判。→ Task 5 測試兩種合法顏色與邊界容許值；列入手動驗證 M1。

## 波次與檔案歸屬

| Wave | Task | 角色（model） | 擁有檔案（寫入） |
|---|---|---|---|
| — | 0 前置 | quick-tasks（haiku） | 無（只產生 node_modules/.nuxt） |
| 0 | 1 契約 | 主代理 | `app/utils/apiPolicy.ts`、`app/composables/useWatermarkGuard.ts`（簽章 + stub） |
| 1 | 2 | implementer（sonnet） | `app/utils/apiPolicy.ts` |
| 1 | 3 | test-writer（sonnet） | `tests/unit/utils/apiPolicy.test.ts` |
| 1 | 4 | implementer（sonnet） | `app/composables/useWatermarkGuard.ts` |
| 1 | 5 | test-writer（sonnet） | `tests/unit/composables/useWatermarkGuard.test.ts` |
| 2 | 6 | implementer（sonnet） | `app/composables/useProgressCache.ts` |
| 2 | 7 | test-writer（sonnet） | `tests/unit/composables/useProgressCache.test.ts` |
| 2 | 8 | implementer（sonnet） | `app/composables/useBackendApi.ts`、`nuxt.config.ts` |
| 3 | 9 | implementer（sonnet） | `app/pages/courses/[classId]/[id].vue`、`app/app.vue` |
| 3 | 10 | implementer（sonnet） | `app/composables/useSubtitles.ts`、`app/components/player/CourseOutline.vue`、`app/components/player/NoteTaker.vue`、`app/components/player/AiAssistantModal.vue`、`app/components/player/QuizPlayer.vue` |
| 3 | 11 | implementer（sonnet） | `app/components/myCourses/ClassList.vue`、`app/composables/useFavoriteCache.ts`、`app/composables/useCourseCache.ts`、`app/stores/auth.ts` |
| 3 | 12 | implementer（sonnet） | `app/components/player/BaseVideoPlayer.vue` |
| 3 | 13 | test-writer（sonnet） | `tests/unit/composables/useSubtitles.test.ts`、`tests/unit/components/CourseOutline.test.ts`、`tests/unit/components/ClassListPinnedCache.test.ts` |
| 4 | 14 驗證 | quick-tasks、code-reviewer（sonnet）、deep-reviewer（opus） | 無 |

Wave 3 有 4 個 implementer 加 1 個 test-writer，寫入集合互不重疊。

---

### Task 0: 前置作業 — 安裝相依套件並記錄基準

**Files:** 無（不修改任何受版控檔案）

- [ ] **Step 1: 安裝**

pnpm 未安裝於系統。依使用者選擇的方式執行其一（預設 A）：
- A：`npx pnpm@10 install`（暫時下載 pnpm，不做全域安裝）
- B：`corepack enable pnpm` 後執行 `pnpm install`

Expected: 安裝成功，postinstall 的 `nuxt prepare` 產生 `.nuxt/`。`git status --short` 無任何受版控檔案變更（特別是 `pnpm-lock.yaml` 沒有被改寫）。

若 `pnpm-lock.yaml` 被改寫（pnpm 主版本不同），執行 `git checkout pnpm-lock.yaml` 還原，改用 lockfile 對應的主版本重試，並回報。

- [ ] **Step 2: 記錄基準**

Run: `npx pnpm@10 test` 與 `npx pnpm@10 lint`（方式 B 則直接用 `pnpm`）
Expected: 記下測試檔數、通過／失敗數、每個失敗的測試名稱，以及 lint 的 error 數。這是之後判斷「新失敗」與「原本就失敗」的依據。

---

### Task 1 (Wave 0): 凍結共用契約 — 主代理撰寫

**Files:**
- Create: `app/utils/apiPolicy.ts`
- Create: `app/composables/useWatermarkGuard.ts`

**Interfaces:**
- Produces: 下列兩個檔案的所有 export；之後所有任務都依這些名稱與型別撰寫。

- [ ] **Step 1: 建立 `app/utils/apiPolicy.ts`（常數完整、函式為 stub）**

```ts
/**
 * API 請求政策：逾時分級與網路錯誤重試
 */

/** API 逾時分級（毫秒） */
export const API_TIMEOUT = {
  /** 播放關鍵路徑：video-list、gen-link、播放網址 */
  critical: 8000,
  /** 背景資料：進度、字幕、大綱、筆記、收藏、公告、heartbeat、assign-site */
  background: 5000,
  /** AI 生成：/ai-talk/ask、/exam/questions */
  ai: 30000,
} as const

/**
 * 是否為可重試的錯誤：axios 錯誤且沒有 response（網路層錯誤或逾時）。
 * 已取消的請求（ERR_CANCELED）、有 response 的 HTTP 錯誤、非 axios 錯誤皆回傳 false。
 */
export function isRetryableNetworkError(_error: unknown): boolean {
  throw new Error('not implemented')
}

/**
 * 僅在網路錯誤/逾時時重試；HTTP 錯誤（4xx/5xx）與業務錯誤不重試。
 * @param fn 要執行的請求
 * @param retries 額外重試次數，預設 1
 */
export function withNetworkRetry<T>(_fn: () => Promise<T>, _retries = 1): Promise<T> {
  throw new Error('not implemented')
}
```

- [ ] **Step 2: 建立 `app/composables/useWatermarkGuard.ts`（型別完整、函式為 stub）**

```ts
/**
 * 浮水印防竄改偵測（純函式，無 Vue / Nuxt 依賴）
 */

export type WatermarkTamperReason =
  | 'missing'
  | 'hidden'
  | 'text'
  | 'color'
  | 'fill'
  | 'too-small'
  | 'clipped'
  | 'filtered'
  | 'position'
  | 'out-of-bounds'
  | 'stalled'

export interface WatermarkExpectation {
  /** 初始化時的浮水印文字快照 */
  text: string
  /** 去除空白後的合法顏色字串，例如 'rgba(255,255,255,0.38)' */
  allowedColors: string[]
}

export type WatermarkPhase = 'visible' | 'hidden' | 'uncertain'

/** 檢查浮水印節點；正常回傳 null。容器尺寸為 0 時回傳 null（尚未排版完成）。 */
export function inspectWatermark(
  _node: HTMLElement | null,
  _container: HTMLElement,
  _expected: WatermarkExpectation,
): WatermarkTamperReason | null {
  throw new Error('not implemented')
}

/**
 * 依獨立時程判斷此刻浮水印「應該」顯示，不讀取任何 Vue 狀態。
 * 週期：顯示 showMs → 隱藏 hideMs → 重複。距離任一切換點小於 graceMs 時回傳 'uncertain'。
 */
export function expectedWatermarkState(
  _startedAt: number,
  _now: number,
  _showMs: number,
  _hideMs: number,
  _graceMs: number,
): WatermarkPhase {
  throw new Error('not implemented')
}
```

- [ ] **Step 3: 型別檢查**

Run: `npx nuxi typecheck`（若環境未安裝 vue-tsc 而失敗，改以 `pnpm lint` 確認這兩個檔案沒有 error）
Expected: 這兩個檔案無型別錯誤。

- [ ] **Step 4: Commit**

```bash
git add app/utils/apiPolicy.ts app/composables/useWatermarkGuard.ts
git commit -m "feat: freeze apiPolicy and watermark guard contracts"
```

---

### Task 2 (Wave 1): 實作 apiPolicy

**Files:**
- Modify: `app/utils/apiPolicy.ts`（只改兩個函式本體，不可改常數、名稱、參數、JSDoc 語意）

**Interfaces:**
- Consumes: Task 1 契約
- Produces: `isRetryableNetworkError(error: unknown): boolean`、`withNetworkRetry<T>(fn: () => Promise<T>, retries?: number): Promise<T>`

- [ ] **Step 1: 實作**

用 duck typing 判斷 axios 錯誤（不 import axios，避免測試對 axios 的 `vi.mock` 影響判定）：

```ts
export function isRetryableNetworkError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const err = error as { isAxiosError?: boolean; response?: unknown; code?: string }
  if (err.isAxiosError !== true) return false
  if (err.code === 'ERR_CANCELED') return false
  // 沒有 response 代表網路層錯誤（斷線、DNS、逾時 ECONNABORTED / ETIMEDOUT）
  return !err.response
}

export async function withNetworkRetry<T>(fn: () => Promise<T>, retries = 1): Promise<T> {
  let attempt = 0
  for (;;) {
    try {
      return await fn()
    } catch (error) {
      if (attempt >= retries || !isRetryableNetworkError(error)) throw error
      attempt++
    }
  }
}
```

參數名稱把 stub 的 `_error`、`_fn`、`_retries` 改回 `error`、`fn`、`retries`。

- [ ] **Step 2: 執行 Task 3 的測試（若已存在）**

Run: `npx pnpm@10 vitest run tests/unit/utils/apiPolicy.test.ts`
Expected: PASS。若 Task 3 尚未完成，至少跑 `npx pnpm@10 lint app/utils/apiPolicy.ts` 確認無 error。

---

### Task 3 (Wave 1): apiPolicy 測試（test-writer，獨立撰寫）

**Files:**
- Create: `tests/unit/utils/apiPolicy.test.ts`

**Interfaces:**
- Consumes: Task 1 契約（只依契約撰寫，不要讀 Task 2 的實作）

- [ ] **Step 1: 撰寫測試，至少涵蓋下列案例**

建立錯誤物件的方式：`Object.assign(new Error('x'), { isAxiosError: true, code, response })`。

| # | 函式 | 輸入 | 預期 |
|---|---|---|---|
| 1 | isRetryableNetworkError | axios 錯誤、無 response、code `ERR_NETWORK` | true |
| 2 | isRetryableNetworkError | axios 錯誤、無 response、code `ECONNABORTED` | true |
| 3 | isRetryableNetworkError | axios 錯誤、無 response、code `ETIMEDOUT` | true |
| 4 | isRetryableNetworkError | axios 錯誤、`response: { status: 404 }` | false |
| 5 | isRetryableNetworkError | axios 錯誤、`response: { status: 500 }` | false |
| 6 | isRetryableNetworkError | axios 錯誤、code `ERR_CANCELED`、無 response | false |
| 7 | isRetryableNetworkError | `new Error('業務錯誤')`、`null`、`undefined`、字串 | 皆為 false |
| 8 | withNetworkRetry | fn 第一次就成功 | 回傳值正確，fn 被呼叫 1 次 |
| 9 | withNetworkRetry | fn 第一次丟網路錯誤、第二次成功 | 回傳第二次的值，fn 被呼叫 2 次 |
| 10 | withNetworkRetry | fn 兩次都丟網路錯誤（預設 retries） | 丟出第二次的錯誤，fn 被呼叫 2 次 |
| 11 | withNetworkRetry | fn 丟 404 axios 錯誤 | 立即丟出，fn 被呼叫 1 次 |
| 12 | withNetworkRetry | fn 丟 `new Error('業務錯誤')` | 立即丟出，fn 被呼叫 1 次 |
| 13 | withNetworkRetry | `retries = 0`，fn 丟網路錯誤 | 丟出，fn 被呼叫 1 次 |
| 14 | withNetworkRetry | `retries = 2`，前兩次網路錯誤、第三次成功 | 成功，fn 被呼叫 3 次 |

- [ ] **Step 2: 對 Wave 0 的 stub 執行，確認會失敗**

Run: `npx pnpm@10 vitest run tests/unit/utils/apiPolicy.test.ts`
Expected: FAIL（`not implemented`）。

---

### Task 4 (Wave 1): 實作 useWatermarkGuard

**Files:**
- Modify: `app/composables/useWatermarkGuard.ts`（只改兩個函式本體）

**Interfaces:**
- Consumes: Task 1 契約
- Produces: `inspectWatermark(node, container, expected)`、`expectedWatermarkState(startedAt, now, showMs, hideMs, graceMs)`

- [ ] **Step 1: 實作 `inspectWatermark`**

檢查順序即是回傳優先序，不可調換：

```ts
const MIN_FONT_SIZE_PX = 10
const MIN_RENDER_WIDTH_PX = 20
const MIN_RENDER_HEIGHT_PX = 8
const BOUNDS_TOLERANCE_PX = 20

const normalizeColor = (value: string) => value.replace(/\s/g, '').toLowerCase()

export function inspectWatermark(
  node: HTMLElement | null,
  container: HTMLElement,
  expected: WatermarkExpectation,
): WatermarkTamperReason | null {
  // 1. 節點存在且位於容器內
  if (!node || !node.isConnected || !container.contains(node)) return 'missing'

  // 容器尚未排版完成時不判定
  const containerRect = container.getBoundingClientRect()
  if (containerRect.width === 0 || containerRect.height === 0) return null

  // 2. 自身與祖先（直到容器，含容器）皆不可被隱藏
  for (let el: HTMLElement | null = node; el; el = el.parentElement) {
    const s = window.getComputedStyle(el)
    if (
      s.display === 'none' ||
      s.visibility === 'hidden' ||
      s.visibility === 'collapse' ||
      parseFloat(s.opacity) < 0.1
    ) {
      return 'hidden'
    }
    if (el === container) break
  }

  const style = window.getComputedStyle(node)

  // 3. 定位與圖層
  if (style.position !== 'absolute' || parseInt(style.zIndex, 10) < 0) return 'position'

  // 4. 文字內容
  if ((node.textContent ?? '').trim() !== expected.text.trim()) return 'text'

  // 5. 顏色
  const color = normalizeColor(style.color)
  if (!expected.allowedColors.map(normalizeColor).includes(color)) return 'color'

  // 6. 文字填色（-webkit-text-fill-color 可在不改 color 的情況下讓文字透明）
  const fill = normalizeColor(style.getPropertyValue('-webkit-text-fill-color') || '')
  if (fill && fill !== color && fill !== 'currentcolor') return 'fill'

  // 7. 裁切與濾鏡
  if (style.clipPath && style.clipPath !== 'none') return 'clipped'
  if (style.filter && style.filter !== 'none') return 'filtered'

  // 8. 尺寸（font-size、transform: scale、width: 0 等）
  const fontSize = parseFloat(style.fontSize)
  if (!Number.isNaN(fontSize) && fontSize < MIN_FONT_SIZE_PX) return 'too-small'
  const rect = node.getBoundingClientRect()
  if (rect.width < MIN_RENDER_WIDTH_PX || rect.height < MIN_RENDER_HEIGHT_PX) return 'too-small'

  // 9. 邊界
  if (
    rect.top < containerRect.top - BOUNDS_TOLERANCE_PX ||
    rect.left < containerRect.left - BOUNDS_TOLERANCE_PX ||
    rect.bottom > containerRect.bottom + BOUNDS_TOLERANCE_PX ||
    rect.right > containerRect.right + BOUNDS_TOLERANCE_PX
  ) {
    return 'out-of-bounds'
  }

  return null
}
```

- [ ] **Step 2: 實作 `expectedWatermarkState`**

```ts
export function expectedWatermarkState(
  startedAt: number,
  now: number,
  showMs: number,
  hideMs: number,
  graceMs: number,
): WatermarkPhase {
  const elapsed = now - startedAt
  if (elapsed < 0) return 'uncertain'
  const period = showMs + hideMs
  const t = elapsed % period
  // 距離最近切換點（週期起點 0 / period，與顯示結束點 showMs）的時間
  const distance = Math.min(t, Math.abs(t - showMs), period - t)
  if (distance < graceMs) return 'uncertain'
  return t < showMs ? 'visible' : 'hidden'
}
```

- [ ] **Step 3: 執行 Task 5 的測試**

Run: `npx pnpm@10 vitest run tests/unit/composables/useWatermarkGuard.test.ts`
Expected: PASS

---

### Task 5 (Wave 1): useWatermarkGuard 測試（test-writer，獨立撰寫）

**Files:**
- Create: `tests/unit/composables/useWatermarkGuard.test.ts`

**Interfaces:**
- Consumes: Task 1 契約與規格 D 節（不要讀 Task 4 的實作）

- [ ] **Step 1: 建立測試工具**

happy-dom 的 `getBoundingClientRect` 回傳 0，computed style 也不完整，因此以 stub 控制：
- 以 `document.createElement` 建立 `container > wrapper > node`，並 append 到 `document.body`。
- 用 `vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(...)` 設定容器 `{top:0,left:0,right:800,bottom:450,width:800,height:450}`，節點 `{top:20,left:20,right:220,bottom:52,width:200,height:32}`。
- 用 `vi.spyOn(window, 'getComputedStyle').mockImplementation(el => styles.get(el) ?? defaultStyle)` 回傳可覆寫的樣式物件。節點的預設樣式：`display:'block'`、`visibility:'visible'`、`opacity:'1'`、`position:'absolute'`、`zIndex:'999'`、`color:'rgba(255, 255, 255, 0.38)'`、`clipPath:'none'`、`filter:'none'`、`fontSize:'24px'`、`getPropertyValue: () => ''`。祖先的預設樣式只需可見性相關欄位。
- `expected = { text: '王小明', allowedColors: ['rgba(255,255,255,0.38)', 'rgba(255,163,3,0.61)'] }`，`node.textContent = '王小明'`。
- `afterEach` 還原所有 spy，並清空 `document.body`。

- [ ] **Step 2: `inspectWatermark` 案例（每個 reason 至少一例）**

| # | 設定 | 預期 |
|---|---|---|
| 1 | 全部預設 | `null` |
| 2 | 顏色為 `rgba(255, 163, 3, 0.61)`（高亮） | `null` |
| 3 | node 為 `null` | `'missing'` |
| 4 | node 未 append 到容器（`isConnected` 為 false） | `'missing'` |
| 5 | 容器 rect 寬高皆為 0 | `null` |
| 6 | node `display:'none'` | `'hidden'` |
| 7 | **wrapper（祖先）** `opacity:'0.05'` | `'hidden'` |
| 8 | **wrapper** `visibility:'hidden'` | `'hidden'` |
| 9 | node `position:'fixed'` | `'position'` |
| 10 | node `zIndex:'-1'` | `'position'` |
| 11 | node `zIndex:'auto'` | `null` |
| 12 | `node.textContent = ''` | `'text'` |
| 13 | `node.textContent = '  王小明  '`（前後空白） | `null` |
| 14 | color `rgba(0, 0, 0, 0)` | `'color'` |
| 15 | `getPropertyValue('-webkit-text-fill-color')` 回傳 `'transparent'` | `'fill'` |
| 16 | `-webkit-text-fill-color` 與 color 相同 | `null` |
| 17 | clipPath `'inset(100%)'` | `'clipped'` |
| 18 | filter `'opacity(0)'` | `'filtered'` |
| 19 | fontSize `'4px'` | `'too-small'` |
| 20 | node rect 寬 5、高 2（模擬 `transform: scale(0.02)`） | `'too-small'` |
| 21 | node rect `left:-100`、`right:100` | `'out-of-bounds'` |
| 22 | node rect `right:815`（超出 15px，在 20px 容許內） | `null` |
| 23 | node `display:'none'` 且文字為空 | `'hidden'`（檢查順序：隱藏優先於文字） |

- [ ] **Step 3: `expectedWatermarkState` 案例**

以 `show = 180000`、`hide = 600000`、`grace = 2000`、`start = 1_000_000` 測試：

| # | now − start | 預期 |
|---|---|---|
| 1 | 0 | `'uncertain'` |
| 2 | 1999 | `'uncertain'` |
| 3 | 2000 | `'visible'` |
| 4 | 90000 | `'visible'` |
| 5 | 178001 | `'uncertain'` |
| 6 | 182000 | `'hidden'` |
| 7 | 500000 | `'hidden'` |
| 8 | 778001 | `'uncertain'`（接近下一週期起點） |
| 9 | 780000 + 90000（第二週期中段） | `'visible'` |
| 10 | −5000（時鐘倒退） | `'uncertain'` |

- [ ] **Step 4: 對 stub 執行，確認會失敗**

Run: `npx pnpm@10 vitest run tests/unit/composables/useWatermarkGuard.test.ts`
Expected: FAIL（`not implemented`）。

---

### Wave 1 合併驗證（主代理）

- [ ] `git status` 確認只有 Task 2–5 的四個檔案變更，且每個檔案只由一個代理修改。
- [ ] quick-tasks：`npx pnpm@10 test` 與 `npx pnpm@10 lint`，與 Task 0 的基準比較，沒有新增失敗。
- [ ] 契約檢查：`API_TIMEOUT` 的數值、兩個模組的 export 名稱與簽章與 Task 1 一致。
- [ ] code-reviewer 審查 Wave 1 的合併 diff。
- [ ] Commit：`git commit -m "feat: implement apiPolicy and watermark guard with tests"`

---

### Task 6 (Wave 2): useProgressCache — 新鮮期、失敗保留資料、移除逐部影片 API

**Files:**
- Modify: `app/composables/useProgressCache.ts`

**Interfaces:**
- Consumes: `API_TIMEOUT` from `~/utils/apiPolicy`
- Produces: `checkAndRefreshCache(force?: boolean): Promise<void>`；**移除** `fetchSingleVideoProgress`（唯一的呼叫者 `[id].vue` 由 Task 9 移除）。其餘 export（`isProgressSyncing`、`progressData`、`getVideoProgress`、`getCourseName`、`updateVideoProgress`）不變。

- [ ] **Step 1: 模組層級狀態加上新鮮期**

在 `let syncPromise: Promise<void> | null = null` 之後加入：

```ts
/** 播放紀錄新鮮期：5 分鐘內不重複下載（本地儲存的進度已由 updateVideoProgress 即時寫入） */
const PROGRESS_FRESH_MS = 5 * 60 * 1000
/** 上次成功取得播放紀錄的時間戳；失敗不更新 */
let lastFetchedAt = 0
```

- [ ] **Step 2: 改寫 `checkAndRefreshCache`**

```ts
  /**
   * 檢查並同步播放紀錄
   * @param force 是否忽略新鮮期強制重新抓取
   */
  const checkAndRefreshCache = async (force = false): Promise<void> => {
    //只在瀏覽器端執行，SSR 伺服器端直接中斷！
    if (!import.meta.client) return

    // 5 分鐘內已成功取得過，直接使用記憶體資料
    if (!force && lastFetchedAt > 0 && Date.now() - lastFetchedAt < PROGRESS_FRESH_MS) {
      return
    }

    // 如果已有正在進行中的同步 Promise，直接共用
    if (syncPromise) {
      return syncPromise
    }

    // 建立新的同步 Promise（單例）
    syncPromise = fetchProgress()

    try {
      await syncPromise
    } finally {
      // 同步完成後清除 Promise，下次進入可重新抓取
      syncPromise = null
    }
  }
```

- [ ] **Step 3: 改寫 `fetchProgress`（背景 timeout、失敗保留既有資料）**

```ts
  const fetchProgress = async (): Promise<void> => {
    isProgressSyncing.value = true
    try {
      const response = await api.post(
        '/play-record/list',
        { per_page: 3000 },
        { timeout: API_TIMEOUT.background },
      )

      if (response.data?.error_code === 0 && Array.isArray(response.data.data)) {
        progressData.value = response.data.data
        lastFetchedAt = Date.now()
      } else {
        // 失敗時保留既有資料，避免蓋掉本地剛儲存的進度
        console.error('[useProgressCache] 取得播放紀錄失敗:', response.data?.message)
      }
    } catch (error) {
      // 失敗時保留既有資料，避免蓋掉本地剛儲存的進度
      console.error('[useProgressCache] 取得播放紀錄失敗:', error)
    } finally {
      isProgressSyncing.value = false
    }
  }
```

- [ ] **Step 4: 移除 `fetchSingleVideoProgress`**

刪除整個函式與 return 物件中的 `fetchSingleVideoProgress,`。import 改為：

```ts
import { useBackendApi } from '~/composables/useBackendApi'
import { API_TIMEOUT } from '~/utils/apiPolicy'
import type { ProgressRecord } from '~/types'
```

（`ApiPlayRecordInfoResponse`、`ApiPlayRecordInfoData` 型別定義保留在 `app/types`，不要刪。）

注意：`[id].vue` 在 Wave 2 結束時仍呼叫 `fetchSingleVideoProgress`，型別檢查會暫時報錯，由 Task 9 在 Wave 3 移除。Wave 2 的合併驗證以測試與 lint 為準，並預期這一處型別錯誤。

- [ ] **Step 5: 執行 Task 7 的測試**

Run: `npx pnpm@10 vitest run tests/unit/composables/useProgressCache.test.ts`
Expected: PASS

---

### Task 7 (Wave 2): useProgressCache 測試（test-writer，獨立撰寫）

**Files:**
- Create: `tests/unit/composables/useProgressCache.test.ts`

**Interfaces:**
- Consumes: 規格 B.2 與 Task 6 的 Produces 區塊（不要讀 Task 6 的實作細節）

- [ ] **Step 1: 撰寫測試**

設定：
- `vi.mock('~/composables/useBackendApi', () => ({ useBackendApi: () => ({ post: mockPost }) }))`。
- 模組層級狀態會在測試之間殘留，因此每個測試先 `vi.resetModules()`，再 `const { useProgressCache } = await import('~/composables/useProgressCache')`。
- 用 `vi.useFakeTimers()` 與 `vi.setSystemTime()` 控制時間；`afterEach` 呼叫 `vi.useRealTimers()`。

案例：

| # | 情境 | 預期 |
|---|---|---|
| 1 | 首次 `checkAndRefreshCache()`，API 回 `{ error_code: 0, data: [record] }` | `mockPost` 呼叫 1 次，路徑 `/play-record/list`，第三個參數含 `timeout: 5000`；`progressData` 等於 `[record]` |
| 2 | 成功後 4 分 59 秒再次呼叫 | `mockPost` 仍只呼叫 1 次 |
| 3 | 成功後 5 分 01 秒再次呼叫 | `mockPost` 呼叫 2 次 |
| 4 | 成功後立即 `checkAndRefreshCache(true)` | `mockPost` 呼叫 2 次 |
| 5 | 先成功取得 `[A]`，再 `updateVideoProgress` 加入 B，然後 force 重抓但 API 拋錯 | `progressData` 仍含 A 與 B（未被清空） |
| 6 | 先成功，再 force 重抓但 API 回 `{ error_code: 1 }` | `progressData` 不變；之後不帶 force 的呼叫仍在新鮮期內，不重抓 |
| 7 | 首次呼叫 API 拋錯，立即再呼叫一次 | 第二次會重新呼叫 API（失敗不更新新鮮期） |
| 8 | 同時呼叫兩次 `checkAndRefreshCache()`（API 尚未回應） | `mockPost` 只呼叫 1 次 |
| 9 | 回傳物件 | 不含 `fetchSingleVideoProgress` |

- [ ] **Step 2: 對現有實作執行，確認會失敗**

Run: `npx pnpm@10 vitest run tests/unit/composables/useProgressCache.test.ts`
Expected: 案例 2、5、6、9 FAIL（現有實作每次都重抓、失敗會清空、仍有 `fetchSingleVideoProgress`）。

---

### Task 8 (Wave 2): 暴露點清除 — useBackendApi 與 nuxt.config

**Files:**
- Modify: `app/composables/useBackendApi.ts`
- Modify: `nuxt.config.ts`

**Interfaces:**
- Consumes: `API_TIMEOUT` from `~/utils/apiPolicy`
- Produces: `useBackendApi()` 的預設 timeout 為 `API_TIMEOUT.critical`（8000）；呼叫端以單次設定 `{ timeout }` 覆寫。

- [ ] **Step 1: 修改 `useBackendApi.ts`**

import 區加入：

```ts
import { API_TIMEOUT } from '~/utils/apiPolicy'
```

axios.create 改為：

```ts
    const api = axios.create({
        baseURL: `https://${apiDomainPrefix.value}.aivod.com.tw/backend/api`,
        timeout: API_TIMEOUT.critical, // 預設使用播放關鍵路徑的逾時；背景資料與 AI 請求由呼叫端覆寫
    })
```

request interceptor 改為（刪除 `env` 與 `[API-CALL]` 的 console.log）：

```ts
    api.interceptors.request.use((config) => {
        if (authStore.token) {
            config.headers.Authorization = `Bearer ${authStore.token}`
        }
        return config
    })
```

- [ ] **Step 2: 修改 `nuxt.config.ts`**

在 `devtools: { enabled: true },` 之後加入：

```ts
  // 正式版不輸出 client source map，避免暴露原始碼與 API 路徑
  sourcemap: {
    client: false
  },
  // 正式版移除所有 console 與 debugger，避免在瀏覽器 console 暴露 API 網址
  $production: {
    vite: {
      esbuild: {
        drop: ['console', 'debugger']
      }
    }
  },
```

- [ ] **Step 3: 驗證正式版建置**

Run: `npx pnpm@10 build`
Expected: 建置成功。

Run: `grep -rl "API-CALL\|播放進度已儲存\|console\.log(" .output/public/_nuxt/ | head`
Expected: 找不到 `API-CALL` 與 `播放進度已儲存`（這兩個是 app 自己的 log 字串）。第三方套件中若仍殘留 `console.` 字樣，要回報數量，但不在本任務修正範圍內。

Run: `ls .output/public/_nuxt/*.map 2>/dev/null | wc -l`
Expected: `0`

若 `$production` 的 `drop` 沒有生效（app 字串仍在），**不要**擅自改用其他方案；在報告的 Contract issues 中回報，由主代理決定。

---

### Wave 2 合併驗證（主代理）

- [ ] `git status`：只有 Task 6–8 的四個檔案。
- [ ] quick-tasks：`npx pnpm@10 test`、`npx pnpm@10 lint`，與基準比較。預期 `[id].vue` 的 `fetchSingleVideoProgress` 會有型別錯誤；lint 若因此報 error，記錄下來，留待 Wave 3 解決。
- [ ] 契約檢查：`checkAndRefreshCache(force?)` 簽章；`useBackendApi` 預設 timeout 8000。
- [ ] code-reviewer 審查合併 diff。
- [ ] Commit：`git commit -m "feat: progress cache freshness window and remove API URL exposure"`

---

### Task 9 (Wave 3): 看課頁播放優先 + app.vue 遮罩

**Files:**
- Modify: `app/pages/courses/[classId]/[id].vue`
- Modify: `app/app.vue`

**Interfaces:**
- Consumes: `API_TIMEOUT`、`withNetworkRetry` from `~/utils/apiPolicy`；`progressCache.checkAndRefreshCache()`（Task 6）；`favoriteCache.isSyncing`、`favoriteCache.getFavoriteVideoNames(subjectString, courseSeq)`（既有）；`loadSubtitles(videoFileId)`（Task 10 會在內部加入舊回應防護，呼叫方式不變）

- [ ] **Step 1: import**

在 `[id].vue` 的 `<script setup>` import 區加入：

```ts
import { API_TIMEOUT, withNetworkRetry } from '~/utils/apiPolicy'
```

- [ ] **Step 2: 刪除 `fetchAllVideoProgress`**

刪除整個 `fetchAllVideoProgress` 函式（含其 JSDoc，約在第 245–277 行）。之後若有 import 因此變成未使用，一併刪除。

- [ ] **Step 3: `fetchVideoList` 加上 critical timeout 與重試**

把：

```ts
  const response = await backendApi.post<ApiVideoListResponse>('/video-list', {
    studentpid,
    courseseq: courseseq.value,
    subjectstring: subjectstring.value,
  })
```

改為：

```ts
  const response = await withNetworkRetry(() =>
    backendApi.post<ApiVideoListResponse>(
      '/video-list',
      {
        studentpid,
        courseseq: courseseq.value,
        subjectstring: subjectstring.value,
      },
      { timeout: API_TIMEOUT.critical },
    ),
  )
```

- [ ] **Step 4: `fetchVideoPlayUrl` 的兩階段請求加上 critical timeout 與重試**

gen-link：

```ts
    const response = await withNetworkRetry(() =>
      backendApi.post<ApiGenLinkResponse>(
        '/vod/gen-link',
        {
          file: videoFile,
          site_id: siteId,
        },
        { timeout: API_TIMEOUT.critical },
      ),
    )
```

（原本註解掉的測試用 `file` 那一行一併刪除。）

播放網址：

```ts
  const playUrlRes = await withNetworkRetry(() =>
    axios.get<ApiPlayUrlResponse>(`${currentSiteDomain.value}${genPath}`, {
      timeout: API_TIMEOUT.critical,
    }),
  )
```

- [ ] **Step 5: 新增背景續播函式**

加在 `seekWhenReady` 定義之後（它會用到 `seekWhenReady`）：

```ts
/**
 * 背景同步播放紀錄後，跳轉到上次觀看位置
 * - 網址帶有 ?t= 時不處理（由 onMounted 立即跳轉）
 * - 使用者已切換影片，或已觀看／跳轉超過 5 秒時不處理，避免打斷使用者
 * - 播放紀錄取得失敗時略過，從頭播放
 */
const RESUME_MAX_CURRENT_TIME = 5
const resumeFromProgressInBackground = async (videoFile: string) => {
  if (Number(route.query.t) > 0) return

  await progressCache.checkAndRefreshCache()

  if (activeVideoFile.value !== videoFile) return
  if (currentTime.value >= RESUME_MAX_CURRENT_TIME) return

  const record = progressCache.getVideoProgress(Number(courseseq.value), videoFile)
  if (record && record.now_length > 0) {
    seekWhenReady(record.now_length)
  }
}
```

- [ ] **Step 6: 改寫 `initPage` 中從「取得每部影片最新觀看紀錄」到結尾的部分**

刪除：

```ts
    // 每次載入或重載網頁時，透過 API /play-record/info 取得每部影片最新觀看紀錄與進度
    await fetchAllVideoProgress(videoItems)
```

把載入第一支影片的區塊改為（字幕與進度都不 await）：

```ts
    // 載入目標影片的播放網址（播放優先：只等待播放網址）
    videoLoading.value = true
    try {
      const urls = await fetchVideoPlayUrl(activeVideoFile.value)
      videoPlayUrlHD.value = urls.hd
      videoPlayUrlSD.value = urls.sd
      videoPlayUrl.value = resolvePlayUrl(urls.hd, urls.sd, selectedQuality.value)
    } catch (err: any) {
      console.error('載入影片播放網址失敗:', err)
    } finally {
      videoLoading.value = false
    }

    // 背景載入字幕與播放進度，失敗時略過，不阻擋播放
    loadSubtitles(activeVideoFile.value)
    resumeFromProgressInBackground(activeVideoFile.value)
```

`initPage` 其餘部分（影片清單、空清單導回、`CourName` 處理、`siblingCourses` 映射、收藏、目標影片選擇、外層 catch）維持不變。

- [ ] **Step 7: `handleVideoSwitch` 的字幕改為不 await**

```ts
      // 背景載入該影片的字幕，不阻擋播放
      loadSubtitles(videoFileId)
```

（取代原本的 `await loadSubtitles(videoFileId)`；其餘不變。）

- [ ] **Step 8: 改寫 `onMounted`**

```ts
// 頁面初始化
onMounted(async () => {
  await initPage()

  // 讀取 URL 參數 ?t=秒數，立即跳轉播放進度
  // 未帶 t 參數時，由 resumeFromProgressInBackground 在播放紀錄同步後處理
  const jumpTime = Number(route.query.t)
  if (jumpTime > 0) {
    seekWhenReady(jumpTime)
  }
})
```

- [ ] **Step 9: 收藏同步完成後更新星號**

加在 `favoriteCache` 宣告之後的任意位置（`<script setup>` 頂層）：

```ts
// 收藏快取於背景同步完成後，重新讀取此科目的收藏狀態
watch(() => favoriteCache.isSyncing.value, (syncing: boolean, wasSyncing: boolean) => {
  if (wasSyncing && !syncing) {
    favoriteIds.value = favoriteCache.getFavoriteVideoNames(
      subjectstring.value,
      Number(courseseq.value),
    )
  }
})
```

- [ ] **Step 10: `app.vue` 看課頁不顯示同步遮罩**

`<script setup>` 內（`route` 已存在）加入：

```ts
// 看課頁以播放為主：課程與收藏快取在背景同步，不顯示全螢幕遮罩
const isPlayerRoute = computed(() => route.path.startsWith('/courses/'))
```

template 的同步遮罩改為：

```vue
      <div v-if="(isSyncing || isFavoriteSyncing) && !isPlayerRoute" class="fullscreen-loading">
```

- [ ] **Step 11: 驗證**

Run: `npx pnpm@10 lint` 與 `npx pnpm@10 test`
Expected: 沒有比基準更多的失敗；`fetchSingleVideoProgress` 的型別錯誤消失；`[id].vue` 沒有未使用的 import 警告。

---

### Task 10 (Wave 3): 看課頁元件 — 字幕、大綱、筆記、AI timeout

**Files:**
- Modify: `app/composables/useSubtitles.ts`
- Modify: `app/components/player/CourseOutline.vue`
- Modify: `app/components/player/NoteTaker.vue`
- Modify: `app/components/player/AiAssistantModal.vue`
- Modify: `app/components/player/QuizPlayer.vue`

**Interfaces:**
- Consumes: `API_TIMEOUT` from `~/utils/apiPolicy`
- Produces: `useSubtitles()` 回傳的欄位不變；`loadSubtitles(videoFileId: string): Promise<void>` 只套用最新一次請求的結果，且失敗不跳 toast。

- [ ] **Step 1: `useSubtitles.ts`**

import 加入 `import { API_TIMEOUT } from '~/utils/apiPolicy'`。在 `const loadError = ...` 之後加入模組層級的請求編號：

```ts
// 最新一次字幕請求的編號；快速切換影片時只套用最新請求的結果
let latestSubtitleRequestId = 0
```

`useSubtitles` 內刪除 `const toast = useToast()`，`loadSubtitles` 改為：

```ts
    // 載入並解析 VTT 字幕檔（背景載入，失敗時略過，不打擾使用者）
    const loadSubtitles = async (videoFileId: string) => {
        const requestId = ++latestSubtitleRequestId
        isLoading.value = true
        loadError.value = null

        try {
            const response = await backendApi.get(`/caption/${videoFileId}.vtt`, {
                responseType: 'text',
                timeout: API_TIMEOUT.background,
            })
            if (requestId !== latestSubtitleRequestId) return
            parsedSubtitles.value = parseVttContent(response.data)
        } catch (error: unknown) {
            if (requestId !== latestSubtitleRequestId) return
            const err = error as { response?: { status?: number; data?: { message?: string } }; message?: string }
            loadError.value = err.response?.status === 404 ? '字幕未上架' : err.response?.data?.message || err.message || '載入字幕時發生錯誤'
            parsedSubtitles.value = []
            console.error('字幕載入失敗:', error)
        } finally {
            if (requestId === latestSubtitleRequestId) {
                isLoading.value = false
            }
        }
    }
```

- [ ] **Step 2: `CourseOutline.vue`**

import 加入 `import { API_TIMEOUT } from '~/utils/apiPolicy'`。`fetchCourseOutline` 改為（重點：記下請求時的影片、回應時比對；加上 timeout）：

```ts
/** 取得課程大綱 (GET /summary/{videoCode}) */
const fetchCourseOutline = async () => {
  const requestedVideo = props.videoName
  if (!requestedVideo) return

  loading.value = true
  errorMsg.value = ''
  outlineText.value = ''

  try {
    const res = await backendApi.get(`/summary/${requestedVideo}`, {
      headers: {
        Authorization: `Bearer ${authStore.token}`
      },
      // 回應格式為純文字
      responseType: 'text',
      // 避免 axios 自動將回應視為 JSON 解析
      transformResponse: [(data: string) => data],
      timeout: API_TIMEOUT.background,
    })

    // 影片已切換，丟棄舊影片的回應
    if (props.videoName !== requestedVideo) return

    // 成功時 res.data 為純文字字串
    if (typeof res.data === 'string' && res.data.trim()) {
      // 檢查是否為 JSON 格式的錯誤回應
      try {
        const parsed = JSON.parse(res.data)
        if (parsed.error_code) {
          errorMsg.value = parsed.message || '取得課程大綱失敗'
          return
        }
      } catch {
        // 非 JSON，代表是正常的純文字大綱內容
      }
      outlineText.value = res.data.trim()
    } else {
      errorMsg.value = '此影片尚無課程大綱'
    }
  } catch (err: any) {
    if (props.videoName !== requestedVideo) return
    errorMsg.value = '尚未上架，敬請期待'
    console.error('取得課程大綱失敗:', err)
  } finally {
    if (props.videoName === requestedVideo) {
      loading.value = false
    }
  }
}
```

- [ ] **Step 3: `NoteTaker.vue`**

import 加入 `import { API_TIMEOUT } from '~/utils/apiPolicy'`。`fetchNotes` 改為：

```ts
/** 取得筆記列表 */
const fetchNotes = async () => {
  const requestedVideo = props.videoName
  if (!requestedVideo) return
  loading.value = true
  try {
    const res = await backendApi.post<NoteListResponse>(
      '/note/list',
      {
        subject_string: props.subjectString,
        course_seq: Number(props.courseSeq),
        video_name: requestedVideo,
        page: 1,
        per_page: 100,
        sort: 'desc'
      },
      { timeout: API_TIMEOUT.background },
    )
    // 影片已切換，丟棄舊影片的回應
    if (props.videoName !== requestedVideo) return
    if (res.data.error_code === 0 && res.data.data) {
      notes.value = res.data.data.list
      totalCount.value = res.data.data.pagination.total
    }
  } catch (e) {
    console.error('取得筆記失敗', e)
  } finally {
    if (props.videoName === requestedVideo) {
      loading.value = false
    }
  }
}
```

注意：新增、更新、刪除筆記後若會呼叫 `fetchNotes()`，行為不變。

- [ ] **Step 4: `AiAssistantModal.vue`**

import 加入 `import { API_TIMEOUT } from '~/utils/apiPolicy'`。`/ai-talk/ask` 的呼叫加上第三個參數：

```ts
        const response = await backendApi.post('/ai-talk/ask', {
            video_name: props.videoName, // 改傳影片編碼
            course_seq: props.courseSeq,
            question: userQuestion,
            session_id: sessionId.value
        }, { timeout: API_TIMEOUT.ai })
```

（payload 欄位以檔案現況為準，只加第三個參數。）

- [ ] **Step 5: `QuizPlayer.vue`**

import 加入 `import { API_TIMEOUT } from '~/utils/apiPolicy'`。只改 `/exam/questions`：

```ts
    const res = await backendApi.post<QuizApiResponse>('/exam/questions', {
      video_name: props.videoName
    }, { timeout: API_TIMEOUT.ai })
```

`/exam/results` 與 `/reports` **不要改**（`ReportFeedback.test.ts` 以 `toHaveBeenCalledWith` 精確比對這兩個呼叫的參數）。

- [ ] **Step 6: 驗證**

Run: `npx pnpm@10 vitest run tests/unit/components/ReportFeedback.test.ts tests/unit/components/VideoPlayer.test.ts`
Expected: PASS（與基準一致）。

---

### Task 11 (Wave 3): 資料層 — 置頂公告快取與背景 timeout

**Files:**
- Modify: `app/components/myCourses/ClassList.vue`
- Modify: `app/composables/useFavoriteCache.ts`
- Modify: `app/composables/useCourseCache.ts`
- Modify: `app/stores/auth.ts`

**Interfaces:**
- Consumes: `API_TIMEOUT` from `~/utils/apiPolicy`
- Produces: 置頂公告快取使用 Nuxt state key `'pinned-announcements-cache'`，型別為 `{ list: AnnouncementItem[]; fetchedAt: number } | null`（Task 13 的測試會用 `clearNuxtState('pinned-announcements-cache')` 重置）。

- [ ] **Step 1: `ClassList.vue` 置頂公告 5 分鐘快取**

import 加入 `import { API_TIMEOUT } from '~/utils/apiPolicy'`。在 `const loadingPinned = ref(false)` 之後加入：

```ts
/** 置頂公告快取：跨頁面保留 5 分鐘，避免每次進入課程列表都重抓 */
const PINNED_CACHE_MS = 5 * 60 * 1000
const pinnedCache = useState<{ list: AnnouncementItem[]; fetchedAt: number } | null>(
    'pinned-announcements-cache',
    () => null,
)
```

`fetchPinnedAnnouncements` 改為：

```ts
/**
 * 取得置頂公告（5 分鐘內重用快取）
 */
const fetchPinnedAnnouncements = async () => {
    if (pinnedCache.value && Date.now() - pinnedCache.value.fetchedAt < PINNED_CACHE_MS) {
        pinnedAnnouncements.value = pinnedCache.value.list
        return
    }

    loadingPinned.value = true
    try {
        const payload: Record<string, unknown> = {
            isTop: 1,
            per_page: 1
        }
        const response = await api.post<AnnouncementListResponse>('/announcements/list', payload, {
            timeout: API_TIMEOUT.background,
        })
        if (response.data.success) {
            pinnedAnnouncements.value = response.data.data.list
            pinnedCache.value = { list: response.data.data.list, fetchedAt: Date.now() }
        }
    } catch (error: unknown) {
        console.error('取得置頂公告失敗:', error)
        pinnedAnnouncements.value = []
    } finally {
        loadingPinned.value = false
    }
}
```

- [ ] **Step 2: `useFavoriteCache.ts`**

import 加入 `import { API_TIMEOUT } from '~/utils/apiPolicy'`。`fetchFavoriteList` 的請求改為：

```ts
    const response = await api.post<FavoriteListResponse>('/favorite-list/list', {
      per_page: 1000
    }, { timeout: API_TIMEOUT.background })
```

- [ ] **Step 3: `useCourseCache.ts`**

import 加入 `import { API_TIMEOUT } from '~/utils/apiPolicy'`。`fetchAllVideoData` 內的並行請求改為：

```ts
    const promises = flatRequests.map(req =>
      api.post<ApiVideoListResponse>('/video-list', req.payload, {
        timeout: API_TIMEOUT.background,
      }).then((res) => ({
        req,
        data: res.data
      }))
    )
```

- [ ] **Step 4: `auth.ts` 的 cms89 請求加上 timeout**

import 加入 `import { API_TIMEOUT } from '~/utils/apiPolicy'`。

`fetchAssignedSite`：

```ts
      const response = await axios.get<AssignSiteResponse>(ASSIGN_SITE_API, {
        headers: {
          Authorization: token.value ? `Bearer ${token.value}` : undefined
        },
        timeout: API_TIMEOUT.background,
      })
```

`verifyToken`：

```ts
      const response = await axios.post<HeartbeatResponse>(HEARTBEAT_API, { site_id: assignedSiteId.value, client: 'web' }, {
        headers: {
          Authorization: `Bearer ${token.value}`
        },
        timeout: API_TIMEOUT.background,
      })
```

逾時沒有 response，會進入既有的「網路錯誤、保持登入」分支（heartbeat）與 IP 備援（assign-site），不需要其他修改。

- [ ] **Step 5: 驗證**

Run: `npx pnpm@10 vitest run tests/unit/stores/auth.test.ts tests/unit/components/ClassList.test.ts tests/unit/login.test.ts`
Expected: PASS（與基準一致）。

---

### Task 12 (Wave 3): BaseVideoPlayer 浮水印防竄改

**Files:**
- Modify: `app/components/player/BaseVideoPlayer.vue`

**Interfaces:**
- Consumes: `inspectWatermark`、`expectedWatermarkState`、`WatermarkExpectation`、`WatermarkTamperReason` from `~/composables/useWatermarkGuard`
- Produces: 元件的 props、emits 與對外行為不變（仍以 `handleTamperingDetected` → `authStore.handleTokenExpired()` 登出）。

- [ ] **Step 1: import 與常數**

import 區加入：

```ts
import {
  inspectWatermark,
  expectedWatermarkState,
  type WatermarkExpectation,
  type WatermarkTamperReason,
} from '~/composables/useWatermarkGuard'
```

把「防呆機制相關」區塊（`watermarkVisible` 到 `watermarkHighlightTimeout`）改為：

```ts
// 防呆機制相關
const watermarkVisible = ref(true)
const isFirstShow = ref(true)
const watermarkEl = ref<HTMLElement | null>(null)
/** 每次掛載隨機產生的 class，讓外部既成的 CSS 選擇器失效 */
const watermarkClass = `wm-${Math.random().toString(36).slice(2, 10)}`
let watermarkObserver: MutationObserver | null = null
let watermarkInterval: ReturnType<typeof setInterval> | null = null
let watermarkHighlightTimeout: ReturnType<typeof setTimeout> | null = null

// 浮水印時程與偵測門檻
const WATERMARK_SHOW_MS = 3 * 60 * 1000 // 顯示 3 分鐘
const WATERMARK_HIDE_MS = 10 * 60 * 1000 // 隱藏 10 分鐘
const WATERMARK_GRACE_MS = 2000 // 切換點前後不判定
const WATERMARK_SETTLE_MS = 2000 // 顯示後穩定時間，之後才開始偵測
const WATCHDOG_STALL_MS = 5000 // 偵測迴圈停止超過此時間即列為可疑
const WATCHDOG_CONFIRM_MS = 5000 // 可疑狀態持續超過此時間即判定竄改

// 偵測狀態（刻意使用非響應式變數，避免被 Vue DevTools 修改）
let watermarkContainer: HTMLElement | null = null
let watermarkExpectation: WatermarkExpectation | null = null
let isProtectionActive = false
let isProtectionReady = false
let cycleStartedAt = 0
let shownByGuardAt = 0
let lastIntervalTickAt = 0
let stallSuspectedAt = 0
```

`WATERMARK_COLOR_*`、`watermarkColor`、`watermarkPosition` 維持不變，並加入：

```ts
// 浮水印樣式以 inline style 綁定（不依賴固定 class，配合隨機 class 防止外部 CSS 覆寫）
const watermarkStyle = computed(() => ({
  position: 'absolute' as const,
  top: watermarkPosition.value.top,
  left: watermarkPosition.value.left,
  color: watermarkColor.value,
  fontSize: '1.5rem',
  fontWeight: 'bold',
  pointerEvents: 'none' as const,
  zIndex: 999,
  userSelect: 'none' as const,
  transition: 'top 1s ease-in-out, left 1s ease-in-out',
}))
```

- [ ] **Step 2: template**

浮水印 div 改為：

```vue
        <!-- Watermark Overlay -->
        <div v-if="watermarkText && watermarkVisible" ref="watermarkEl" :class="watermarkClass"
          :style="watermarkStyle">
          {{ watermarkText }}
        </div>
```

`<style scoped>` 中刪除整個 `.watermark-overlay { ... }` 規則。

- [ ] **Step 3: watchdog 掛到 timeupdate**

```ts
    player.on('timeupdate', () => {
      emit('timeupdate', player?.currentTime())
      checkWatermarkWatchdog()
    })
```

- [ ] **Step 4: 改寫「浮水印防竄改保護邏輯」整段**

以下列程式碼取代 `handleTamperingDetected`、`cleanUpWatermarkProtection`、`startWatermarkCycle`、`initWatermarkProtection`；`updateWatermarkPosition` 維持不變。`exitFullscreenSvg` 與 `watch(isAnyFullscreen, ...)` 不在此範圍，保持原位。

```ts
// === 浮水印防竄改保護邏輯 ===
const handleTamperingDetected = (reason: WatermarkTamperReason) => {
  // 發現竄改，立即停止監聽避免無窮迴圈
  cleanUpWatermarkProtection()

  // 停止影片、解除全螢幕
  if (player) {
    player.pause()
    if (player.isFullscreen()) {
      player.exitFullscreen()
    }
  }

  // 通知父元件解除模擬全螢幕
  emit('exit-fake-fullscreen')

  console.error(`偵測到竄改行為 (${reason}), 強制登出!`)
  toast.add({
    severity: 'error',
    summary: '警告',
    detail: '偵測到非法行為, 強制登出!',
    life: 5000
  })
  // 直接觸發 Token 過期流程 (會清除資料並導向登入頁)
  authStore.handleTokenExpired()
}

const cleanUpWatermarkProtection = () => {
  isProtectionActive = false
  if (watermarkObserver) {
    watermarkObserver.disconnect()
    watermarkObserver = null
  }
  if (watermarkInterval) {
    clearInterval(watermarkInterval)
    watermarkInterval = null
  }
  if (watermarkHighlightTimeout) {
    clearTimeout(watermarkHighlightTimeout)
    watermarkHighlightTimeout = null
  }
}

/** 目前時程下是否應該執行偵測：應顯示、且迴圈顯示後已穩定 */
const shouldInspectWatermark = (now: number): boolean => {
  if (!isProtectionReady || shownByGuardAt === 0) return false
  const phase = expectedWatermarkState(cycleStartedAt, now, WATERMARK_SHOW_MS, WATERMARK_HIDE_MS, WATERMARK_GRACE_MS)
  return phase === 'visible' && now - shownByGuardAt >= WATERMARK_SETTLE_MS
}

/** 進入顯示階段：顯示、換位置（非首次）、前 5 秒橘色高亮 */
const showWatermarkPhase = (now: number) => {
  if (!isFirstShow.value) {
    updateWatermarkPosition()
  }
  watermarkVisible.value = true
  shownByGuardAt = now

  watermarkColor.value = WATERMARK_COLOR_HIGHLIGHT
  if (watermarkHighlightTimeout) clearTimeout(watermarkHighlightTimeout)
  watermarkHighlightTimeout = setTimeout(() => {
    watermarkColor.value = WATERMARK_COLOR_DEFAULT
  }, 5 * 1000)
}

/**
 * 單一驅動迴圈：先偵測、再依獨立時程驅動顯示／隱藏
 * 由 setInterval 每秒呼叫；watchdog 在迴圈停擺時也會代為呼叫
 */
const runWatermarkTick = () => {
  if (!isProtectionActive || !watermarkContainer || !watermarkExpectation) return
  const now = Date.now()

  // 1. 偵測
  if (shouldInspectWatermark(now)) {
    const reason = inspectWatermark(watermarkEl.value, watermarkContainer, watermarkExpectation)
    if (reason) {
      handleTamperingDetected(reason)
      return
    }
  }

  // 2. 驅動顯示／隱藏
  if (!isProtectionReady) return
  const phase = expectedWatermarkState(cycleStartedAt, now, WATERMARK_SHOW_MS, WATERMARK_HIDE_MS, WATERMARK_GRACE_MS)
  if (phase === 'visible' && shownByGuardAt === 0) {
    showWatermarkPhase(now)
  } else if (phase === 'hidden' && shownByGuardAt !== 0) {
    watermarkVisible.value = false
    shownByGuardAt = 0
    isFirstShow.value = false
  }
}

/**
 * Watchdog：由影片 timeupdate 觸發
 * 偵測迴圈停擺（例如計時器被全部清除）時先代為執行偵測；
 * 停擺持續超過 WATCHDOG_CONFIRM_MS 仍未恢復，才判定為竄改
 * （休眠喚醒、背景分頁恢復時迴圈約 1 秒內就會恢復，不會誤判）
 */
const checkWatermarkWatchdog = () => {
  if (!isProtectionActive || !isProtectionReady) return
  if (document.visibilityState !== 'visible') return
  if (!player || player.paused()) return

  const now = Date.now()
  if (now - lastIntervalTickAt <= WATCHDOG_STALL_MS) return

  if (stallSuspectedAt === 0) {
    stallSuspectedAt = now
  } else if (now - stallSuspectedAt > WATCHDOG_CONFIRM_MS) {
    handleTamperingDetected('stalled')
    return
  }
  runWatermarkTick()
}

const initWatermarkProtection = () => {
  const container = (player?.el() as HTMLElement | undefined) ?? document.querySelector<HTMLElement>('.video-js')
  if (!container || !props.watermarkText) return

  const now = Date.now()
  watermarkContainer = container
  watermarkExpectation = {
    text: props.watermarkText,
    allowedColors: [WATERMARK_COLOR_DEFAULT, WATERMARK_COLOR_HIGHLIGHT],
  }
  isProtectionActive = true
  isProtectionReady = false
  cycleStartedAt = now
  lastIntervalTickAt = now
  stallSuspectedAt = 0

  // 首次顯示（初始 watermarkVisible 已為 true）
  showWatermarkPhase(now)

  // 影片可播放後才正式啟動偵測，給予影片與 CSS 初始動畫充分的讀取時間
  if (player) {
    if (player.readyState() >= 2) {
      isProtectionReady = true
    } else {
      player.one('canplay', () => {
        isProtectionReady = true
      })
    }
  } else {
    setTimeout(() => { isProtectionReady = true }, 3000)
  }

  // 1. 監聽浮水印節點被移除
  watermarkObserver = new MutationObserver((mutations: MutationRecord[]) => {
    if (!shouldInspectWatermark(Date.now())) return // 隱藏階段由迴圈自行移除，不視為竄改

    const removed = mutations.some((mutation: MutationRecord) =>
      mutation.type === 'childList' &&
      Array.from(mutation.removedNodes).some((node: Node) =>
        (node as HTMLElement).classList?.contains(watermarkClass),
      ),
    )
    if (removed) {
      handleTamperingDetected('missing')
    }
  })
  watermarkObserver.observe(container, { childList: true, subtree: true })

  // 2. 每秒執行偵測與顯示驅動
  watermarkInterval = setInterval(() => {
    lastIntervalTickAt = Date.now()
    stallSuspectedAt = 0
    runWatermarkTick()
  }, 1000)
}
```

- [ ] **Step 5: 自我檢查**

- `grep -n "watermark-overlay\|watermarkCycleTimeout\|startWatermarkCycle" app/components/player/BaseVideoPlayer.vue`，Expected: 無結果。
- `onBeforeUnmount`（或現有的清理 hook）中仍呼叫 `cleanUpWatermarkProtection()`。

- [ ] **Step 6: 驗證**

Run: `npx pnpm@10 vitest run tests/unit/components/VideoPlayer.test.ts tests/unit/components/ReportFeedback.test.ts` 與 `npx pnpm@10 lint`
Expected: PASS；無新增 lint error。

---

### Task 13 (Wave 3): 舊回應防護與公告快取測試（test-writer，獨立撰寫）

**Files:**
- Create: `tests/unit/composables/useSubtitles.test.ts`
- Create: `tests/unit/components/CourseOutline.test.ts`
- Create: `tests/unit/components/ClassListPinnedCache.test.ts`

**Interfaces:**
- Consumes: 規格 A（useSubtitles）、B.3、B.4；Task 10、Task 11 的 Produces 區塊（不要讀實作）

- [ ] **Step 1: `useSubtitles.test.ts`**

設定：`vi.mock('~/composables/useBackendApi', () => ({ useBackendApi: () => ({ get: mockGet }) }))`；另外 mock `primevue/usetoast` 以監看 `add`（參照 `tests/unit/components/ReportFeedback.test.ts` 第 20 行的寫法）。每個測試先 `vi.resetModules()` 再動態 import，因為字幕狀態是模組層級的。

| # | 情境 | 預期 |
|---|---|---|
| 1 | `mockGet` 回 `{ data: 'WEBVTT\n\n00:00.000 --> 00:02.000\n你好' }` | `parsedSubtitles` 長度 1，文字 `你好`；`mockGet` 第二個參數含 `timeout: 5000` |
| 2 | `mockGet` 拋出 `{ response: { status: 404 } }` | `loadError` 為 `'字幕未上架'`、`parsedSubtitles` 為空、toast 的 `add` **未被呼叫** |
| 3 | 先呼叫 `loadSubtitles('A')`（A 的 Promise 延後 resolve），再呼叫 `loadSubtitles('B')`（立即 resolve 為 B 的 VTT），最後 resolve A | `parsedSubtitles` 為 B 的內容 |
| 4 | 同情境 3，但 A 最後是 reject | `loadError` 為 `null`，`parsedSubtitles` 仍為 B 的內容 |

- [ ] **Step 2: `CourseOutline.test.ts`**

用 `mountSuspended`（`@nuxt/test-utils/runtime`）掛載 `~/components/player/CourseOutline.vue`，props 以 `videoName` 為主（其餘必填 props 參照元件的 `defineProps`）。mock `useBackendApi` 的 `get`。

| # | 情境 | 預期 |
|---|---|---|
| 1 | videoName `A`，get 回純文字 `'# 大綱A'` | 畫面包含 `大綱A`；get 的設定含 `timeout: 5000` |
| 2 | 先掛載 `A`（延後 resolve），`setProps({ videoName: 'B' })`，B 回 `'# 大綱B'`，最後 A 回 `'# 大綱A'` | 畫面包含 `大綱B`、不包含 `大綱A` |

- [ ] **Step 3: `ClassListPinnedCache.test.ts`**

參照 `tests/unit/components/ClassList.test.ts` 的 mock 與掛載方式；`beforeEach` 呼叫 `clearNuxtState('pinned-announcements-cache')`，並使用 fake timers。

| # | 情境 | 預期 |
|---|---|---|
| 1 | 掛載、卸載、再掛載（間隔 1 分鐘） | `/announcements/list` 只被呼叫 1 次，第三個參數含 `timeout: 5000`；第二次掛載仍顯示公告 |
| 2 | 掛載、推進 5 分 01 秒、再掛載 | 呼叫 2 次 |
| 3 | 第一次 API 拋錯，再掛載 | 呼叫 2 次（失敗不寫入快取） |

- [ ] **Step 4: 對 Wave 3 開始前的程式碼執行，確認新測試會失敗**

Run: `npx pnpm@10 vitest run tests/unit/composables/useSubtitles.test.ts tests/unit/components/CourseOutline.test.ts tests/unit/components/ClassListPinnedCache.test.ts`
Expected: useSubtitles 的 #1（timeout）、#2（toast）、#3 FAIL；CourseOutline 的 #1（timeout）、#2 FAIL；ClassListPinnedCache 的 #1 FAIL。

---

### Task 14 (Wave 4): 合併驗證、審查與手動驗證

**Files:** 無（審查者不改程式碼；需要修正時由主代理另開 implementer 任務）

- [ ] **Step 1: 衝突檢查（主代理）**

`git status`、`git diff --stat`：Wave 3 的每個檔案只由一個任務修改，且不超出 Files 清單。

- [ ] **Step 2: 全部測試與 lint（quick-tasks）**

Run: `npx pnpm@10 test`、`npx pnpm@10 lint`、`npx pnpm@10 build`
Expected: 與基準相比沒有新增失敗；本計畫新增的測試全部通過；建置成功，並重跑 Task 8 Step 3 的 grep 檢查。

- [ ] **Step 3: 契約檢查（主代理）**

`apiPolicy`、`useWatermarkGuard` 的 export 與 Task 1 相同；`API_TIMEOUT` 數值未被改動。

- [ ] **Step 4: 審查（可並行）**

- code-reviewer（sonnet）：整個分支相對於基準 commit 的合併 diff。重點：重複的 helper、錯誤處理不一致、未使用的 import、舊回應防護是否完整。
- deep-reviewer（opus）：本次符合升級條件（安全相關、跨模組、超過 10 個檔案）。重點：浮水印偵測有沒有可以輕易繞過的破口、會不會誤判登出（休眠、背景分頁、全螢幕切換、行動裝置旋轉）、背景載入造成的競態。

- [ ] **Step 5: 手動驗證（使用者或主代理搭配瀏覽器）**

以 `pnpm dev`，瀏覽 `superbox3.localhost:3000`，登入後進入任一看課頁：

- **M1 正常觀看不誤觸：** 連續播放 ≥ 4 分鐘，涵蓋首次顯示 → 隱藏的切換；切換全螢幕、劇院模式、旋轉（行動裝置模擬）。預期：不會被登出。
- **M2 竄改即登出（浮水印顯示期間，各自重新登入後執行）：**
  1. 在 console 移除浮水印節點；
  2. 設定浮水印 `style.opacity = '0'`；
  3. 設定其父層 `style.opacity = '0'`；
  4. 設定浮水印 `style.transform = 'scale(0.01)'`；
  5. 把浮水印的 `textContent` 改成空字串；
  6. 用 Vue DevTools 把 `watermarkVisible` 改為 false；
  7. 執行 `for (let i = 0; i < 1e5; i++) { clearInterval(i) }` 後繼續播放。

  預期：1–6 在 2 秒內、7 在 10 秒內被強制登出。
- **M3 背景分頁：** 播放中切到其他分頁 ≥ 15 分鐘再切回。預期：不會被登出，浮水印依時程顯示或隱藏。
- **M4 播放優先：** DevTools 網路節流設為 Slow 4G，進入看課頁。預期：影片在取得播放網址後就能播放，不會出現「獲取資料中」全螢幕遮罩；Network 分頁中沒有 `/play-record/info` 請求。
- **M5 快速切換：** 在側邊欄連續快速點 3 部影片。預期：最後顯示的字幕、大綱、筆記都屬於最後一部影片。
- **M6 正式版 console：** `pnpm build && node .output/server/index.mjs`，瀏覽器 console 沒有任何 app 輸出，沒有 `[API-CALL]`。

- [ ] **Step 6: 主代理整理並回報**

分類審查發現：立即修正（開 implementer 任務）、延後、駁回。剩下的發現在最後一次 commit 前回報給使用者。
