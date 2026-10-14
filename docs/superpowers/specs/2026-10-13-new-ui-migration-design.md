# 新 UI 遷移設計（規格 1）：設計 token、外殼、學員專區拆頁

日期：2026-10-13
狀態：已實作完成（分支 `feat/new-ui-migration`，2026-10-14；尚未合併）。實作期間的裁定見 `docs/superpowers/decisions/2026-10-13-new-ui-migration-decisions.md`
依據：`docs/看課系統前端_新UI比對與遷移規劃_20261013.docx`（比對基準：前端版本 20261013001）
分支：`feat/new-ui-migration`

## 目標與成功條件

把看課系統前端的外觀與導覽換成「AI學習弱點分析系統」原型的設計（深藍搭配香檳金、左側常駐側邊欄），同時不遺失任何現行功能。本規格涵蓋遷移規劃的階段 1、2、4。

| # | 需求 | 成功條件 |
|---|---|---|
| 1 | 色碼改用設計 token | 範圍內的檔案（見「色碼清除範圍」）不再出現寫死的橘色（`#f97316`、`#ea580c`、`#fb923c`、`#fff7ed`、`#ffedd5`、`rgba(249, 115, 22, …)`、`*-orange-*` class），其餘寫死的 hex 也改為 `tokens.scss` 的變數。 |
| 2 | 側邊欄導覽 | 桌面（> 768px）顯示常駐側邊欄，可收合為 60px；手機（≤ 768px）改為抽屜選單。項目與順序依 `NAV_ITEMS`，目前頁面的項目有選中樣式。 |
| 3 | 頂部列 | 顯示當前課程／科目選單、測速、通知、公告、登出。切換科目時導向該科目的看課頁。 |
| 4 | 學員專區拆頁 | 6 個分頁各有獨立網址；舊網址 `/student-area?tab=xxx` 轉到對應新頁，未帶 tab 或無法辨識時轉到 `/learning-report`。 |
| 5 | 通知與公告改為彈窗 | 頂部列按鈕開啟彈窗；公告彈窗保留分類篩選、置頂區、分頁。舊網址 `/announcements`、`/notifications`、`/notifications/:id` 轉到 `/myCourses` 並自動開啟對應彈窗。 |
| 6 | 不倒退 | 登入分流、心跳、連線逾時對話框、劇院模式、Apple 裝置的模擬全螢幕、續播深連結的行為與遷移前相同。lint 與全部既有測試通過。 |

## 已確認的決定

| 事項 | 決定 |
|---|---|
| 品牌配色 | 超級函授與金榜函授共用深藍金；`tokens.scss` 保留 `[data-brand='easylearn']` 覆寫的擴充點，本規格不實作第二套配色。 |
| 手機版 | 保留。側邊欄在手機收進抽屜，列表維持現行的卡片式版面。 |
| 登入後首頁 | 保留 `/myCourses`。 |
| 導覽項目 | 依 `app/constants/navigation.ts` 的 8 項：我的課程、觀看課程、觀看紀錄、收藏影片、問答紀錄、測驗紀錄、我的筆記、學習報告。 |
| 通知與公告 | 彈窗為主，舊網址轉址，只維護一套介面。 |
| 做法 | 直接在分支上分波替換，不做新舊版面並存的切換開關。 |
| 圖示與彈窗 | 沿用 PrimeIcons、ConfirmDialog、Toast，不引入 lucide 與 SweetAlert2。 |

## 不在範圍內

- **播放頁重排與播放器配色**（遷移規劃階段 3）：另開規格 2。規格 1 完成時，播放頁內部仍是橘色，與外殼配色不一致，這是已知且接受的過渡狀態。
- **頂部列的 AI 助教按鈕與滑出面板**：屬於播放頁重排，留到規格 2。
- **新功能**（階段 5）：選擇題庫、申論題庫、命題熱點、學習報告的 AI 診斷與 PDF、字幕審核狀態、學習指南；以及遷移規劃第六節所列原型中沒有入口的功能。等後端 API 時程確定後另開規格 3。
- 第二套品牌配色、深色模式。
- 分頁元件內部的版面重新設計：本規格只換色與調整外層容器，不改各分頁的資料流程與互動。

## 硬性限制

1. 下列檔案在本規格的任何一波都不得修改：
   - `app/components/player/**`
   - `app/pages/courses/[classId]/[id].vue`
   - `app/middleware/brand.global.ts`
   - `app/plugins/auth-heartbeat.client.ts`
   - `app/stores/auth.ts` 中登入、分流、心跳相關的邏輯（波 0 已加入的登出清除除外）
2. 模擬全螢幕（Apple 裝置）不得被外殼破壞。播放頁是以 `position: fixed; z-index: 9999` 把播放器蓋滿視窗，並不是靠隱藏導覽列（播放頁裡的 `:deep(.layout-header)` 規則位於 scoped 樣式，而導覽列不是播放頁的子元素，所以該規則現在就沒有作用）。因此：
   - 包住 `<slot />` 的任何外層元素都不得使用 `transform`、`filter`、`backdrop-filter`、`perspective`、`contain`、`will-change`，也不得同時設定定位與 `z-index`。前者會讓播放器的 `fixed` 改以該元素為基準，後者會把播放器困在外殼的堆疊層之下。
   - 側邊欄、頂部列、手機抽屜的 `z-index` 一律小於 9999。
3. 版面必須繼續讀取 `useState<boolean>('theater-mode')`。劇院模式開啟時：主要內容滿版、頁尾隱藏；桌面的側邊欄隱藏，改由頂部列的選單按鈕以抽屜開啟（與手機相同的機制）；頂部列維持顯示。
4. `/login` 與 `/` 維持 `layout: false`，不顯示外殼。
5. 所有新頁面都要有 `middleware: 'auth'`。
6. 介面文字與程式註解使用繁體中文；Prettier 規則為無分號、單引號、尾隨逗號、寬度 100。
7. 任何檔案都不得出現署名（作者、產生工具、`Co-Authored-By` 等）。

## 現況清點

範圍：`app/` 下 88 個 `.vue`、`.ts`、`.scss`、`.css` 檔（不含 `tokens.scss` 與 `app/theme/`）。

| 目錄 | 橘色 hex | 其他 hex | 橘色 class |
|---|---|---|---|
| `components/player` | 67 | 234 | 0 |
| `components/student-area` | 46 | 200 | 3 |
| `pages` | 11 | 51 | 0 |
| `components/myCourses` | 1 | 31 | 11 |
| `components/shared` | 2 | 12 | 11 |
| `components/login` | 0 | 11 | 1 |
| 其他（layouts、`app.vue`、`error.vue`） | 0 | 6 | 0 |
| 合計 | 127 | 545 | 26 |

單純搜尋 hex 掃不到的項目：

- 橘色寫成 `rgba(249, 115, 22, …)` 共 6 處：`QuizHistoryTab.vue`（2）、`AiHistoryTab.vue`（2）、`DiagnosisTab.vue`（1）、`pages/student-area.vue`（1）。
- `DiagnosisTab.vue` 第 283–352 行的 Chart.js 資料集，色彩寫在 JS 物件裡。
- `AdCarousel.vue` 第 60–72 行以 `:style` 綁定的 `bgColor`（`#c2410c`、`#9a3412`、`#7c2d12`）。
- `myCourses.vue` 第 13 行的行內 `style="color: #f59e0b"`。
- 16 處 `rounded` 中有 10 處是 PrimeVue Button 的 `rounded` 屬性，不是 Tailwind class，不得更動。

`tailwind.config.ts` 已移除 `primary` 色、`font-display`、`font-jhenghei`，並重新定義圓角與陰影（`shadow-sm`、`shadow-md`、`shadow-lg` 改為較淡的 token 值）；全站字體改為 Noto Sans TC（原本實際上是系統字體）。這兩項會改變包含播放頁在內的所有現有頁面的外觀，屬於預期的變更。受影響的現有用法：`LoginContent.vue` 第 26 行的 `hover:text-primary`（1 處）、真正的 Tailwind `rounded` class（6 處）、`rounded-lg`／`rounded-xl`（3 處）。

## 共用契約（波 0，由主代理撰寫並凍結）

波 0 在 lint 與全部既有測試通過後才提交。提交之後，後續各波的執行者只能讀取這些檔案；認為契約有誤時回報，不自行修改。

### 已存在、原樣提交的契約

| 檔案 | 內容 |
|---|---|
| `app/assets/styles/tokens.scss` | 色彩、圓角、陰影、字體、版面尺寸的 CSS 變數 |
| `app/theme/preset.ts` | PrimeVue 主題，主色為深藍色階 |
| `tailwind.config.ts` | Tailwind 色名（`brand`、`accent`、`hl`、`ai`、`surface`、`line`、`ink`）、圓角、陰影對應到 CSS 變數 |
| `app/constants/navigation.ts` | `NAV_ITEMS`、`STUDENT_AREA_TAB_ROUTES`、`STUDENT_AREA_DEFAULT_ROUTE` |
| `app/stores/currentSubject.ts` | 當前班級與科目、`playerPath`、`playerPathOf`。檔頭註解「唯一的寫入時機：進入看課頁時呼叫 setCurrent」維持不變，實際由波 2 的 `current-subject.client.ts` 代為呼叫 |
| `app/stores/auth.ts`、`app/app.vue`、`app/assets/styles/main.scss`、`nuxt.config.ts` | 接上述契約的既有修改 |

### 波 0 新增：`app/stores/ui.ts`

在現有的 `isLoggingOut` 之外加入外殼狀態：

```ts
/** 由頂部列開啟的全域彈窗 */
export type AppDialog = 'announcements' | 'notifications'

/** 目前開啟的彈窗；null 表示沒有 */
const activeDialog = ref<AppDialog | null>(null)

/** 彈窗開啟後要直接顯示的項目編號（例如舊網址 /notifications/:id） */
const dialogTargetId = ref<string | null>(null)

/** 桌面側邊欄是否收合 */
const isSidebarCollapsed = ref(false)

/** 手機抽屜選單是否開啟 */
const isMobileNavOpen = ref(false)

function openDialog(name: AppDialog, targetId?: string): void
function closeDialog(): void
```

只有 `isSidebarCollapsed` 持久化到 localStorage（`pick: ['isSidebarCollapsed']`）。同檔另匯出 `APP_DIALOGS` 與 `isAppDialog(value)`，用來檢查來自網址的值。

### 波 0 新增：`app/constants/navigation.ts` 的彈窗轉址

```ts
/** 開啟彈窗的網址參數名稱：/myCourses?dialog=announcements */
export const DIALOG_QUERY_KEY = 'dialog'

/** 指定彈窗內項目的網址參數名稱：/myCourses?dialog=notifications&dialogId=123 */
export const DIALOG_TARGET_QUERY_KEY = 'dialogId'

/** 舊的通知、公告網址轉址後的落地頁 */
export const DIALOG_LANDING_ROUTE = '/myCourses'
```

版面讀到 `dialog` 參數時呼叫 `openDialog`，接著以 `router.replace` 移除這兩個參數，避免重新整理後再次開啟。`dialog` 的值不是 `AppDialog` 時忽略；`dialogId` 只接受純數字。

同檔另加入 `navLabel(key)`，供各頁取得標題文字。

### 波 0 新增：`app/utils/legacyRoutes.ts`

舊網址轉址目標的純函式，波 3 的兩個單元共用：

```ts
/** /student-area?tab=xxx 的轉址目標；未知、非字串或原型屬性名稱一律回到預設頁 */
export function studentAreaRedirect(tab: unknown): string

/** 舊的通知、公告網址的轉址目標；targetId 只接受純數字字串 */
export function dialogRedirect(
  name: AppDialog,
  targetId?: unknown,
): { path: string; query: Record<string, string> }
```

### 波 0 修改：`currentSubject.ts` 的 `playerPath`

課程清單成功載入後，若找不到記住的科目（已下架，或同一台電腦換了帳號）或科目已過期，`playerPath` 回傳 `/myCourses`，不導向進不去的看課頁；清單載入失敗時維持原本記住的路徑。

記住的科目在登出時清除。分站每次以 token 登入都會先執行一次登出流程，所以「觀看課程」只在同一次登入期間記得上次的科目；跨登入保留不在本規格範圍。

### 凍結的介面：`useStudentAreaSync`

現行 `student-area.vue` 在掛載時同步課程、收藏、進度三個暫存，再顯示分頁。拆頁後每個新頁面都需要同樣的行為。波 0 不建立這個檔案；下列簽章即為契約，檔案 `app/composables/useStudentAreaSync.ts` 由波 3 的單元 3A 建立，3C 依此簽章撰寫測試。

```ts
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
```

### 波 0 新增：色碼對應規則

寫在 `tokens.scss` 檔頭註解，作為波 1 的判斷依據。

| 原本的用途 | 改用 |
|---|---|
| 主要按鈕、標題、連結、品牌識別的橘色 | `--c-primary`（深藍）；hover 用 `--c-primary-mid` |
| 進行中、未讀、目前選中、目前播放的橘色 | `--c-highlight`；底色用 `--c-highlight-light` |
| 裝飾性強調（徽章、分隔線、標籤底色） | `--c-accent`、`--c-accent-light` |
| 橘色漸層橫幅 | `--c-primary` 到 `--c-primary-mid` 的漸層 |
| 文字灰階 `#0f172a`／`#1e293b`／`#334155` | `--c-text` |
| 文字灰階 `#475569`／`#64748b` | `--c-text-2` |
| 文字灰階 `#94a3b8`／`#cbd5e1`（作為文字時） | `--c-text-muted` |
| 邊框 `#e2e8f0`／`#cbd5e1` | `--c-border`；較淺的用 `--c-border-light` |
| 底色 `#f8fafc`、`#f1f5f9`、`#ffffff`／`#fff` | `--c-bg`、`--c-bg-deep`、`--c-surface` |
| 深色或彩色底上的白字 | `--c-text-inverse` |
| 紅 `#ef4444` 系、綠 `#22c55e`／`#10b981` 系、藍 `#3b82f6` 系 | `--c-danger`、`--c-success`、`--c-info` 及其 `-light` 變體 |
| AI 相關的天藍、靛色 | `--c-ai`、`--c-ai-light` |

規則：

- 樣式區塊用 `var(--c-*)`；範本中的 class 用 `tailwind.config.ts` 定義的色名（例如 `bg-brand`、`text-ink-2`）。
- Chart.js 等寫在 JS 裡的色彩，於元件掛載後以 `getComputedStyle(document.documentElement).getPropertyValue('--c-*')` 讀取，不在 JS 裡留 hex。
- 帶透明度的色彩用 `rgba(var(--c-*-rgb), 透明度)`：`tokens.scss` 為主色、強調色、狀態色與語意色各提供一個 `-rgb` 分量變數。不使用 `color-mix()`，專案目前沒有用到，舊版 Safari（16.2 之前）會直接丟棄該宣告。
- 純黑、純白的透明陰影改用 `--sh-*`；找不到相近的才保留原值。
- 判斷不出用途屬於哪一類時，保留原值並在回報的「Assumptions」列出檔案與行號，由主代理決定。
- 需要的 token 不存在時回報，不自行在 `tokens.scss` 新增。

## 色碼清除範圍（波 1）

四個單元並行，寫入範圍互不重疊。執行者：ui-tweaks（sonnet）。

| 單元 | 擁有的檔案 |
|---|---|
| 1A 登入 | `app/components/login/*`、`app/pages/login.vue`、`app/error.vue` |
| 1B 我的課程 | `app/components/myCourses/*`、`app/pages/myCourses.vue` |
| 1C 學員專區甲 | `QuizHistoryTab.vue`、`DiagnosisTab.vue`、`DateRangeFilter.vue` |
| 1D 學員專區乙 | `AiHistoryTab.vue`、`MyNotesTab.vue`、`SavedCoursesTab.vue`、`WatchHistoryTab.vue` |

波 1 不處理、留給後續各波的檔案：

- `components/shared/Navbar.vue`：波 2 移除。
- `layouts/default.vue`、`components/shared/SpeedTest.vue`、`app.vue`：波 2 改寫時一併換色。
- `pages/announcements/index.vue`、`pages/notifications/*`、`pages/student-area.vue`：波 3 改為轉址，內容搬進彈窗時換色。

驗收：範圍內的檔案搜尋不到「目標與成功條件」第 1 項列出的橘色寫法；下列既有測試全部通過且測試檔未被修改：`ClassList`、`ClassListPinnedCache`、`LoginCarousel`、`LoginFooter`、`ErrorPage`、`MyNotesTab`、`QuizHistoryTab`、`SavedCoursesTab`、`WatchHistoryTab`、`login`。

## 外殼（波 2）

### 版面結構

```
桌面（> 768px）
┌────────┬──────────────────────────────────────┐
│        │ 頂部列（48px，class="layout-header"） │
│ 側邊欄 ├──────────────────────────────────────┤
│ 180px  │                                      │
│ 或 60px│ 主要內容（<slot />）                 │
│        │                                      │
│        │ 頁尾（版權、版本號）                 │
└────────┴──────────────────────────────────────┘

手機（≤ 768px）
┌──────────────────────────────────────┐
│ ☰  頂部列                            │
├──────────────────────────────────────┤
│ 主要內容                             │
│ 頁尾                                 │
└──────────────────────────────────────┘
☰ 開啟由左側滑出的抽屜，內容與側邊欄相同
```

### 元件

| 檔案 | 職責 |
|---|---|
| `app/components/shell/AppSidebar.vue` | 依 `NAV_ITEMS` 顯示導覽。`to === 'player'` 的項目使用 `currentSubjectStore.playerPath`。以 `activePrefix` 判斷選中。收合時只顯示圖示並以 tooltip 顯示文字。接受 `variant: 'rail' \| 'drawer'`，手機抽屜重用同一份項目清單。 |
| `app/components/shell/AppTopbar.vue` | 左側：手機的選單按鈕、品牌名稱、當前課程／科目選單。右側：測速、通知（未讀以紅點表示，不顯示數量）、公告、使用者名稱、登出。 |
| `app/components/shell/SubjectSwitcher.vue` | 當前課程／科目選單的介面。沒有課程時顯示「尚未選擇課程」。 |
| `app/composables/useSubjectSwitcher.ts` | 選單的選項與導頁邏輯。資料來自 `courseStore.courses`；選擇科目後 `router.push(playerPathOf(classId, subjectId))`，不直接寫入 store；已過期的科目不可選。 |
| `app/utils/currentSubjectRoute.ts` | 從路由取出班級與科目的純函式，供下方的 plugin 使用。 |
| `app/layouts/default.vue` | 組合上述元件；手機與劇院模式用 PrimeVue `Drawer` 包住 `AppSidebar`；路由變更時關閉抽屜；遵守硬性限制第 2、3 項。 |
| `app/components/shared/SpeedTest.vue` | 保留現行實測邏輯，只調整外觀以放進頂部列。 |
| `app/plugins/current-subject.client.ts` | 在 `router.afterEach` 中，路由為 `/courses/:classId/:id` 時呼叫 `currentSubjectStore.setCurrent(classId, id)`。播放頁不能修改，所以由這個 plugin 負責寫入。 |

`app/components/shared/Navbar.vue` 在這一波刪除。現行 Navbar 的未讀紅點、手機抽屜、登出、通知與公告的背景初始化都要搬到新元件；麵包屑不保留，由側邊欄的選中狀態取代。現行的登出沒有確認對話框，直接呼叫 `authStore.logoutWithRedirect()`，新頂部列維持相同行為。

頂部列的通知、公告按鈕從波 2 就呼叫 `uiStore.openDialog`。波 2 的版面暫時把它轉成前往現有頁面，波 3 換成真正的彈窗；`AppTopbar.vue` 在波 3 不需再改。

### 單元

| 單元 | 執行者 | 擁有的檔案 |
|---|---|---|
| 2A 外殼介面 | ui-designer（opus） | `app/components/shell/AppSidebar.vue`、`AppTopbar.vue`、`SubjectSwitcher.vue`、`app/layouts/default.vue`、`app/components/shared/SpeedTest.vue`、`app/app.vue`（僅色碼）、刪除 `app/components/shared/Navbar.vue` |
| 2B 科目選單邏輯與當前科目同步 | implementer（sonnet） | `app/composables/useSubjectSwitcher.ts`、`app/utils/currentSubjectRoute.ts`、`app/plugins/current-subject.client.ts` |
| 2C 測試 | test-writer（sonnet） | `tests/unit/components/AppSidebar.test.ts`、`AppTopbar.test.ts`、`tests/unit/layouts/defaultLayout.test.ts`、`tests/unit/composables/useSubjectSwitcher.test.ts`、`tests/unit/utils/currentSubjectRoute.test.ts`、`tests/unit/utils/legacyRoutes.test.ts`、`tests/unit/stores/currentSubject.test.ts`、`tests/unit/stores/ui.test.ts`、`tests/unit/constants/navigation.test.ts`、`tests/unit/styles/tokens.test.ts`（`-rgb` 分量與色碼同步）；在 `tests/unit/stores/auth.test.ts` 新增「登出時清除當前科目」 |

2A 動工前先以瀏覽器開啟原型（`https://www01.public.com.tw/AIPilot/Web8/index.html`）截圖作為外觀參考，不憑描述設計。

## 學員專區拆頁與彈窗（波 3）

### 新頁面

| 路徑 | 檔案 | 內容 |
|---|---|---|
| `/watch-history` | `app/pages/watch-history.vue` | `WatchHistoryTab` |
| `/favorites` | `app/pages/favorites.vue` | `SavedCoursesTab` |
| `/ai-history` | `app/pages/ai-history.vue` | `AiHistoryTab` |
| `/quiz-history` | `app/pages/quiz-history.vue` | `QuizHistoryTab` |
| `/my-notes` | `app/pages/my-notes.vue` | `MyNotesTab` |
| `/learning-report` | `app/pages/learning-report.vue` | `DiagnosisTab` |

每個頁面的結構相同：`PageHero`（標題取自 `NAV_ITEMS` 的 `label`）、同步中的遮罩、同步完成後顯示分頁元件。共用的外層放在 `app/components/ui/StudentAreaPage.vue`，以 slot 接收分頁元件，內部使用 `useStudentAreaSync`。六個頁面檔只負責 `definePageMeta` 與指定元件。

### 舊網址

| 舊網址 | 新行為 |
|---|---|
| `/student-area?tab=<key>` | 依 `STUDENT_AREA_TAB_ROUTES` 轉址 |
| `/student-area`（無 tab 或無法辨識） | 轉到 `STUDENT_AREA_DEFAULT_ROUTE` |
| `/announcements` | 轉到 `/myCourses?dialog=announcements` |
| `/notifications` | 轉到 `/myCourses?dialog=notifications` |
| `/notifications/:id` | 轉到 `/myCourses?dialog=notifications&dialogId=<id>` |

轉址以 `navigateTo(..., { replace: true })` 實作，舊網址不留在瀏覽紀錄中。四個舊頁面檔保留為只做轉址的頁面，仍帶 `middleware: 'auth'`，未登入時先走既有的登入流程。

### 彈窗

| 檔案 | 職責 |
|---|---|
| `app/components/shell/AnnouncementsDialog.vue` | 現行公告頁的內容搬入 PrimeVue `Dialog`：分類篩選、置頂區、分頁、公告內文。沿用 `useAnnouncementCache` 與既有 API 呼叫。 |
| `app/components/shell/NotificationsDialog.vue` | 現行通知列表搬入彈窗（展開即顯示內文並標為已讀），提供「全部標為已讀」。沿用 `useNotificationCache`。現行的 `/notifications/[id]` 頁面用的是寫死的假資料，後端沒有依編號取得單筆通知的端點，所以 `dialogTargetId` 只在該編號出現在已載入的列表時展開它，否則只開啟列表。 |

兩個彈窗掛在 `layouts/default.vue`，由 `uiStore.activeDialog` 控制顯示。手機寬度時彈窗滿版。

### 單元

| 單元 | 執行者 | 擁有的檔案 |
|---|---|---|
| 3A 拆頁 | implementer（sonnet） | 六個新頁面檔、`app/components/ui/StudentAreaPage.vue`、`app/composables/useStudentAreaSync.ts`、`app/composables/useDialogQuery.ts`（依網址參數開啟彈窗）、`app/pages/student-area.vue`（改為轉址） |
| 3B 彈窗 | ui-designer（opus） | `AnnouncementsDialog.vue`、`NotificationsDialog.vue`、`app/pages/announcements/index.vue`、`app/pages/notifications/index.vue`、`app/pages/notifications/[id].vue`（三者改為轉址）、`app/layouts/default.vue`（掛載彈窗、呼叫 `useDialogQuery`、移除波 2 的暫時轉接） |
| 3C 測試 | test-writer（sonnet） | `tests/unit/pages/legacyRedirectPages.test.ts`、`tests/unit/components/StudentAreaPage.test.ts`、`AnnouncementsDialog.test.ts`、`NotificationsDialog.test.ts`、`tests/unit/composables/useStudentAreaSync.test.ts`、`useDialogQuery.test.ts`；修改 `tests/unit/layouts/defaultLayout.test.ts` |

`app/app.vue` 的 `needsCacheRefresh` 已在波 0 納入新路徑，波 3 不需再改。

## 每一波的驗證

依 `delegation.md` 的合併驗證流程，每一波結束後、進下一波之前：

1. 主代理以 `git status` 與 diff 確認沒有檔案被兩個單元同時修改，也沒有單元改到擁有範圍以外的檔案。違反時還原，不自行調和。
2. quick-tasks 依序執行 `node_modules/.bin/eslint .` 與 `node_modules/.bin/vitest run`（不可同時執行，也不可與 `nuxt build` 同時執行）。
3. 主代理確認契約沒有被改名或變更簽章。
4. code-reviewer 審查整波合併後的 diff。
5. 波 2 與波 3 另由 deep-reviewer 審查：這兩波改動路由、版面，且跨多個模組。

波 3 通過後另外執行一次 `nuxt build`，確認正式建置成功。

### 手動檢查（開發伺服器，`superbox3.localhost:3000`）

由使用者在自己的瀏覽器執行；每一波提交後由主代理告知該檢查哪幾項。

| # | 項目 | 寬度 |
|---|---|---|
| H1 | 側邊欄 8 個項目都能前往正確頁面，選中樣式正確；收合狀態重新整理後保留 | 1440 |
| H2 | 手機抽屜可開關，點選項目後自動關閉 | 390 |
| H3 | 頂部列切換科目後進入該科目的看課頁，側邊欄「觀看課程」指向同一科目 | 1440 |
| H4 | 劇院模式：影片滿版，側邊欄與頁尾隱藏，頂部列的選單按鈕可開啟抽屜導覽；離開劇院模式後側邊欄恢復原本的收合狀態 | 1440 |
| H5 | 模擬全螢幕（以 iOS 使用者代理檢查）：播放器蓋滿整個視窗，頂部列、側邊欄、抽屜都被蓋住 | 390、1024 |
| H6 | 六個舊的 `/student-area?tab=` 網址都轉到正確的新頁面 | 1440 |
| H7 | `/announcements`、`/notifications`、`/notifications/<id>` 轉址後彈窗自動開啟；關閉後重新整理不會再開 | 1440、390 |
| H8 | 公告彈窗的分類、置頂、分頁可用 | 1440、390 |
| H9 | 登出後重新登入，頂部列不殘留上一位使用者的科目 | 1440 |
| H10 | 入口站 `superbox.localhost:3000/login` 不顯示外殼，登入流程正常 | 1440 |
| H11 | 直接以網址進入 `/my-notes`：外殼正常顯示，科目選單在課程載入後出現內容，主控台沒有 hydration 警告 | 1440 |

## 風險

| 風險 | 處理 |
|---|---|
| 模擬全螢幕靠 `fixed` 與 `z-index: 9999` 蓋住全頁；新外殼的堆疊層或 `transform` 可能讓側邊欄露出，或讓播放器只蓋住內容區。 | 硬性限制第 2 項；deep-reviewer 審查波 2 時逐項核對；手動檢查 H5。若仍露出，只在版面一側解決，不改播放頁；版面一側無法解決就停下來回報。 |
| 波 1 的色碼對應含判斷，四個單元可能對同類用途做出不同選擇。 | 對應規則凍結在契約中；模糊案例回報而不自行決定；code-reviewer 審查合併後的 diff 時特別檢查一致性。 |
| `tailwind.config.ts` 的圓角從 1–3rem 改為 3–16px，現有的 9 處 Tailwind 圓角 class 外觀會變小。 | 波 1、波 2 的擁有者逐一確認這 9 處，改為符合新設計的 class。 |
| 分頁元件原本放在 `Tabs` 內，可能依賴外層的寬度或間距。 | `StudentAreaPage.vue` 沿用現行 `student-area.vue` 的最大寬度與溢位設定；手動檢查 H6 涵蓋。 |
| 分支在規格 1 完成後、規格 2 完成前處於配色不一致的狀態。 | 分支在規格 2 完成前不上線。 |

## 提交與版本

- 本規格單獨提交；波 0 只提交契約檔。提交時逐一指定檔名，不使用 `git add -A` 或 `git add docs/`。`tmp/`、`output/`、未追蹤的 `docs/*.docx`（含 Word 的 `~$` 暫存檔）不納入。
- 每一波通過驗證後各自提交一次。
- 波 3 完成後更新 `CLAUDE.md` 的「Pages」與導覽相關描述，使其符合新的頁面與外殼。
- `app/app.config.ts` 的 `version` 在上線時才調整，不屬於本規格。

## 後續規格

| 規格 | 範圍 | 前提 |
|---|---|---|
| 2 | 播放頁重排（左側影片加重點摘要／隨堂測驗／電子筆記，右側課堂／字幕／教材面板）、播放器與播放頁元件的色碼清除、AI 助教滑出面板與新對話 | 規格 1 完成 |
| 3 | 選擇題庫、申論題庫、命題熱點、學習報告的 AI 診斷與 PDF、字幕審核狀態、學習指南 | 後端 API 時程確定；先確認遷移規劃第六節的功能是否為需求 |
