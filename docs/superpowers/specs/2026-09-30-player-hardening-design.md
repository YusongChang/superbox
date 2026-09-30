# 看課頁強化設計：播放優先、請求精簡、暴露點清除、浮水印防竄改

日期：2026-09-30
狀態：設計已確認，待審閱規格

## 目標與成功條件

| # | 需求 | 成功條件 |
|---|---|---|
| 1 | 移除浮水印即自動登出 | 浮水印顯示期間，下列任一竄改在 ≤ 2 秒內觸發強制登出：移除節點、隱藏（任一祖先）、改文字、縮小/裁切/濾鏡/透明填色、用 Vue DevTools 改 `watermarkVisible`。清除所有計時器後繼續播放，則在 ≤ 10 秒內觸發（需與電腦休眠喚醒、背景分頁節流區分）。正常觀看不誤觸。 |
| 2 | 精簡不當/過多的 API 請求 | 進入看課頁不再逐部影片打 `/play-record/info`；頁面切換不重複下載 5 分鐘內已取得的播放紀錄；公告置頂 5 分鐘內不重抓；切換影片後舊回應不覆蓋新資料。 |
| 3 | 不讓 UI 暴露 API 位置 | 正式版 console 無任何輸出；無 client source map；`useBackendApi` 不再印出網址。（Network 分頁仍可見請求，這是瀏覽器本質，不在範圍內。） |
| 4 | 資料讀不到就略過，以播放為主 | 取得播放網址後即可播放；進度、字幕、收藏、課程快取任一失敗或變慢都不阻擋播放，也不跳出阻擋式遮罩。 |
| 5 | 調整 timeout | 三級 timeout：播放關鍵 8s（網路錯誤/逾時自動重試 1 次）、背景資料 5s、AI 生成 30s；cms89 的 heartbeat / assign-site 加上 5s（目前無上限）。 |

## 不在範圍內

- 伺服器端 API 代理（使用者選擇只清除暴露點）。
- 開發者工具開啟偵測、竄改事件回報後端、浮水印「被遮蓋」偵測（使用者決定不做，避免誤判）。
- 學員專區分頁清單的「每頁重抓」（屬正常伺服器分頁）。
- 已被驗證為誤報的項目：每次呼叫 `useBackendApi()` 建立 axios 實例並非記憶體洩漏。

## 共用契約（Wave 0，由主代理撰寫並凍結）

### `app/utils/apiPolicy.ts`（新檔）

```ts
/** API 逾時分級（毫秒） */
export const API_TIMEOUT = {
  /** 播放關鍵路徑：video-list、gen-link、播放網址 */
  critical: 8000,
  /** 背景資料：進度、字幕、大綱、筆記、收藏、公告、heartbeat、assign-site */
  background: 5000,
  /** AI 生成：/ai-talk/ask、/exam/questions */
  ai: 30000,
} as const

/** 是否為可重試的錯誤：無 response（網路層）或 axios 逾時 */
export function isRetryableNetworkError(error: unknown): boolean

/**
 * 僅在網路錯誤/逾時時重試；HTTP 錯誤（4xx/5xx）與業務錯誤不重試。
 * @param retries 額外重試次數，預設 1
 */
export function withNetworkRetry<T>(fn: () => Promise<T>, retries?: number): Promise<T>
```

`useBackendApi` 的預設 `timeout` 改為 `API_TIMEOUT.critical`（未分類的請求，例如登入、筆記 CRUD、學員專區清單，維持接近原本的行為）。各呼叫端以 axios 的單次 `{ timeout }` 設定覆寫。

### `app/composables/useWatermarkGuard.ts`（新檔，純函式，無 Vue/Nuxt 依賴）

```ts
export type WatermarkTamperReason =
  | 'missing'          // 應顯示時節點不存在
  | 'hidden'           // 自身或任一祖先 display:none / visibility:hidden|collapse / opacity<0.1
  | 'text'             // 文字內容與初始化時的快照不符
  | 'color'            // color 不在允許清單
  | 'fill'             // -webkit-text-fill-color 非空且與 color 不同
  | 'too-small'        // 實際渲染寬 < 20px 或高 < 8px，或 font-size < 10px
  | 'clipped'          // clip-path 非 none
  | 'filtered'         // filter 非 none
  | 'position'         // position 非 absolute 或 z-index < 0
  | 'out-of-bounds'    // 超出容器 20px 以上
  | 'stalled'          // 偵測迴圈停止執行（由 watchdog 判定）

export interface WatermarkExpectation {
  text: string                 // 初始化時的浮水印文字快照
  allowedColors: string[]      // 去除空白後的合法 rgba 字串
}

/** 檢查浮水印節點；正常回傳 null。容器尺寸為 0 時回傳 null（尚未排版完成）。 */
export function inspectWatermark(
  node: HTMLElement | null,
  container: HTMLElement,
  expected: WatermarkExpectation,
): WatermarkTamperReason | null

/**
 * 依獨立時程判斷此刻浮水印「應該」顯示，不讀取任何 Vue 狀態。
 * 週期：顯示 showMs → 隱藏 hideMs → 重複。切換點前後 graceMs 內回傳 'uncertain'。
 */
export function expectedWatermarkState(
  startedAt: number, now: number,
  showMs: number, hideMs: number, graceMs: number,
): 'visible' | 'hidden' | 'uncertain'
```

### 契約修訂 R1（2026-09-30，依整體審查結果）

`inspectWatermark` 的簽章不變，判定規則修訂如下（取代上方註解中的對應門檻）：

| reason | 修訂後規則 |
|---|---|
| `hidden` | 自身或任一祖先（含容器）`opacity < 0.5`（原為 0.1；避免 0.1～0.3 這種「幾乎看不見」的繞過，並涵蓋多層透明度疊加） |
| `color` | 解析 computed `color` 為 RGBA：alpha `< 0.2`，或 `allowedColors` 中**沒有任何一色**能讓 R、G、B 三個通道的差距**全部** ≤ 48，即判定（容許 Dark Reader 等外掛的小幅調色）。無法解析也判定。 |
| `fill` | `-webkit-text-fill-color` 為空或 `currentcolor` 時通過；否則以與 `color` 相同的規則判定（alpha `< 0.2` 或偏離所有允許色）。 |
| `clipped` | `clip-path` 非 none，或 `overflow` / `overflow-x` / `overflow-y` 任一不是 `visible`（缺值視為 `visible`），或 `text-indent` 解析後不是 0（缺值視為 0）。 |
| `out-of-bounds` | 浮水印與容器的**交集面積 / 浮水印面積 < 0.8**（取代原本「超出邊緣 20px」的規則，避免窄螢幕誤判）。 |

元件端配合：浮水印設定 `white-space: nowrap`、`forced-color-adjust: none`、`translate="no"`。每次偵測前先把位置夾回容器內；若本次調整了位置，1500ms 內（transition 期間）略過偵測。登出流程開始（token 被清除）時立即停止保護。

## 設計

### A. 播放優先 + timeout（#4、#5）

**`initPage`（`app/pages/courses/[classId]/[id].vue`）新流程：**

1. `video-list`：`withNetworkRetry`，timeout 用 critical。失敗時維持現行錯誤頁（沒有影片清單就無法播放）。
2. 由 `progressCache` 已有的資料套用進度（有多少用多少，沒有就是 0）。
3. 決定目標影片（邏輯不變：`?v=` → store → 第一部）。
4. `fetchVideoPlayUrl`：gen-link 與播放網址 GET 各自使用 `withNetworkRetry` 和 critical timeout。取得網址後立即設定 `videoPlayUrl`，並把 `videoLoading` 設為 false。
5. 背景執行、不 await：
   - `loadSubtitles(active)`。
   - 等待 `progressCache.checkAndRefreshCache()` 完成後，若網址沒有 `?t=`，且目前播放秒數 < 5 秒，就 `seekWhenReady(紀錄秒數)`。
6. `onMounted` 裡原本在 `initPage` 之後的跳轉邏輯，改由第 5 步處理；`?t=` 參數仍優先且立即生效。

**`handleVideoSwitch`**：`loadSubtitles` 不 await。其餘不變。

**`useSubtitles`**：失敗時不再跳 toast，只設定 `loadError` 並清空字幕；timeout 用 background。字幕改為不 await 之後，快速切換影片時舊影片的字幕回應可能晚到，因此加上遞增的請求編號，只套用最新一次請求的結果。

**`app.vue` 全螢幕同步遮罩**：路徑以 `/courses/` 開頭時不顯示（同步仍在背景進行）。其他頁面行為不變。

**收藏星號**：看課頁監聽 `favoriteCache.isSyncing` 由 true 變 false 時，重新讀取 `getFavoriteVideoNames`。

**timeout 套用點：**

| 分級 | 位置 |
|---|---|
| critical + 重試 | `[id].vue` 的 video-list、gen-link、播放網址 GET |
| background | `useSubtitles`、`CourseOutline` 的 `/summary`、`NoteTaker` 的 `/note/list`、`useProgressCache`、`useFavoriteCache`、`useCourseCache` 的 `/video-list`、`ClassList` 公告、`auth.ts` 的 heartbeat 與 assign-site |
| ai | `AiAssistantModal` 的 `/ai-talk/ask`、`QuizPlayer` 的 `/exam/questions` |

heartbeat 逾時屬於網路層錯誤，現有邏輯會保持登入，行為正確。assign-site 逾時會走現有的 IP 備援。

### B. 請求精簡（#2）

1. **移除逐部影片的進度請求**：刪除 `[id].vue` 的 `fetchAllVideoProgress`。若 `useProgressCache.fetchSingleVideoProgress` 沒有其他呼叫者，一併移除。進度一律來自 `/play-record/list`（由 `app.vue` 觸發同步），並由既有的 `watch(progressCache.progressData)` 套用到清單。
2. **`useProgressCache` 5 分鐘新鮮期**：新增模組層級的 `lastFetchedAt`。`checkAndRefreshCache(force = false)` 在距上次成功抓取未滿 5 分鐘時直接返回；失敗不更新 `lastFetchedAt`，且保留既有的 `progressData`（不再清空，避免蓋掉本地剛儲存的進度）。`student-area.vue` 維持不帶 `force` 的呼叫（本地儲存的進度已由 `updateVideoProgress` 即時寫入）。
3. **置頂公告快取**：`ClassList.vue` 的置頂公告改用模組層級的 `{ data, fetchedAt }`，5 分鐘內重用；失敗不寫入快取。
4. **舊回應防護**：`CourseOutline.vue` 與 `NoteTaker.vue` 在請求前記下 `videoName`，回應回來時若 `props.videoName` 已改變就丟棄。

### C. 暴露點清除（#3）

- 刪除 `useBackendApi.ts` request interceptor 裡的 `[API-CALL]` console.log（連同僅供該 log 使用的 `env` 變數）。
- `nuxt.config.ts`：
  - `$production: { vite: { esbuild: { drop: ['console', 'debugger'] } } }`。只影響 Vite 打包的 client 與 SSR app bundle；Nitro 的 `server/plugins/error-handler.ts` 仍保留伺服器日誌。
  - `sourcemap: { client: false }`（明確宣告）。

### D. 浮水印防竄改（#1）

所有改動集中在 `BaseVideoPlayer.vue`，偵測邏輯呼叫 `useWatermarkGuard` 的純函式。

- **節點取得**：改用 template ref，不再用 `document.querySelector('.watermark-overlay')`。
- **隨機 class**：每次掛載產生 `wm-<8 碼隨機英數>` 作為浮水印 class。原本 `.watermark-overlay` 的樣式改成以 inline style 綁定（position、font-size、font-weight、pointer-events、z-index、user-select、transition），確保外部既成腳本的選擇器失效。
- **文字快照**：`initWatermarkProtection` 時記下 `watermarkText`。之後文字被改（包括透過 DevTools 改 prop）就是 `text`。
- **單一驅動迴圈（取代 `setTimeout` 循環）**：以非響應式區域變數 `cycleStartedAt` 記錄循環起點。每秒的偵測迴圈呼叫 `expectedWatermarkState(cycleStartedAt, now, 3 分鐘, 10 分鐘, 2 秒)`，並依序：
  1. **偵測**：狀態為 `'visible'`，且迴圈本身已把浮水印設為顯示滿 2 秒（非響應式變數 `shownByGuardAt`）時，執行 `inspectWatermark`。偵測不讀取 `watermarkVisible`，所以用 DevTools 把它改成 false 會因 `missing` 觸發。
  2. **驅動顯示**：`'visible'` → 若 `watermarkVisible` 原本為 false，就設為 true、記錄 `shownByGuardAt`、隨機換位置（非首次）、橘色高亮 5 秒；`'hidden'` → 設為 false；`'uncertain'` → 不變。
  
  原本 `startWatermarkCycle` 的巢狀 `setTimeout` 移除（高亮 5 秒的 timeout 保留）。這樣背景分頁的計時器節流不會讓實際狀態與預期脫節；切回分頁時，第一次顯示後要滿 2 秒才偵測，避免誤判。
- **Watchdog**：只有 `setInterval` 的迴圈會更新 `lastIntervalTickAt`。在播放器的 `timeupdate` 中（僅在頁面可見、影片播放中、保護已就緒時判定）：
  - 若 `now - lastIntervalTickAt > 5000`，先記下 `stallSuspectedAt`，並由 watchdog 代為執行一次偵測（讓保護持續有效）。
  - 若懷疑狀態持續超過 5000ms，迴圈仍未恢復，就以 `stalled` 觸發。
  - 迴圈恢復時清除懷疑狀態。休眠喚醒或背景分頁恢復後，迴圈會在約 1 秒內恢復，不會誤判。
- **MutationObserver**：保留對節點移除的監聽。觸發條件與偵測步驟相同（狀態為 `'visible'` 且 `shownByGuardAt` 已滿 2 秒），不讀取 `watermarkVisible`。迴圈自己把浮水印設為隱藏時造成的移除，會因狀態為 `'hidden'` 而不觸發。
- **觸發動作不變**：沿用現有的 `handleTamperingDetected()`（暫停、退出全螢幕、toast、`authStore.handleTokenExpired()`）。

## 錯誤處理原則

- 播放關鍵路徑：只有網路錯誤或逾時才重試 1 次；業務錯誤（`error_code !== 0`、404 未上架）照現行流程處理。
- 背景資料：失敗靜默略過（正式版 console 也已移除），不跳 toast、不顯示阻擋遮罩；資料維持空值或既有快取。

## 測試

以 Vitest 撰寫，由 test-writer 依本規格的凍結契約獨立撰寫：

- `tests/unit/utils/apiPolicy.test.ts`：`isRetryableNetworkError` 的判定（無 response、`ECONNABORTED`/`ETIMEDOUT` 可重試；有 response 的 HTTP 錯誤不重試）；`withNetworkRetry` 的重試次數、成功後不再重試、HTTP 錯誤立即拋出。
- `tests/unit/composables/useWatermarkGuard.test.ts`：每種 `WatermarkTamperReason` 至少一個案例，外加正常狀態回傳 null。happy-dom 的 `getBoundingClientRect` / `getComputedStyle` 以 stub 提供。`expectedWatermarkState` 的邊界與 grace 期間。
- `tests/unit/composables/useProgressCache.test.ts`：5 分鐘內不重抓、`force` 會重抓、失敗不更新新鮮期。
- 既有測試（`VideoPlayer.test.ts`、`ReportFeedback.test.ts`、`coursePlayUrl.test.ts` 等）必須全數通過；若受行為改動影響（例如字幕 toast 移除），只能由 test-writer 依本規格更新。
- 手動驗證：瀏覽器中逐項執行成功條件 #1 的竄改操作；以 DevTools 的網路節流確認進度與字幕變慢時影片仍會先開始播放。

## 風險

- 字型大小門檻（10px）與最小渲染尺寸（20×8px）以目前 1.5rem 的樣式為基準；若日後改樣式，需同步調整。
- 背景分頁的計時器節流：watchdog 只在頁面可見時判定，避免誤判。
- 正式版移除全部 console 後，線上問題只能靠重現或伺服器日誌排查。
