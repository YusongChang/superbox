# 新 UI 遷移（規格 1）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **本專案的執行方式另有規定：** 使用者的 `~/.claude/rules/delegation.md` 優先於上述技能。本計畫以「波」為單位，每一波的單元並行派發給指定的子代理；主代理只撰寫波 0 的契約，不寫其他程式碼。實作與測試由不同的子代理依同一份凍結契約各自撰寫（取代單一執行者的「先寫失敗測試」流程），所以本計畫對元件給的是契約（props、事件、`data-testid`、行為），不是完整的元件程式碼。

**Goal:** 把看課系統前端的色碼改用設計 token、導覽改為側邊欄外殼、學員專區拆成獨立頁、通知與公告改為彈窗，且不遺失現行功能。

**Architecture:** 直接在 `feat/new-ui-migration` 分支分四波替換。波 0 凍結契約（token、導覽表、UI store、轉址工具函式）；波 1 依目錄並行清除色碼；波 2 以新的 `shell` 元件取代 `Navbar.vue`；波 3 新增六個頁面與兩個彈窗，舊頁面改為轉址。可測試的邏輯一律抽成純函式或 composable，元件保持單薄。

**Tech Stack:** Nuxt 4、Vue 3、PrimeVue 4、Tailwind、Pinia（`pinia-plugin-persistedstate`）、Vitest（`nuxt` 環境、happy-dom、`@vue/test-utils`）。

**Spec:** `docs/superpowers/specs/2026-10-13-new-ui-migration-design.md`

## Global Constraints

- 任何一波都不得修改：`app/components/player/**`、`app/pages/courses/[classId]/[id].vue`、`app/middleware/brand.global.ts`、`app/plugins/auth-heartbeat.client.ts`，以及 `app/stores/auth.ts` 的登入、分流、心跳邏輯。
- 包住 `<slot />` 的任何外層元素不得使用 `transform`、`filter`、`backdrop-filter`、`perspective`、`contain`、`will-change`，也不得同時設定定位與 `z-index`。
- 側邊欄、頂部列、手機抽屜的 `z-index` 一律小於 9999。
- 版面繼續讀取 `useState<boolean>('theater-mode')`。劇院模式：主要內容滿版、頁尾隱藏、桌面側邊欄隱藏並改由頂部列選單按鈕以抽屜開啟、頂部列維持顯示。
- `/login` 與 `/` 維持 `layout: false`。
- 所有新頁面都帶 `middleware: 'auth'`。
- 介面文字與程式註解使用繁體中文。Prettier：無分號、單引號、尾隨逗號、寬度 100。既有檔案沿用該檔原本的縮排（`navigation.ts`、`currentSubject.ts` 是 4 格，`ui.ts`、`preset.ts` 是 2 格）。
- 任何檔案與提交訊息都不得出現署名（作者、產生工具、`Co-Authored-By` 等）。
- 圖示用 PrimeIcons，彈窗用 PrimeVue `Dialog`、`ConfirmDialog`、`Toast`；不新增任何相依套件。
- 手機斷點為 768px（`max-width: 768px` 視為手機）。
- 指令：`pnpm` 不在 PATH，一律用 `node_modules/.bin/eslint .` 與 `node_modules/.bin/vitest run`；兩者不可同時執行，也不可與 `nuxt build` 同時執行。
- 提交時逐一指定檔名，不使用 `git add -A` 或 `git add docs/`。`tmp/`、`output/`、`docs/*.docx` 不納入。

## Review Focus

規格沒有明說、各單元的測試也不會自然涵蓋，但最可能讓使用者踩到的五種情況。每一項都已指定負責的任務與測試。

1. **網址參數是使用者可控的任意值。** `?tab=constructor`、`?tab=a&tab=b`（陣列）、`?dialog=<script>`、`?dialogId=abc` 都應落到預設頁或被忽略，不得拋錯或導到非預期路徑。→ 任務 0.3 的 `legacyRoutes.ts`，測試在任務 2.3（`legacyRoutes.test.ts`）與任務 3.3（`useDialogQuery.test.ts`）。
2. **記住的當前科目已經失效。** localStorage 留有上次的班級與科目，但課程清單裡已經沒有它（下架、或同一台電腦換了帳號卻沒有經過登出）。側邊欄「觀看課程」應回到 `/myCourses`，頂部列選單應顯示「尚未選擇課程」。→ 任務 0.4 修改 `playerPath`，測試在任務 2.3（`currentSubject.test.ts`、`useSubjectSwitcher.test.ts`）。
3. **直接開啟深層網址時課程清單尚未載入。** 從書籤進入 `/my-notes`，外殼掛載時 `courseStore.courses` 是空的；學員也可能一門課都沒有。選單不得報錯，載入完成後要自動補上內容。→ 任務 2.2 的 `useSubjectSwitcher`，測試在任務 2.3。
4. **舊的 `/notifications/:id` 指向不在第一頁的通知，或編號不是數字。** 彈窗應正常開啟列表，不展開任何項目，不報錯。→ 任務 3.2 的 `NotificationsDialog`，測試在任務 3.3。
5. **抽屜開啟時版面狀態改變。** 手機抽屜開著時切換路由、把視窗拉寬到桌面、或進出劇院模式；離開劇院模式後側邊欄要回到原本的收合狀態，抽屜不得卡在開啟。→ 任務 2.1 的 `default.vue`，測試在任務 2.3（`defaultLayout.test.ts`），並列入手動檢查 H2、H4。

另有一項跨任務的實作風險不在上列：`isSidebarCollapsed` 與當前科目都存在 localStorage，伺服器端渲染時讀不到。任務 2.1 要求收合樣式與科目選單只在用戶端掛載後才套用，避免 hydration 不一致。

## File Structure

| 檔案 | 波 | 動作 | 職責 |
|---|---|---|---|
| `app/assets/styles/tokens.scss` | 0 | 修改（檔頭註解） | 設計 token 與色碼對應規則 |
| `app/stores/ui.ts` | 0 | 修改 | 彈窗、側邊欄收合、手機抽屜的狀態 |
| `app/constants/navigation.ts` | 0 | 修改 | 加入彈窗網址參數常數與 `navLabel` |
| `app/utils/legacyRoutes.ts` | 0 | 新增 | 舊網址轉址目標的純函式 |
| `app/stores/currentSubject.ts` | 0 | 修改 | `playerPath` 處理失效的科目 |
| `app/components/login/*`、`app/pages/login.vue`、`app/error.vue` | 1 | 修改 | 色碼清除 |
| `app/components/myCourses/*`、`app/pages/myCourses.vue` | 1 | 修改 | 色碼清除 |
| `app/components/student-area/*.vue` | 1 | 修改 | 色碼清除 |
| `app/components/shell/AppSidebar.vue` | 2 | 新增 | 側邊欄與抽屜內的導覽清單 |
| `app/components/shell/AppTopbar.vue` | 2 | 新增 | 頂部列 |
| `app/components/shell/SubjectSwitcher.vue` | 2 | 新增 | 當前課程／科目選單的介面 |
| `app/composables/useSubjectSwitcher.ts` | 2 | 新增 | 選單的選項與導頁邏輯 |
| `app/utils/currentSubjectRoute.ts` | 2 | 新增 | 從路由取出班級與科目的純函式 |
| `app/plugins/current-subject.client.ts` | 2 | 新增 | 路由切換後寫入當前科目 |
| `app/layouts/default.vue` | 2、3 | 改寫 | 組合外殼；波 3 掛載彈窗 |
| `app/components/shared/SpeedTest.vue`、`app/app.vue` | 2 | 修改 | 色碼與外觀 |
| `app/components/shared/Navbar.vue` | 2 | 刪除 | 由外殼取代 |
| `app/composables/useStudentAreaSync.ts` | 3 | 新增 | 學員專區各頁共用的暫存同步 |
| `app/composables/useDialogQuery.ts` | 3 | 新增 | 依網址參數開啟彈窗 |
| `app/components/ui/StudentAreaPage.vue` | 3 | 新增 | 學員專區各頁共用的外層 |
| `app/pages/{watch-history,favorites,ai-history,quiz-history,my-notes,learning-report}.vue` | 3 | 新增 | 六個獨立頁 |
| `app/pages/student-area.vue` | 3 | 改寫 | 只做轉址 |
| `app/components/shell/AnnouncementsDialog.vue`、`NotificationsDialog.vue` | 3 | 新增 | 公告與通知彈窗 |
| `app/pages/announcements/index.vue`、`app/pages/notifications/index.vue`、`app/pages/notifications/[id].vue` | 3 | 改寫 | 只做轉址 |
| `CLAUDE.md` | 3 | 修改 | 頁面與導覽的說明符合新架構 |

與規格的三處差異（都已回寫到規格）：

- 現行 Navbar 的登出沒有確認對話框，直接呼叫 `authStore.logoutWithRedirect()`。新頂部列維持相同行為。
- 頂部列的通知、公告按鈕從波 2 就呼叫 `uiStore.openDialog`。波 2 的版面暫時把它轉成前往舊頁面，波 3 換成真正的彈窗。這樣 `AppTopbar.vue` 與它的測試在波 3 不必再改。
- `/notifications/[id]` 現行頁面用的是寫死的假資料，後端沒有「依編號取得單筆通知」的端點。轉址後彈窗只在該編號出現在已載入的列表時展開它。

---

## 波 0：凍結契約（主代理）

### Task 0.1：`tokens.scss` 加入色碼對應規則與補充 token

**Files:**
- Modify: `app/assets/styles/tokens.scss`

- [ ] **Step 1：把檔頭註解換成下列內容**

```scss
/**
 * 設計 Token（凍結契約）
 *
 * 全站唯一的色彩、圓角、陰影、字體來源（PrimeVue 元件本身的圓角由 app/theme/preset.ts 的主題決定）。
 * 元件樣式一律以 var(--c-*) 等變數取值，不得再寫死色碼。
 * 兩個品牌目前共用同一套配色；日後若要分品牌，只需在此檔以
 * [data-brand='easylearn'] 選擇器覆寫變數即可。
 *
 * 舊色碼的對應規則（依用途判斷，不是依色碼逐一替換）：
 * - 主要按鈕、標題、連結、品牌識別的橘色 → --c-primary（hover 用 --c-primary-mid）
 * - 進行中、未讀、目前選中、目前播放的橘色 → --c-highlight（底色用 --c-highlight-light）
 * - 裝飾性強調（徽章、分隔線、標籤底色）→ --c-accent、--c-accent-light
 * - 橘色漸層橫幅 → --c-primary 到 --c-primary-mid 的漸層
 * - 主要文字（#0f172a、#1e293b、#334155、#111827、#1f2937、#374151）→ --c-text
 * - 次要文字（#475569、#64748b、#4b5563、#6b7280）→ --c-text-2
 * - 輔助文字（#94a3b8、#9ca3af；#cbd5e1 作為文字時）→ --c-text-muted
 * - 深色或彩色底上的白字（#fff、#ffffff、white）→ --c-text-inverse
 * - 邊框（#e2e8f0、#cbd5e1、#e5e7eb、#d1d5db）→ --c-border；更淺的分隔線 → --c-border-light
 * - 頁面底色（#f8fafc、#f9fafb、#f8f9fa）→ --c-bg；區塊底色（#f1f5f9、#f3f4f6）→ --c-bg-deep
 * - 卡片與面板底色（#ffffff、#fff）→ --c-surface
 * - 紅：文字與圖示 → --c-danger；填色 → --c-danger-mid；淡底 → --c-danger-light、--c-danger-xl
 * - 綠：文字與圖示 → --c-success；填色 → --c-success-mid；淡底 → --c-success-light、--c-success-xl
 * - 琥珀、黃 → --c-warning；淡底 → --c-warning-light、--c-warning-xl
 * - 藍 → --c-info；淡底 → --c-info-light
 * - AI 相關的天藍、靛、紫 → --c-ai、--c-ai-light
 * - 帶透明度的色彩 → rgba(var(--c-*-rgb), 透明度)，透明度沿用原值
 * - 寫在 JS 裡的色彩（例如圖表）於掛載後以 getComputedStyle 讀取變數，不在 JS 留色碼
 */
```

- [ ] **Step 2：** 在語意色（`--c-ai-light`）之後加入 RGB 分量變數，供需要透明度的地方以 `rgba(var(--c-*-rgb), 透明度)` 使用：

```scss
  /*
   * RGB 分量：供需要透明度的地方使用，例如 rgba(var(--c-highlight-rgb), 0.12)。
   * 數值必須與上方同名的色碼一致；修改色碼時請一併修改。
   */
  --c-primary-rgb: 18, 37, 68;
  --c-accent-rgb: 154, 123, 86;
  --c-highlight-rgb: 255, 107, 0;
  --c-success-rgb: 46, 125, 50;
  --c-warning-rgb: 198, 105, 0;
  --c-danger-rgb: 198, 40, 40;
  --c-info-rgb: 21, 101, 192;
  --c-ai-rgb: 2, 132, 199;
```

- [ ] **Step 3：** 在 `--c-text-muted` 之後加入

```scss
  /* 深色或彩色底上的文字 */
  --c-text-inverse: #ffffff;
```

不使用 `color-mix()`：專案目前沒有用到，舊版 Safari（16.2 之前）會直接丟棄該宣告；RGB 分量變數在所有支援 CSS 變數的瀏覽器都可用。分量與色碼是否同步，由任務 2.3 的 `tokens.test.ts` 把關。

### Task 0.2：`ui.ts` 加入外殼狀態

**Files:**
- Modify: `app/stores/ui.ts`（整檔取代）

**Interfaces:**
- Produces: `AppDialog`、`APP_DIALOGS`、`isAppDialog(value)`、`useUiStore()` 的 `activeDialog`、`dialogTargetId`、`isSidebarCollapsed`、`isMobileNavOpen`、`openDialog(name, targetId?)`、`closeDialog()`

- [ ] **Step 1：整檔取代為**

```ts
import { defineStore } from 'pinia'

/** 由頂部列開啟的全域彈窗 */
export type AppDialog = 'announcements' | 'notifications'

/** 所有合法的彈窗名稱 */
export const APP_DIALOGS: readonly AppDialog[] = ['announcements', 'notifications']

/** 判斷任意值（例如網址參數）是否為合法的彈窗名稱 */
export function isAppDialog(value: unknown): value is AppDialog {
  return typeof value === 'string' && (APP_DIALOGS as readonly string[]).includes(value)
}

export const useUiStore = defineStore('ui', () => {
  /** 登出中狀態，供 app.vue 顯示全螢幕遮罩 */
  const isLoggingOut = ref(false)

  /** 目前開啟的彈窗；null 表示沒有 */
  const activeDialog = ref<AppDialog | null>(null)

  /** 彈窗開啟後要直接顯示的項目編號（例如舊網址 /notifications/:id） */
  const dialogTargetId = ref<string | null>(null)

  /** 桌面側邊欄是否收合 */
  const isSidebarCollapsed = ref(false)

  /** 抽屜選單是否開啟（手機與劇院模式共用） */
  const isMobileNavOpen = ref(false)

  function openDialog(name: AppDialog, targetId?: string) {
    activeDialog.value = name
    dialogTargetId.value = targetId ?? null
  }

  function closeDialog() {
    activeDialog.value = null
    dialogTargetId.value = null
  }

  return {
    isLoggingOut,
    activeDialog,
    dialogTargetId,
    isSidebarCollapsed,
    isMobileNavOpen,
    openDialog,
    closeDialog
  }
}, {
  persist: {
    pick: ['isSidebarCollapsed'],
    storage: piniaPluginPersistedstate.localStorage(),
  },
})
```

### Task 0.3：導覽常數與轉址工具函式

**Files:**
- Modify: `app/constants/navigation.ts`（檔尾新增）
- Create: `app/utils/legacyRoutes.ts`

**Interfaces:**
- Produces: `DIALOG_QUERY_KEY`、`DIALOG_TARGET_QUERY_KEY`、`DIALOG_LANDING_ROUTE`、`navLabel(key)`、`studentAreaRedirect(tab)`、`dialogRedirect(name, targetId?)`

- [ ] **Step 1：在 `app/constants/navigation.ts` 檔尾加入**

```ts

/** 開啟彈窗的網址參數名稱：/myCourses?dialog=announcements */
export const DIALOG_QUERY_KEY = 'dialog'

/** 指定彈窗內項目的網址參數名稱：/myCourses?dialog=notifications&dialogId=123 */
export const DIALOG_TARGET_QUERY_KEY = 'dialogId'

/** 舊的通知、公告網址轉址後的落地頁 */
export const DIALOG_LANDING_ROUTE = '/myCourses'

/** 依識別碼取得導覽項目的顯示文字；找不到時回傳空字串 */
export function navLabel(key: string): string {
    return NAV_ITEMS.find((item) => item.key === key)?.label ?? ''
}
```

- [ ] **Step 2：建立 `app/utils/legacyRoutes.ts`**

```ts
import {
  DIALOG_LANDING_ROUTE,
  DIALOG_QUERY_KEY,
  DIALOG_TARGET_QUERY_KEY,
  STUDENT_AREA_DEFAULT_ROUTE,
  STUDENT_AREA_TAB_ROUTES,
} from '~/constants/navigation'
import type { AppDialog } from '~/stores/ui'

/**
 * 舊版學員專區網址（/student-area?tab=xxx）的轉址目標
 * tab 來自網址，可能是任意值：非字串、未知的分頁、或物件原型上的屬性名稱
 * （例如 constructor）一律回到預設頁。
 */
export function studentAreaRedirect(tab: unknown): string {
  if (typeof tab === 'string' && Object.prototype.hasOwnProperty.call(STUDENT_AREA_TAB_ROUTES, tab)) {
    return STUDENT_AREA_TAB_ROUTES[tab] ?? STUDENT_AREA_DEFAULT_ROUTE
  }
  return STUDENT_AREA_DEFAULT_ROUTE
}

/**
 * 舊的通知、公告網址的轉址目標
 * targetId 只接受純數字字串，其他值直接略過。
 */
export function dialogRedirect(
  name: AppDialog,
  targetId?: unknown,
): { path: string; query: Record<string, string> } {
  const query: Record<string, string> = { [DIALOG_QUERY_KEY]: name }
  if (typeof targetId === 'string' && /^\d+$/.test(targetId)) {
    query[DIALOG_TARGET_QUERY_KEY] = targetId
  }
  return { path: DIALOG_LANDING_ROUTE, query }
}
```

### Task 0.4：`playerPath` 處理失效的科目

**Files:**
- Modify: `app/stores/currentSubject.ts`（`playerPath` 的定義）

- [ ] **Step 1：把 `playerPath` 換成**

```ts
    /**
     * 當前科目的看課頁路徑；尚未選定時回到我的課程
     * 課程清單成功載入後，若找不到這個科目（已下架，或同一台電腦換了帳號）
     * 或科目已過期，同樣回到我的課程，不導向進不去的看課頁。
     * 清單載入失敗時無從判斷，維持原本記住的路徑。
     */
    const playerPath = computed(() => {
        if (!hasCurrent.value) return '/myCourses'
        if (courseStore.hasFetched && !courseStore.error) {
            if (currentSubject.value === null || currentSubject.value.is_expire === 1) return '/myCourses'
        }
        return playerPathOf(classId.value, subjectId.value)
    })
```

同檔的 `persist.storage` 改為 `piniaPluginPersistedstate.localStorage()`（與 `ui.ts` 相同）：`undefined` 在伺服器端會被外掛當成 cookie 儲存，不是「不儲存」。

### Task 0.5：驗證並提交波 0

- [ ] **Step 1：** 派 quick-tasks（haiku）依序執行 `node_modules/.bin/eslint .`、`node_modules/.bin/vitest run`。預期：lint 0 個錯誤；測試 28 個檔、430 個測試全部通過。同時派 code-reviewer（sonnet）與 deep-reviewer（opus）審查波 0 的 diff：契約是後續各波共用的介面，且變更包含 `auth.ts`，依 `delegation.md` 需要審查後才能提交。審查者只讀檔，不執行測試。
- [ ] **Step 2：** 檢查即將提交的檔案不含金鑰、token、`.env` 內容。
- [ ] **Step 3：** 提交規格與計畫

```bash
git add docs/superpowers/specs/2026-10-13-new-ui-migration-design.md docs/superpowers/plans/2026-10-13-new-ui-migration.md
git commit -m "docs: new UI migration spec and implementation plan"
```

- [ ] **Step 4：** 提交契約

```bash
git add app/assets/styles/tokens.scss app/assets/styles/main.scss app/theme/preset.ts \
  app/constants/navigation.ts app/stores/currentSubject.ts app/stores/ui.ts app/stores/auth.ts \
  app/utils/legacyRoutes.ts app/app.vue nuxt.config.ts tailwind.config.ts
git commit -m "feat: freeze new UI contracts (tokens, theme, navigation, shell state)"
```

---

## 波 1：色碼清除（四個單元並行）

四個單元的執行者都是 **ui-tweaks（sonnet）**，共用下列規則。每份派發都要附上完整的規則與各自的檔案清單。

**共用規則**

- May read（不得修改）：`app/assets/styles/tokens.scss`、`tailwind.config.ts`、`app/theme/preset.ts`。
- 對應規則以 `tokens.scss` 檔頭註解為準，依用途判斷，不是依色碼逐一替換。`<style>` 內用 `var(--c-*)`；範本的 class 用 `tailwind.config.ts` 的色名（`bg-brand`、`text-brand`、`bg-accent`、`text-hl`、`bg-hl`、`bg-hl-light`、`text-ink`、`text-ink-2`、`text-ink-muted`、`border-line`、`bg-surface`、`bg-surface-bg`、`bg-surface-deep`、`text-ai`、`bg-ai-light`）。
- 帶透明度的色彩用 `rgba(var(--c-*-rgb), 透明度)`，透明度沿用原值。不使用 `color-mix()`。
- 上述 Tailwind 色名不支援透明度修飾（`bg-brand/10` 不會產生任何樣式），需要透明度時改在 `<style>` 內寫 `rgba(...)`。
- 深藍主色用 `brand`，不要用 `primary`。不要使用 `bg-highlight`、`border-surface`：這兩個是 tailwindcss-primeui 的工具類，對應的是 PrimeVue 的變數。
- 深色或彩色底上的白字用 `var(--c-text-inverse)`；範本中的 `text-white` class 可保留。
- 非橘色的 Tailwind 色彩 class（例如 `text-gray-500`、`bg-slate-100`）不在本波範圍，保留不動。
- PrimeVue 元件上的 `rounded` 是布林屬性，不是 Tailwind class，不得更動。
- Tailwind 圓角已重新定義（`rounded-xs` 3px、`rounded-sm` 6px、`rounded-md` 10px、`rounded-lg` 12px、`rounded-xl` 16px）。遇到真正的 Tailwind `rounded`、`rounded-lg`、`rounded-xl` class 時，卡片用 `rounded-lg`、小標籤用 `rounded-sm`、膠囊用 `rounded-full`。
- 只改色彩、圓角、陰影的取值。不改版面結構、文字、邏輯、事件、API 呼叫；不新增、移除或改名任何 class、`id`、`data-*` 屬性與元素（Tailwind 的色彩與圓角 class 除外）；不改任何測試檔。
- 純黑、純白的透明色（遮罩、陰影）：陰影優先改用 `var(--sh-*)`，找不到相近的保留原值。
- 判斷不出用途的色碼保留原值，並在回報的 Assumptions 列出「檔案:行號、原值、猶豫的原因」。
- 需要的 token 不存在時，在 Contract issues 回報，不修改 `tokens.scss`。
- 不加任何署名。
- 不執行 `vitest`：同一波有多個單元並行，測試會互相干擾。整合後的測試由主代理在任務 1.5 統一執行。

**共用驗收**（把 `<FILES>` 換成該單元的檔案清單）

```bash
grep -niE "#(f97316|ea580c|fb923c|fff7ed|ffedd5)\b|rgba\(249, ?115, ?22|-orange-[0-9]|color-mix" <FILES>
```

預期：沒有輸出。另外回報 `grep -noE "#[0-9a-fA-F]{3,8}\b" <FILES>` 剩下的每一筆與保留原因，並執行 `node_modules/.bin/eslint <FILES>`，預期 0 個錯誤。

### Task 1.1：登入（單元 1A）

**Files:**
- Modify: `app/components/login/LoginCarousel.vue`、`LoginContent.vue`、`LoginFooter.vue`、`LoginNavbar.vue`、`app/pages/login.vue`、`app/error.vue`

- [ ] **Step 1：** 依共用規則清除色碼。`LoginContent.vue` 第 26 行的 `hover:text-primary` 改為 `hover:text-brand`，同一行的 `dark:text-surface-400` 刪除（新 UI 沒有深色模式）。`login.vue` 第 344 行的 `var(--p-primary-color)` 保留。回傳 `'primary'`、`'warn'` 字串的程式碼是 PrimeVue severity，不得更動。
- [ ] **Step 2：** 執行共用驗收的 grep。
- [ ] **Step 3：** 對本單元的檔案執行 `node_modules/.bin/eslint <本單元的檔案>`，預期 0 個錯誤。相關測試（`tests/unit/components/LoginCarousel.test.ts tests/unit/components/LoginFooter.test.ts tests/unit/components/ErrorPage.test.ts tests/unit/login.test.ts`）由主代理在任務 1.5 於整合後統一執行。

### Task 1.2：我的課程（單元 1B）

**Files:**
- Modify: `app/components/myCourses/AdCarousel.vue`、`ClassList.vue`、`CourseCard.vue`、`app/pages/myCourses.vue`

- [ ] **Step 1：** 依共用規則清除色碼。特別注意：
  - `AdCarousel.vue` 第 60–72 行以 `:style` 綁定的 `bgColor`（`#c2410c`、`#9a3412`、`#7c2d12`）改為 `'var(--c-primary)'`、`'var(--c-primary-mid)'`、`'var(--c-accent-dark)'`。
  - `myCourses.vue` 第 13 行的行內 `style="color: #f59e0b;"` 改為 `style="color: var(--c-warning);"`。
  - `ClassList.vue` 第 22、29 行與 `CourseCard.vue` 第 4 行的 Tailwind 圓角 class 依共用規則調整。
- [ ] **Step 2：** 執行共用驗收的 grep。
- [ ] **Step 3：** 對本單元的檔案執行 `node_modules/.bin/eslint <本單元的檔案>`，預期 0 個錯誤。相關測試（`tests/unit/components/ClassList.test.ts tests/unit/components/ClassListPinnedCache.test.ts`）由主代理在任務 1.5 於整合後統一執行。

### Task 1.3：學員專區甲（單元 1C）

**Files:**
- Modify: `app/components/student-area/QuizHistoryTab.vue`、`DiagnosisTab.vue`、`DateRangeFilter.vue`

- [ ] **Step 1：** 依共用規則清除色碼。特別注意：
  - `QuizHistoryTab.vue` 第 781、856 行的 `rgba(249, 115, 22, …)` 改為 `rgba(var(--c-highlight-rgb), 透明度)`（用途若是品牌識別而非狀態，改用 `--c-primary-rgb`），透明度沿用原值。
  - `DiagnosisTab.vue` 第 283–352 行的 Chart.js 資料集：在元件內加入下列函式，圖表設定改為呼叫它取色，不在 JS 留色碼。

```ts
/** 讀取設計 token 的實際色值，供無法使用 CSS 變數的圖表套件使用 */
const tokenColor = (name: string, fallback: string): string => {
  if (!import.meta.client) return fallback
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback
}

/** 把 #rrggbb 轉成帶透明度的 rgba() 字串 */
const withAlpha = (hex: string, alpha: number): string => {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}
```

  對應：綠色系列用 `tokenColor('--c-success-mid', '#4caf50')`；橘色系列用 `tokenColor('--c-highlight', '#ff6b00')`；白色用 `tokenColor('--c-surface', '#ffffff')`；格線用 `tokenColor('--c-border', '#e2e8f0')`。半透明底色用 `withAlpha(<色值>, <原本的透明度>)`。圖表套件自己解析色彩字串，看不懂 CSS 變數，所以圖表設定裡一律傳入實際的色值。備援值是唯一允許留在這個檔案裡的色碼。圖表設定必須在用戶端掛載後才建立（或以 computed 於掛載後重新計算），確保讀得到變數。
  - `DiagnosisTab.vue` 第 16 行 class 陣列裡的 Tailwind `rounded` 改為 `rounded-lg`。
  - `QuizHistoryTab.vue` 第 117 行的 `rounded` 是 PrimeVue 屬性，不動。
- [ ] **Step 2：** 執行共用驗收的 grep（`DiagnosisTab.vue` 的 `tokenColor` 備援值不含橘色舊值，所以仍應無輸出）。
- [ ] **Step 3：** 對本單元的檔案執行 `node_modules/.bin/eslint <本單元的檔案>`，預期 0 個錯誤。相關測試（`tests/unit/components/QuizHistoryTab.test.ts`）由主代理在任務 1.5 於整合後統一執行。

### Task 1.4：學員專區乙（單元 1D）

**Files:**
- Modify: `app/components/student-area/AiHistoryTab.vue`、`MyNotesTab.vue`、`SavedCoursesTab.vue`、`WatchHistoryTab.vue`

- [ ] **Step 1：** 依共用規則清除色碼。特別注意：
  - `AiHistoryTab.vue` 第 455、515 行的橘色 `rgba` 與第 696 行的 `rgba(2, 132, 199, …)` 分別改為 `rgba(var(--c-highlight-rgb), 透明度)`、`rgba(var(--c-ai-rgb), 透明度)`，透明度沿用原值。
  - `SavedCoursesTab.vue` 第 540 行的 `rgba(239, 68, 68, …)` 改為 `rgba(var(--c-danger-rgb), 透明度)`；第 40 行的 `rounded` 是 PrimeVue 屬性，不動。
- [ ] **Step 2：** 執行共用驗收的 grep。
- [ ] **Step 3：** 對本單元的檔案執行 `node_modules/.bin/eslint <本單元的檔案>`，預期 0 個錯誤。相關測試（`tests/unit/components/MyNotesTab.test.ts tests/unit/components/SavedCoursesTab.test.ts tests/unit/components/WatchHistoryTab.test.ts`）由主代理在任務 1.5 於整合後統一執行。

### Task 1.5：波 1 合併驗證與提交（主代理）

- [ ] **Step 1：** `git status --short` 與 `git diff --stat`。確認被修改的檔案恰好是任務 1.1–1.4 列出的 17 個；任何其他檔案被改動都視為越界，還原該單元並重新派發。
- [ ] **Step 2：** 確認 `tests/` 沒有任何變更，契約檔（任務 0.1–0.4 的檔案）沒有變更。
- [ ] **Step 3：** 派 quick-tasks（haiku）依序執行整個專案的 lint 與測試。預期：lint 0 個錯誤；測試全部通過。
- [ ] **Step 4：** 並行派 code-reviewer（sonnet）與 deep-reviewer（opus，本波變更 17 個檔案且跨多個模組）審查 `git diff` 的合併結果，重點：四個單元對同類用途是否選了相同的 token；有沒有改到邏輯或版面；PrimeVue 的 `rounded` 屬性是否原封不動。
- [ ] **Step 5：** 整理四份回報的 Assumptions（保留原值的色碼），逐筆決定對應的 token，併成一個 ui-tweaks 單元修正；需要新 token 的項目回報給使用者。
- [ ] **Step 6：** 檢查無金鑰後提交

```bash
git add app/components/login app/pages/login.vue app/error.vue app/components/myCourses \
  app/pages/myCourses.vue app/components/student-area
git commit -m "refactor: replace hard-coded colours with design tokens outside the player"
```

---

## 波 2：外殼（三個單元並行）

### Task 2.1：外殼介面（單元 2A，ui-designer / opus）

**Files:**
- Create: `app/components/shell/AppSidebar.vue`、`app/components/shell/AppTopbar.vue`、`app/components/shell/SubjectSwitcher.vue`
- Modify: `app/layouts/default.vue`（整檔改寫）、`app/components/shared/SpeedTest.vue`（僅外觀與色碼）、`app/app.vue`（僅 `<style>` 內的色碼）
- Delete: `app/components/shared/Navbar.vue`

**May read（不得修改）:** 波 0 的所有契約檔、`app/composables/useSubjectSwitcher.ts`（由單元 2B 同時撰寫，只依下方簽章使用）、`app/composables/useNotificationCache.ts`、`app/composables/useAnnouncementCache.ts`、`app/stores/auth.ts`、`app/components/ui/PageHero.vue`、`app/components/ui/EmptyState.vue`。

**Interfaces:**
- Consumes:
  - `NAV_ITEMS: NavItem[]`（`key`、`label`、`icon`、`to`、`activePrefix`）
  - `useUiStore()`：`isSidebarCollapsed`、`isMobileNavOpen`、`activeDialog`、`openDialog(name)`、`closeDialog()`
  - `useCurrentSubjectStore().playerPath`（在 store 實例上是已解開的 `string`，不需 `.value`）
  - `useSubjectSwitcher()`（簽章見任務 2.2）
  - `useAuthStore()`：`user?.name`、`websiteProperties.title`、`logoutWithRedirect()`
  - `useNotificationCache()`：`hasUnread`、`backgroundInit()`；`useAnnouncementCache()`：`hasAnyUnread`、`backgroundInit()`
- Produces（測試依此撰寫，名稱不得更動）:

**`AppSidebar.vue`**

| 項目 | 契約 |
|---|---|
| props | `variant?: 'rail' \| 'drawer'`，預設 `'rail'` |
| emits | `navigate`：任一導覽項目被點擊後觸發 |
| 根元素 | `<nav data-testid="app-sidebar" aria-label="主要導覽">`；`variant === 'rail'` 且已掛載且 `uiStore.isSidebarCollapsed` 為真時加上 class `is-collapsed` |
| 導覽項目 | 每個 `NAV_ITEMS` 一個 `<NuxtLink data-testid="nav-<key>">`，順序同 `NAV_ITEMS`。`to` 為 `'player'` 時連到 `currentSubjectStore.playerPath`，其餘連到 `item.to`。`player` 項目在元件掛載前一律連到 `/myCourses`，掛載後才改用 `playerPath`：記住的科目存在 localStorage，伺服器端讀不到，直接使用會造成 `href` 的 hydration 不一致 |
| 選中 | `route.path.startsWith(item.activePrefix)` 時加上 class `is-active` 與 `aria-current="page"` |
| 收合按鈕 | 只在 `variant === 'rail'` 時渲染 `<button data-testid="sidebar-toggle">`，點擊切換 `uiStore.isSidebarCollapsed`；`aria-label` 為「收合選單」或「展開選單」 |
| 收合時的文字 | 文字以 class `nav-label` 包住，收合時用 CSS 隱藏；連結加上 `:title="item.label"` 與 `aria-label` |
| 寬度 | `var(--sidebar-w)`；收合時 `var(--sidebar-w-collapsed)`；`variant === 'drawer'` 時寬度 100%、不顯示收合按鈕 |
| 配色 | 背景 `--c-nav-bg`、文字 `--c-nav-text`、選中 `--c-nav-active` 與 `--c-nav-active-text`、hover `--c-nav-hover`；選中項目左側 3px 的 `--c-accent` 色條 |

**`AppTopbar.vue`**

| 項目 | 契約 |
|---|---|
| props | `menuAlwaysVisible?: boolean`，預設 `false` |
| 根元素 | `<header data-testid="app-topbar" class="app-topbar">`，高度 `var(--header-h)`，`position: sticky; top: 0; z-index: 100` |
| 選單按鈕 | `<button data-testid="topbar-menu" aria-label="開啟選單">` 一律渲染；`menuAlwaysVisible` 為假時加上 class `is-mobile-only`（以 CSS 在 > 768px 隱藏）。點擊設定 `uiStore.isMobileNavOpen = true` |
| 品牌 | `<span data-testid="topbar-title">` 顯示 `authStore.websiteProperties.title` |
| 科目選單 | `<ClientOnly><SubjectSwitcher /></ClientOnly>` |
| 測速 | `<SpeedTest />` |
| 通知 | `<button data-testid="topbar-notifications" aria-label="推播通知">`，點擊呼叫 `uiStore.openDialog('notifications')`；`hasUnread` 為真時渲染 `<span data-testid="notifications-unread">` |
| 公告 | `<button data-testid="topbar-announcements" aria-label="學員公告">`，點擊呼叫 `uiStore.openDialog('announcements')`；`hasAnyUnread` 為真時渲染 `<span data-testid="announcements-unread">` |
| 使用者 | `authStore.user?.name` 有值時渲染 `<span data-testid="topbar-user">`，內容為 `` `${name.slice(-2)} 您好` `` |
| 登出 | `<button data-testid="topbar-logout" aria-label="登出">`，點擊直接呼叫 `authStore.logoutWithRedirect()`（現行沒有確認對話框，維持不變） |
| 掛載 | `onMounted` 呼叫兩個暫存的 `backgroundInit()` |
| 手機 | ≤ 768px 時隱藏品牌文字與「您好」；科目選單可縮到最小寬度並以省略號截斷長名稱；所有按鈕的點擊區至少 40×40px |

**`SubjectSwitcher.vue`**

| 項目 | 契約 |
|---|---|
| 根元素 | `<div data-testid="subject-switcher">` |
| 內容 | 兩個 PrimeVue `Select`：課程（`data-testid="course-select"`，選項 `courseOptions`，值 `selectedClassId`，變更時呼叫 `selectCourse`）與科目（`data-testid="subject-select"`，選項 `subjectOptions`，值 `selectedSubjectId`，`option-disabled="disabled"`，變更時呼叫 `selectSubject`） |
| 空狀態 | `courseOptions` 為空時不渲染 `Select`，改顯示 `<span data-testid="subject-switcher-empty">尚未選擇課程</span>` |
| placeholder | 課程「選擇課程」、科目「選擇科目」；尚未選課程時科目選單停用 |
| 掛載 | `onMounted` 呼叫 `ensureLoaded()` |
| 邏輯 | 全部來自 `useSubjectSwitcher()`，元件內不直接讀寫 store 或 router |

**`layouts/default.vue`**

| 項目 | 契約 |
|---|---|
| 根元素 | `<div data-testid="app-shell" class="app-shell">`；劇院模式時加上 class `is-theater` |
| 桌面側邊欄 | `<aside v-if="!isTheaterMode" data-testid="shell-rail" class="shell-rail">` 內含 `<AppSidebar variant="rail" />`；≤ 768px 以 CSS `display: none` 隱藏。`position: sticky; top: 0; height: 100vh; z-index: 90` |
| 抽屜 | PrimeVue `<Drawer v-model:visible="uiStore.isMobileNavOpen" header="功能選單" position="left">` 內含 `<AppSidebar variant="drawer" @navigate="uiStore.isMobileNavOpen = false" />` |
| 頂部列 | `<AppTopbar :menu-always-visible="isTheaterMode" />` |
| 主要內容 | `<main class="layout-main" :class="{ 'fluid-width': isTheaterMode }"><slot /></main>`；沿用現行的最大寬度 1400px 與各斷點的 padding；`fluid-width` 時 `max-width: 100%; padding: 0` |
| 頁尾 | `<footer v-if="!isTheaterMode" data-testid="shell-footer">`，內容同現行（版權、`ver. {{ config.version }}`） |
| 路由變更 | `watch(() => route.fullPath, …)` 把 `uiStore.isMobileNavOpen` 設為 `false` |
| 劇院模式切換 | `watch(isTheaterMode, …)` 把 `uiStore.isMobileNavOpen` 設為 `false`；不得寫入 `uiStore.isSidebarCollapsed`（離開劇院模式後收合狀態自然恢復） |
| 視窗變寬 | 視窗寬度從 ≤ 768px 變為 > 768px 且非劇院模式時，把 `uiStore.isMobileNavOpen` 設為 `false`（用 `window.matchMedia('(max-width: 768px)')` 的 `change` 事件，`onBeforeUnmount` 時移除監聽） |
| 波 2 的暫時轉接 | `watch(() => uiStore.activeDialog, (name) => { if (name) { uiStore.closeDialog(); router.push(`/${name}`) } })`，並加上註解「波 3 以彈窗取代」 |
| hydration | 收合狀態存在 localStorage，伺服器端讀不到。`is-collapsed` 的掛載判斷由 `AppSidebar` 自己負責（元件內以 `onMounted` 設定旗標），版面不需傳入任何屬性 |
| 堆疊層限制 | `app-shell`、包住頂部列與主要內容的欄、`layout-main` 都不得有 `transform`、`filter`、`backdrop-filter`、`perspective`、`contain`、`will-change`，也不得同時設定定位與 `z-index`。版面用 flex 或 grid 排列，不用定位位移 |

- [ ] **Step 1：** 以瀏覽器開啟原型 `https://www01.public.com.tw/AIPilot/Web8/index.html`，截取側邊欄（展開與收合）與頂部列的畫面作為外觀參考。原型只有桌面版；手機版依本任務的契約自行設計。
- [ ] **Step 2：** 建立三個 `shell` 元件，符合上方契約表的每一列。
- [ ] **Step 3：** 改寫 `layouts/default.vue`，符合契約表的每一列。樣式內的色碼全部使用 token（現行的 `#f8f9fa`、`#6b7280`、`#9ca3af` 改為 `--c-bg`、`--c-text-2`、`--c-text-muted`）。
- [ ] **Step 4：** 調整 `SpeedTest.vue` 外觀以放進 48px 高的頂部列。`speedTagColor` 的三個門檻色改為回傳 `'var(--c-success-mid)'`、`'var(--c-warning)'`、`'var(--c-danger)'`，無資料時回傳 `'var(--c-text-muted)'`。`useSpeedTest` 的呼叫、`initAutoTest`、錯誤 toast 的邏輯不得更動。本單元不執行 `vitest`，整合後的測試由主代理在任務 2.4 統一執行。
- [ ] **Step 5：** 把 `app/app.vue` 的 `<style>` 內唯一一處寫死的色碼改為對應的 token。`<template>` 與 `<script>` 不得更動。
- [ ] **Step 6：** 刪除 `app/components/shared/Navbar.vue`。執行 `grep -rn "Navbar" app --include=*.vue --include=*.ts`，預期只剩 `LoginNavbar` 相關的結果。
- [ ] **Step 7：** 執行 `node_modules/.bin/eslint app/components/shell app/layouts app/components/shared app/app.vue`，預期 0 個錯誤。
- [ ] **Step 8：** 依標準格式回報。lint 通過不代表 `useSubjectSwitcher` 的匯入能解析（該檔由單元 2B 同時撰寫），整合結果由主代理在任務 2.4 驗證。Verified 必須包含步驟 6、7 的指令與結果，以及堆疊層限制的自我檢查（列出 `app-shell` 到 `<slot />` 之間每一層元素的 `position`、`z-index`、`overflow`）。

**Out of scope：** 彈窗元件、`app/pages/**`、任何測試檔、播放器相關檔案、`useSubjectSwitcher.ts` 的內容。不新增相依套件（不使用 `@vueuse`）。

### Task 2.2：科目選單邏輯與當前科目同步（單元 2B，implementer / sonnet）

**Files:**
- Create: `app/composables/useSubjectSwitcher.ts`、`app/utils/currentSubjectRoute.ts`、`app/plugins/current-subject.client.ts`

**May read（不得修改）:** `app/stores/currentSubject.ts`、`app/stores/course.ts`、`app/types/auth.ts`、`app/plugins/auth-heartbeat.client.ts`（參考 plugin 寫法）。

**Interfaces:**
- Consumes: `useCurrentSubjectStore()`（`classId`、`subjectId`、`setCurrent`）、`playerPathOf(classId, subjectId)`、`useCourseStore()`（`courses: ApiCourse[]`、`hasFetched`、`fetchCourses()`）；`ApiCourse { CourseSeq, CourseName, Subject: ApiSubject[] }`、`ApiSubject { SubjectSName, SubjectString, is_expire }`
- Produces:

```ts
// app/utils/currentSubjectRoute.ts
/**
 * 從路由取出看課頁的班級與科目
 * 只認 /courses/:classId/:id；任一參數不是非空字串時回傳 null。
 */
export function subjectFromRoute(route: {
  path: string
  params: Record<string, string | string[] | undefined>
}): { classId: string; subjectId: string } | null

// app/composables/useSubjectSwitcher.ts
export interface SwitcherOption {
  label: string
  value: string
  disabled?: boolean
}

export function useSubjectSwitcher(): {
  /** 班級選項：label 為 CourseName，value 為 String(CourseSeq) */
  courseOptions: ComputedRef<SwitcherOption[]>
  /** 選單目前選中的班級；與 store 的 classId 同步，但使用者可先選班級再選科目 */
  selectedClassId: Ref<string>
  /** 選中班級底下的科目：label 為 SubjectSName，value 為 SubjectString，is_expire === 1 時 disabled */
  subjectOptions: ComputedRef<SwitcherOption[]>
  /** selectedClassId 等於 store 的 classId 時為 store 的 subjectId，否則為空字串 */
  selectedSubjectId: ComputedRef<string>
  /** 只更新 selectedClassId，不導頁 */
  selectCourse: (classId: string) => void
  /** 導向該科目的看課頁；科目不存在或已過期時不動作 */
  selectSubject: (subjectId: string) => void
  /** 課程清單尚未載入時呼叫 courseStore.fetchCourses()；失敗時不拋錯 */
  ensureLoaded: () => Promise<void>
}
```

行為細節：

- `subjectFromRoute`：`path` 必須以 `/courses/` 開頭，且 `params.classId`、`params.id` 都是非空字串（陣列視為無效），才回傳 `{ classId, subjectId: params.id }`。
- `selectedClassId` 的初始值為 store 的 `classId`；`watch` store 的 `classId`，變更時同步。若 `selectedClassId` 不在 `courseOptions` 中（失效的班級），`subjectOptions` 為空陣列、`selectedSubjectId` 為空字串。
- `selectSubject(subjectId)`：在 `subjectOptions` 找不到該值、或該選項 `disabled` 時直接返回；否則 `router.push(playerPathOf(selectedClassId.value, subjectId))`。不得直接呼叫 `setCurrent`。
- `ensureLoaded`：`courseStore.hasFetched` 為真時直接返回；否則 `await courseStore.fetchCourses()`，以 `try/catch` 吞掉例外。
- `current-subject.client.ts`：

```ts
import { useCurrentSubjectStore } from '~/stores/currentSubject'
import { subjectFromRoute } from '~/utils/currentSubjectRoute'

/**
 * 進入看課頁時記錄當前班級與科目
 * 看課頁本身不寫入 store，由這裡統一處理，讓網址維持唯一事實來源。
 */
export default defineNuxtPlugin(() => {
  const router = useRouter()
  const sync = (route: Parameters<typeof subjectFromRoute>[0]) => {
    const current = subjectFromRoute(route)
    if (current) useCurrentSubjectStore().setCurrent(current.classId, current.subjectId)
  }
  // 先以目前的路由同步一次，再監聽之後的路由切換
  sync(router.currentRoute.value)
  router.afterEach((to) => sync(to))
})
```

- [ ] **Step 1：** 建立 `app/utils/currentSubjectRoute.ts`，符合上方簽章與行為。
- [ ] **Step 2：** 建立 `app/composables/useSubjectSwitcher.ts`，符合上方簽章與行為。
- [ ] **Step 3：** 建立 `app/plugins/current-subject.client.ts`，內容如上。
- [ ] **Step 4：** 執行 `node_modules/.bin/eslint app/composables/useSubjectSwitcher.ts app/utils/currentSubjectRoute.ts app/plugins/current-subject.client.ts`，預期 0 個錯誤、0 個警告。
- [ ] **Step 5：** 依標準格式回報。

**Out of scope：** 任何 `.vue` 檔、store、測試檔。

### Task 2.3：波 2 測試（單元 2C，test-writer / sonnet）

**Files:**
- Create: `tests/unit/utils/legacyRoutes.test.ts`、`tests/unit/utils/currentSubjectRoute.test.ts`、`tests/unit/constants/navigation.test.ts`、`tests/unit/stores/ui.test.ts`、`tests/unit/stores/currentSubject.test.ts`、`tests/unit/composables/useSubjectSwitcher.test.ts`、`tests/unit/components/AppSidebar.test.ts`、`tests/unit/components/AppTopbar.test.ts`、`tests/unit/layouts/defaultLayout.test.ts`、`tests/unit/styles/tokens.test.ts`
- Modify: `tests/unit/stores/auth.test.ts`（只新增一個測試）

**May read（不得修改）:** 本計畫的任務 0.2–0.4、2.1、2.2（契約）、波 0 已提交的原始碼、`tests/unit/components/WatchHistoryTab.test.ts` 與 `tests/unit/stores/auth.test.ts`（測試寫法範例）。實作檔由其他單元同時撰寫，可能尚未存在；測試只依契約撰寫，不得為了讓測試通過而調整契約。

寫法慣例：`vi.mock('~/composables/useBackendApi', …)` 模擬後端；每個測試前 `setActivePinia(createPinia())`；元件用 `shallowMount` 或 `mountSuspended`（`@nuxt/test-utils/runtime`），PrimeVue 元件以 stub 取代；測試描述使用繁體中文。

必須涵蓋的案例：

| 檔案 | 案例 → 預期 |
|---|---|
| `legacyRoutes.test.ts` | `studentAreaRedirect`：六個已知 tab 各回傳對應路徑（`diagnosis`→`/learning-report`、`watch-history`→`/watch-history`、`saved-courses`→`/favorites`、`ai-history`→`/ai-history`、`quiz-history`→`/quiz-history`、`my-notes`→`/my-notes`）；`undefined`、`''`、`'unknown'`、`['watch-history','my-notes']`、`'constructor'`、`'__proto__'`、`'toString'`、`123` 都回傳 `/learning-report`。`dialogRedirect('announcements')` → `{ path: '/myCourses', query: { dialog: 'announcements' } }`；`dialogRedirect('notifications', '42')` → query 另有 `dialogId: '42'`；`targetId` 為 `'abc'`、`'4 2'`、`'-1'`、`''`、`['1']`、`undefined` 時 query 沒有 `dialogId` |
| `currentSubjectRoute.test.ts` | `{ path: '/courses/1001/SUB-A', params: { classId: '1001', id: 'SUB-A' } }` → `{ classId: '1001', subjectId: 'SUB-A' }`；`path` 為 `/myCourses` → `null`；`params.id` 為 `undefined`、`''`、`['a','b']` → `null`；`params.classId` 為 `''` → `null` |
| `navigation.test.ts` | `NAV_ITEMS` 的 `key` 依序為 `my-courses`、`player`、`watch-history`、`favorites`、`ai-history`、`quiz-history`、`my-notes`、`learning-report`；`key` 不重複；除了 `player` 之外每一項的 `to` 以 `/` 開頭且等於 `activePrefix`；`STUDENT_AREA_TAB_ROUTES` 的每個值都是某個 `NAV_ITEMS` 的 `to`；`STUDENT_AREA_DEFAULT_ROUTE` 是其中之一；`navLabel('my-notes')` 為「我的筆記」、`navLabel('nope')` 為空字串 |
| `ui.test.ts` | 初始：`activeDialog` 與 `dialogTargetId` 為 `null`、`isSidebarCollapsed` 與 `isMobileNavOpen` 為 `false`；`openDialog('notifications', '7')` 後兩個欄位正確；`openDialog('announcements')` 後 `dialogTargetId` 為 `null`（前一次的編號被清掉）；`closeDialog()` 後兩者為 `null`；`isAppDialog` 對 `'announcements'`、`'notifications'` 為真，對 `'x'`、`''`、`null`、`undefined`、`1`、`['announcements']` 為假 |
| `currentSubject.test.ts` | 初始 `hasCurrent` 為假、`playerPath` 為 `/myCourses`；`setCurrent(1001, 'SUB-A')` 後 `classId` 為字串 `'1001'`、`playerPath` 為 `/courses/1001/SUB-A`（此時課程尚未載入，`hasFetched` 為假）；課程已載入且含該科目時 `currentCourse`、`currentSubject` 正確；課程已載入（`hasFetched` 為真）但不含該班級，或含班級不含該科目 → `currentSubject` 為 `null` 且 `playerPath` 為 `/myCourses`；課程已載入且科目的 `is_expire` 為 1 → `playerPath` 為 `/myCourses`；課程載入失敗（`hasFetched` 為真且 `courseStore.error` 有值）→ `playerPath` 維持 `/courses/1001/SUB-A`；`clear()` 後回到初始；`playerPathOf(5, 'X')` 為 `/courses/5/X` |
| `useSubjectSwitcher.test.ts` | 課程為空 → `courseOptions`、`subjectOptions` 都是空陣列，`selectedSubjectId` 為空字串；兩個班級時 `courseOptions` 的 `label`、`value` 正確且 `value` 為字串；store 已選定時 `selectedClassId`、`selectedSubjectId` 與 store 一致；`selectCourse` 換到另一個班級後 `subjectOptions` 換成該班級的科目、`selectedSubjectId` 變空字串、router 沒有被呼叫；`is_expire === 1` 的科目 `disabled` 為真；`selectSubject` 對有效科目呼叫 `router.push('/courses/<classId>/<subjectId>')` 一次且沒有直接改 store；對過期科目、不存在的科目不呼叫 router；store 的 `classId` 不在課程清單中 → `subjectOptions` 為空、不拋錯；`ensureLoaded` 在 `hasFetched` 為假時呼叫 `fetchCourses` 一次，為真時不呼叫，`fetchCourses` 拒絕時不拋錯；課程清單在掛載後才載入 → `courseOptions` 會跟著更新 |
| `AppSidebar.test.ts` | 渲染 8 個 `[data-testid^="nav-"]`，順序同 `NAV_ITEMS`；路由為 `/my-notes` 時只有 `nav-my-notes` 有 `is-active` 與 `aria-current="page"`；路由為 `/courses/1001/SUB-A` 時 `nav-player` 為選中；`nav-player` 的目的地在未選定科目時為 `/myCourses`，選定後（元件掛載並等待下一次更新後）為 `/courses/1001/SUB-A`；`variant="rail"` 有 `sidebar-toggle`，點擊後 `uiStore.isSidebarCollapsed` 變為真且根元素有 `is-collapsed`；`variant="drawer"` 沒有 `sidebar-toggle`，即使 store 為收合也沒有 `is-collapsed`；點擊任一導覽項目會 emit `navigate` |
| `AppTopbar.test.ts` | `topbar-menu` 預設有 class `is-mobile-only`，`menuAlwaysVisible` 為真時沒有；點擊後 `uiStore.isMobileNavOpen` 為真；點擊 `topbar-notifications` 後 `uiStore.activeDialog` 為 `'notifications'`，`topbar-announcements` 則為 `'announcements'`；`hasUnread` 為真時有 `notifications-unread`，為假時沒有；公告同理；`user.name` 為「王小明」時 `topbar-user` 文字為「小明 您好」，`user` 為 `null` 時不渲染；點擊 `topbar-logout` 呼叫 `logoutWithRedirect` 一次；掛載時兩個 `backgroundInit` 各被呼叫一次 |
| `defaultLayout.test.ts` | 一般狀態：有 `shell-rail`、有 `shell-footer`、根元素沒有 `is-theater`；`useState('theater-mode')` 設為真：沒有 `shell-rail`、沒有 `shell-footer`、根元素有 `is-theater`、`AppTopbar` 收到 `menuAlwaysVisible` 為真、`layout-main` 有 `fluid-width`；抽屜開啟時路由變更 → `isMobileNavOpen` 變為假；抽屜開啟時進入劇院模式 → `isMobileNavOpen` 變為假；`isSidebarCollapsed` 為真時進入再離開劇院模式 → 仍為真；`uiStore.openDialog('notifications')` → router 被導向 `/notifications` 且 `activeDialog` 回到 `null`（測試名稱註明「波 2 暫時行為，波 3 移除」） |
| `tokens.test.ts` | 以 `node:fs` 讀取 `app/assets/styles/tokens.scss` 的原始碼：每個 `--c-<名稱>-rgb` 變數都有同名的 `--c-<名稱>` 六位色碼，且三個分量等於該色碼換算成十進位的值；共有 8 個 `-rgb` 變數（primary、accent、highlight、success、warning、danger、info、ai）；`--c-text-inverse` 存在且為 `#ffffff` |
| `auth.test.ts`（新增一個） | 先 `useCurrentSubjectStore().setCurrent(1001, 'SUB-A')`，再 `store.logout()` → `classId` 與 `subjectId` 都是空字串 |

- [ ] **Step 1：** 依上表撰寫十個新測試檔與 `auth.test.ts` 的新增測試。
- [ ] **Step 2：** 執行 `node_modules/.bin/vitest run tests/unit/utils/legacyRoutes.test.ts tests/unit/constants/navigation.test.ts tests/unit/stores/ui.test.ts tests/unit/stores/currentSubject.test.ts tests/unit/stores/auth.test.ts tests/unit/styles/tokens.test.ts`。這些只依賴波 0 已提交的程式碼，預期全部通過。
- [ ] **Step 3：** 其餘測試依賴同一波的實作，可能尚未存在。能跑就跑並回報結果；因實作檔不存在而失敗的，在 Open items 列出檔名。不得為了通過而放寬斷言。
- [ ] **Step 4：** 依標準格式回報。若契約有無法測試或互相矛盾之處，在 Contract issues 回報。

**Out of scope：** `app/` 下的任何檔案、既有測試的既有案例。

### Task 2.4：波 2 合併驗證與提交（主代理）

- [ ] **Step 1：** `git status --short`。確認變更恰好是任務 2.1、2.2、2.3 列出的檔案；`Navbar.vue` 已刪除；`app/pages/**`、`app/components/player/**`、波 0 的契約檔沒有變更。
- [ ] **Step 2：** 派 quick-tasks（haiku）依序執行整個專案的 lint 與測試。預期：lint 0 個錯誤；測試全部通過。實作與測試不一致時，由主代理判斷是哪一方偏離契約，把修正派回該單元的擁有者；同一單元連續兩次失敗就縮小範圍或升一級模型。
- [ ] **Step 3：** 確認契約沒有被改名或變更簽章：逐列比對任務 2.1 的 `data-testid` 與任務 2.2 的匯出名稱。
- [ ] **Step 4：** 並行派發 code-reviewer（sonnet）與 deep-reviewer（opus）審查合併後的 diff。deep-reviewer 的重點：
  - `app-shell` 到 `<slot />` 之間是否有任何元素違反堆疊層限制（對照 `app/pages/courses/[classId]/[id].vue` 第 1229–1241 行的 `position: fixed; z-index: 9999`）。
  - 伺服器端渲染與用戶端的輸出是否一致（收合狀態、科目選單）。
  - 現行 Navbar 的行為是否有遺漏（未讀紅點、手機抽屜、登出、背景初始化）。
- [ ] **Step 5：** 分類審查意見：明顯誤判的排除，確定要修的派回對應的單元，其餘回報給使用者。
- [ ] **Step 6：** 檢查無金鑰後提交

```bash
git add app/components/shell app/components/shared app/layouts/default.vue app/app.vue \
  app/composables/useSubjectSwitcher.ts app/utils/currentSubjectRoute.ts \
  app/plugins/current-subject.client.ts tests/unit
git commit -m "feat: sidebar shell with topbar, subject switcher and mobile drawer"
```

- [ ] **Step 7：** 請使用者在自己的瀏覽器執行手動檢查 H1–H5、H9、H10（見文末「手動檢查」），等結果回來再開始波 3；失敗的項目以後續提交修正。波 3 會改寫同一份工作目錄，所以不在使用者檢查期間動工。

---

## 波 3：學員專區拆頁與彈窗（三個單元並行）

### Task 3.1：拆頁（單元 3A，implementer / sonnet）

**Files:**
- Create: `app/composables/useStudentAreaSync.ts`、`app/composables/useDialogQuery.ts`、`app/components/ui/StudentAreaPage.vue`、`app/pages/watch-history.vue`、`app/pages/favorites.vue`、`app/pages/ai-history.vue`、`app/pages/quiz-history.vue`、`app/pages/my-notes.vue`、`app/pages/learning-report.vue`
- Modify: `app/pages/student-area.vue`（整檔改寫為轉址）

**May read（不得修改）:** 波 0 契約檔、`app/components/ui/PageHero.vue`、`app/components/student-area/*.vue`、`app/composables/useCourseCache.ts`、`useFavoriteCache.ts`、`useProgressCache.ts`；改寫前的 `app/pages/student-area.vue`（同步邏輯的出處）。

**Interfaces:**
- Consumes: `studentAreaRedirect(tab: unknown): string`、`navLabel(key: string): string`、`DIALOG_QUERY_KEY`、`DIALOG_TARGET_QUERY_KEY`、`isAppDialog(value)`、`useUiStore().openDialog(name, targetId?)`；`PageHero` 的 props `title`、`chip?`、`subtitle?` 與 `actions` slot
- Produces:

```ts
// app/composables/useStudentAreaSync.ts
/**
 * 學員專區各頁共用的暫存同步
 * 掛載時並行呼叫課程、收藏、進度三個暫存的 checkAndRefreshCache，
 * 任一失敗都不阻擋頁面顯示。
 */
export function useStudentAreaSync(): {
  /** 首次同步結束（不論成功或失敗）後為 true */
  isReady: Ref<boolean>
  /** 任一暫存正在同步時為 true */
  isSyncing: ComputedRef<boolean>
}

// app/composables/useDialogQuery.ts
/**
 * 依網址參數開啟彈窗（供版面呼叫一次）
 * 讀到合法的 dialog 參數時呼叫 uiStore.openDialog，
 * 接著以 router.replace 移除 dialog 與 dialogId，避免重新整理後再次開啟。
 * 其他網址參數原樣保留。
 */
export function useDialogQuery(): void
```

行為細節：

- `useStudentAreaSync`：`onMounted` 內 `await Promise.allSettled([...三個 checkAndRefreshCache()])`，結束後 `isReady.value = true`。`isSyncing` 為 `isProgressSyncing || 課程的 isSyncing || 收藏的 isSyncing`（取用方式同改寫前的 `student-area.vue` 第 103–111 行）。
- `useDialogQuery`：`watch(() => route.query, handler, { immediate: true })`。`handler`：取 `route.query[DIALOG_QUERY_KEY]`；不是合法的 `AppDialog`（含陣列）就不開啟彈窗，但仍移除這兩個參數；合法時，`dialogId` 只在是純數字字串（`/^\d+$/`）時傳給 `openDialog`。兩個參數任一存在時才呼叫 `router.replace({ query: 其餘參數 })`，避免無窮迴圈。只在用戶端執行（`import.meta.client`）。
- `StudentAreaPage.vue`：

| 項目 | 契約 |
|---|---|
| props | `title: string`、`subtitle?: string` |
| slots | 預設 slot（分頁元件）；`actions` slot 轉給 `PageHero` 的 `actions` |
| 根元素 | `<div data-testid="student-area-page" class="student-area-page">`，`max-width: 1400px; margin: 0 auto; width: 100%; overflow-x: hidden`（同改寫前的頁面） |
| 內容 | `<PageHero :title :subtitle>`；`!isReady \|\| isSyncing` 時顯示 `<div data-testid="student-area-sync-mask">`（`ProgressSpinner` 與文字「獲取資料中請稍後...」）；預設 slot 只在 `isReady` 為真後渲染 |
| 樣式 | 全部使用 token，不寫死色碼 |

- 六個頁面檔的內容形式相同，以 `watch-history.vue` 為例：

```vue
<template>
  <StudentAreaPage :title="navLabel('watch-history')">
    <WatchHistoryTab />
  </StudentAreaPage>
</template>

<script setup lang="ts">
import { navLabel } from '~/constants/navigation'
import StudentAreaPage from '~/components/ui/StudentAreaPage.vue'
import WatchHistoryTab from '~/components/student-area/WatchHistoryTab.vue'

definePageMeta({
  middleware: 'auth',
})
</script>
```

| 頁面檔 | `navLabel` 的 key | 元件 |
|---|---|---|
| `watch-history.vue` | `watch-history` | `WatchHistoryTab` |
| `favorites.vue` | `favorites` | `SavedCoursesTab` |
| `ai-history.vue` | `ai-history` | `AiHistoryTab` |
| `quiz-history.vue` | `quiz-history` | `QuizHistoryTab` |
| `my-notes.vue` | `my-notes` | `MyNotesTab` |
| `learning-report.vue` | `learning-report` | `DiagnosisTab` |

- `student-area.vue` 改寫為：

```vue
<template>
  <div />
</template>

<script setup lang="ts">
import { studentAreaRedirect } from '~/utils/legacyRoutes'

/**
 * 舊版學員專區網址：依 tab 轉到拆分後的獨立頁
 * 保留 auth middleware，未登入時先走既有的登入流程。
 */
definePageMeta({
  middleware: [
    'auth',
    (to) => navigateTo(studentAreaRedirect(to.query.tab), { replace: true }),
  ],
})
</script>
```

- [ ] **Step 1：** 建立 `useStudentAreaSync.ts`、`useDialogQuery.ts`，符合上方簽章與行為。
- [ ] **Step 2：** 建立 `StudentAreaPage.vue`，符合契約表。
- [ ] **Step 3：** 建立六個頁面檔，內容依上表。
- [ ] **Step 4：** 把 `student-area.vue` 整檔改寫為上方內容。
  `definePageMeta` 的內容會在編譯時被抽出；Nuxt 支援在其中使用匯入的函式。若 lint 或型別檢查拒絕這種寫法，不要自行改用其他做法或新增 middleware 檔案，在 Contract issues 回報後停止這一步，由主代理決定。
- [ ] **Step 5：** 執行 `grep -rn "student-area?tab\|'/student-area'" app --include=*.vue --include=*.ts`，預期只剩 `app/app.vue` 的 `path.startsWith('/student-area')` 一行（保留）。
- [ ] **Step 6：** 執行 `node_modules/.bin/eslint app/composables/useStudentAreaSync.ts app/composables/useDialogQuery.ts app/components/ui/StudentAreaPage.vue app/pages`，預期 0 個錯誤。
- [ ] **Step 7：** 本單元不執行 `vitest`，整合後的測試由主代理在任務 3.4 統一執行。
- [ ] **Step 8：** 依標準格式回報。

**Out of scope：** `app/components/student-area/**`、`app/layouts/**`、彈窗、通知與公告頁、任何測試檔。

### Task 3.2：彈窗（單元 3B，ui-designer / opus）

**Files:**
- Create: `app/components/shell/AnnouncementsDialog.vue`、`app/components/shell/NotificationsDialog.vue`
- Modify: `app/layouts/default.vue`（掛載彈窗、呼叫 `useDialogQuery`、移除波 2 的暫時轉接）、`app/pages/announcements/index.vue`、`app/pages/notifications/index.vue`、`app/pages/notifications/[id].vue`（三者整檔改寫為轉址）

**May read（不得修改）:** 波 0 契約檔、`app/composables/useDialogQuery.ts`（由單元 3A 同時撰寫，只依簽章 `useDialogQuery(): void` 使用）、`app/composables/useAnnouncementCache.ts`、`useNotificationCache.ts`、`app/components/ui/EmptyState.vue`、`app/types/**`；改寫前的三個頁面檔（內容與邏輯的出處）。

**Interfaces:**
- Consumes: `useUiStore()`（`activeDialog`、`dialogTargetId`、`closeDialog()`）、`dialogRedirect(name, targetId?)`、`useDialogQuery()`；`useNotificationCache()`（`notifications`、`isSyncing`、`totalRecords`、`isRead(id)`、`markAsRead(id)`、`fetchNotifications(page, rows)`、`loadReadStatus()`）；`useAnnouncementCache()`（`isRead`、`markAsRead`、`loadReadStatus`）；`useBackendApi()` 的 `GET /announcements/categories` 與 `POST /announcements/list`
- Produces:

**`AnnouncementsDialog.vue`**

| 項目 | 契約 |
|---|---|
| 顯示 | PrimeVue `<Dialog modal header="學員公告">`，`visible` 為 `uiStore.activeDialog === 'announcements'`；關閉時呼叫 `uiStore.closeDialog()` |
| 內容根元素 | `<div data-testid="announcements-dialog">` |
| 分類 | 每個分類一個 `<button data-testid="ann-category">`，第一個是「全部公告」；選中的加上 class `active` |
| 置頂區 | 有置頂公告時渲染 `<section data-testid="ann-pinned">` |
| 一般公告 | `<section data-testid="ann-general">`，含 `Paginator`（每頁 10、20、50，預設 20） |
| 空狀態 | 沒有任何公告時用 `EmptyState`，`title` 為「暫無資料」 |
| 已讀 | 展開 Accordion 面板即呼叫 `markAsRead(id)`；每筆顯示「未讀」或「已讀」標記 |
| 載入時機 | 彈窗每次由關閉變為開啟時載入分類、置頂、第一頁一般公告，並把分類重設為「全部公告」、頁碼重設為 1；彈窗未開啟時不發出任何請求 |
| 邏輯來源 | 資料取得、分類切換、分頁、已讀的邏輯自改寫前的 `app/pages/announcements/index.vue` 原樣搬入，API 路徑與參數不得更動 |
| 版面 | 桌面寬度 `min(960px, 92vw)`、內容區最大高度 `80vh` 並可捲動；≤ 768px 時滿版（`Dialog` 的 `breakpoints` 或 `maximizable` 皆可，以實際效果為準） |
| 公告內文 | 維持 `v-html="ann.content"`（現行行為；內容來自後端管理介面） |
| 樣式 | 全部使用 token |

**`NotificationsDialog.vue`**

| 項目 | 契約 |
|---|---|
| 顯示 | PrimeVue `<Dialog modal header="推播通知">`，`visible` 為 `uiStore.activeDialog === 'notifications'`；關閉時呼叫 `uiStore.closeDialog()` |
| 內容根元素 | `<div data-testid="notifications-dialog">` |
| 列表 | Accordion，每筆一個面板，`value` 為 `String(notification.id)`；標題列顯示「未讀」或「已讀」的 `Tag` 與標題；內容顯示 `created_at` 與 `body`（`white-space: pre-wrap`，以文字插值顯示，不用 `v-html`） |
| 全部已讀 | `<button data-testid="notif-mark-all">全部標為已讀</button>`，點擊對目前已載入的每一筆呼叫 `markAsRead(id)`；沒有未讀時停用 |
| 分頁 | `Paginator`（每頁 10、20、50，預設 20），換頁時收合所有面板 |
| 空狀態 | 用 `EmptyState`，`title` 為「暫無推播通知」 |
| 載入時機 | 彈窗每次由關閉變為開啟時呼叫 `loadReadStatus()` 與 `fetchNotifications(1, rows)` |
| 指定項目 | 載入完成後，若 `uiStore.dialogTargetId` 有值且列表中有 `String(id)` 相同的通知，展開該面板（因而標為已讀）；找不到或不是數字時不展開、不報錯 |
| 版面 | 同公告彈窗 |

**`layouts/default.vue` 的修改**

- 在 `<script setup>` 呼叫 `useDialogQuery()`。
- 在範本末端加入 `<ClientOnly><AnnouncementsDialog /><NotificationsDialog /></ClientOnly>`。
- 刪除波 2 加入的 `watch(() => uiStore.activeDialog, …)` 暫時轉接與其註解。
- 其餘不動。

**三個舊頁面改寫為**

`app/pages/announcements/index.vue`：

```vue
<template>
  <div />
</template>

<script setup lang="ts">
import { dialogRedirect } from '~/utils/legacyRoutes'

/** 舊的公告網址：轉到我的課程並開啟公告彈窗 */
definePageMeta({
  middleware: ['auth', () => navigateTo(dialogRedirect('announcements'), { replace: true })],
})
</script>
```

`app/pages/notifications/index.vue`：同上，註解改為「舊的通知網址：轉到我的課程並開啟通知彈窗」，`dialogRedirect('notifications')`。

`app/pages/notifications/[id].vue`：

```vue
<template>
  <div />
</template>

<script setup lang="ts">
import { dialogRedirect } from '~/utils/legacyRoutes'

/** 舊的單筆通知網址：轉到我的課程並開啟通知彈窗，指定要展開的通知 */
definePageMeta({
  middleware: [
    'auth',
    (to) => navigateTo(dialogRedirect('notifications', to.params.id), { replace: true }),
  ],
})
</script>
```

- [ ] **Step 1：** 以瀏覽器開啟原型，截取通知與公告彈窗的畫面作為外觀參考。
- [ ] **Step 2：** 建立 `AnnouncementsDialog.vue`，符合契約表。
- [ ] **Step 3：** 建立 `NotificationsDialog.vue`，符合契約表。
- [ ] **Step 4：** 依上方說明修改 `layouts/default.vue`。
- [ ] **Step 5：** 把三個舊頁面整檔改寫為上方內容。
  若 lint 或型別檢查拒絕在 `definePageMeta` 內使用匯入的函式，不要自行改用其他做法或新增 middleware 檔案，在 Contract issues 回報後停止這一步，由主代理決定。
- [ ] **Step 6：** 執行 `grep -rn "router.push('/notifications\|router.push('/announcements\|mockNotifications" app`，預期沒有輸出。
- [ ] **Step 7：** 執行 `node_modules/.bin/eslint app/components/shell app/layouts app/pages/announcements app/pages/notifications`，預期 0 個錯誤。
- [ ] **Step 8：** 依標準格式回報。Verified 必須包含步驟 6、7 的結果。

**Out of scope：** `AppTopbar.vue`、`AppSidebar.vue`、`SubjectSwitcher.vue`、兩個暫存 composable、`ClassList.vue` 內的公告呼叫、任何測試檔。

### Task 3.3：波 3 測試（單元 3C，test-writer / sonnet）

**Files:**
- Create: `tests/unit/composables/useStudentAreaSync.test.ts`、`tests/unit/composables/useDialogQuery.test.ts`、`tests/unit/components/StudentAreaPage.test.ts`、`tests/unit/components/AnnouncementsDialog.test.ts`、`tests/unit/components/NotificationsDialog.test.ts`、`tests/unit/pages/legacyRedirectPages.test.ts`
- Modify: `tests/unit/layouts/defaultLayout.test.ts`（把「波 2 暫時行為」那個測試換成下表的新案例）

**May read（不得修改）:** 本計畫的任務 3.1、3.2（契約）、已提交的原始碼與既有測試。

| 檔案 | 案例 → 預期 |
|---|---|
| `useStudentAreaSync.test.ts` | 掛載後三個 `checkAndRefreshCache` 各被呼叫一次；全部完成前 `isReady` 為假，完成後為真；其中一個拒絕時 `isReady` 仍變為真且不拋錯；三個暫存任一的同步旗標為真時 `isSyncing` 為真，全為假時為假 |
| `useDialogQuery.test.ts` | `?dialog=announcements` → `activeDialog` 為 `'announcements'`、`dialogTargetId` 為 `null`，`router.replace` 被呼叫且 query 不含 `dialog`；`?dialog=notifications&dialogId=42` → `dialogTargetId` 為 `'42'`，兩個參數都被移除；`?dialog=notifications&dialogId=abc` → 彈窗開啟、`dialogTargetId` 為 `null`；`?dialog=<script>`、`?dialog=x`、`?dialog=a&dialog=b`（陣列）→ `activeDialog` 維持 `null`，參數被移除；`?dialog=announcements&foo=1` → 移除後 query 為 `{ foo: '1' }`；沒有這兩個參數時 `router.replace` 不被呼叫 |
| `StudentAreaPage.test.ts` | `isReady` 為假時有 `student-area-sync-mask` 且預設 slot 沒有渲染；`isReady` 為真且 `isSyncing` 為假時沒有遮罩、slot 有渲染；`isReady` 為真且 `isSyncing` 為真時遮罩與 slot 並存；`title` 傳給 `PageHero`；`actions` slot 的內容出現在 `PageHero` 內 |
| `AnnouncementsDialog.test.ts` | `activeDialog` 為 `null` 時沒有發出任何 API 請求；設為 `'announcements'` 後呼叫 `/announcements/categories` 與 `/announcements/list`；分類按鈕數量為「分類數 + 1」，第一個文字為「全部公告」且有 `active`；有置頂公告時有 `ann-pinned`，沒有時不渲染；置頂與一般都為空時顯示「暫無資料」；點擊某個分類後以該分類編號重新請求列表；關閉再開啟後分類回到「全部公告」；`Dialog` 的 `update:visible` 為假時 `activeDialog` 變為 `null` |
| `NotificationsDialog.test.ts` | 開啟時呼叫 `loadReadStatus` 與 `fetchNotifications(1, 20)`；列表為空時顯示「暫無推播通知」；三筆通知其中兩筆未讀時，點擊 `notif-mark-all` 對三筆（或兩筆未讀）呼叫 `markAsRead`，且每個未讀編號恰好一次；全部已讀時 `notif-mark-all` 為停用；`dialogTargetId` 為 `'2'` 且列表含編號 2 → 該面板展開且 `markAsRead(2)` 被呼叫；`dialogTargetId` 為 `'999'`（不在列表）→ 沒有面板展開、不拋錯；`dialogTargetId` 為 `null` → 沒有面板展開；通知的 `body` 含 `<b>x</b>` 時以文字顯示，不被當成 HTML |
| `legacyRedirectPages.test.ts` | 讀取四個舊頁面檔的原始碼（`node:fs`），各自斷言：含 `middleware` 且陣列的第一項為 `'auth'`；`student-area.vue` 呼叫 `studentAreaRedirect(to.query.tab)`；`announcements/index.vue` 呼叫 `dialogRedirect('announcements')`；`notifications/index.vue` 呼叫 `dialogRedirect('notifications')`；`notifications/[id].vue` 呼叫 `dialogRedirect('notifications', to.params.id)`；四者都含 `replace: true`；四者都不含 `useBackendApi`。另外斷言六個新頁面檔都含 `middleware: 'auth'` |
| `defaultLayout.test.ts`（修改） | 刪除「波 2 暫時行為」的測試；新增：`uiStore.openDialog('notifications')` 後 router 沒有被導向任何路徑，`activeDialog` 維持 `'notifications'`；版面掛載時 `useDialogQuery` 被呼叫一次 |

- [ ] **Step 1：** 依上表撰寫六個新測試檔並修改 `defaultLayout.test.ts`。
- [ ] **Step 2：** 能跑的測試先跑並回報結果；因實作檔尚未存在而失敗的，在 Open items 列出。不得為了通過而放寬斷言。
- [ ] **Step 3：** 依標準格式回報。

**Out of scope：** `app/` 下的任何檔案；其他既有測試。

### Task 3.4：波 3 合併驗證與提交（主代理）

- [ ] **Step 1：** `git status --short`。確認變更恰好是任務 3.1、3.2、3.3 列出的檔案；`default.vue` 只被單元 3B 修改；`AppTopbar.vue`、`app/components/student-area/**`、`app/components/player/**`、契約檔沒有變更。
- [ ] **Step 2：** 派 quick-tasks（haiku）依序執行整個專案的 lint 與測試。預期：lint 0 個錯誤；測試全部通過。
- [ ] **Step 3：** 測試通過後，派 quick-tasks（haiku）單獨執行 `node_modules/.bin/nuxt build`。預期：建置成功，沒有錯誤。這一步同時驗證四個轉址頁在 `definePageMeta` 內使用匯入函式的寫法能通過正式建置；若建置拒絕，改為由主代理指定單一擁有者新增具名 middleware，再重跑這一波的驗證。
- [ ] **Step 4：** 確認契約沒有被改名或變更簽章。
- [ ] **Step 5：** 並行派發 code-reviewer（sonnet）與 deep-reviewer（opus）審查合併後的 diff。deep-reviewer 的重點：
  - 四個轉址頁在未登入時是否仍先走 `auth` middleware；轉址是否可能形成迴圈（`/myCourses?dialog=…` 被 `useDialogQuery` 移除參數後不得再觸發轉址）。
  - `brand.global.ts` 在分站上處理 `?token=&user=` 時，與 `useDialogQuery` 的 `router.replace` 是否互相干擾。
  - 彈窗未開啟時是否完全不發請求；公告內文的 `v-html` 是否維持與現行相同的來源。
  - `app.vue` 的 `needsCacheRefresh` 是否涵蓋六個新路徑。
- [ ] **Step 6：** 分類審查意見並處理，其餘回報給使用者。
- [ ] **Step 7：** （手動檢查由使用者在提交後執行，見 Step 10。）
- [ ] **Step 8：** 派 docs-writer（haiku）更新 `CLAUDE.md`（只擁有這一個檔案）：「Pages」一節改為新的頁面清單（六個獨立頁、`/student-area` 與通知、公告舊網址改為轉址、通知與公告為彈窗）；補上外殼的說明（`app/components/shell/`、`app/constants/navigation.ts` 是導覽的唯一來源、`useUiStore` 的彈窗狀態、`current-subject.client.ts`）；「State persistence」一節補上 `currentSubject` store 與登出時清除。不得更動與本次變更無關的段落，不加署名。主代理審閱 diff 後才納入提交。
- [ ] **Step 9：** 檢查無金鑰後提交

```bash
git add CLAUDE.md app/composables/useStudentAreaSync.ts app/composables/useDialogQuery.ts \
  app/components/ui/StudentAreaPage.vue app/components/shell app/layouts/default.vue \
  app/pages tests/unit
git commit -m "feat: split student area into pages and move notices into dialogs"
```

- [ ] **Step 10：** 向使用者回報：完成的項目、仍未處理的審查意見、規格 2 的前提是否已滿足，並請使用者執行手動檢查 H1–H11；失敗的項目以後續提交修正。

---

## 手動檢查

手動檢查由使用者在自己的瀏覽器執行；每一波提交後由主代理告知該檢查哪幾項。開發伺服器以 `node_modules/.bin/nuxt dev` 啟動，不可與 vitest 或 `nuxt build` 同時執行。

| # | 項目 | 寬度 | 波 |
|---|---|---|---|
| H1 | 側邊欄 8 個項目都能前往正確頁面，選中樣式正確；收合狀態重新整理後保留 | 1440 | 2、3 |
| H2 | 手機抽屜可開關，點選項目後自動關閉；抽屜開著時把視窗拉寬到 1440，抽屜關閉 | 390 | 2、3 |
| H3 | 頂部列切換科目後進入該科目的看課頁，側邊欄「觀看課程」指向同一科目；過期科目不可選 | 1440 | 2、3 |
| H4 | 劇院模式：影片滿版，側邊欄與頁尾隱藏，頂部列的選單按鈕可開啟抽屜導覽；離開後側邊欄恢復原本的收合狀態 | 1440 | 2、3 |
| H5 | 模擬全螢幕（以 iOS 使用者代理檢查）：播放器蓋滿整個視窗，頂部列、側邊欄、抽屜都被蓋住 | 390、1024 | 2、3 |
| H6 | 六個舊的 `/student-area?tab=` 網址與不帶 tab 的 `/student-area` 都轉到正確的新頁面，瀏覽器上一頁不會回到舊網址 | 1440 | 3 |
| H7 | `/announcements`、`/notifications`、`/notifications/<id>` 轉址後彈窗自動開啟；關閉後重新整理不會再開 | 1440、390 | 3 |
| H8 | 公告彈窗的分類、置頂、分頁可用；通知彈窗「全部標為已讀」後頂部列的未讀紅點消失 | 1440、390 | 3 |
| H9 | 登出後重新登入，頂部列不殘留上一位使用者的科目 | 1440 | 2、3 |
| H10 | 入口站 `superbox.localhost:3000/login` 不顯示外殼，登入流程正常 | 1440 | 2、3 |
| H11 | 直接以網址進入 `/my-notes`：外殼正常顯示，科目選單在課程載入後出現內容，主控台沒有 hydration 警告 | 1440 | 3 |

## 標準格式

每一份派發都使用 `delegation.md` 的單元規格（Goal、Owns、May read、Frozen contracts、Acceptance、Out of scope、Report format），並明確指定 `model`。每一份回報都必須包含 Changed、Verified、Assumptions、Contract issues、Open items；缺少 Verified 視為未驗證，退回補齊。回報中的變更若含署名，退回移除。
