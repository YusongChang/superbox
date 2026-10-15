# 播放頁重排（規格 2）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **本專案的執行方式另有規定：** 使用者的 `~/.claude/rules/delegation.md` 優先於上述技能。本計畫以「波」為單位，每一波的單元並行派發給指定的子代理；主代理只撰寫波 0 的契約，不寫其他程式碼。實作與測試由不同的子代理依同一份凍結契約各自撰寫（取代單一執行者的「先寫失敗測試」流程），所以本計畫對元件給的是契約（props、事件、`data-testid`、行為），不是完整的元件程式碼。

**Goal:** 把看課頁改成原型的版面（左側影片加三顆工具按鈕、右側課堂／字幕／教材面板、頂部列開啟的 AI 助教面板），並把播放頁與 `player/**` 的色碼換成設計 token，現行播放功能不倒退。

**Architecture:** 在 `feat/new-ui-migration` 分支分四波。波 0 在 `ui` store 加上 AI 面板狀態並凍結三個新元件的介面；波 1 並行完成版面（`PlayerToolArea`、`PlayerSidePanel`、播放頁、版面檔）、AI 面板、頂部列按鈕與測試；波 2 依檔案並行換色；波 3 更新文件與版本。播放頁的資料與播放邏輯原封不動，新元件只負責排版與轉交事件。

**Tech Stack:** Nuxt 4、Vue 3、PrimeVue 4、Pinia（`pinia-plugin-persistedstate`）、Video.js、Vitest（`nuxt` 環境、happy-dom、`@vue/test-utils`、`@nuxt/test-utils/runtime`）。

**Spec:** `docs/superpowers/specs/2026-10-14-player-relayout-design.md`

## Global Constraints

- 從 `<slot />` 到播放器之間的每一層（含新元件）不得使用 `transform`、`filter`、`backdrop-filter`、`perspective`、`contain`、`will-change`，也不得同時設定定位與 `z-index`。模擬全螢幕的 `position: fixed; z-index: 9999` 設在 `.video-player-wrapper` 本身（`[id].vue` 第 1229–1236 行），必須繼續生效。
- 頁內 `z-index` 一律小於 90；工具面板用 20（高於影片載入遮罩的 10、11）。
- 版面與播放頁繼續共用 `useState<boolean>('theater-mode')`，名稱不變。
- `BaseVideoPlayer.vue` 只允許兩項修改：移除抽屜按鈕（波 1）、控制列的橘色強調換成 token（波 2）。播放、浮水印、畫質、快捷鍵、全螢幕的程式碼不得修改。
- `[id].vue` 的資料與播放邏輯不得修改，只改 template、樣式，以及任務 1.1 明列的少量狀態。
- 不另外加 keydown 處理：播放器快捷鍵已在 `BaseVideoPlayer.vue` 第 1164 行略過 INPUT、TEXTAREA 與 contenteditable。
- 介面文字與程式註解使用繁體中文。Prettier：無分號、單引號、尾隨逗號、寬度 100。既有檔案沿用該檔原本的縮排（`ui.ts`、`AppTopbar.vue`、`[id].vue` 是 2 格；`AiAssistantModal.vue`、`SubtitleHelper.vue`、`AiHistoryTab.vue` 是 4 格）；新檔案用 2 格。
- 任何檔案與提交訊息都不得出現署名（作者、產生工具、`Co-Authored-By` 等）。
- 圖示用 PrimeIcons；不新增任何相依套件（不使用 `@vueuse`）。
- 斷點：播放頁兩欄與單欄的分界是 1024px（`max-width: 1023px` 為單欄）；頂部列的手機斷點維持 768px。
- 色碼：`<style>` 內用 `var(--c-*)`、`var(--r-*)`、`var(--sh-*)`；半透明用 `rgba(var(--c-*-rgb), a)`；`--c-highlight` 只當標記色，文字用 `--c-highlight-dark`；按鈕不用 `severity="warn"`／`"success"`。
- 指令：`pnpm` 不在 PATH，一律用 `node_modules/.bin/eslint`、`node_modules/.bin/vitest run`、`node_modules/.bin/nuxt build`；三者不可同時執行。並行的寫入單元不執行 `vitest`，整合後的測試由主代理在每一波的合併驗證統一執行（測試單元除外，見各任務）。
- 提交時逐一指定檔名或目錄，不使用 `git add -A` 或 `git add docs/`。`tmp/`、`output/`、`docs/*.docx` 不納入。

## Review Focus

規格沒有明說、各單元的測試也不會自然涵蓋，但最可能讓使用者踩到的五種情況。每一項都已指定負責的任務與測試，並回寫到規格。

1. **中文輸入法按 Enter 選字。** 學員用注音或倉頡輸入時，按 Enter 是確認選字，不是送出；現行彈窗用 `@keypress.enter`，選字的 Enter 可能直接送出半句話。預期：`isComposing` 為真的 Enter 不送出。→ 任務 1.2，測試在任務 1.4（`AiAssistantPanel.test.ts`）。
2. **AI 回覆或歷史讀取還沒回來就切換課堂。** AI 回覆可能要等十幾秒，學員常在等待時點下一堂。預期：上一堂的回覆與歷史不會出現在新課堂的對話裡，「思考中」狀態解除。→ 任務 1.2，測試在任務 1.4。
3. **劇院模式中按頂部列的 AI助教。** 劇院模式會隱藏右側面板，按下後若什麼都沒發生，學員會以為按鈕壞了。預期：離開劇院模式並顯示 AI 面板。AI 面板已開著才進入劇院模式的路徑也一樣：進入劇院模式時收起 AI 面板，之後按 AI助教 一定是開啟（任務 1.6 加入）。→ 任務 1.1 的播放頁，測試在任務 1.4（`playerLayout.test.ts`）。
4. **工具面板或 AI 面板開著時進入模擬全螢幕。** iPhone 上點全螢幕時，工具面板不得蓋在播放器上或殘留在畫面外。預期：模擬全螢幕期間工具按鈕與工具面板不顯示，離開後回到原本開啟的工具。→ 任務 1.1（`hideTools` 也涵蓋模擬全螢幕），測試在任務 1.4（`PlayerToolArea.test.ts`），並列入手動檢查 P8。
5. **沒有教材也沒有課程說明的課堂。** 現行 `CourseDescription` 在兩者皆無時渲染空白，放進「教材」分頁後就是一個空白分頁。預期：顯示「本課堂沒有教材」。→ 任務 2.3，測試在任務 2.4（`CourseDescription.test.ts`）。

另有一項跨任務的實作風險不在上列：工具面板與 AI 面板都改為「首次開啟才掛載、之後以 `v-show` 保留」。若任何一層改用 `v-if` 切換，筆記草稿與 AI 對話會在關閉時遺失；任務 1.4 的測試會檢查這兩點。

## File Structure

| 檔案 | 波 | 動作 | 職責 |
|---|---|---|---|
| `app/stores/ui.ts` | 0 | 修改 | 加入 AI 面板開關狀態 |
| `docs/superpowers/specs/2026-10-14-player-relayout-design.md` | 0 | 修改 | 回寫本計畫與規格的差異 |
| `app/components/player/PlayerToolArea.vue` | 1 | 新增 | 影片插槽、三顆工具按鈕、工具面板 |
| `app/components/player/PlayerSidePanel.vue` | 1 | 新增 | 右側面板：☰、三個分頁、AI 面板切換 |
| `app/pages/courses/[classId]/[id].vue` | 1 | 改寫 template 與樣式 | 組合新元件；移除舊的提示列、橫幅、分頁、Drawer、彈窗 |
| `app/layouts/default.vue` | 1 | 修改一行 | 看課頁滿版 |
| `app/components/player/BaseVideoPlayer.vue` | 1、2 | 修改 | 波 1 移除抽屜按鈕；波 2 控制列換色 |
| `app/components/player/AiAssistantPanel.vue` | 1 | 新增 | AI 對話、新對話、唯讀歷史 |
| `app/components/player/AiAssistantModal.vue` | 1 | 刪除 | 由 `AiAssistantPanel` 取代 |
| `app/components/shell/AppTopbar.vue` | 1 | 修改 | 看課頁的 AI助教 按鈕 |
| `tests/unit/stores/ui.test.ts` | 1 | 修改 | AI 面板狀態 |
| `tests/unit/components/PlayerToolArea.test.ts`、`PlayerSidePanel.test.ts`、`AiAssistantPanel.test.ts` | 1 | 新增 | 新元件 |
| `tests/unit/components/AppTopbar.test.ts` | 1 | 修改 | AI助教 按鈕 |
| `tests/unit/pages/courseQualitySwitch.test.ts` | 1 | 修改 mock 清單 | 被刪除的元件改為新元件 |
| `tests/unit/pages/playerLayout.test.ts` | 1 | 新增 | 播放頁與新元件的接線 |
| `app/components/player/QuizPlayer.vue` | 2 | 修改 | 換色 |
| `app/components/player/NoteTaker.vue`、`SubtitleHelper.vue` | 2 | 修改 | 換色 |
| `app/components/player/CourseStructure.vue`、`CourseOutline.vue`、`CourseDescription.vue` | 2 | 修改 | 換色；`CourseOutline` 拿掉標題；`CourseDescription` 加空狀態 |
| `tests/unit/components/CourseOutline.test.ts`、`CourseDescription.test.ts` | 2 | 修改／新增 | 標題移除與空狀態 |
| `CLAUDE.md` | 3 | 修改 | 播放頁架構、配色例外、遷移狀態 |
| `app/app.config.ts` | 3 | 修改 | 版本號 |

與規格的四處差異（任務 0.2 回寫到規格）：

- `PlayerToolArea` 的 `hideTools` 在劇院模式**與模擬全螢幕**時都為 true（規格只寫劇院模式）。
- 劇院模式中開啟 AI 面板時，播放頁離開劇院模式（規格沒有提到）。
- `AiAssistantPanel` 的送出改為 `keydown.enter` 且略過 `isComposing`（規格沿用現行行為，現行是 `keypress.enter`）。
- `CourseDescription` 在沒有課程說明也沒有講義時顯示「本課堂沒有教材」（規格把它列為只換色）。

---

## 波 0：凍結契約（主代理）

### Task 0.1：`ui.ts` 加入 AI 面板狀態

**Files:**
- Modify: `app/stores/ui.ts`

**Interfaces:**
- Produces: `useUiStore()` 的 `isAiPanelOpen: boolean`、`openAiPanel(): void`、`closeAiPanel(): void`、`toggleAiPanel(): void`

- [ ] **Step 1：** 在 `isMobileNavOpen` 的宣告之後加入

```ts
  /** 看課頁右側的 AI 助教面板是否開啟；不持久化 */
  const isAiPanelOpen = ref(false)
```

- [ ] **Step 2：** 在 `closeDialog` 之後加入

```ts
  function openAiPanel() {
    isAiPanelOpen.value = true
  }

  function closeAiPanel() {
    isAiPanelOpen.value = false
  }

  function toggleAiPanel() {
    isAiPanelOpen.value = !isAiPanelOpen.value
  }
```

- [ ] **Step 3：** 回傳值改為

```ts
  return {
    isLoggingOut,
    activeDialog,
    dialogTargetId,
    isSidebarCollapsed,
    isMobileNavOpen,
    isAiPanelOpen,
    openDialog,
    closeDialog,
    openAiPanel,
    closeAiPanel,
    toggleAiPanel
  }
```

`persist.pick` 維持 `['isSidebarCollapsed']`，不得更動。

### Task 0.2：回寫規格差異

**Files:**
- Modify: `docs/superpowers/specs/2026-10-14-player-relayout-design.md`

- [ ] **Step 1：** `PlayerToolArea` 介面的 `hideTools` 註解改為「劇院模式或模擬全螢幕時為 true」，行為一節的 `hideTools` 項目同步修改。
- [ ] **Step 2：** `PlayerSidePanel` 行為一節之後，加入播放頁的一項行為：「`uiStore.isAiPanelOpen` 由 false 變 true 且劇院模式開啟時，播放頁把 `theater-mode` 設為 false。」
- [ ] **Step 3：** `AiAssistantPanel` 對話一節加入：「按 Enter 送出（`keydown.enter`）；`event.isComposing` 為 true 時（輸入法選字中）不送出。」
- [ ] **Step 4：** 「不在範圍內」最後一項的例外清單加上「`CourseDescription` 在沒有課程說明也沒有講義時顯示『本課堂沒有教材』」；「自動測試」一節加上對應的測試。

### Task 0.3：驗證並提交波 0

- [ ] **Step 1：** 派 quick-tasks（haiku）依序執行 `node_modules/.bin/eslint app/stores/ui.ts`、`node_modules/.bin/vitest run tests/unit/stores/ui.test.ts`。預期：0 個錯誤；既有的 ui store 測試全部通過。全專案基準（2026-10-14 量測）：46 個測試檔、677 個測試全部通過；lint 0 個錯誤、214 個既有警告。
- [ ] **Step 2：** 派 code-reviewer（sonnet）審查波 0 的 diff（共用契約，依 `delegation.md` 需審查）。
- [ ] **Step 3：** 檢查即將提交的檔案不含金鑰、token、`.env` 內容後提交

```bash
git add docs/superpowers/plans/2026-10-14-player-relayout.md docs/superpowers/specs/2026-10-14-player-relayout-design.md app/stores/ui.ts
git commit -m "feat: freeze player relayout contracts (AI panel state)"
```

---

## 波 1：版面、AI 面板、頂部列、測試（四個單元並行）

### Task 1.1：播放頁版面（單元 1A，ui-designer / opus）

**Files:**
- Create: `app/components/player/PlayerToolArea.vue`、`app/components/player/PlayerSidePanel.vue`
- Modify: `app/pages/courses/[classId]/[id].vue`（template 與 `<style>` 改寫；`<script>` 只做 Step 5 列出的修改）、`app/layouts/default.vue`（只改一行）、`app/components/player/BaseVideoPlayer.vue`（只移除抽屜按鈕）

**May read（不得修改）:** 規格全文、`app/stores/ui.ts`、`app/assets/styles/tokens.scss`、`tailwind.config.ts`、`app/components/player/{CourseStructure,CourseOutline,QuizPlayer,NoteTaker,SubtitleHelper,CourseDescription}.vue`、`app/components/player/AiAssistantPanel.vue`（由單元 1B 同時撰寫，只依任務 1.2 的介面使用）、`app/components/shell/AnnouncementsDialog.vue`（樣式寫法參考）。

**Interfaces:**
- Consumes:
  - `useUiStore()`：`isAiPanelOpen`、`closeAiPanel()`
  - `AiAssistantPanel` props：`videoName: string`、`courseSeq: string`、`subjectName: string`（任務 1.2）
  - 子元件現行的 props 與 emits（見規格「凍結的介面」各表）
- Produces（測試依此撰寫，名稱不得更動）:

**`PlayerToolArea.vue`**

| 項目 | 契約 |
|---|---|
| props | `videoName: string`、`subjectString: string`、`courseSeq: string`、`courName: string`、`currentTime: number`、`hideTools?: boolean`（預設 `false`） |
| emits | `jump: [seconds: number]`，由 `NoteTaker` 的 `jump` 轉發（只轉第一個參數） |
| 插槽 | `default`：影片區 |
| 根元素 | `<div data-testid="player-tool-area" class="player-tool-area">`；有工具開啟時加上 class `has-open-tool` |
| 影片格 | 插槽包在 `<div class="tool-stage">` 內 |
| 按鈕列 | `hideTools` 為假時渲染 `<div data-testid="tool-buttons">`，內含三個 `<button type="button">`：`data-testid="tool-btn-outline"` 文字「重點摘要」、`tool-btn-quiz`「隨堂測驗」、`tool-btn-notes`「電子筆記」；開啟中的按鈕有 class `is-active` 與 `aria-pressed="true"`，其餘 `aria-pressed="false"` |
| 開關 | 點擊未開啟的按鈕 → 開啟該工具（同時關閉其他工具）；點擊開啟中的按鈕 → 關閉 |
| 工具面板 | `<section data-testid="tool-panel" class="tool-panel">`，以 `v-show="activeTool !== null && !hideTools"` 控制；標題列 `<h2 data-testid="tool-panel-title">` 顯示「重點摘要」「隨堂測驗」「電子筆記」之一；`<button type="button" data-testid="tool-panel-close" aria-label="關閉">` 點擊後關閉 |
| 掛載 | 每個工具第一次開啟時才渲染（`v-if="mounted.<tool>"`），之後以 `v-show="activeTool === '<tool>'"` 切換；外層分別為 `<div data-testid="tool-content-outline">`、`tool-content-quiz`、`tool-content-notes`。關閉、切換、`hideTools` 都不卸載已掛載的工具 |
| 子元件 | `outline` → `<CourseOutline :video-name="videoName" />`；`quiz` → `<QuizPlayer :video-name="videoName" :subject-string="subjectString" :course-seq="courseSeq" :cour-name="courName" />`；`notes` → `<NoteTaker :subject-string="subjectString" :course-seq="courseSeq" :video-name="videoName" :current-time="currentTime" @jump="(s) => emit('jump', s)" />` |
| `hideTools` | 為真時按鈕列與工具面板都不顯示，但 `activeTool` 保留；變回假時恢復原本開啟的工具 |
| 筆記跳轉（任務 1.6） | `NoteTaker` 發出 `jump` 時先 emit `jump(seconds)`；桌面（`window.matchMedia('(max-width: 1023px)').matches` 為假）再關閉工具面板，與 × 相同（`activeTool` 設為 `null`，焦點回到 `tool-btn-notes`），讓學員看到跳轉後的影片；窄螢幕（面板在影片下方）維持開啟。（任務 1.7）`NoteTaker` 編輯中的點擊不發出 `jump`，見任務 1.7 |
| 排版（桌面 ≥ 1024px） | 根元素是單欄 grid，**不設定 `position`**，寬度限制在根元素上，讓影片、工具面板、按鈕列對齊同一個寬度：`width: min(100%, calc((100vh - var(--header-h) - 3.25rem - 0.75rem - 2rem) * 16 / 9)); margin-inline: auto`（按鈕列高度固定 3.25rem、影片與按鈕列間距 0.75rem、頁面上下 padding 各 1rem；`[id].vue` 的 padding 若不同，兩處要一起改並加註解互相指向）。`.tool-stage` 是 `aspect-ratio: 16 / 9`。`.tool-stage` 與 `.tool-panel` 都是 `grid-area: 1 / 1`；`.tool-panel` 加 `z-index: 20`，背景 `--c-surface`，內容區 `overflow-y: auto`，大小等於影片格：用 `height: 0; min-height: 100%` 讓面板內容不撐高影片格（測驗等長內容在面板內捲動）。按鈕列在第 2 列，三顆按鈕等寬 |
| 排版（< 1024px） | 根元素 `width: 100%`（不以視窗高度限制，頁面可捲動）；`.tool-panel` 改為 `grid-area: 3 / 1`、`height: auto; min-height: 0`，位於按鈕列下方，高度依內容，不蓋住影片 |
| 配色 | 全部使用 token：按鈕底 `--c-surface`、邊框 `--c-border`，選中時邊框與文字 `--c-primary`、底色 `--c-primary-xl`；面板標題列底 `--c-bg`；圓角 `--r-*`；陰影 `--sh-*` |

**`PlayerSidePanel.vue`**

| 項目 | 契約 |
|---|---|
| props | `videos: ApiVideoItem[]`、`activeVideoFile: string`、`classId: string`、`courseTitle: string`、`totalDuration: string`、`globalProgress: number`、`favoriteIds: string[]`、`favoriteLoading: boolean`、`currentTime: number`、`courseSeq: string`、`subjectName: string`、`collapsed: boolean`、`locked: boolean` |
| emits | `navigate: [videoFile: string]`、`'toggle-favorite': [videoFile: string]`、`jump: [seconds: number]`、`'update:collapsed': [value: boolean]` |
| 根元素 | `<aside data-testid="player-side-panel" class="player-side-panel">`；`collapsed` 為真時加上 class `is-collapsed` |
| ☰ | `<button type="button" data-testid="side-panel-toggle">`，`aria-label` 為「收合面板」（展開時）或「展開面板」（收合時），`aria-expanded` 為 `!collapsed`；點擊 emit `update:collapsed(!collapsed)`。< 1024px 以 CSS 隱藏 |
| 分頁列 | `<div role="tablist" data-testid="side-tabs">` 內三個 `<button type="button" role="tab">`：`data-testid="side-tab-lessons"` 文字「課堂」、`side-tab-subtitles`「字幕」、`side-tab-materials`「教材」；選中者 `aria-selected="true"` 與 class `is-active`。預設選中「課堂」 |
| 分頁內容 | `data-testid="side-content-lessons"`、`side-content-subtitles`、`side-content-materials`；第一次選中時才渲染（`lessons` 一開始就渲染），之後以 `v-show` 切換 |
| 課堂 | `<CourseStructure :videos :active-video-file :class-id :course-title :total-duration :global-progress :favorite-ids :loading="favoriteLoading" @navigate @toggle-favorite />`，事件原樣轉發。`locked` 為真時 `side-content-lessons` 加上 class `is-locked`（`pointer-events: none; opacity: 0.6`） |
| 字幕 | `<SubtitleHelper :current-time="currentTime" @jump="(s) => emit('jump', s)" />` |
| 教材 | `<CourseDescription :video-name="activeVideoFile" />` |
| AI 面板 | `uiStore.isAiPanelOpen` 第一次為真時才渲染 `<AiAssistantPanel :video-name="activeVideoFile" :course-seq="courseSeq" :subject-name="subjectName" />`，外層 `<div data-testid="side-ai">`，之後以 `v-show="uiStore.isAiPanelOpen"` 切換。AI 面板顯示時，分頁列與分頁內容的外層 `<div data-testid="side-tabs-area">` 以 `v-show` 隱藏（不卸載）；關閉後回到原本選中的分頁 |
| 收合 | `collapsed` 為真時只顯示 ☰；`side-tabs-area` 與 `side-ai` 以 `v-show` 隱藏 |
| 自動展開 | `watch(() => uiStore.isAiPanelOpen)`：由假變真且 `collapsed` 為真時 emit `update:collapsed(false)` |
| 手機捲動 | 由假變真且 `window.matchMedia('(max-width: 1023px)').matches` 時，`nextTick` 後對根元素呼叫 `scrollIntoView({ block: 'start', behavior: 'smooth' })` |
| 手機切換課堂（任務 1.6） | 窄螢幕（`(max-width: 1023px)` 符合）時，`CourseStructure` 發出 `navigate(videoFile)` 且 `videoFile` 不等於 `activeVideoFile`：emit 之後呼叫 `window.scrollTo({ top: 0, behavior: 'smooth' })`，捲回頁面頂端的影片（舊版 Drawer 選完會自動關閉）；桌面或點目前的課堂不捲動 |
| 排版（桌面） | 寬 380px（收合時 48px）；`position: sticky; top: 1rem; height: calc(100vh - var(--header-h) - 2rem)`（看課頁的頂部列不固定，捲動前佔用 `--header-h`；與 `PlayerToolArea` 的高度計算一致），**不設 `z-index`**；內容區 `overflow-y: auto` |
| 排版（< 1024px） | 全寬卡片，一般排版，高度依內容；`collapsed` 視為假（`is-collapsed` 的樣式只在 ≥ 1024px 生效） |
| 配色 | 全部使用 token；選中的分頁底色 `--c-surface`、文字 `--c-primary`，分頁列底 `--c-bg` |

- [ ] **Step 1：** 外觀參考以使用者提供的原型截圖為準（派發時由主代理附上截圖的檔案路徑；本次對話中為 `C:/Users/javab/AppData/Local/Temp/claude/D--superbox-main/4dc6ce46-7b11-460d-a3fb-09a8e78426ea/images/2.png`，現行畫面為同目錄的 `1.png`）。可以使用瀏覽器時，再開啟原型 `https://www01.public.com.tw/AIPilot/Web8/index.html`，點第一堂課，查看重點摘要開啟、字幕分頁、教材分頁、AI助教 開啟、☰ 收合的樣子。原型只有桌面版；手機版依本任務的契約設計。
- [ ] **Step 2：** 建立 `PlayerToolArea.vue`，符合上方契約表的每一列。
- [ ] **Step 3：** 建立 `PlayerSidePanel.vue`，符合上方契約表的每一列。`AiAssistantPanel.vue` 由單元 1B 同時撰寫，只依介面匯入。
- [ ] **Step 4：** 改寫 `[id].vue` 的 template。保留：三個載入／錯誤／空狀態區塊、`.video-player-wrapper` 整塊（含兩個遮罩與 `BaseVideoPlayer` 的全部屬性與事件，**移除 `@open-drawer`**）。結構：

```vue
<div v-else :class="['player-page', { 'is-theater': isTheaterMode }]">
  <div :class="['player-layout', { 'theater-mode': isTheaterMode, 'side-collapsed': isSidePanelCollapsed }]">
    <PlayerToolArea
      class="player-main"
      :video-name="activeVideoFile"
      :subject-string="subjectstring"
      :course-seq="courseseq"
      :cour-name="activeVideoTitle"
      :current-time="currentTime"
      :hide-tools="isTheaterMode || isFakeFullscreen"
      @jump="handleJumpTime"
    >
      <div class="video-player-wrapper">…（原樣保留）…</div>
    </PlayerToolArea>

    <PlayerSidePanel
      v-show="!isTheaterMode"
      v-model:collapsed="isSidePanelCollapsed"
      class="player-side"
      :videos="siblingCourses"
      :active-video-file="activeVideoFile"
      :class-id="courseseq"
      :course-title="courseTitle"
      :total-duration="totalDurationText"
      :global-progress="computedGlobalProgress"
      :favorite-ids="favoriteIds"
      :favorite-loading="isFavoriteLoading"
      :current-time="currentTime"
      :course-seq="courseseq"
      :subject-name="courseTitle"
      :locked="videoLoading || isSwitchingVideo"
      @navigate="handleVideoSwitch"
      @toggle-favorite="toggleFavorite"
      @jump="handleJumpTime"
    />
  </div>
</div>
```

移除：`.now-playing-bar`、`.ai-ask-banner`、`.content-tabs`（含 `Tabs`）、`.sidebar`、行動版 `Drawer`、`AiAssistantModal`。

（任務 1.7 改）`:locked` 原為 `videoLoading`，改為 `videoLoading || isSwitchingVideo`：`handleVideoSwitch` 在 `await savePlayRecord()` 期間 `isSwitchingVideo` 已為真、`videoLoading` 仍為假，清單沒有鎖定，這時的第二次點擊會被丟棄。

- [ ] **Step 5：** `[id].vue` 的 `<script>` 只做下列修改，其餘一行不動：
  - 匯入改為 `PlayerToolArea`、`PlayerSidePanel`、`useUiStore`；移除 `CourseStructure`、`NoteTaker`、`QuizPlayer`、`SubtitleHelper`、`CourseDescription`、`CourseOutline`、`AiAssistantModal` 的匯入。
  - 移除 `isDrawerVisible`、`isAiChatOpen`、`openDrawer`，以及 `handleVideoSwitch` 中的 `isDrawerVisible.value = false` 那一行。
  - 新增 `const uiStore = useUiStore()` 與 `const isSidePanelCollapsed = ref(false) // 右側面板收合（☰），不持久化`。
  - 新增

```ts
// 劇院模式中開啟 AI 助教面板：離開劇院模式，讓面板看得到
watch(() => uiStore.isAiPanelOpen, (open: boolean) => {
  if (open && isTheaterMode.value) isTheaterMode.value = false
})
```

  - `onUnmounted` 內在 `isFakeFullscreen.value = false` 之後加入 `uiStore.closeAiPanel()`。
  - （任務 1.6 加入）在上一個 watch 之後新增

```ts
// 進入劇院模式時收起 AI 助教面板（劇院模式看不到右側面板；對話以 v-show 保留），
// 之後按頂部列的 AI助教 一定是「關→開」，會離開劇院模式並顯示面板
watch(isTheaterMode, (on: boolean) => {
  if (on && uiStore.isAiPanelOpen) uiStore.closeAiPanel()
})
```

  - （任務 1.6 加入）過時的註解「// 劇院模式與行動版 Drawer 狀態」改為「// 劇院模式、右側面板收合與模擬全螢幕狀態」。
- [ ] **Step 6：** 改寫 `[id].vue` 的 `<style>`：
  - `.player-page` 取消 `max-width: 1300px`，padding 改為 `1rem`（劇院模式 0）；影片上方不留額外空白。
  - `.player-layout`：桌面 `grid-template-columns: minmax(0, 1fr) 380px; gap: 1.25rem`；`.side-collapsed` 時第二欄 48px；劇院模式單欄；`max-width: 1023px` 單欄。
  - 影片的大小由 `PlayerToolArea` 根元素的寬度限制決定（見任務 1.1 的契約表），`[id].vue` 不另外設定影片的 `max-height`。`.video-player-wrapper` 背景 `#000`、圓角 `var(--r-lg)`，填滿 `.tool-stage`。頁面上下 padding 維持 1rem，與 `PlayerToolArea` 的計算式一致。
  - 模擬全螢幕區塊（`.fake-fullscreen-mode`）：保留 `.video-player-wrapper` 的 fixed／9999 規則與 `.video-js` 的覆寫；把隱藏舊元素的規則（`.now-playing-bar`、`.sidebar`、`.ai-ask-banner`、`.content-tabs`、`:deep(.vjs-drawer-button)`）改為隱藏 `.player-side`；`.player-layout` 的單欄與 `gap: 0` 規則保留。
  - 刪除只屬於已移除元素的樣式。新寫的樣式只用 token，例外是影片背景的 `#000`。
  - （任務 1.6 加入）播放器固定 16:9：Video.js 的 fluid 模式依影片原始比例設定 `padding-top`，非 16:9 影片會超出影片格、蓋住工具按鈕。加入 `.player-page:not(.fake-fullscreen-mode) > .player-page .video-player-wrapper :deep(.video-js.vjs-fluid:not(.vjs-fullscreen)) { height: auto !important; padding-top: 0 !important; aspect-ratio: 16 / 9; }`，非 16:9 影片在框內加黑邊。開頭的 `.player-page:not(.fake-fullscreen-mode) >` 讓模擬全螢幕（類別在外層 `.player-page`）不套用、沿用原本的規則；`:not(.vjs-fullscreen)` 排除原生全螢幕。
- [ ] **Step 7：** `app/layouts/default.vue`：`<main class="layout-main" :class="{ 'fluid-width': isTheaterMode }">` 改為 `:class="{ 'fluid-width': isTheaterMode || isPlayerRoute }"`。其他部分不得修改。（任務 1.6 加入）看課頁頂部列的規則 `.app-shell.is-player-route :deep(.app-topbar)` 加上 `z-index: auto;`，並更新上方註解：頂部列是 `.shell-column` 的 flex 項目，`position: static` 時 `z-index: 100` 仍會建立堆疊層，會蓋住播放器的設定選單（播放器外層有 `isolation: isolate`）。
- [ ] **Step 8：** `BaseVideoPlayer.vue`：刪除 `drawerBtn` 的建立與點擊處理（約第 1385–1399 行）、兩處插入（`insertBefore(drawerBtn, …)` 與 `appendChild(drawerBtn)`）、`defineEmits` 中的 `'open-drawer'`、以及只屬於 `.vjs-drawer-button` 的樣式（約第 2056–2103 行）。`.vjs-desktop-only` 的規則保留（劇院模式按鈕在使用）；`.vjs-mobile-only` 移除抽屜按鈕後暫時沒有元素使用，規則仍保留，不在本任務刪除。執行 `grep -n "drawer" app/components/player/BaseVideoPlayer.vue`，預期沒有輸出。
- [ ] **Step 9：** 執行 `node_modules/.bin/eslint app/components/player app/pages/courses app/layouts/default.vue`，預期 0 個錯誤。
- [ ] **Step 10：** 依標準格式回報。Verified 必須包含步驟 8、9 的指令與結果，以及堆疊層的自我檢查：列出 `.layout-main` 到 `.video-player-wrapper` 之間每一層元素的 `position`、`z-index`、`overflow`、`transform`。

**Out of scope：** 工具元件與 `CourseStructure` 的內部樣式與色碼（波 2）、`AiAssistantPanel.vue`、`AppTopbar.vue`、任何測試檔、`[id].vue` 中 Step 5 以外的邏輯、`BaseVideoPlayer.vue` 中抽屜按鈕以外的任何程式碼。

### Task 1.2：AI 助教面板（單元 1B，implementer / sonnet）

**Files:**
- Create: `app/components/player/AiAssistantPanel.vue`
- Delete: `app/components/player/AiAssistantModal.vue`

**May read（不得修改）:** 規格全文、`app/components/player/AiAssistantModal.vue`（刪除前作為邏輯來源）、`app/components/student-area/AiHistoryTab.vue`（第 260–315 行，歷史請求與解析）、`app/components/shell/AnnouncementsDialog.vue`（序號計數器的寫法）、`app/stores/ui.ts`、`app/types/ai.ts`、`app/types/student-area.ts`（`ApiAiHistoryResponse`、`ApiAiHistoryMessageItem`）、`app/utils/apiPolicy.ts`、`app/assets/styles/tokens.scss`、`app/components/ui/EmptyState.vue`。

**Interfaces:**
- Consumes：`useUiStore().closeAiPanel()`、`useBackendApi()` 的 `post`、`API_TIMEOUT.ai`、`marked`
- Produces（測試依此撰寫，名稱不得更動）:

| 項目 | 契約 |
|---|---|
| props | `videoName: string`、`courseSeq: string`、`subjectName: string` |
| emits | 無；× 呼叫 `uiStore.closeAiPanel()` |
| 根元素 | `<section data-testid="ai-panel" class="ai-panel">` |
| 標題列 | 「AI 助教」、`<span data-testid="ai-subject-tag">{{ subjectName }}</span>`、`<button type="button" data-testid="ai-new-chat">＋ 新對話</button>`、`<button type="button" data-testid="ai-history-toggle" aria-label="歷史問答">`（時鐘圖示 `pi pi-history`，歷史檢視中 `aria-pressed="true"`）、`<button type="button" data-testid="ai-close" aria-label="關閉">` |
| 問候語 | 第一則訊息，`role: 'assistant'`，內容「你好！我是你的 AI 助教。有任何關於課程內容的問題都可以問我喔！」 |
| 訊息 | 每則 `<div data-testid="ai-message">`，學生加 class `is-user`、AI 加 class `is-assistant`；AI 內容以 `marked.parse` 轉成 HTML 後 `v-html`（`breaks: true, gfm: true`，與現行相同） |
| 輸入 | 原生 `<input data-testid="ai-input" type="text" placeholder="請輸入您的問題...">`（`v-model`）；`<button type="button" data-testid="ai-send">發送</button>` |
| 送出條件 | 點擊 `ai-send`，或在 `ai-input` 上 `keydown.enter` 且 `event.isComposing` 為假、`event.keyCode !== 229`（macOS Safari 確認選字時 `isComposing` 可能為假但 `keyCode` 為 229）；內容 `trim()` 後為空或發問中時不送出 |
| 發問請求 | `post('/ai-talk/ask', { video_name: videoName, course_seq: courseSeq, question, session_id }, { timeout: API_TIMEOUT.ai })`；第一次 `session_id` 為 `null` |
| 發問成功 | `data.error_code === 0`：若 `data.data.session_id` 有值則存起來；推入 AI 訊息 `data.data.answer`，沒有內容時用「抱歉，我無法回答這個問題。」 |
| 發問失敗 | 拋錯或 `error_code !== 0`：推入 AI 訊息「抱歉，請稍後再嘗試發問。」 |
| 發問中 | 停用 `ai-send`；`ai-input` 設為 `readonly`（任務 1.6 改：`disabled` 會讓焦點掉到 body，等待回覆時按空白鍵或方向鍵會觸發播放器快捷鍵，回覆後也要再點一次輸入框；`readonly` 保留焦點）；（任務 1.7）`ai-input` 加 `ref="inputRef"`，`sendQuestion` 在 `isSending.value = true` 之後、第一個 `await` 之前同步呼叫 `inputRef.value?.focus()`，涵蓋點 `ai-send` 與以 Tab 移到 `ai-send` 按 Enter（焦點在按鈕上，按鈕停用後會掉到 body），不以視窗寬度分支；顯示 `<div data-testid="ai-thinking">AI 助教思考中...</div>`；發問中按 Enter 不送出 |
| 重設 | 點擊 `ai-new-chat`，或 `videoName` 改變：訊息回到只有問候語、`session_id` 設為 `null`、清空輸入、發問中狀態解除、離開歷史檢視；以序號計數器丟棄重設前送出的請求回應 |
| 保留 | 面板只是被隱藏時（父層 `v-show`），訊息與 `session_id` 不變 |
| 歷史檢視 | 點擊 `ai-history-toggle` 切換；歷史檢視時對話區與輸入列隱藏（`v-show`，不卸載），改顯示 `<div data-testid="ai-history">`，內有 `<button type="button" data-testid="ai-history-back">返回對話</button>` |
| 歷史請求 | 每次進入歷史檢視都送出 `post('/ai-talk/history', payload)`；`payload = { video_name: videoName, page: 1, per_page: 100 }`，`Number.parseInt(String(courseSeq).split('_')[0], 10)` 為有限數字時加上 `course_seq` |
| 歷史解析 | 與 `AiHistoryTab.vue` 相同：`error_code === 0` 且有 `data` 時，`data` 是陣列就直接用，否則用 `data.list ?? []`；`role_text === 'student'` 或 `role === 0` 為學生，其餘為 AI；內容取 `context ?? ''`。`error_code !== 0` 視為失敗 |
| 歷史呈現 | 每則 `<div data-testid="ai-history-item">`，學生加 `is-user`、AI 加 `is-assistant`，AI 內容同樣以 markdown 呈現 |
| 歷史狀態 | 載入中 `<div data-testid="ai-history-loading">`（ProgressSpinner）；空資料 `<div data-testid="ai-history-empty">本課堂還沒有問答紀錄</div>`；失敗 `<div data-testid="ai-history-error">讀取失敗，請稍後再試</div>` 加 `<button type="button" data-testid="ai-history-retry">重試</button>`（重新送出歷史請求） |
| 歷史過期 | 以序號計數器丟棄過期回應：離開歷史檢視、`videoName` 改變、重試之後，先前的歷史回應不得改變畫面 |
| 捲動 | 對話區的捲動容器加 `data-testid="ai-chat"`（任務 1.6）；新訊息加入後捲到對話區底部（沿用現行 `scrollToBottom`）；`uiStore.isAiPanelOpen` 由假變真時也捲到底部（任務 1.6：面板隱藏期間收到的回覆） |
| 關閉後的焦點（任務 1.6、1.7） | 按 `ai-close` 呼叫 `uiStore.closeAiPanel()` 後，`nextTick` 以 `focus({ preventScroll: true })` 把焦點交給頂部列的 `[data-testid="topbar-ai"]`，不改變頁面捲動位置（任務 1.7：看課頁的頂部列不固定，窄螢幕開啟面板時頁面已捲到面板、按鈕在畫面外，預設的 `focus()` 會把頁面瞬間捲回頂端；`app/layouts/default.vue` 的抽屜是覆蓋層，沒有這個問題，所以不比照它）；按鈕不存在或 `display: none` 時略過 |
| 排版 | 填滿父層高度：標題列、內容區（`flex: 1; min-height: 0; overflow-y: auto`）、輸入列。不使用 `Teleport`、`position: fixed`、`backdrop-filter`、`z-index` |
| 配色 | 全部使用 token；學生泡泡底 `--c-primary`、文字 `--c-text-inverse`；AI 泡泡底 `--c-bg`；發送按鈕 `--c-accent`；科目標籤 `--c-ai-light` 底、`--c-ai` 字 |

- [ ] **Step 1：** 讀 `AiAssistantModal.vue` 的 `<script>`，確認發問、`session_id`、`marked`、`scrollToBottom` 的現行寫法。
- [ ] **Step 2：** 建立 `AiAssistantPanel.vue`，符合上方契約表的每一列。
- [ ] **Step 3：** 刪除 `AiAssistantModal.vue`。執行 `grep -rn "AiAssistantModal" app`，預期只剩 `app/pages/courses/[classId]/[id].vue`（由單元 1A 同時移除）或沒有輸出。
- [ ] **Step 4：** 執行 `node_modules/.bin/eslint app/components/player/AiAssistantPanel.vue`，預期 0 個錯誤。
- [ ] **Step 5：** 依標準格式回報。

**Out of scope：** `[id].vue`、`PlayerSidePanel.vue`、`AiHistoryTab.vue`、`app/types/**`、任何測試檔。不修改 `marked` 的使用方式以外的任何 markdown 處理（`v-html` 的來源與現行相同）。

### Task 1.3：頂部列的 AI助教 按鈕（單元 1C，ui-tweaks / sonnet）

**Files:**
- Modify: `app/components/shell/AppTopbar.vue`

**May read（不得修改）:** `app/stores/ui.ts`、`app/assets/styles/tokens.scss`、`app/layouts/default.vue`（`isPlayerRoute` 的寫法）。

**Interfaces:**
- Consumes：`useUiStore()` 的 `isAiPanelOpen`、`toggleAiPanel()`；`useRoute()`
- Produces：

| 項目 | 契約 |
|---|---|
| 顯示條件 | `const isPlayerRoute = computed(() => route.path.startsWith('/courses/'))`；為真時才渲染 |
| 元素 | `<button type="button" data-testid="topbar-ai" class="topbar-ai" aria-label="AI助教" title="AI助教" :aria-pressed="uiStore.isAiPanelOpen ? 'true' : 'false'" @click="uiStore.toggleAiPanel()">`，內含 `<i class="pi pi-sparkles" aria-hidden="true" />` 與 `<span class="topbar-ai__text">AI助教</span>` |
| 位置 | `.topbar-actions` 內的第一個元素（`<SpeedTest />` 之前），也就是科目選單右側、測速左側 |
| 樣式 | 底色 `var(--c-ai)`、文字 `var(--c-text-inverse)`、圓角 `var(--r-sm)`、高度 2.25rem；`aria-pressed="true"` 時加上 `box-shadow: inset 0 0 0 2px rgba(var(--c-primary-rgb), 0.35)`；`:focus-visible` 外框同 `.topbar-btn` |
| 手機（≤ 768px） | `.topbar-ai__text` 隱藏，只剩圖示，點擊區至少 40×40px |

- [ ] **Step 1：** 依上表修改 `AppTopbar.vue`。其他按鈕、`data-testid`、邏輯不得更動。
- [ ] **Step 2：** 執行 `node_modules/.bin/eslint app/components/shell/AppTopbar.vue`，預期 0 個錯誤。
- [ ] **Step 3：** 依標準格式回報。

**Out of scope：** `AppTopbar.vue` 中與 AI助教 按鈕無關的部分、其他 shell 元件、測試檔。

### Task 1.4：波 1 測試（單元 1D，test-writer / sonnet）

**Files:**
- Create: `tests/unit/components/PlayerToolArea.test.ts`、`tests/unit/components/PlayerSidePanel.test.ts`、`tests/unit/components/AiAssistantPanel.test.ts`、`tests/unit/pages/playerLayout.test.ts`
- Modify: `tests/unit/stores/ui.test.ts`（只新增測試）、`tests/unit/components/AppTopbar.test.ts`（只新增測試與必要的 `useRoute` mock）、`tests/unit/pages/courseQualitySwitch.test.ts`（只改 mock 清單）、`tests/unit/layouts/defaultLayout.test.ts`（只新增一個測試）

**May read（不得修改）:** 本計畫的任務 0.1、1.1、1.2、1.3（契約）、`app/stores/ui.ts`、`tests/unit/components/AnnouncementsDialog.test.ts`（`mockNuxtImport('useRoute', …)` 與序號計數器的測法）、`tests/unit/components/CourseOutline.test.ts`（`deferred()` 的寫法）、`tests/unit/pages/courseQualitySwitch.test.ts`（播放頁的 mock 組合）。實作檔由其他單元同時撰寫，可能尚未存在；測試只依契約撰寫，不得為了讓測試通過而調整契約。

寫法慣例：`vi.mock('~/composables/useBackendApi', …)` 模擬後端；每個測試前 `setActivePinia(createPinia())`；元件用 `mount` 或 `mountSuspended`；子元件（`CourseOutline`、`QuizPlayer`、`NoteTaker`、`SubtitleHelper`、`CourseDescription`、`CourseStructure`、`AiAssistantPanel`）在測試父層元件時以 `vi.mock` 換成帶 `name` 與 props／emits 宣告的 stub；測試描述使用繁體中文。

必須涵蓋的案例：

| 檔案 | 案例 → 預期 |
|---|---|
| `ui.test.ts`（新增） | 初始 `isAiPanelOpen` 為假；`openAiPanel()` 後為真；`closeAiPanel()` 後為假；`toggleAiPanel()` 兩次後回到假；以 `createPinia().use(createPersistedState())`（`pinia-plugin-persistedstate`）建立 store，`openAiPanel()` 與 `isSidebarCollapsed = true` 後 `localStorage.getItem('ui')` 解析出的物件有 `isSidebarCollapsed` 但沒有 `isAiPanelOpen`（若此寫法在 nuxt 測試環境無法運作，改以 `node:fs` 讀取 `app/stores/ui.ts` 原始碼，斷言 `persist` 的 `pick` 恰為 `['isSidebarCollapsed']`，並在回報的 Assumptions 說明） |
| `defaultLayout.test.ts`（新增一個） | 路徑為 `/courses/1001/SUB-A` 且非劇院模式時，`main.layout-main` 有 `fluid-width`；路徑改為 `/myCourses` 後沒有。既有案例照樣通過 |
| `PlayerToolArea.test.ts` | 預設 `tool-panel` 不可見、三顆按鈕 `aria-pressed="false"`、沒有任何 `tool-content-*`；點 `tool-btn-notes` → `tool-panel` 可見、標題「電子筆記」、`tool-btn-notes` 有 `is-active` 與 `aria-pressed="true"`、根元素有 `has-open-tool`；再點一次 → 面板不可見；點 `tool-btn-quiz` 再點 `tool-btn-outline` → 標題「重點摘要」，`tool-content-quiz` 仍存在但不可見；點 `tool-panel-close` → 面板不可見，`tool-content-*` 仍存在；**筆記草稿保留**：開啟電子筆記、關閉、再開啟 → `NoteTaker` stub 是同一個元件實例（掛載次數為 1）；`hideTools` 為真 → 沒有 `tool-buttons`、面板不可見；`hideTools` 從真變回假 → 原本開啟的工具重新可見；`NoteTaker` stub emit `jump(42, 'x')` → 元件 emit `jump` 的參數為 `[42]`；props 正確轉交給三個子元件；插槽內容有渲染 |
| `PlayerSidePanel.test.ts` | 預設 `side-tab-lessons` 為 `aria-selected="true"`、`side-content-lessons` 可見，沒有 `side-content-subtitles`、`side-content-materials`；點 `side-tab-materials` → `side-content-materials` 可見、`CourseDescription` stub 收到 `videoName` 等於 `activeVideoFile`；再點 `side-tab-lessons` → `side-content-materials` 仍存在但不可見；`CourseStructure` stub emit `navigate('V2')` 與 `toggle-favorite('V3')` → 元件以相同參數轉發；`favoriteLoading` 轉成 `CourseStructure` 的 `loading`；`SubtitleHelper` stub emit `jump(7)` → 元件 emit `jump(7)`；`locked` 為真 → `side-content-lessons` 有 `is-locked`；點 `side-panel-toggle` → emit `update:collapsed` 為 `[true]`，`collapsed` 為真時 `aria-label` 為「展開面板」、根元素有 `is-collapsed`；`uiStore.openAiPanel()` → `side-ai` 可見、`side-tabs-area` 不可見、`AiAssistantPanel` stub 收到 `videoName`、`courseSeq`、`subjectName`；先選「字幕」再開啟後關閉 AI 面板 → 回到 `side-tab-subtitles` 選中；**AI 對話保留**：開啟、關閉、再開啟 → `AiAssistantPanel` stub 掛載次數為 1；`collapsed` 為真時 `openAiPanel()` → emit `update:collapsed` 為 `[false]`；`collapsed` 為假時 `openAiPanel()` → 沒有 emit `update:collapsed`；`window.matchMedia` 模擬為 `(max-width: 1023px)` 符合時，`openAiPanel()` 後根元素的 `scrollIntoView` 被呼叫一次，不符合時不呼叫 |
| `AiAssistantPanel.test.ts` | 初始只有一則 `ai-message`（`is-assistant`，問候語）；輸入「問題一」點 `ai-send` → `post` 被呼叫一次，參數為 `'/ai-talk/ask'`、`{ video_name: 'V1', course_seq: '100', question: '問題一', session_id: null }`、`{ timeout: API_TIMEOUT.ai }`；回應 `{ data: { error_code: 0, data: { answer: '答案', session_id: 'S1' } } }` → 出現 `is-user`「問題一」與 `is-assistant`「答案」；第二次發問的 `session_id` 為 `'S1'`；只輸入空白不送出；**輸入法**：在 `ai-input` 觸發 `keydown`（`key: 'Enter'`、`isComposing: true`）不送出，`isComposing: false` 送出；發問中 `ai-thinking` 存在、`ai-send` 停用、再按 Enter 不會送第二次；回應 `error_code: 1` 或 `post` 拒絕 → 出現「抱歉，請稍後再嘗試發問。」；點 `ai-new-chat` → 回到只有問候語、下一次發問的 `session_id` 為 `null`；**過期回應**：發問後（以 `deferred()` 暫停）改 `videoName` 為 'V2'，再讓回應完成 → 畫面只有問候語、沒有 `ai-thinking`；點 `ai-close` → `uiStore.isAiPanelOpen` 為假；點 `ai-history-toggle` → `post` 以 `'/ai-talk/history'` 與 `{ video_name: 'V1', page: 1, per_page: 100, course_seq: 100 }` 呼叫，載入中有 `ai-history-loading`；`courseSeq` 為 `'abc'` 時 payload 沒有 `course_seq`；`courseSeq` 為 `'123_9'` 時 `course_seq` 為 123；回應 `data` 為陣列與 `{ list }` 兩種形式都能顯示 `ai-history-item`，`role_text: 'student'` 與 `role: 0` 為 `is-user`；空陣列 → `ai-history-empty`；`error_code: 1` 或拒絕 → `ai-history-error`，點 `ai-history-retry` → 再送一次請求，成功後顯示項目；**歷史過期**：進入歷史（回應暫停）→ 點 `ai-history-back` → 讓回應完成 → 再進入歷史時顯示的是第二次請求的結果；點 `ai-history-back` → 對話內容與進入歷史前相同 |
| `AppTopbar.test.ts`（新增） | 以 `mockNuxtImport('useRoute', …)` 提供可變的 `path`：`/myCourses` 時沒有 `topbar-ai`；`/courses/100/SUBJ` 時有 `topbar-ai`；點擊後 `uiStore.isAiPanelOpen` 為真且 `aria-pressed="true"`，再點一次為假；`topbar-ai` 位於 `.topbar-actions` 的第一個子元素。既有案例必須照樣通過 |
| `courseQualitySwitch.test.ts`（只改 mock） | `vi.mock('~/components/player/AiAssistantModal.vue', heavyStub)` 改為 `vi.mock('~/components/player/AiAssistantPanel.vue', heavyStub)`；其他 mock 與既有案例不變（`CourseStructure` 的 stub 仍由 `findComponent({ name: 'CourseStructure' })` 找到，`PlayerSidePanel` 是真實元件並轉發 `navigate`） |
| `playerLayout.test.ts` | 沿用 `courseQualitySwitch.test.ts` 的 mock 組合（`BaseVideoPlayer`、`CourseStructure`、各工具元件、`AiAssistantPanel`、`useBackendApi`、`axios`、`useSubtitles`）掛載播放頁：有 `player-tool-area` 與 `player-side-panel`；沒有 `.now-playing-bar`、`.ai-ask-banner`、`.content-tabs`；`useState('theater-mode')` 為真時 `PlayerToolArea` 收到 `hideTools` 為真、`player-side-panel` 不可見；`BaseVideoPlayer` stub emit `toggle-fake-fullscreen` 後 `hideTools` 為真；劇院模式為真時 `uiStore.openAiPanel()` → `theater-mode` 變為假；`PlayerSidePanel` 收到的 `locked` 等於影片載入中狀態（切換課堂期間為真）；點 `side-panel-toggle` 後 `player-side-panel` 有 `is-collapsed`；頁面卸載後 `uiStore.isAiPanelOpen` 為假 |

- [ ] **Step 1：** 依上表撰寫四個新測試檔與三個既有檔的修改。
- [ ] **Step 2：** 執行 `node_modules/.bin/vitest run tests/unit/stores/ui.test.ts`。只依賴波 0 已提交的程式碼，預期全部通過。
- [ ] **Step 3：** 其餘測試依賴同一波的實作，可能尚未存在。能跑就跑並回報結果；因實作檔不存在而失敗的，在 Open items 列出檔名。不得為了通過而放寬斷言。
- [ ] **Step 4：** 依標準格式回報。契約有無法測試或互相矛盾之處，在 Contract issues 回報。

**Out of scope：** `app/` 下的任何檔案、既有測試的既有案例（`courseQualitySwitch.test.ts` 只改那一行 mock）。

### Task 1.5：波 1 合併驗證與提交（主代理）

- [ ] **Step 1：** `git status --short` 與 `git diff --stat`。確認變更恰好是任務 1.1–1.4 列出的檔案；`AiAssistantModal.vue` 已刪除；`ui.ts`、工具元件（`CourseOutline` 等六個）、`AiHistoryTab.vue` 沒有變更。一個檔案被兩個單元修改視為越界：還原較小的變更並重新派發。
- [ ] **Step 2：** 確認 `BaseVideoPlayer.vue` 的 diff 只有抽屜按鈕的刪除（`git diff app/components/player/BaseVideoPlayer.vue` 中沒有新增的行，只有刪除）；`default.vue` 的 diff 只有一行。
- [ ] **Step 3：** 派 quick-tasks（haiku）依序執行整個專案的 `node_modules/.bin/eslint .`、`node_modules/.bin/vitest run`。預期：lint 0 個錯誤；測試全部通過（波 0 前的基準：46 個測試檔、677 個測試全部通過；lint 0 個錯誤、214 個既有警告。本波新增後測試檔與測試數應多於此數，警告數不得增加）。實作與測試不一致時，由主代理判斷是哪一方偏離契約，把修正派回該單元的擁有者；同一單元連續兩次失敗就縮小範圍或升一級模型。
- [ ] **Step 4：** 確認契約沒有被改名或變更簽章：逐列比對任務 1.1–1.3 的 props、emits、`data-testid`。
- [ ] **Step 5：** 並行派發 code-reviewer（sonnet）與 deep-reviewer（opus，本波新增共用元件、跨 player、shell、layout 三個模組）審查合併後的 diff。deep-reviewer 的重點：
  - `.layout-main` 到 `.video-player-wrapper` 之間是否有任何元素違反堆疊層限制；模擬全螢幕的規則是否仍套用在插槽內的 `.video-player-wrapper`（scoped 樣式對插槽內容有效）。
  - `[id].vue` 的 `<script>` diff 是否只有任務 1.1 Step 5 列出的修改。
  - AI 面板的 `v-html` 來源是否與現行相同（`marked` 轉換後端回覆），沒有新增其他來源。
  - 工具面板與 AI 面板是否確實以 `v-show` 保留，沒有在切換時卸載。
- [ ] **Step 6：** 分類審查意見：明顯誤判的排除，確定要修的派回對應的單元，其餘回報給使用者。
- [ ] **Step 7：** 檢查無金鑰後提交

```bash
git add app/components/player/PlayerToolArea.vue app/components/player/PlayerSidePanel.vue \
  app/components/player/AiAssistantPanel.vue app/components/player/AiAssistantModal.vue \
  app/components/player/BaseVideoPlayer.vue app/components/player/NoteTaker.vue \
  "app/pages/courses/[classId]/[id].vue" app/layouts/default.vue \
  app/components/shell/AppTopbar.vue tests/unit
git commit -m "feat: player relayout with tool overlay, side panel and AI assistant panel"
```

- [ ] **Step 8：** 請使用者在自己的瀏覽器執行手動檢查 P1–P10（見文末「手動檢查」；P3 的配色與 P10 的課堂標記色要等波 2 才會到位，本次只看版面與行為），等結果回來再開始波 2；失敗的項目以後續提交修正。

### Task 1.6：波 1 修正輪（合併驗證後加入）

合併驗證的 lint 與測試全部通過（lint 0 個錯誤、200 個警告；50 個測試檔、865 個測試）。三份審查（code-reviewer 兩份、deep-reviewer 一份）的 medium 以上意見經對抗驗證後，下列項目要修；契約的變更已寫入任務 1.1、1.2 與規格（標示「任務 1.6」）。三個單元並行，寫入範圍互不重疊。

| 單元 | 擁有的檔案 | 修正 |
|---|---|---|
| 1A-fix（implementer / sonnet） | `app/pages/courses/[classId]/[id].vue`、`app/components/player/PlayerToolArea.vue`、`app/components/player/PlayerSidePanel.vue`、`app/layouts/default.vue` | 播放器固定 16:9（非 16:9 影片超出影片格、蓋住工具按鈕）；看課頁頂部列 `z-index: auto`（頂部列蓋住手機的設定選單）；進入劇院模式時收起 AI 面板（AI 面板開著進劇院後，第一次按 AI助教 沒反應）；手機切換課堂捲回頂端；桌面筆記跳轉後關閉工具面板；過時註解 |
| 1B-fix（implementer / sonnet） | `app/components/player/AiAssistantPanel.vue` | 發問中輸入框改為 `readonly`；對話區加 `data-testid="ai-chat"`；面板重新開啟時捲到底部；× 後焦點回到頂部列按鈕；template 中四行超過寬度 100 |
| 1D-fix（test-writer / sonnet） | 本波的 8 個測試檔，與新增的 `tests/unit/styles/playerStacking.test.ts` | 下表 |

| 檔案 | 案例 → 預期 |
|---|---|
| `playerLayout.test.ts` | 改寫「劇院模式中關閉 AI 面板：維持劇院模式」：AI 面板開著時進入劇院模式 → `isAiPanelOpen` 變為假、劇院維持；再 `toggleAiPanel()` → `isAiPanelOpen` 為真、`theater-mode` 為假、`side-ai` 與 `player-side-panel` 可見。「AI 面板已開再進劇院」的案例加上 `isAiPanelOpen` 為假的斷言。AI 面板關著時進入劇院模式 → `isAiPanelOpen` 維持假 |
| `PlayerToolArea.test.ts` | `matchMedia('(max-width: 1023px)')` 不符合時，`NoteTaker` stub 發出 `jump(42)` → 元件 emit `jump` 為 `[42]`，之後 `tool-panel` 不可見、`tool-content-notes` 仍存在、`tool-btn-notes` 的 `aria-pressed="false"` 且為 `document.activeElement`；符合時面板維持可見 |
| `PlayerSidePanel.test.ts` | 窄螢幕時 `CourseStructure` stub 發出 `navigate('V2')`（`activeVideoFile` 為 `'V1'`）→ 仍 emit `navigate` 且 `window.scrollTo` 以 `{ top: 0, behavior: 'smooth' }` 呼叫一次；桌面不呼叫；窄螢幕發出 `navigate('V1')`（目前課堂）不呼叫。`matchMedia` 的 `change` 監聽：把替身的 `addEventListener` 收到的 listener 存起來；`collapsed` 為真、`matches` 為假掛載 → `side-tabs-area` 不可見 → 呼叫 listener `{ matches: true }` → 可見 → `{ matches: false }` → 再不可見；卸載後 `removeEventListener` 以同一個函式被呼叫。「AI 面板開啟時 ☰ 仍然可見」改名為「AI 面板開啟時 ☰ 仍在 DOM 中（桌面版由 CSS 隱藏）」 |
| `AiAssistantPanel.test.ts` | 發問中 `ai-input` 有 `readonly`、沒有 `disabled`，`ai-send` 為 `disabled`；回覆後兩者都解除；發問中按 Enter 不送第二次（沿用）。捲動：斷言 `[data-testid="ai-chat"]` 元素的 `scrollTop` 等於 `scrollHeight`，取代「任一祖先」的寫法。`isAiPanelOpen` 由假變真時 `ai-chat` 捲到底部。按 `ai-close` 後焦點在 `document.body` 上預先放好的 `<button data-testid="topbar-ai">`；沒有該按鈕時不拋錯。刪除「面板只是被父層隱藏再顯示」那個直接改 `style.display` 的案例（保留 `PlayerSidePanel.test.ts` 的掛載次數守門）。歷史檢視中學生項目的內容 `<b>粗體</b>` 以純文字顯示（該項目內沒有 `b` 元素、文字含字面標籤） |
| `tests/unit/styles/playerStacking.test.ts`（新增） | 用 `node:fs` 讀 `app/layouts/default.vue`、`app/pages/courses/[classId]/[id].vue`、`app/components/player/PlayerToolArea.vue` 的 `<style>`，解析巢狀規則（含 `&`、媒體查詢、`:deep()`）：選擇器最後一段含 `.app-shell`、`.shell-column`、`.layout-main`、`.player-page`、`.player-layout`、`.player-tool-area`、`.tool-stage` 的規則，不得宣告 `z-index`（`auto` 除外）、`transform`、`filter`、`backdrop-filter`、`perspective`、`contain`、`container-type`、`will-change`、`overflow`、`overflow-x`、`overflow-y`、`isolation`（`auto` 除外）、`opacity`、`mix-blend-mode`、`clip-path`、`mask`；`.app-shell.is-player-route :deep(.app-topbar)` 的規則宣告 `position: static` 與 `z-index: auto` |

- [ ] **Step 1：** 主代理把契約變更寫入計畫與規格並提交（只提交這兩個文件）。
- [ ] **Step 2：** 並行派發 1A-fix、1B-fix、1D-fix，各附完整的單元規格。
- [ ] **Step 3：** 重新做合併驗證：越界檢查；quick-tasks 執行全專案 lint 與全部測試；code-reviewer 與 deep-reviewer 審查修正的 diff（deep-reviewer 在 headless 瀏覽器確認 4:3 影片與模擬全螢幕的幾何）。
- [ ] **Step 4：** 通過後依任務 1.5 Step 7 提交，另加 `tests/unit/styles/playerStacking.test.ts`。

不在本輪處理、回報給使用者：大螢幕一般模式的字幕隨播放器等比放大（接受；字幕縮放的設計本來就是播放器越大字越大，舊版劇院模式也是如此；波 2 更新 `BaseVideoPlayer.vue` 的註解）；手機 375px 以下倍速子選單的頂端超出畫面（影片位置上移所致，需要改 `BaseVideoPlayer.vue` 的選單高度）；AI助教按鈕與發送按鈕的文字對比、AI助教按鈕沒有 hover 樣式（契約配色）。

### Task 1.7：波 1 第二輪修正（修正輪驗證後加入）

修正輪的合併驗證：lint 0 個錯誤、200 個警告；51 個測試檔、927 個測試全部通過。code-reviewer 與 deep-reviewer 的 medium 以上意見經對抗驗證（真的 PrimeVue 元件、headless Chrome）後，下列項目要修。筆記編輯是修正輪造成的退步：任務 1.6 讓桌面的 `jump` 關閉工具面板，而 `NoteTaker` 編輯區的點擊會冒泡成 `jump`，桌面因此無法用滑鼠編輯筆記。其餘兩項是任務 1.6 的契約沒有涵蓋的路徑。契約的變更已寫入任務 1.1、1.2 與規格（標示「任務 1.7」）。三個單元並行，寫入範圍互不重疊。

| 單元 | 擁有的檔案 |
|---|---|
| 1A-fix2（implementer / sonnet） | `app/components/player/NoteTaker.vue`、`app/pages/courses/[classId]/[id].vue`、`app/components/player/PlayerSidePanel.vue` |
| 1B-fix2（implementer / sonnet） | `app/components/player/AiAssistantPanel.vue` |
| 1D-fix2（test-writer / sonnet） | `tests/unit/components/AiAssistantPanel.test.ts`、`tests/unit/components/PlayerToolArea.test.ts`、`tests/unit/pages/playerLayout.test.ts`、`tests/unit/styles/playerStacking.test.ts`，新增 `tests/unit/components/NoteTaker.test.ts` |

| 檔案 | 修改 |
|---|---|
| `NoteTaker.vue` | (1) 編輯區 `<div class="edit-mode">` 改為 `<div class="edit-mode" @click.stop>`，編輯區內的點擊（時間欄位、內容、儲存、取消，包括以鍵盤啟動按鈕產生的 click）不冒泡到 `.note-item`。只靠下一項的判斷不夠：「取消」的處理器先同步把 `editingNoteId` 設為 `null`，click 冒泡到 `.note-item` 時判斷已經成立。(2) `.note-item` 的 `@click="emit('jump', note.seconds)"` 改為 `@click="handleNoteClick(note)"`，新增 `const handleNoteClick = (note: Note) => { if (editingNoteId.value === note.id) return; emit('jump', note.seconds) }`（多行寫法，上方註解說明：編輯中的筆記點到外框內距時不跳轉，編輯區內的點擊由 `.edit-mode` 的 `.stop` 擋下）。其他部分不改；色碼是波 2 單元 2B 的範圍 |
| `[id].vue` | `<PlayerSidePanel>` 的 `:locked="videoLoading"` 改為 `:locked="videoLoading \|\| isSwitchingVideo"`（見任務 1.1 Step 4 的說明）。其他一行不動；16:9 規則維持任務 1.6 的寫法 |
| `PlayerSidePanel.vue` | 只改群組註解 `// 子元件事件原樣轉發（只轉交第一個參數）`，改為 `// 子元件事件轉發（只轉交第一個參數）；forwardNavigate 另在窄螢幕切換課堂時捲回頂端` |
| `AiAssistantPanel.vue` | (1) 送出後的焦點：見任務 1.2「發問中」一列（`ref="inputRef"`；`isSending.value = true` 之後、第一個 `await` 之前同步呼叫 `inputRef.value?.focus()`）。(2) `handleClose` 的 `aiButton.focus()` 改為 `aiButton.focus({ preventScroll: true })`，上方註解改寫，拿掉「寫法比照 layouts/default.vue 抽屜」，說明見任務 1.2「關閉後的焦點」一列。(3) 刪除 `.ai-panel__input` 內不會再觸發的 `&:disabled { … }`（輸入框不再停用）。(4) `ai-subject-tag` 的 `<span>` 開頭標籤收成一行 `<span data-testid="ai-subject-tag" class="ai-panel__tag" :title="subjectName">`，內容與結尾標籤不變 |

| 測試檔 | 案例 → 預期 |
|---|---|
| `NoteTaker.test.ts`（新增） | 掛載真的 `NoteTaker`（不 stub；`vi.mock('~/composables/useBackendApi', …)` 模擬筆記清單，寫法參考 `MyNotesTab.test.ts`、`CourseOutline.test.ts`），載入兩則筆記。非編輯模式點 `.note-item` → emit `jump` 為 `[[該則秒數]]`；點鉛筆（`.edit-btn`）→ 進入編輯、沒有 emit `jump`；編輯中點內容的 textarea、時間欄位、「儲存」、「取消」→ 都沒有 emit `jump`（「取消」是有鑑別力的案例：只靠 `editingNoteId` 的判斷時會失敗）；編輯中直接對該則 `.note-item` 元素本身觸發 click → 沒有 emit `jump`；另一則非編輯中的筆記仍會 emit `jump` |
| `AiAssistantPanel.test.ts` | (a) 點「發送」後的焦點：輸入問題，先 `sendEl().focus()` 再 `trigger('click')`（回應以 `deferred()` 暫停）→ `document.activeElement` 是 `inputEl()`；回應完成後仍是 `inputEl()`。先對按鈕呼叫 `focus()`，是為了重現真實瀏覽器點「發送」時焦點在按鈕上的情況（happy-dom 的 click 不會移動焦點）。(b) `ai-close`：對 `topbar-ai` 按鈕 `vi.spyOn(button, 'focus')`，關閉後 `toHaveBeenCalledWith({ preventScroll: true })`，保留既有的 `activeElement` 斷言。(c) 「topbar-ai 按鈕是 display: none（例如手機版頂部列把它藏起來）時略過…」改名為「topbar-ai 按鈕是 display: none 時略過（防禦性分支），不把焦點交給看不見的按鈕」（手機版只隱藏按鈕文字，按鈕仍可見）。(d) 發問結束後的 `expect(inputEl().disabled).toBe(false)` 一律改為 `expect(inputEl().readOnly).toBe(false)`；`disabled` 的斷言只留在「發問中狀態」案例 |
| `PlayerToolArea.test.ts` | 桌面（`matchMedia` 不符合）：先開電子筆記讓 `NoteTaker` 掛載，再切到隨堂測驗，`NoteTaker` stub 發出 `jump(42)` → 元件 emit `jump` 為 `[42]`，`tool-panel` 仍可見、標題「隨堂測驗」 |
| `playerLayout.test.ts` | 「PlayerSidePanel 的 locked 等於影片載入中狀態…」改名為「…等於切換課堂中或影片載入中」；新增：`POST /play-record/save` 以 `deferred()` 暫停時發出 `navigate('V2')` → `locked` 為真、`side-content-lessons` 有 `is-locked`（此時 `/vod/gen-link` 尚未送出）；讓儲存與切換完成 → `locked` 為假。另加結構斷言：模擬全螢幕時外層 `.player-page` 有 `fake-fullscreen-mode`，內層 `.player-page` 是它的直接子元素（16:9 規則的選擇器依賴這個結構） |
| `playerStacking.test.ts` | (a) `TARGET_CLASSES` 加入 `player-main`（`[id].vue` 掛在 `PlayerToolArea` 根元素上的類別；目前沒有樣式規則，不加入每個檔案「至少命中」的清單）。(b) `FORBIDDEN_PROPS` 加入 `translate`、`rotate`、`scale`、`offset-path`、`view-transition-name`、`mask-image`、`mask-border`、`content-visibility`。(c) `position` 為 `sticky` 或 `fixed` 視為違規（本身就會建立堆疊層）；`static`、`relative`、`absolute` 允許。(b)、(c) 各加自我測試案例。(d) `[id].vue` 有選擇器為 `.player-page:not(.fake-fullscreen-mode) > .player-page .video-player-wrapper :deep(.video-js.vjs-fluid:not(.vjs-fullscreen))` 的規則，宣告 `height: auto !important`、`padding-top: 0 !important`、`aspect-ratio: 16 / 9` |

- [ ] **Step 1：** 主代理把契約變更寫入計畫與規格並提交（只提交這兩個文件），再為本輪會修改的檔案重新快照。
- [ ] **Step 2：** 並行派發 1A-fix2、1B-fix2、1D-fix2，各附完整的單元規格。
- [ ] **Step 3：** 重新做合併驗證：與新快照比對的越界檢查；quick-tasks 執行全專案 lint 與全部測試；code-reviewer 審查本輪的 diff；deep-reviewer 以上一輪留下的真實元件重現工具（scratchpad 的 `f1-adv`、`d1-verify`、`f2-verify`、`f1-focus`）對修正後的檔案重跑。
- [ ] **Step 4：** 通過後依任務 1.5 Step 7 提交（已加入 `NoteTaker.vue`；新的測試檔在 `tests/unit` 內）。

不在本輪處理、回報給使用者：倍速子選單在 390×844 時標題列（返回）完全在畫面上方之外、0.75x 只露出一部分，360×780 兩者都看不到（不只 375px 以下；需要改 `BaseVideoPlayer.vue` 的選單高度，例如限制在播放器高度內並可捲動，另案）；非 16:9 影片的浮水印可能部分落在黑邊（規格列為接受的取捨）；`NARROW_QUERY` 在兩個元件各自定義（重構，之後再整理）。

第二輪的合併驗證：lint 0 個錯誤、200 個警告；52 個測試檔、976 個測試全部通過。code-reviewer 與 deep-reviewer（真的 PrimeVue 元件與 `AiAssistantPanel`，Chrome 155 與 Chromium 153）確認每一項修正生效、沒有退步，只提出 low 與 nit。提交前另修三項，由兩個單元並行：

| 單元 | 擁有的檔案 | 修改 |
|---|---|---|
| 1A-fix3（implementer / sonnet） | `app/components/player/PlayerSidePanel.vue` | `locked` prop 的註解「切換課堂期間鎖定課堂分頁（播放頁傳入影片載入中狀態）」改為「切換課堂期間鎖定課堂分頁（播放頁傳入切換課堂中或影片載入中）」；其他一行不動 |
| 1D-fix3（test-writer / sonnet） | `tests/unit/components/AiAssistantPanel.test.ts`、`tests/unit/styles/playerStacking.test.ts` | `AiAssistantPanel.test.ts`「送出後的焦點」開頭的註解改為：先對按鈕呼叫 `focus()`，是為了重現真實瀏覽器點「發送」（或以 Tab 移到「發送」按 Enter）時焦點在按鈕上的情況（happy-dom 的 click 不會移動焦點）；案例不變。`playerStacking.test.ts` 的 `FORBIDDEN_PROPS` 加入 `container`（簡寫也會設定 `container-type`），並在自我測試的違規清單各加一筆 |

編輯中的筆記仍顯示可點擊的游標與 hover 底色：併入波 2 單元 2B（任務 2.2 Step 2）與 2D。

---

## 波 2：換色（四個單元並行）

單元 2A–2C 的執行者是 **ui-tweaks（sonnet）**，單元 2D 是 **test-writer（sonnet）**。

**換色共用規則**（2A–2C 每份派發都附上）

- May read（不得修改）：`app/assets/styles/tokens.scss`（檔頭註解是對應規則）、`tailwind.config.ts`、`app/theme/preset.ts`、規格的「配色」一節。
- 依用途判斷，不是依色碼逐一替換。`<style>` 內用 `var(--c-*)`；半透明用 `rgba(var(--c-*-rgb), 透明度)`，透明度沿用原值；不使用 `color-mix()`。範本的 Tailwind 色彩 class 用 `tailwind.config.ts` 的色名。
- 規格「配色」表的對應：品牌橘按鈕與選中樣式 → `--c-primary`（強調 `--c-accent`）；目前播放的課堂 → 底色 `--c-highlight-light`、左邊框 `--c-highlight`；進度條填色 → `--c-highlight`、百分比文字 → `--c-highlight-dark`；目前字幕、自動尋找開啟中 → `--c-highlight` 標記、文字 `--c-highlight-dark`；收藏愛心 → `--c-danger`；正確、錯誤、警告 → `--c-success*`、`--c-danger*`、`--c-warning*`；灰階 → `--c-text*`、`--c-border*`、`--c-surface*`、`--c-bg*`。
- PrimeVue 按鈕不用 `severity="warn"`、`severity="success"`；一般動作按鈕不帶 severity。`<Message severity="warn">` 不在此限。
- 陰影優先改用 `var(--sh-*)`，找不到相近的保留原值。圓角只替換數值與 token 相同的值：`3px` → `--r-xs`；`6px`、`0.375rem` → `--r-sm`；`10px` → `--r-md`；`12px`、`0.75rem` → `--r-lg`；`16px`、`1rem` → `--r-xl`；`999px`、`9999px` → `--r-pill`。其他值（例如 `8px`、`0.5rem`、`4px`、`2px`、`50%`）保留原值，與規格 1 的做法相同，不必列入 Assumptions。（任務 1.7 驗證後明確化）
- 只改色彩、圓角、陰影的取值，以及各單元明列的內容變更。不改版面結構、文字、邏輯、事件、API 呼叫；不新增、移除或改名任何 class、`id`、`data-*` 屬性與元素（Tailwind 色彩與圓角 class、各單元明列的變更除外）；不改任何測試檔。
- 判斷不出用途的色碼保留原值，並在 Assumptions 列出「檔案:行號、原值、猶豫的原因」。需要的 token 不存在時，在 Contract issues 回報，不修改 `tokens.scss`。
- 不加任何署名；不執行 `vitest`。

**換色共用驗收**（把 `<FILES>` 換成該單元的檔案清單）

```bash
grep -niE "#(f97316|ea580c|fb923c|fff7ed|ffedd5|f59e0b|d97706)\b|rgba\(249, ?115, ?22|-orange-[0-9]|-amber-[0-9]|color-mix|severity=\"(warn|success)\"" <FILES>
```

預期：沒有輸出（`BaseVideoPlayer.vue` 以外）。另外回報 `grep -noE "#[0-9a-fA-F]{3,8}\b" <FILES>` 剩下的每一筆與保留原因，並執行 `node_modules/.bin/eslint <FILES>`，預期 0 個錯誤。

### Task 2.1：隨堂測驗（單元 2A）

**Files:**
- Modify: `app/components/player/QuizPlayer.vue`

- [ ] **Step 1：** 依共用規則換色（現有 86 個 hex）。
- [ ] **Step 2：** 執行共用驗收，依標準格式回報。

### Task 2.2：筆記與字幕（單元 2B）

**Files:**
- Modify: `app/components/player/NoteTaker.vue`、`app/components/player/SubtitleHelper.vue`

- [ ] **Step 1：** 依共用規則換色（現有 34 + 25 個 hex）。`SubtitleHelper` 的目前字幕（`.subtitle-item.active`）與「自動尋找」開啟中（`.auto-locate-btn.active`）用 `--c-highlight` 標記、文字 `--c-highlight-dark`。
- [ ] **Step 2：**（任務 1.7 驗證後加入）`NoteTaker.vue` 編輯中的筆記不再顯示可點擊的提示（編輯中的點擊已不會跳轉）：`.note-item` 加上 `:class="{ 'is-editing': editingNoteId === note.id }"`（開頭標籤超過寬度 100 時改為一屬性一行）；樣式改為 `.is-editing` 時 `cursor: default` 且沒有 hover 底色，其他筆記不變。這是本單元唯一允許的 class 與 template 變更；`.edit-mode` 的 `@click.stop` 與 `handleNoteClick` 不得更動。
- [ ] **Step 3：** 執行共用驗收，依標準格式回報。

### Task 2.3：課堂清單、重點摘要、教材，與播放器控制列（單元 2C）

**Files:**
- Modify: `app/components/player/CourseStructure.vue`、`app/components/player/CourseOutline.vue`、`app/components/player/CourseDescription.vue`、`app/components/player/BaseVideoPlayer.vue`（只限控制列強調色）

- [ ] **Step 1：** `CourseStructure.vue` 依共用規則換色（21 個 hex）。目前課堂（`.unit-item.active`）：底色 `--c-highlight-light`、左邊框 3px `--c-highlight`；進度條填色 `--c-highlight`、「% 已完成」文字 `--c-highlight-dark`；收藏愛心 `--c-danger`。
- [ ] **Step 2：** `CourseOutline.vue` 換色（14 個 hex），並刪除 `<h3 class="section-title">課程大綱</h3>` 這一行與只屬於它的樣式。錯誤文案「取得課程大綱失敗」不變。
- [ ] **Step 3：** `CourseDescription.vue` 換色（12 個 hex）；下載按鈕移除 `severity="success"`。在 `<template v-else>` 內、兩個區塊之後加入空狀態：

```vue
      <!-- C. 無教材 -->
      <div v-if="!description && attachments.length === 0" data-testid="materials-empty" class="empty-state">
        <i class="pi pi-info-circle" />
        <p>本課堂沒有教材</p>
      </div>
```

`.empty-state` 的樣式比照 `CourseOutline.vue` 的同名樣式（改用 token）。
- [ ] **Step 4：** `BaseVideoPlayer.vue` 只改橘色強調。檔案中的橘色共 8 處，都在深色底上（控制列、設定選單 `rgba(24, 24, 28, 0.92)`、網路錯誤遮罩）：`.vjs-theater-button.vjs-theater-active svg` 的 `color`、`.settings-item.active` 的 `color`、`.settings-slider-row input[type='range']` 的 `accent-color`、`.settings-toggle-badge.active` 的 `background`／`color`／`border`、`.check-icon` 的 `stroke`、`.network-error-spinner` 的 `border-top-color`。實色 `#f97316` 改為 `var(--c-accent-vivid)`（深色底上用亮的香檳金）；`rgba(249, 115, 22, a)` 改為 `rgba(var(--c-accent-rgb), a)`，透明度沿用原值。進度條（`.vjs-play-progress`）與音量條（`.vjs-volume-level`）在本檔沒有自訂顏色，不必修改。影片上的黑、白、半透明遮罩、浮水印、字幕回報視窗的顏色保留原值。只改色值，不改任何選擇器與 JS。另外只改註解文字的四處（任務 1.6 加入）：三處仍提到「課程列表」按鈕的樣式註解（「設定、劇院模式、課程列表按鈕共通置中樣式」「全螢幕時隱藏劇院模式按鈕與課程列表按鈕」「7. 自訂按鈕 (設定、選單、全螢幕) 也緊湊化」）拿掉課程列表與選單；字幕縮放基準的註解（`SUBTITLE_SCALE_REFERENCE_HEIGHT` 上方，寫著一般模式播放器高度上限約 498px）改為說明看課頁已取消 1300px 上限，一般模式的播放器也可能高於 500px，字幕隨播放器等比放大。常數值不變。
- [ ] **Step 5：** 執行共用驗收（`BaseVideoPlayer.vue` 只需確認沒有 `#f97316`、`#ea580c`、`#fb923c`、`rgba(249, 115, 22, …)`），依標準格式回報；Assumptions 列出 `BaseVideoPlayer.vue` 保留的每一個 hex 與其用途。

### Task 2.4：波 2 測試（單元 2D，test-writer / sonnet）

**Files:**
- Modify: `tests/unit/components/CourseOutline.test.ts`（只新增一個測試）、`tests/unit/components/NoteTaker.test.ts`（只新增一個測試）
- Create: `tests/unit/components/CourseDescription.test.ts`

**May read（不得修改）:** 任務 2.2、2.3（契約）、`app/components/player/CourseDescription.vue`（請求與回應的處理方式）、`tests/unit/components/CourseOutline.test.ts`（寫法範例）。

| 檔案 | 案例 → 預期 |
|---|---|
| `CourseOutline.test.ts`（新增） | 成功載入大綱後，畫面沒有「課程大綱」字樣的標題（`h3.section-title` 不存在）；既有案例照樣通過 |
| `NoteTaker.test.ts`（新增一個） | 點鉛筆進入編輯 → 該則 `.note-item` 有 `is-editing`，另一則沒有；按「取消」後兩則都沒有。既有案例照樣通過 |
| `CourseDescription.test.ts` | 依 `CourseDescription.vue` 現行的請求方式模擬後端：有說明與講義 → 有「課程說明」「下載講義」、沒有 `materials-empty`；只有講義 → 沒有「課程說明」、有講義項目；兩者皆無 → 有 `materials-empty`「本課堂沒有教材」；請求失敗 → 不拋錯、有 `materials-empty`；載入中沒有 `materials-empty`；下載按鈕沒有 `severity` 屬性 |

- [ ] **Step 1：** 依上表撰寫。
- [ ] **Step 2：** 能跑就跑 `node_modules/.bin/vitest run tests/unit/components/CourseOutline.test.ts tests/unit/components/NoteTaker.test.ts tests/unit/components/CourseDescription.test.ts` 並回報；因同一波的實作尚未完成而失敗的，在 Open items 列出。
- [ ] **Step 3：** 依標準格式回報。

**Out of scope：** `app/` 下的任何檔案、其他測試檔。

### Task 2.5：波 2 合併驗證與提交（主代理）

- [ ] **Step 1：** `git status --short`。確認變更恰好是任務 2.1、2.2、2.3、2.4 列出的檔案；`[id].vue`、新元件、`AiAssistantPanel.vue`、`AppTopbar.vue` 沒有變更。
- [ ] **Step 2：** 確認 `BaseVideoPlayer.vue` 的 diff 只有 `<style>` 內的 8 處色值與任務 2.3 Step 4 列出的註解；`<script>` 只有字幕縮放基準上方的註解，`<template>` 沒有變更；`NoteTaker.vue` 的 template 只多了 `is-editing` 的綁定。
- [ ] **Step 3：** 執行 `grep -rniE "#(f97316|ea580c|fb923c)\b|rgba\(249, ?115, ?22" app/components/player "app/pages/courses"`，預期沒有輸出。
- [ ] **Step 4：** 派 quick-tasks（haiku）依序執行整個專案的 lint 與測試。預期：lint 0 個錯誤；測試全部通過。
- [ ] **Step 5：** 並行派 code-reviewer（sonnet）與 deep-reviewer（opus，本波修改 7 個檔案且包含播放器本體）審查合併後的 diff，重點：三個單元對同類用途是否選了相同的 token；`--c-highlight` 是否被當成文字色；`BaseVideoPlayer.vue` 是否只改了色值。
- [ ] **Step 6：** 整理三份回報的 Assumptions，逐筆決定對應的 token，併成一個 ui-tweaks 單元修正；需要新 token 的項目回報給使用者。

  合併驗證的結果（加入）：lint 0 個錯誤、200 個警告；53 個測試檔、992 個測試全部通過；`BaseVideoPlayer.vue` 只有 8 處色值與 4 處註解。兩份審查（deep-reviewer 另以 WCAG 對比計算與 headless Chrome 截圖比對修改前後）只有 low 與 nit，經對抗驗證後主代理決定下列修正，由一個單元 2-fix（ui-tweaks / sonnet）完成：

  | 檔案 | 修改 |
  |---|---|
  | `CourseDescription.vue`、`CourseOutline.vue`、`NoteTaker.vue`、`SubtitleHelper.vue` | `.empty-state` 的 `color` 由 `var(--c-text-muted)` 改為 `var(--c-text-2)`：空狀態訊息是該分頁唯一的內容，不是輔助文字；規格 1 對同結構的 `DiagnosisTab` 空狀態也是這樣處理，共用的 `EmptyState.vue` 標題與 `QuizPlayer` 的空狀態同樣是 `--c-text-2`（白底對比 2.56:1 → 7.58:1）。圖示若沒有 `opacity` 而繼承文字色，另外把圖示設為 `var(--c-text-muted)`，維持圖示比文字淡 |
  | `NoteTaker.vue` | 筆記日期 `.note-meta` 的 `color` 改為 `var(--c-text-2)`（比照學員專區卡片日期）；編輯與刪除圖示鈕（`.edit-btn`、`.delete-btn`）的預設 `color` 改為 `var(--c-text-2)`（比照 `MyNotesTab` 的 `.action-btn` 與工具面板的 ×），hover 色不變 |
  | `CourseOutline.vue` | 行內 code（`:deep(code)`）的底色由 `var(--c-bg-deep)` 改為 `rgba(var(--c-primary-rgb), 0.06)`，與 `AiAssistantPanel.vue` 的 markdown 相同（`--c-bg-deep` 疊在 `--c-bg` 的大綱框上幾乎看不見） |
  | `CourseStructure.vue` | `.unit-item` 的 `&:hover:not(.disabled)` 改為 `&:hover:not(.disabled):not(.active)`，滑鼠停在目前課堂上時保留 `--c-highlight-light` 底色（既有的特異度問題）；刪除 `&.active` 內不會生效的 `.unit-title { color: … }`（被特異度較高的 `.unit-item .info .unit-title-row .unit-title` 蓋掉，目前課堂的標題實際一直是 `--c-text`；規格對目前課堂只要求底色與左邊框） |
  | `BaseVideoPlayer.vue` | 只改一行註解：`/* 橘色高亮表示開啟狀態 */` 改為 `/* 高亮表示開啟狀態 */` |

  不修改、回報給使用者：深色控制列與設定選單上的「開啟／選中」改為香檳金 `--c-accent-vivid` 後，WCAG 數值與原本的橘色相當，但彩度低，在白板等亮畫面上不如原本醒目（可選：新增深色底專用的亮香檳金 token，或在後續規格為開啟狀態加上非顏色的提示）；隨堂測驗的結果卡片不論分數都是綠色，學員專區的測驗紀錄依分數分成綠、琥珀、紅（既有，要改需要在 template 加 class）；`CourseDescription` 切換課堂時沒有丟棄過期的回應（既有）。接受：進度條 `--c-highlight` 對軌道 2.61:1（規格指定的顏色，旁邊有百分比文字）；收藏愛心 hover 只剩縮放。
- [ ] **Step 7：** 檢查無金鑰後提交

```bash
git add app/components/player tests/unit/components/CourseOutline.test.ts \
  tests/unit/components/CourseDescription.test.ts tests/unit/components/NoteTaker.test.ts
git commit -m "refactor: replace hard-coded colours with design tokens in the player"
```

---

## 波 3：文件與版本

### Task 3.1：更新 CLAUDE.md（docs-writer / haiku）

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1：** 依下列內容修改，不得更動與本次變更無關的段落，不加署名：
  - 「Pages」：`/courses/[classId]/[id]` 改為描述新結構：`PlayerToolArea`（影片插槽、重點摘要／隨堂測驗／電子筆記三顆按鈕、蓋在影片上的工具面板）與 `PlayerSidePanel`（☰ 收合、課堂／字幕／教材分頁、AI 面板取代分頁）。
  - 「App shell」：`AppTopbar.vue` 的清單加上「看課頁的 AI助教 按鈕」；`useUiStore` 加上 `isAiPanelOpen`、`openAiPanel()`、`closeAiPanel()`、`toggleAiPanel()`（不持久化，播放頁卸載時關閉）；「Layout rules」加上：看課頁滿版（`fluid-width`）；工具面板 `z-index: 20`，與影片區同一格 grid、不包住播放器；工具與 AI 面板首次開啟才掛載，之後以 `v-show` 保留；看課頁的頂部列是 `position: static` 且 `z-index: auto`（頂部列是 `.shell-column` 的 flex 項目，flex 項目即使是 static，`z-index` 不是 `auto` 也會建立堆疊層，會蓋住播放器外層 `isolation: isolate` 內的設定選單），並據此改寫「top bar 100」與看課頁頂部列不固定的理由。
  - 「Styling」：hex 例外改為 `app/components/player/BaseVideoPlayer.vue` 中橘色強調以外的顏色（影片上的遮罩、浮水印、字幕回報視窗；規格 2 只換它的橘色強調），以及播放頁影片背景的 `#000`；波 2 回報中仍保留 hex 的其他項目一併寫明；刪除「The player … has not been migrated to these tokens yet.」。
  - 「Migration status」：規格 2 已實作；寫明規格與計畫的路徑。
- [ ] **Step 2：** 依標準格式回報。主代理審閱 diff 後才納入提交。

### Task 3.2：版本號（implementer / sonnet）

**Files:**
- Modify: `app/app.config.ts`

- [ ] **Step 1：** `version` 改為當天日期加三位流水號（格式同現值 `20261014001`；同一天已有版本時流水號加一）。
- [ ] **Step 2：** 依標準格式回報。

### Task 3.3：最終驗證與提交（主代理）

- [ ] **Step 1：** 派 quick-tasks（haiku）依序執行 lint、全部測試，通過後再單獨執行 `node_modules/.bin/nuxt build`。預期：lint 0 個錯誤、測試全部通過、建置成功。
- [ ] **Step 2：** 派 code-reviewer（sonnet）審查 `CLAUDE.md` 與 `app.config.ts` 的 diff。
- [ ] **Step 3：** 檢查無金鑰後提交

```bash
git add CLAUDE.md app/app.config.ts
git commit -m "docs: describe the new player layout and bump version"
```

- [ ] **Step 4：** 向使用者回報：完成的項目、仍未處理的審查意見、手動檢查 P1–P10 的哪些項目需要重跑（波 2 換色後的 P3、P10 外觀）。部署不在本計畫範圍；`.96` 部署與否由使用者決定。

---

## 波 4：設定選單的高度上限（使用者追加，2026-10-15）

使用者在 P1–P10 重跑通過後追加：播放器設定選單在 390×844 與 360×780 時，倍速子選單的標題列（返回）跑出畫面上方，要加上 max-height 與內部捲動。規格的硬性限制第 4 項因此多一項允許的修改（見規格）。

先前的量測（頁面捲動位置 0）：390×844 時播放器 y 64–265.4、選單底邊 185.4，倍速子選單高 236px，頂端在 −50.6，標題列 −43.6 到 −10.6；主選單頂端 0.4。360×780 時播放器 y 64–248.5、選單底邊 168.5，倍速子選單頂端 −67.5，主選單頂端 −16.5（主選單的「畫質」也被切掉一部分）。

做法：高度上限取「選單底邊到視窗頂端的距離 − 8px」，開啟時計算，選單開著時隨捲動、視窗大小與播放器大小更新；內容超出時在選單內捲動。不以播放器高度為上限：390 寬的播放器只有 201px，選單只剩 113px，主選單也得捲動。這個做法只在選單會超出畫面時才生效，桌面與目前完整顯示的選單不受影響。以上述量測換算：390×844 上限 177px（倍速子選單頂端 8.4，標題列與約 4 個選項可見，其餘捲動；主選單 185px，需捲動 8px），360×780 上限 160px。

### Task 4.1：設定選單高度上限（單元 4A，ui-tweaks / sonnet）

**Files:**
- Create: `app/utils/settingsMenu.ts`
- Modify: `app/components/player/BaseVideoPlayer.vue`

**凍結的介面：`app/utils/settingsMenu.ts`**

```ts
/** 設定選單頂端與視窗頂端至少保留的距離（px） */
export const SETTINGS_MENU_TOP_GAP = 8

/** 高度上限的最小值（px）：控制列已接近視窗頂端時，至少保留標題列與一個選項 */
export const SETTINGS_MENU_MIN_HEIGHT = 80

/**
 * 設定選單的高度上限：選單底邊到視窗頂端的距離扣掉 SETTINGS_MENU_TOP_GAP，
 * 無條件捨去為整數，且不小於 SETTINGS_MENU_MIN_HEIGHT
 *
 * @param playerBottom 播放器根元素（.video-js）底邊的視窗座標（getBoundingClientRect().bottom）
 * @param menuBottomOffset 選單的 CSS bottom（px），即選單底邊與播放器底邊的距離
 * @returns 高度上限（px）；任一參數不是有限數值時回傳 null（不限制）
 */
export function getSettingsMenuMaxHeight(playerBottom: number, menuBottomOffset: number): number | null
```

實作：任一參數 `!Number.isFinite` 時回傳 `null`；否則回傳 `Math.max(SETTINGS_MENU_MIN_HEIGHT, Math.floor(playerBottom - menuBottomOffset - SETTINGS_MENU_TOP_GAP))`。

**`BaseVideoPlayer.vue` 的修改（只有下列三處，其餘一行都不動）：**

- [ ] **Step 1（template）：** `.settings-menu-container` 那個元素加上 `ref="settingsMenuRef"` 與 `:style="settingsMenuStyle"`，其他屬性與內容不變。
- [ ] **Step 2（script）：** 以 `import { getSettingsMenuMaxHeight } from '~/utils/settingsMenu'` 匯入；在既有的 `watch(isSettingsOpen, …)` 區塊之後新增一個連續的區塊，既有的 watch 與 `onUnmounted` 內容不改：
  - `settingsMenuRef`（`ref<HTMLElement | null>(null)`）、`settingsMenuMaxHeight`（`ref<number | null>(null)`）、`settingsMenuStyle`（computed：`null` 時為 `undefined`，否則 `{ maxHeight: `${n}px` }`）。
  - `updateSettingsMenuMaxHeight()`：取 `settingsMenuRef.value` 與它的 `closest('.video-js')`，任一不存在就 return；`offset = parseFloat(getComputedStyle(menu).bottom) || 0`；`settingsMenuMaxHeight.value = getSettingsMenuMaxHeight(player.getBoundingClientRect().bottom, offset)`。只量播放器的矩形與選單的 CSS bottom，不量選單本身的矩形（開啟動畫有 transform）。
  - `stopTrackingSettingsMenu()`：移除 window 的 `scroll` 與 `resize` 監聽、`disconnect()` 並清空 ResizeObserver、`settingsMenuMaxHeight.value = null`。
  - 新的 `watch(isSettingsOpen, async (open) => …)`：關閉時呼叫 `stopTrackingSettingsMenu()`；開啟時 `await nextTick()`，之後若 `!isSettingsOpen.value || isUnmounted`（`isUnmounted` 是元件既有的旗標，在既有的 `onUnmounted` 設為 true）就 return，避免開啟後同一個 tick 內卸載時，在 `stopTrackingSettingsMenu` 執行過後才加上監聽；否則先 `updateSettingsMenuMaxHeight()`，再 `window.addEventListener('scroll', updateSettingsMenuMaxHeight, { passive: true })`、`window.addEventListener('resize', updateSettingsMenuMaxHeight)`，並在 `typeof ResizeObserver !== 'undefined'` 時先 `disconnect()` 舊的觀察者，再新建一個觀察 `.video-js`（回呼為 `updateSettingsMenuMaxHeight`）。
  - 新增一個 `onUnmounted(stopTrackingSettingsMenu)`。
  - 區塊上方一行繁體中文註解說明用途（小螢幕上選單比影片高，標題列不得跑出畫面上方）。
- [ ] **Step 3（style）：**
  - `.settings-menu-container`：加 `display: flex;`、`flex-direction: column;`（保留 `overflow: hidden`），規則上方加一行註解：高度上限由 script 依選單底邊到視窗頂端的距離設定，超出時在 `.settings-menu` 內捲動。
  - `.settings-menu`：加 `min-height: 0;`、`overflow-y: auto;`、`overscroll-behavior: contain;`、`scrollbar-width: thin;`、`scrollbar-color: rgba(255, 255, 255, 0.3) transparent;`。
  - `@media (max-width: 640px)` 的「9. 設定選單定位」：刪除 `max-height: 50vh !important;` 與 `overflow-y: auto !important;` 兩行（`!important` 會蓋過行內的高度上限；容器不再自己捲動，捲動移到 `.settings-menu`，每次切換子選單都從頂端開始）。其餘宣告與註解不變。
  - 全檔的 `max-height` 只有三處：第 2410 行附近（≤640px 的 `.settings-menu-container`，本步驟刪除）、第 2466 與 2892 行附近（字幕回報視窗，不動）。修改後確認 `.settings-menu-container` 在任何規則中都不再設定 `max-height`。CSS bottom 一律從 `.settings-menu-container` 讀取，不是 `.settings-menu`。
- [ ] **Step 4：** 驗證：修改前後各跑一次 `node_modules/.bin/eslint app/components/player/BaseVideoPlayer.vue app/utils/settingsMenu.ts`（錯誤 0，警告不增加）；`diff` 確認 `BaseVideoPlayer.vue` 只有上述三處；以 headless Chrome（編譯後的實際 CSS，參考 scratchpad 的 `dr1/harness.js` 與 `dr1/runB.cjs`）在 390×844、360×780、1024×768、1366×768 量測主選單與倍速子選單：選單頂端 ≥ 8（390、360），內容在選單內捲動、標題列可見，回報 390×844 主選單的實際捲動量（預期約 8px，只遮住底部 padding 與最後一列的 2px），1366×768 的選單高度與修改前相同；依標準格式回報。不得執行 vitest 或 `nuxt build`。

8px 的保留距離是刻意的選擇：390×844 的主選單高 185px、上限 177px，超出的 8px 幾乎都是 `.settings-menu` 的底部 padding（6px）。保留 0 會剛好塞滿，但差距只有不到 1px，容易因四捨五入出現捲動。

已知的限制（接受）：頁面捲到控制列貼近視窗頂端時，上限會降到最小值 80px，選單頂端仍可能超出畫面。合併驗證實測（390×844、倍速子選單）：頁面捲到 scrollY 98 時碰到下限，播放器約 83% 仍在畫面內；scrollY 114～230 之間標題列在畫面上方、齒輪按鈕仍可見（修改前這個區間是 0～230，所以仍是改善）。另外兩項接受的限制：標題列（返回）在捲動容器內，捲到底時要先捲回頂端才能返回；390×844 的倍速子選單裁切線剛好落在 1.5x 與 1.75x 之間，沒有「還有更多」的提示。三項都列為後續可改善的項目。

### Task 4.2：波 4 測試（單元 4B，test-writer / sonnet）

**Files:**
- Create: `tests/unit/utils/settingsMenu.test.ts`
- Create: `tests/unit/components/BaseVideoPlayerSettingsMenu.test.ts`

- [ ] **Step 1：** `settingsMenu.test.ts`：常數值（8、80）；`(265.4, 80)` → 177；`(248.5, 80)` → 160；`(295.8, 50)` → 237；`(1000, 50)` → 942；`(100, 80)` 與 `(88, 80)` → 80；`(NaN, 80)`、`(300, NaN)`、`(Infinity, 0)` → `null`。
- [ ] **Step 2：** `BaseVideoPlayerSettingsMenu.test.ts`，沿用 `BaseVideoPlayerSubtitleScale.test.ts` 的假 Video.js（根元素是掛在 `document.body` 的真實 `.video-js`，Teleport 不 stub；照它的做法等 ready 回呼讓 `isPlayerReady` 變成 true，Teleport 才會渲染選單）：以點擊 `.vjs-settings-button` 開關選單；以覆寫根元素的 `getBoundingClientRect` 控制播放器底邊（元件測試不會載入 SFC 樣式，選單的 CSS bottom 通常讀到空字串，offset 為 0；以實際讀到的值為準，必要時只對選單元素 stub `getComputedStyle`）。案例：開啟後 `.settings-menu-container` 的行內 `max-height` 為 `getSettingsMenuMaxHeight(底邊, 0)` 的 px 值；改變底邊後觸發 window 的 `scroll`、`resize` 會更新；底邊很小時為 80px；以假的 `ResizeObserver`（掛載前安裝、`afterEach` 還原）確認開啟時觀察 `.video-js`、回呼會更新、關閉時 `disconnect`；開啟後同一個 tick 內卸載，不會留下 `scroll`、`resize` 監聽；關閉與在開啟狀態下卸載時，加入的 `scroll`、`resize` 監聽都以同一個函式移除；靜態檢查原始碼的 `<style>`：`.settings-menu-container` 有 `display: flex` 與 `flex-direction: column`，`.settings-menu` 有 `min-height: 0` 與 `overflow-y: auto`，`@media (max-width: 640px)` 內的 `.settings-menu-container` 不再設定 `max-height`。所有全域替身在 `afterEach` 還原。
- [ ] **Step 3：** 能跑就跑 `node_modules/.bin/vitest run tests/unit/utils/settingsMenu.test.ts tests/unit/components/BaseVideoPlayerSettingsMenu.test.ts`（4A 尚未合併時預期失敗；以 HEAD 版確認測試確實會失敗），依標準格式回報。

### Task 4.3：波 4 合併驗證、提交與部署（主代理）

- [ ] **Step 1：** `git status --short`：變更恰好是 Task 4.1、4.2 的四個檔案。
- [ ] **Step 2：** quick-tasks 依序執行 lint、全部測試，通過後單獨執行 `nuxt build`。預期：lint 0 個錯誤；測試全部通過（多於 992 個）；建置成功，輸出含 `20261015001`。
- [ ] **Step 3：** code-reviewer（sonnet）與 deep-reviewer（opus，播放器本體）審查合併後的 diff：監聽與觀察者是否一定會移除、開關競態、`BaseVideoPlayer.vue` 是否只有三處修改；deep-reviewer 以 headless Chrome 在 390×844、360×780、1024×768、1366×768、844×390（橫向單欄，捲到控制列後選單不超出畫面）與模擬全螢幕 390 直向（上限不應生效）量測修改前後的選單位置與捲動；CSS 必須從目前的工作目錄重新編譯（scratchpad 裡舊的編譯結果早於修正輪與換色）。
- [ ] **Step 4：** 檢查無金鑰後提交

```bash
git add app/utils/settingsMenu.ts app/components/player/BaseVideoPlayer.vue \
  tests/unit/utils/settingsMenu.test.ts tests/unit/components/BaseVideoPlayerSettingsMenu.test.ts
git commit -m "fix: cap the player settings menu height so its header stays on screen"
```

- [ ] **Step 5：** 推送分支；依部署流程部署到 `.96`（使用者 2026-10-15 指示）。使用者在波 4 進行中決定先把波 3 部署為 `20261015001`（2026-10-15 06:59），所以波 4 由單元 4C（implementer / sonnet）把 `app/app.config.ts` 的 `version` 改為 `20261015002`，合併驗證的建置須在 4C 之後執行；4C 的檔案一併放進 Step 4 的提交。
- [ ] **Step 6：** 向使用者回報，並請使用者執行手動檢查 P11。

---

## 波 5：桌面影片框填滿、拿掉側邊欄「我的課程」、觀看紀錄與學習報告依頂部列的選擇（使用者追加，2026-10-15）

使用者在波 4 驗證期間追加四項：

1. 「影片大小要剛好，讓按鈕都剛好在版面最下面一排」（附原型截圖）。使用者選擇照原型：桌面的影片框不再是 16:9，而是填滿影片欄寬度、往下延伸到按鈕列貼齊視窗底部，影片在框內加黑邊。手機與劇院模式維持現狀。
2. 拿掉側邊欄第一個項目「我的課程」。桌面側邊欄與手機抽屜都讀 `NAV_ITEMS`，一起消失；`/myCourses` 頁面保留（登入後的落地頁、觀看課程的備援路徑、舊公告與通知網址的轉址目的地都不變）。
3. 「觀看紀錄的課程依最上方的決定」（附截圖，箭頭指向頂部列的當前課程與當前科目選單）。使用者選擇：只列出頂部列當前班級與當前科目的紀錄；在觀看紀錄頁切換科目時留在觀看紀錄頁（只更新當前科目並重新載入），其他頁面維持跳到看課頁。
4. 學習報告頁「紅框處移除，一樣依最上方的 selection 決定」（附截圖，紅框是 `DiagnosisTab.vue` 頂端的班級切換按鈕組）：拿掉班級按鈕，報告的班級改由頂部列的當前班級決定；在學習報告頁切換科目時同樣留在原頁。
5. 「收藏影片也一樣，依上方 selection 決定」（波 5 進行中追加）：收藏影片頁與觀看紀錄相同，只列出當前班級與科目的收藏，在收藏影片頁切換科目時留在原頁。由 5B、5D 在同一波完成。

單元分配（每個檔案只屬於一個單元，同一波最多 4 個寫入代理）：5A（ui-tweaks / sonnet）做 Task 5.1 與 5.2；5B（implementer / sonnet）做 Task 5.3；5C、5D（test-writer / sonnet）做 Task 5.4、5.5；CLAUDE.md（Task 5.6）在合併驗證通過後另派。

波 4 與波 5 一起以 `20261015002` 發布（這個版本尚未部署），不再調版本號。

**影片框的尺寸（≥ 1024px，非劇院模式）：** 寬度等於影片欄寬度；高度為 `min(寬度, 100vh − 頂部列 − 按鈕列 3.25rem − 間距 0.75rem − 頁面上下 padding 2rem)`。頁面捲動位置 0 時，按鈕列底邊在視窗底部上方 1rem，與右側面板（高 `100vh − 頂部列 − 2rem`）底邊對齊。影片欄比這個高度窄時（例如 1024×768 且右側面板展開：欄寬約 412px、可用高度 624px），影片框最多是正方形，按鈕列不會貼底；這是刻意的上限，避免直立的影片框裡只有一小塊影片。以 `--sidebar-w` 180px 換算：1920×1080 影片框 1308×936、1366×768 為 754×624、1280×720 為 668×576，都貼底。

**接受的取捨：** 16:9 影片在桌面也會有上下或左右黑邊；浮水印以整個播放器為範圍隨機定位，可能落在黑邊上；字幕疊層以播放器底部定位，可能落在黑邊上。規格的版面一節同步修改。

### Task 5.1：拿掉「我的課程」（單元 5A，ui-tweaks / sonnet）

**Files:**
- Modify: `app/constants/navigation.ts`

- [ ] **Step 1：** 刪除 `NAV_ITEMS` 的第一個元素 `{ key: 'my-courses', label: '我的課程', … }` 那一行，其餘不動（`DIALOG_LANDING_ROUTE`、`STUDENT_AREA_*`、`navLabel` 與檔頭註解都不變）。
- [ ] **Step 2：** `grep -rn "my-courses" app` 確認沒有其他程式依賴這個 key（測試由 5C 處理）；`node_modules/.bin/eslint app/constants/navigation.ts` 0 錯誤。不得執行 vitest 或 `nuxt build`。

### Task 5.2：桌面影片框填滿（單元 5A，與 Task 5.1 同一個代理）

**Files:**
- Modify: `app/components/player/PlayerToolArea.vue`（只改 `<style>`）
- Modify: `app/pages/courses/[classId]/[id].vue`（只改 `<style>`）

- [ ] **Step 1（`PlayerToolArea.vue`）：** 在 `.tool-stage` 規則之後加入下列規則，其餘規則不動（根元素的寬度公式、`.is-tools-hidden` 與 `.tool-stage` 的 `aspect-ratio: 16 / 9` 保留給手機與劇院模式）：

```scss
/*
 * 桌面（≥ 1024px）且不是劇院模式：影片框填滿影片欄寬度，高度延伸到按鈕列底邊貼齊視窗底部
 * （與右側面板同高：100vh − 頂部列 − 2rem）；影片欄比這個高度窄時，影片框最多是正方形。
 * 播放器在框內加黑邊（[id].vue 讓播放器填滿影片框）。高度公式的 3.25rem、0.75rem、2rem
 * 與上方寬度公式相同，修改時一起改。
 */
@media (min-width: 1024px) {
  .player-tool-area:not(.is-tools-hidden) {
    width: 100%;

    // grid 項目有 aspect-ratio 時 justify-self: normal 等同 start，加上 max-height 會連寬度一起縮小；
    // stretch 讓寬度維持影片欄寬度，只有高度受 max-height 限制
    .tool-stage {
      justify-self: stretch;
      aspect-ratio: 1 / 1;
      max-height: calc(100vh - var(--header-h) - 3.25rem - 0.75rem - 2rem);
    }
  }
}
```

- [ ] **Step 2（`[id].vue`）：** 在「播放器固定 16:9」那條規則之後加入：

```scss
/*
 * 桌面（≥ 1024px）且不是劇院模式：影片框不是 16:9（見 PlayerToolArea），播放器改為填滿影片框，
 * 影片在框內加黑邊。:not(.is-theater) 讓劇院模式沿用上方的 16:9；模擬全螢幕與原生全螢幕
 * 由開頭的 :not(.fake-fullscreen-mode) 與 :not(.vjs-fullscreen) 排除。
 */
@media (min-width: 1024px) {
  .player-page:not(.fake-fullscreen-mode) > .player-page:not(.is-theater) .video-player-wrapper {
    :deep(.video-wrapper) {
      height: 100%;
    }

    :deep(.video-js.vjs-fluid:not(.vjs-fullscreen)) {
      height: 100% !important;
      aspect-ratio: auto;
    }
  }
}
```

  上方「播放器固定 16:9」規則的 `padding-top: 0 !important` 仍然生效；本規則的選擇器權重較高，`height` 與 `aspect-ratio` 以本規則為準。若 Prettier 寬度（100）要求換行，依專案慣例換行，不改選擇器內容。
- [ ] **Step 3：** 兩個檔案都不得加入 `FORBIDDEN_PROPS`（`tests/unit/styles/playerStacking.test.ts`）列出的屬性，也不得改 template 與 script；維持各檔的行尾（用 node 計算 CR/LF）。`node_modules/.bin/eslint` 兩個檔案 0 錯誤、警告不增加；以 headless Chrome 用編譯後的 CSS 量測 1920×1080、1366×768、1024×768（右側面板展開與收合）、劇院模式 1366×768、390×844：影片框尺寸、按鈕列底邊與視窗底部的距離、右側面板底邊，依標準格式回報。不得執行 vitest 或 `nuxt build`。

### Task 5.3：觀看紀錄與學習報告依頂部列的選擇（單元 5B，implementer / sonnet）

**Files:**
- Modify: `app/composables/useSubjectSwitcher.ts`
- Modify: `app/components/student-area/WatchHistoryTab.vue`（只改 `<script>`）
- Modify: `app/components/student-area/DiagnosisTab.vue`
- Modify: `app/components/student-area/SavedCoursesTab.vue`（只改 `<script>`）
- Modify: `app/stores/currentSubject.ts`（只改檔頭註解）

**凍結的契約：**

- `useSubjectSwitcher.ts` 匯出新常數（放在 `SwitcherOption` 之後）：

```ts
/** 在這些頁面切換科目時留在原頁，只更新當前科目（不導向看課頁） */
export const SUBJECT_SWITCH_STAY_ROUTES: readonly string[] = ['/watch-history', '/favorites', '/learning-report']
```

- `selectSubject(subjectId)`：科目不存在或已過期時不動作（不變）；目前路由的 `path` 在 `SUBJECT_SWITCH_STAY_ROUTES` 內時呼叫 `useCurrentSubjectStore().setCurrent(selectedClassId.value, subjectId)`，不呼叫 router；否則照舊 `router.push(playerPathOf(...))`。路由以 `useRoute()` 在 composable 開頭取得。`selectCourse` 不變（只改選單的班級，不寫 store）。檔頭註解改為說明這個例外。
- `currentSubject.ts` 檔頭註解的寫入時機改為兩處：進入看課頁時由路由同步外掛呼叫 `setCurrent`；在 `SUBJECT_SWITCH_STAY_ROUTES` 的頁面由頂部列選單呼叫 `setCurrent`。程式碼不變。
- `WatchHistoryTab.vue`：
  - 取得 `useCurrentSubjectStore()`；`hasCurrent` 為 true 時才篩選，false 時（尚未選定科目）行為與現在完全相同。
  - `fetchHistory` 的 payload：`hasCurrent` 時 `subject_string` 一律為 `[subjectId]`。有關鍵字、且 `courseCache.getSubjectStringsByKeyword(keyword)` 回傳非空陣列但不含 `subjectId` 時，不送請求，直接把清單設為空陣列、`totalRecords` 與 `firstRecordOffset` 設為 0（關鍵字與當前科目沒有交集）；關鍵字沒有比對到任何科目時維持現行行為（忽略關鍵字）。
  - 回應的前端篩選：`hasCurrent` 時在既有的 `courseCache.getNames(...)` 條件之外再要求 `String(item.course_seq) === classId`（同一個科目代碼可能出現在多個班級），沿用既有的 `filteredCount` 修正總筆數。
  - `watch(() => [store.classId, store.subjectId])`：任一改變時回到第一頁（`currentPage = 1`、`firstRecordOffset = 0`），以目前的日期與關鍵字重新載入。
  - 過期的回應：快速切換科目、翻頁或篩選時，只採用最後一次請求的回應。`fetchHistory` 每次呼叫遞增一個序號，回應（成功或失敗）回來時序號不是最新的就直接 return，不改清單、總筆數、分頁與 `loading`（`AnnouncementsDialog.vue` 的做法）。
  - template、樣式與「繼續觀看」的行為不變。
- 接受的限制：同一科目在其他班級的紀錄會在前端濾掉，該頁顯示的筆數可能少於每頁筆數（既有的過期紀錄篩選也有同樣情況）。
- `DiagnosisTab.vue`：
  - 刪除 template 的「班級切換按鈕組」（`<!-- 班級切換按鈕組 -->` 註解與 `.course-selector-buttons` 整個 div）以及 `<style>` 中 `.course-selector-buttons` 的規則；其他 template 與樣式不動（`selectedCourseName` 的 Tag 保留，顯示目前報告的班級）。
  - `selectedCourseSeq` 改為 computed：`courseList` 中有 `seq === Number(currentSubjectStore.classId)` 的班級時取這個班級；否則（尚未選定科目，或當前班級不在清單內）取 `courseList` 第一個班級（現行的預設）；清單為空時為 `null`。
  - 每次 `selectedCourseSeq` 變成新的非 `null` 值時呼叫一次 `fetchRadarData()`，同一個值不重複請求；清單載入後為 `null` 時 `isLoading` 設為 false（現行的空狀態）。`loadCourseList` 與 `isSyncing` 的 watch 依此調整，其餘行為不變。
  - 過期的回應：`fetchRadarData` 用遞增序號，回應（成功或失敗）時序號不是最新的就直接 return，不改資料與 `isLoading`。
  - 雷達圖、洞察、統計數字與 PDF 相關程式不動。
- `SavedCoursesTab.vue`：與 `WatchHistoryTab.vue` 相同的規則（`hasCurrent` 時 `subject_string` 為 `[subjectId]`、關鍵字沒有交集時不送請求並清空、前端再要求 `course_seq` 相同並沿用 `filteredCount`、store 的班級或科目改變時回到第一頁重新載入）。過期回應沿用既有的 `latestFetchRequestId`，不另加序號；取消收藏、重新拉取與確認視窗的流程不變。
- 接受的限制：頂部列只切換「當前課程」而尚未選科目時，store 不變，報告、觀看紀錄與收藏影片要等選了科目才更新（`selectCourse` 不寫 store 的既有契約）。

- [ ] **Step 1：** 依上述契約修改五個檔案；維持各檔的行尾與縮排慣例（`WatchHistoryTab.vue`、`SavedCoursesTab.vue` 與 `DiagnosisTab.vue` 是 4 空格縮排）。
- [ ] **Step 2：** `node_modules/.bin/eslint` 五個檔案 0 錯誤、警告不增加。不得執行 vitest 或 `nuxt build`。

### Task 5.4：導覽與影片框測試（單元 5C，test-writer / sonnet）

**Files:**
- Modify: `tests/unit/constants/navigation.test.ts`
- Modify: `tests/unit/components/AppSidebar.test.ts`
- Create: `tests/unit/styles/playerDesktopFill.test.ts`

- [ ] **Step 1：** `navigation.test.ts`：預期的 key 清單拿掉 `'my-courses'`，`player` 以外的項目數由 7 改為 6；加一個案例：`NAV_ITEMS` 沒有 `to: '/myCourses'` 的項目，且 `DIALOG_LANDING_ROUTE` 仍是 `'/myCourses'`。
- [ ] **Step 2：** `AppSidebar.test.ts`：導覽項目數由 8 改為 7（測試名稱一起改）；原本用 `nav-my-courses` 驗證「不是目前頁面」的斷言改用另一個非目前頁面的項目，斷言強度不變；加一個案例：側邊欄沒有 `nav-my-courses`，也沒有文字為「我的課程」的連結。
- [ ] **Step 3：** `playerDesktopFill.test.ts`：讀取兩個 SFC 的 `<style>`（沿用 `playerStacking.test.ts` 的讀檔與編譯方式），檢查：`PlayerToolArea.vue` 有 `@media (min-width: 1024px)` 規則，`.player-tool-area:not(.is-tools-hidden)` 為 `width: 100%`，其中的 `.tool-stage` 為 `justify-self: stretch`、`aspect-ratio: 1 / 1` 與上述 `max-height` 公式（`justify-self: stretch` 是合併前由 5A 量測發現後加入的修正：缺少它時 1920×1080 的影片框只有 936×936）；媒體查詢外的 `.tool-stage` 仍是 `aspect-ratio: 16 / 9`，根元素的寬度公式與 `.is-tools-hidden` 的寬度公式不變。`[id].vue` 有 `@media (min-width: 1024px)` 規則，選擇器含 `:not(.fake-fullscreen-mode)`、`:not(.is-theater)` 與 `:not(.vjs-fullscreen)`，宣告為 `height: 100% !important` 與 `aspect-ratio: auto`，`.video-wrapper` 為 `height: 100%`；原本的 16:9 規則仍在。每個檢查要有一個「改掉就會失敗」的反例（對字串做最小修改後檢查器回報失敗）。
- [ ] **Step 4：** 只執行這三個檔案與 `tests/unit/styles/playerStacking.test.ts`：`node_modules/.bin/vitest run <檔案…>`；`node_modules/.bin/eslint` 三個檔案 0 錯誤。不得執行 `nuxt build`。5A、5B 同時在改實作檔，測試執行時若實作尚未完成，回報哪些案例因此失敗。

### Task 5.5：觀看紀錄篩選測試（單元 5D，test-writer / sonnet）

**Files:**
- Modify: `tests/unit/composables/useSubjectSwitcher.test.ts`
- Modify: `tests/unit/components/WatchHistoryTab.test.ts`
- Create: `tests/unit/components/DiagnosisTab.test.ts`
- Modify: `tests/unit/components/SavedCoursesTab.test.ts`

- [ ] **Step 1：** `useSubjectSwitcher.test.ts`：既有案例不刪；「selectSubject 對有效科目呼叫 router.push 一次，且不直接改 store」限定為不在 `SUBJECT_SWITCH_STAY_ROUTES` 的路由。新增：`SUBJECT_SWITCH_STAY_ROUTES` 等於 `['/watch-history', '/favorites', '/learning-report']`；在這三個頁面選有效科目時不呼叫 router、store 的 `classId` 與 `subjectId` 變為選單的班級與該科目；在 `/watch-history` 選過期或不存在的科目時 store 不變、router 不呼叫；`/my-notes` 等其他頁面照舊導頁。
- [ ] **Step 2：** `WatchHistoryTab.test.ts`：既有案例不刪。新增：
  - 尚未選定科目時 payload 沒有 `subject_string`，所有班級的紀錄都顯示（與現在相同）。
  - 選定 班級 1001／科目 X 時，payload 的 `subject_string` 為 `['X']`；回應中 `course_seq` 為 1002 的紀錄不顯示。
  - 關鍵字比對到的科目不含 X 時不呼叫 API，清單為空、總筆數 0；比對結果含 X 時照常以 `['X']` 請求；比對不到任何科目時以 `['X']` 請求。
  - store 的科目改變後重新請求一次、回到第一頁，payload 帶新科目。
  - 兩個請求先後發出、先發的較晚回來時，畫面顯示後發請求的結果，`loading` 在後發請求完成時才變為 false。
  - `getSubjectStringsByKeyword` 目前在 mock 中寫死為 `[]`，改為可由各測試覆寫（`beforeEach` 還原）。
- [ ] **Step 2a：** `SavedCoursesTab.test.ts`：既有案例不刪，新增與 Step 2 的觀看紀錄相同的篩選案例（未選定、選定班級與科目、關鍵字交集三種、store 改變後重新請求並回到第一頁）；先發的請求較晚回來時顯示後發請求的結果。
- [ ] **Step 2b：** 新檔 `tests/unit/components/DiagnosisTab.test.ts`（Files 加上這個檔案）：沒有班級按鈕（`.course-selector-buttons` 不存在）；store 的 `classId` 是清單中的班級時以該 `course_seq` 請求 `/radar/data`；store 尚未選定或班級不在清單內時以清單第一個班級請求；store 的班級改變時重新請求一次，班級不變（只換科目）時不重複請求；清單為空時不請求且不顯示載入中；先發的請求較晚回來時畫面顯示後發請求的結果。`/radar/data` 以 `vi.mock('~/composables/useBackendApi', …)` 替身，`useCourseCache` 依 `WatchHistoryTab.test.ts` 的方式替身。
- [ ] **Step 3：** 只執行這四個檔案：`node_modules/.bin/vitest run <檔案…>`；`node_modules/.bin/eslint` 四個檔案 0 錯誤。不得執行 `nuxt build`。5B 同時在改實作檔，若實作尚未完成，回報哪些案例因此失敗。

### Task 5.6：更新 CLAUDE.md（docs-writer / haiku，合併驗證通過後）

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1：** 「Pages」一節中，句子 `Below 1024px it is a single column, and theatre mode leaves only the video.` 之後插入（同一段，前面一個空格）：

  From 1024px up, outside theatre mode, the video frame fills the left column's width and is as tall as the viewport allows, so the button row ends 1rem above the bottom of the viewport, level with the side panel; when the column is narrower than that height the frame is at most square. The video is letterboxed inside the frame (the rules are in the `min-width: 1024px` blocks of `PlayerToolArea.vue` and `[id].vue`). Below 1024px and in theatre mode the frame is 16:9.

- [ ] **Step 2：** 「App shell」一節中，句子 `The top-bar subject switcher and the sidebar's 觀看課程 link read that store; switching subject navigates to the player route and does not write the store directly.` 改為：

  The top-bar subject switcher and the sidebar's 觀看課程 link read that store. Switching subject navigates to the player route and does not write the store directly, except on the pages in `SUBJECT_SWITCH_STAY_ROUTES` (`app/composables/useSubjectSwitcher.ts`, currently `/watch-history`, `/favorites` and `/learning-report`), where it calls `setCurrent` and stays on the page. `WatchHistoryTab` and `SavedCoursesTab` list only the current class and subject's records once a subject is chosen, and reloads when it changes. `DiagnosisTab` has no class buttons of its own: it reports on the current class, or on the first class when none is chosen.

- [ ] **Step 3：** 其他文字不動；CLAUDE.md 維持 CRLF。

### Task 5.7：波 5 合併驗證、提交與部署（主代理）

- [ ] **Step 1：** 檢查 `git status` 與 diff：每個檔案只被一個單元修改，且都在該單元的 Files 內。
- [ ] **Step 2：** 檢查代理（sonnet，不得做 git 寫入）依序執行 eslint、全部 vitest，再單獨執行 `nuxt build`。
- [ ] **Step 3：** code-reviewer（sonnet）審查合併後的 diff；deep-reviewer（opus）在 headless Chrome 量測 Task 5.2 Step 3 的尺寸，加上模擬全螢幕 390×844、原生全螢幕不受影響、工具面板蓋滿影片框、字幕縮放（`BaseVideoPlayer.vue` 既有的 ResizeObserver）在較高的播放器下是否正常、波 4 的設定選單上限在桌面不生效；並審查 Task 5.3 的 store 寫入例外與過期回應處理。
- [ ] **Step 4：** Task 5.6 完成後，確認沒有秘密與 `.env` 值，再提交：`git add app/constants/navigation.ts app/components/player/PlayerToolArea.vue "app/pages/courses/[classId]/[id].vue" app/composables/useSubjectSwitcher.ts app/components/student-area/WatchHistoryTab.vue app/components/student-area/DiagnosisTab.vue app/components/student-area/SavedCoursesTab.vue app/stores/currentSubject.ts tests/unit/constants/navigation.test.ts tests/unit/components/AppSidebar.test.ts tests/unit/styles/playerDesktopFill.test.ts tests/unit/composables/useSubjectSwitcher.test.ts tests/unit/components/WatchHistoryTab.test.ts tests/unit/components/DiagnosisTab.test.ts tests/unit/components/SavedCoursesTab.test.ts CLAUDE.md`，提交訊息 `feat: fill the desktop video frame, drop 我的課程 and follow the top-bar subject on three student pages`。
- [ ] **Step 5：** 推送分支。使用者 2026-10-15 指示：部署 `.96` 改由使用者決定，全部完成後提醒使用者部署 `20261015002`（波 4、波 5），不自行部署。

### Task 5.8：波 5 修正輪（合併驗證後加入，使用者 2026-10-15 核准）

code-reviewer 的 F1（medium）、F3、F4、F5 一起修；F2（尾斜線）不修，F6（三頁篩選邏輯重複）留待之後的重構。deep-reviewer 若再提出需要修的項目，另行加入本節。

**單元 5E（implementer / sonnet）**

**Files:**
- Modify: `app/components/student-area/WatchHistoryTab.vue`（只改 `<script>`）
- Modify: `app/components/student-area/SavedCoursesTab.vue`（只改 `<script>`）

- [ ] **Step 1（F1）：** 登出時 `logout()` 先把 `token` 設為 `null`，再呼叫 `useCurrentSubjectStore().clear()`；Task 5.3 新增的「store 的班級或科目改變時重新載入」watch 因此會發出沒有 Authorization 的請求，後端回 401，登出遮罩期間跳出「登入狀態已過期」對話框。兩個元件的這個 watch 回呼開頭加上：`useAuthStore().token` 為空時直接 return（不重新載入、不改分頁）。`useAuthStore` 在 setup 頂層取得一次。其他請求路徑（onMounted、篩選、翻頁、取消收藏後的重新拉取、`isSyncing` 的 watch）不變。`DiagnosisTab.vue` 不改：登出時 `user` 先清空，`fetchRadarData` 因為沒有 `studentpid` 已經不送請求。
- [ ] **Step 2：** `node_modules/.bin/eslint` 兩個檔案 0 錯誤、警告不增加。不得執行 vitest 或 `nuxt build`。

**單元 5F（test-writer / sonnet）**

**Files:**
- Modify: `tests/unit/components/WatchHistoryTab.test.ts`
- Modify: `tests/unit/components/SavedCoursesTab.test.ts`
- Modify: `tests/unit/components/DiagnosisTab.test.ts`
- Modify: `tests/unit/styles/playerDesktopFill.test.ts`

- [ ] **Step 1（F1）：** `WatchHistoryTab.test.ts` 與 `SavedCoursesTab.test.ts` 各加一個案例：已選定科目、清單已載入，將 auth store 的 `token` 設為 `null` 後呼叫 `useCurrentSubjectStore().clear()`（模擬登出順序），不再發出請求；以及 token 存在時 store 改變照常重新請求（既有案例若未設定 token，改為在 `beforeEach` 設定一個測試用 token，例如 `'test-token'`）。
- [ ] **Step 2（F3）：** `DiagnosisTab.test.ts` 加一個案例：`isSyncing` 替身改為可變的 `ref(true)`、`getCourseList` 先回傳空陣列；掛載後不請求；之後改回傳班級清單並把 `isSyncing` 設為 false，`/radar/data` 恰好請求 1 次，`course_seq` 為預期的班級。
- [ ] **Step 3（F4）：** `DiagnosisTab.test.ts` 刪除 `expect(wrapper.findAll('button')).toHaveLength(0)`，改為斷言頁面文字不含清單中任何班級名稱以外的按鈕文字：具體為 `expect(wrapper.text()).not.toContain(<清單中第二個班級的名稱>)`（第二個班級不是目前報告的班級，只會出現在被移除的按鈕組中）；測試名稱一併調整。
- [ ] **Step 4（F5）：** `playerDesktopFill.test.ts` 的反例中，`$1` 後面緊接數字的替換字串（如 `'$190%'`）全部改用函式形式，例如 `(_m, p1) => p1 + '90%'`；每個反例仍須讓檢查器失敗。
- [ ] **Step 5：** 只執行這四個檔案：`node_modules/.bin/vitest run <檔案…>`；`node_modules/.bin/eslint` 四個檔案 0 錯誤。不得執行 `nuxt build`。5E 同時在改實作檔，若 F1 案例因實作尚未完成而失敗，稍候重跑一次再回報。

- [ ] **Step 5b（合併驗證結果，2026-10-15）：** 修正輪後 eslint 0 錯誤／215 警告、vitest 57 檔 1226 測試全過、`nuxt build` 成功；修正輪的 code-reviewer 只有兩個 nit（`playerDesktopFill.test.ts` 的 `mutated()` 註解與程式不一致；登出案例沒有呼叫 `logout()` 本身），留作後續。deep-reviewer：影片框尺寸符合本計畫，模擬全螢幕、原生全螢幕、劇院模式、手機與 1023px 與修改前逐值相同，工具面板蓋滿影片框，設定選單上限在桌面不生效，三個學員頁沒有顯示錯誤科目的路徑。待使用者決定（部署前）：F1（medium）桌面 16:9 影片的字幕在控制列隱藏時整行落在影片下方的黑邊（1920、1366、1280、1024 都是），要修須改 `BaseVideoPlayer.vue` 的字幕定位（依影片實際畫面計算黑邊高度）；F2（low）浮水印隨機位置有 9–21% 完全落在黑邊。其他 low／nit（尾斜線比對、只換課程不換科目時內容不變、跳頁時多一次請求、下架科目）接受或留作後續。
- [ ] **Step 6（主代理）：** 合併驗證同 Task 5.7 Step 1–3（檢查代理重跑 eslint、全部 vitest、單獨 `nuxt build`；code-reviewer 審查修正輪的 diff），通過後接 Task 5.6、5.7 Step 4–5。

### Task 5.9：字幕留在影片畫面內（使用者 2026-10-15 追加：「先修字幕落在黑邊的問題，再部署 .96」）

深度審查 F1：桌面影片框不是 16:9 後，16:9 影片上下有黑邊；字幕以播放器底邊定位（控制列顯示時 `bottom: 10%`，播放中且使用者未操作時 `bottom: 12px`），在 1920、1366、1280、1024 整行落在下方黑邊。（原寫「直向模擬全螢幕原本也有同樣情況」，合併驗證實測不成立：直向模擬全螢幕的播放器本身是 16:9，黑邊在外層 wrapper；播放器內有黑邊的直向情境是 Android 原生全螢幕，本修正讓字幕改疊在畫面上。）規格硬性限制第 4 項已加上這一項允許的修改。浮水印（F2）不在本 Task 範圍。

做法：依播放器尺寸與影片原始比例算出影片畫面底邊到播放器底邊的距離（下方黑邊高度），以 CSS 變數 `--subtitle-picture-bottom` 傳給字幕疊層；三條既有的字幕 `bottom` 規則改為「原本的值」與「黑邊高度 + 12px」取較大者（控制列隱藏時直接用「黑邊高度 + 12px」）。沒有黑邊時（16:9 影片在 16:9 播放器，例如手機、平板、劇院模式）結果與現在完全相同。

**單元 5G（implementer / sonnet）**

**Files:**
- Create: `app/utils/subtitlePosition.ts`
- Modify: `app/components/player/BaseVideoPlayer.vue`（只有下列三處）

**凍結的介面：`app/utils/subtitlePosition.ts`**

```ts
/**
 * 影片畫面底邊到播放器底邊的距離（px），即 object-fit: contain 時下方黑邊的高度
 * 影片原始尺寸不可用（尚未載入中繼資料）時以 16:9 計算
 *
 * @param playerWidth 播放器寬度（px）
 * @param playerHeight 播放器高度（px）
 * @param videoWidth 影片原始寬度（HTMLVideoElement.videoWidth）
 * @param videoHeight 影片原始高度（HTMLVideoElement.videoHeight）
 * @returns 下方黑邊高度（px，四捨五入到小數一位，不小於 0）；播放器尺寸不是正的有限數值時回傳 0
 */
export function getPictureBottomInset(
  playerWidth: number,
  playerHeight: number,
  videoWidth: number,
  videoHeight: number,
): number
```

實作：播放器寬或高不是正的有限數值時回傳 0；`videoWidth`、`videoHeight` 都是正的有限數值時 `ratio = videoHeight / videoWidth`，否則 `ratio = 9 / 16`；`pictureHeight = Math.min(playerHeight, playerWidth * ratio)`；回傳 `Math.max(0, Math.round(((playerHeight - pictureHeight) / 2) * 10) / 10)`。

**`BaseVideoPlayer.vue` 的修改：**

- [ ] **Step 1（template）：** 字幕疊層 `.custom-subtitle-overlay` 的 `:style` 由 `{ fontSize: … }` 改為同時帶 `'--subtitle-picture-bottom': `${subtitlePictureBottom}px``，其他不變。
- [ ] **Step 2（script）：**
  - 匯入 `getPictureBottomInset`；在 `playerHeight` 宣告附近新增 `const subtitlePictureBottom = ref(0) // 影片畫面下方黑邊高度（px），字幕依此上移`。
  - `measurePlayerHeight()` 的既有邏輯不變，在同一個 if 區塊內（寬高有效時）再計算：取 `el.querySelector('video')`，`subtitlePictureBottom.value = getPictureBottomInset(width, height, video?.videoWidth ?? 0, video?.videoHeight ?? 0)`。函式上方的註解補一句說明。
  - 在建立 `playerResizeObserver` 的區塊之後新增一行 `player.on('loadedmetadata', () => measurePlayerHeight())`（影片原始比例要到載入中繼資料後才知道；切換畫質時也會再觸發），加一行註解。既有的 `loadedmetadata` 處理（續播、emit）不修改。
- [ ] **Step 3（style）：** 只改三條既有規則的 `bottom`，其他宣告與註解不動：
  - `.custom-subtitle-overlay`（約第 1943 行）：`bottom: 10%;` 改為 `bottom: max(10%, calc(var(--subtitle-picture-bottom, 0px) + 12px));`
  - `@media (max-width: 640px)` 的「10. 字幕定位」：`bottom: 54px !important;` 改為 `bottom: max(54px, calc(var(--subtitle-picture-bottom, 0px) + 12px)) !important;`
  - `.video-js.vjs-has-started.vjs-user-inactive.vjs-playing .custom-subtitle-overlay`：`bottom: 12px !important;` 改為 `bottom: calc(var(--subtitle-picture-bottom, 0px) + 12px) !important;`
  - 第一條規則上方加一行註解：字幕以影片畫面（不是播放器）的底邊為準，`--subtitle-picture-bottom` 由 script 設定。
- [ ] **Step 4：** `node_modules/.bin/eslint` 兩個檔案 0 錯誤、警告不增加；`diff` 確認 `BaseVideoPlayer.vue` 只有上述三處；維持各檔行尾（`BaseVideoPlayer.vue` 為 CRLF，新檔 LF）。不得執行 vitest 或 `nuxt build`。

**單元 5H（test-writer / sonnet）**

**Files:**
- Create: `tests/unit/utils/subtitlePosition.test.ts`
- Create: `tests/unit/components/BaseVideoPlayerSubtitlePosition.test.ts`

- [ ] **Step 1：** util 測試（預期值手算）：1308×936 播放器、1920×1080 影片 → 100.1（畫面高 735.75，(936−735.75)/2=100.125→100.1）；754×624、1920×1080 → 99.9（畫面 424.125，(624−424.125)/2=99.9375→99.9）；412×412、16:9 → 90.1（畫面 231.75，(412−231.75)/2=90.125→90.1）；16:9 播放器 1280×720、16:9 影片 → 0；4:3 影片 640×480 在 1308×936 → 0（畫面高 981 > 936，取 936，左右黑邊）；videoWidth 或 videoHeight 為 0、NaN → 以 16:9 計算；播放器寬或高為 0、負數、NaN、Infinity → 0；直向 390×844、16:9 → 312.3。
- [ ] **Step 2：** 元件測試（沿用 `BaseVideoPlayerSubtitleScale.test.ts` 的 Video.js 替身方式）：播放器根元素尺寸 1308×936、`<video>` 的 `videoWidth`／`videoHeight` 為 1920／1080 時，字幕疊層的行內 style 有 `--subtitle-picture-bottom: 100.1px`（依 Step 1 的實際值）；ResizeObserver 回呼改尺寸後更新；觸發 `loadedmetadata` 後依新的影片尺寸更新；沒有黑邊時為 `0px`；既有的字幕縮放（font-size）不受影響。另以讀取 `<style>` 的靜態檢查確認三條 `bottom` 規則為 Step 3 的新值，且全檔沒有其他設定 `.custom-subtitle-overlay` 的 `bottom` 的規則；每個靜態檢查附反例。
- [ ] **Step 3：** 只執行這兩個檔案與既有的 `tests/unit/components/BaseVideoPlayerSubtitleScale.test.ts`；eslint 兩個新檔 0 錯誤。不得執行 `nuxt build`。

**合併驗證（主代理）：** 同 Task 5.7 Step 1–3：檢查代理重跑 eslint、全部 vitest、單獨 `nuxt build`；code-reviewer 審查；deep-reviewer 以 headless Chrome 量測 1920×1080、1366×768、1280×720、1024×768（展開與收合）、劇院模式、390×844、模擬全螢幕 390×844 直向與 844×390 橫向，16:9 與 4:3 影片，控制列顯示與隱藏時字幕上下緣與影片畫面底邊的關係（應在畫面內）、字幕與控制列不重疊，沒有黑邊的情境與修改前逐值相同。合併驗證結果（2026-10-15）：eslint 0 錯誤／231 警告（多出的 16 個都是新元件測試沿用 Video.js 替身的 `no-explicit-any`）、vitest 59 檔 1283 測試全過、`nuxt build` 成功；code-reviewer 無必修；deep-reviewer 204 列量測中有黑邊的情境字幕全在畫面內且不與控制列重疊、字級全部不變。接受或留作後續：沒有黑邊的 16:9 播放器因 `clientHeight` 取整產生 0.1–0.3px 的假黑邊（肉眼不可見）；≤640px 控制列實際 68px，控制列顯示時字幕蓋住控制列上緣 14px（修改前就是如此，另開修正）；特大字體加 4 行以上字幕在 1024×768 右側面板展開時超出畫面頂（已知限制）；註解「切換畫質時也會再觸發」不精確、未監聽 video 的 resize 事件（nit）。通過後提交（訊息 `fix: keep subtitles on the video picture when the player is letterboxed`）、推送，再依部署流程部署 `20261015002` 到 `.96`（使用者已在要求本修正時一併指示部署）。

---

## 波 6：學習報告新版面（使用者追加，2026-10-15）

使用者提供原型截圖（學習報告：標頭卡、診斷分析／學習診斷／差距分析三個分頁），要求評估能否照做。評估後使用者決定先做只用現有資料的第一階段：

- 標頭卡的統計卡先顯示總課程／進行中／已完成（原型的「累計練習題數」「申論批閱次數」沒有 API）。
- 「單科要點掌握度」顯示「即將推出」（沒有章節層級的資料）。
- 診斷分析先用既有的學習洞察（原型的「AI 錯題大數據分析報告」沒有 API）；學習診斷的雷達圖沿用投入度 vs 掌握度；差距分析為各科 PR 值表與全科目合計 PR（`avg_pr_value`）。
- 匯出用瀏覽器列印（另存 PDF 由瀏覽器提供）；真正的 PDF、練習題數、申論批閱次數、AI 錯題分析、章節掌握度等後端 API，屬規格 3。

資料來源只有 `/radar/data`，請求與班級選擇的程式（波 5 Task 5.3 的 `selectedCourseSeq`、序號、`loadCourseList`、`isSyncing` watch）不變。原有的「同儕競爭位置圖」（平均水準 50%、頂標 90% 為寫死的標記）原型沒有，本波移除。版本號不調（部署時才調為 `20261015003`）。

### Task 6.1：學習報告版面（單元 6A，ui-designer / opus）

**Files:**
- Modify: `app/components/student-area/DiagnosisTab.vue`
- Modify: `app/layouts/default.vue`（只在 `<style>` 加 `@media print` 規則）

**凍結的契約（測試依此撰寫）：**

script 新增（既有的資料流程、`learningStats`、`displayInsights`、`getInsightIcon`、圖表色彩與 `radarChartData`、`radarChartOptions` 保留）：

```ts
type ReportTab = 'diagnosis' | 'learning' | 'gap'

/** 報告分頁，順序即畫面順序 */
const REPORT_TABS: readonly { key: ReportTab; label: string }[] = [
    { key: 'diagnosis', label: '診斷分析' },
    { key: 'learning', label: '學習診斷' },
    { key: 'gap', label: '差距分析' },
]

const activeTab = ref<ReportTab>('diagnosis')

/** 學員姓名；沒有登入資料時顯示「學員」 */
const studentName = computed(() => authStore.user?.name || '學員')

/** 頭像文字：姓名第一個字 */
const avatarInitial = computed(() => studentName.value.charAt(0))

/** 差距分析表：各科 PR 值（四捨五入為整數） */
const prRows = computed(() =>
    radarItems.value.map((item: RadarItem) => ({
        subject: item.subject_name,
        pr: Math.round(Number(item.pr_value) || 0),
    })),
)

/** 列印目前畫面（瀏覽器可另存 PDF） */
const printReport = () => window.print()
```

另外刪除未使用的 `isOpen`（以及 template 中的「尚未開放。」）。

template（由上到下；`data-testid` 與文字是凍結的）：

1. 載入中與空狀態維持現行的 `.loading-state`（`isLoading`）與 `.empty-state`（`radarItems.length === 0`）。
2. 刪除檔頭的 `.tab-header`（`學習診斷` 標題與說明；頁面標題由 `PageHero` 提供）。
3. 標頭卡 `data-testid="report-hero"`，一律顯示（載入中與空狀態也顯示，放在兩者之上）：
   - 頭像圓形 `data-testid="report-avatar"`，內容為 `avatarInitial`。
   - 標題 `data-testid="report-title"`：`{{ studentName }} 學員學習報告`。
   - 班級標籤 `data-testid="report-course-tag"`：`selectedCourseName`。
   - 說明文字：`依學習投入、學科掌握度與同儕 PR 值，分析您的學習狀況與強弱項`。
   - 三張統計卡：`data-testid="report-stat-total"`（標籤「總課程」）、`report-stat-in-progress`（「進行中」）、`report-stat-completed`（「已完成」），數字分別為 `totalCoursesSum`、`inProgressCoursesSum`、`completedCoursesSum`，數字後加單位「堂」。
   - 列印卡（按鈕）`data-testid="report-print"`：小字「匯出與列印」、大字「列印學習報告」，`@click="printReport"`；`type="button"`。
4. 有資料時（`!isLoading && radarItems.length > 0`）才顯示：
   - 分頁列 `data-testid="report-tabs"`，`role="tablist"`，三個等寬按鈕 `data-testid="report-tab-<key>"`、`role="tab"`、`type="button"`、`:aria-selected`、`aria-controls` 指向對應面板的 `id`、`:tabindex`（選中的 0、其他 -1）；點擊切換 `activeTab`；鍵盤 ←／→ 循環切換並移動焦點，Home／End 到第一個／最後一個。選中的分頁底部有深藍（`--c-primary`）粗底線。
   - 三個面板 `data-testid="report-panel-<key>"`、`role="tabpanel"`、`:id`、`aria-labelledby` 指向分頁按鈕的 `id`，以 `v-show="activeTab === key"` 切換（雷達圖不因切換重建）。
   - 診斷分析面板：卡片標題「學習洞察與改善建議」，右側小標籤「依學習數據分析」；內容沿用既有的學習洞察卡片（`displayInsights`、`.insight-card` 的三種類型與圖示），沒有洞察時沿用「目前尚無特定的學習建議，請繼續保持！」。
   - 學習診斷面板：兩欄（≥ 1024px 為 `1fr 1fr`，以下單欄；波 8 改為依格線寬度決定，見波 8）。左卡標題「全科目能力掌握度」，內容 `data-testid="report-radar"` 包住既有的 `<Chart type="radar">`；右卡 `data-testid="report-topic-mastery"`，標題「單科要點掌握度」，內容為時鐘圖示加「即將推出」與一行說明「各科目章節要點的申論題與選擇題掌握度分析，將於後續版本提供。」。
   - 差距分析面板：卡片標題「同儕競爭與 PR 值分析」，右側「全科目合計 PR 值：」加徽章 `data-testid="report-pr-total"`，內容 `PR {{ avgPrValue }}`；表格 `data-testid="report-pr-table"`，表頭「科目」「PR 值」（深藍底、白字），每列 `data-testid="report-pr-row"`，內容為 `subject` 與 `PR {{ pr }}`。
5. 刪除舊的「個人學習戰力分析」「同儕競爭力分析」兩張卡（含位置圖與 `.cohort-badges`）及其樣式。

樣式：只用 `tokens.scss` 的變數（`var(--c-*)`、`var(--r-*)`、`var(--sh-*)`）與 Tailwind 的 `brand`／`accent`／`surface`／`line`／`ink` 等名稱，不得新增寫死的 hex（圖表色彩維持 `getComputedStyle` 讀 token 加備援值的既有做法）；不得使用 PrimeVue `severity="warn"`。版面依原型：白底圓角卡片、細邊框、淡陰影；統計卡為淡色底的小卡，圖示在左側的圓角方塊內（總課程用 primary、進行中用 info、已完成用 success 的淡色底與主色圖示）。響應式：≥ 1024px 標頭卡左側（頭像、標題）與右側（四張小卡）同列；640–1023px 小卡換到標題下方、每列兩張；< 640px 小卡每列一張，分頁文字縮小但三個分頁仍同列。頁內 `z-index` 小於 90。

列印（`@media print`）：
- `DiagnosisTab.vue`（scoped）：列印卡與分頁列不列印；只列印選中的面板（`v-show` 本身已隱藏其他面板）。
- `default.vue`（scoped `<style>` 加一個 `@media print` 區塊）：`.shell-rail`、`.app-topbar`、`.layout-footer` 為 `display: none`；`.layout-main` 取消 max-width 限制。不得加入 `tests/unit/styles/playerStacking.test.ts` 的 `FORBIDDEN_PROPS` 屬性（`display` 與 `max-width` 不在其中），不得修改其他規則。

- [ ] **Step 1：** 依上述契約修改兩個檔案；`DiagnosisTab.vue` 維持 4 空格縮排與 LF，`default.vue` 維持其行尾（用 node 計算 CR/LF）。
- [ ] **Step 2：** `node_modules/.bin/eslint` 兩個檔案 0 錯誤、警告不增加；grep 確認 `DiagnosisTab.vue` 沒有新的 hex 色碼（`getComputedStyle` 備援值以外）。以 headless Chrome 渲染（編譯後的實際 CSS，可參考 scratchpad 的 w5v/deep 腳本；Chart 可用替身方塊）1920×1080、1366×768、768×1024、390×844 的標頭卡與三個分頁，截圖用 Read 檢視，並與原型比較說明差異；另以 `emulateMedia({ media: 'print' })` 確認側邊欄、頂部列、頁尾、列印卡與分頁列不顯示。不得執行 vitest 或 `nuxt build`。

### Task 6.2：學習報告測試（單元 6B，test-writer / sonnet）

**Files:**
- Modify: `tests/unit/components/DiagnosisTab.test.ts`
- Create: `tests/unit/layouts/defaultPrint.test.ts`

- [ ] **Step 1：** `DiagnosisTab.test.ts`：既有案例全部保留（班級選擇、請求次數、過期回應、空狀態、載入中）；只有舊版面的斷言需要時才調整，斷言強度不降低。新增：
  - 標頭卡：`report-title` 為「王小明 學員學習報告」（auth store 的 `user.name` 設為王小明）、`report-avatar` 為「王」、沒有 user 時為「學員 學員學習報告」與「學」；`report-course-tag` 為目前班級名稱；三張統計卡顯示 API 回傳的 `total_courses_sum`、`in_progress_courses_sum`、`completed_courses_sum` 加「堂」；載入中與空狀態時標頭卡仍存在。
  - 點 `report-print` 呼叫 `window.print` 一次（`vi.spyOn(window, 'print')`，afterEach 還原）。
  - 分頁：預設 `report-tab-diagnosis` 的 `aria-selected` 為 `true`、其他為 `false`，只有診斷分析面板可見（`v-show`，檢查 `style` 的 `display: none`）；點學習診斷、差距分析後切換；`aria-controls` 與面板 `id`、`aria-labelledby` 與分頁 `id` 互相對應；←／→ 循環、Home／End；選中的 `tabindex` 為 0、其他 -1；切換後雷達圖元件沒有被重新建立（同一個元件實例）。
  - 診斷分析：三種洞察各一筆時顯示三張卡與正確標籤；沒有洞察時顯示「目前尚無特定的學習建議，請繼續保持！」。
  - 學習診斷：`report-radar` 存在；`report-topic-mastery` 含「單科要點掌握度」與「即將推出」。
  - 差距分析：`report-pr-total` 為 `PR <avg_pr_value 取一位小數>`；`report-pr-row` 數量等於 `list` 筆數，內容為科目名稱與 `PR <四捨五入整數>`（含 `pr_value` 為 72.6 → PR 73、為 null／字串的案例）。
  - 舊版面已移除：沒有「個人學習戰力分析」「同儕競爭力分析」「同儕競爭位置圖」文字，沒有 `.tab-header`、`.position-chart`、`.cohort-badges`。
  - 沒有資料時（空狀態）不顯示分頁列與面板。
- [ ] **Step 2：** `defaultPrint.test.ts`：讀取 `app/layouts/default.vue` 的 `<style>`（沿用 `playerStacking.test.ts` 或 `playerDesktopFill.test.ts` 的解析方式），確認 `@media print` 內 `.shell-rail`、`.app-topbar`、`.layout-footer` 為 `display: none`、`.layout-main` 取消 max-width；`@media print` 外的規則沒有 `display: none` 套在這三個類別上；每項檢查附反例（替換字串一律用函式形式）。
- [ ] **Step 3：** 只執行 `DiagnosisTab.test.ts`、`defaultPrint.test.ts` 與 `tests/unit/styles/playerStacking.test.ts`；eslint 兩個檔案 0 錯誤。不得執行 `nuxt build`。6A 同時在改實作檔，若因實作尚未完成而失敗，稍候重跑一次再回報。

### Task 6.4：拿掉側邊欄「測驗紀錄」「我的筆記」（使用者 2026-10-15 在波 6 進行中追加，單元 6C、6D 與 6A、6B 並行）

使用者：「測驗紀錄跟我的筆記也拿掉」。與波 5 的「我的課程」相同：只從導覽拿掉（桌面側邊欄與手機抽屜都讀 `NAV_ITEMS`），`/quiz-history`、`/my-notes` 兩個頁面保留，舊網址 `/student-area?tab=quiz-history|my-notes` 照舊轉到這兩頁（`STUDENT_AREA_TAB_ROUTES` 不變）。兩頁原本以 `navLabel('quiz-history')`、`navLabel('my-notes')` 取標題，項目拿掉後會變成空字串，所以改為固定文字。

**單元 6C（ui-tweaks / sonnet）**

**Files:**
- Modify: `app/constants/navigation.ts`
- Modify: `app/pages/quiz-history.vue`
- Modify: `app/pages/my-notes.vue`

- [ ] **Step 1：** `NAV_ITEMS` 刪除 `quiz-history` 與 `my-notes` 兩行，其餘（包含 `STUDENT_AREA_TAB_ROUTES`、`STUDENT_AREA_DEFAULT_ROUTE`、`navLabel` 與檔頭註解）不動。修改後 `NAV_ITEMS` 的 key 依序為 `player`、`watch-history`、`favorites`、`ai-history`、`learning-report`。
- [ ] **Step 2：** `quiz-history.vue` 的 `:title="navLabel('quiz-history')"` 改為 `title="測驗紀錄"`，`my-notes.vue` 改為 `title="我的筆記"`，並刪除不再使用的 `navLabel` 匯入；`definePageMeta`（`middleware: 'auth'`）與其他內容不動。
- [ ] **Step 3：** `grep -rn "navLabel('quiz-history')\|navLabel('my-notes')" app` 沒有結果；`node_modules/.bin/eslint` 三個檔案 0 錯誤；維持各檔行尾。不得執行 vitest 或 `nuxt build`。

**單元 6D（test-writer / sonnet）**

**Files:**
- Modify: `tests/unit/constants/navigation.test.ts`
- Modify: `tests/unit/components/AppSidebar.test.ts`

- [ ] **Step 1：** `navigation.test.ts`：key 清單改為上述五項（測試名稱一併改）；`player` 以外的項目數由 6 改為 4；「STUDENT_AREA_TAB_ROUTES 的每個值都是某個導覽項目的 to」改為「每個值都是導覽項目的 to，或是導覽外保留的頁面 `/quiz-history`、`/my-notes`」，並加斷言這兩個值不在 `NAV_ITEMS` 中、`STUDENT_AREA_TAB_ROUTES['quiz-history']` 與 `['my-notes']` 仍是這兩個路徑；新增 describe「測驗紀錄、我的筆記不在導覽中」：沒有這兩個 key、沒有這兩個 `to`。
- [ ] **Step 2：** `AppSidebar.test.ts`：導覽項目數由 7 改為 5（測試名稱一併改）；「路由為 /my-notes 時只有 nav-my-notes 有 is-active」改用另一個仍在導覽中的項目（例如 `/ai-history` 與 `nav-ai-history`），斷言強度不變；新增：路由為 `/my-notes` 或 `/quiz-history` 時沒有任何項目有 `is-active` 或 `aria-current`；側邊欄沒有 `nav-quiz-history`、`nav-my-notes`，文字不含「測驗紀錄」「我的筆記」。
- [ ] **Step 3：** 新增 `tests/unit/pages/studentPageTitles.test.ts`（Files 加上這個檔案）：讀取 `app/pages/quiz-history.vue` 與 `my-notes.vue` 原始碼，確認 `title="測驗紀錄"`、`title="我的筆記"`，且不含 `navLabel(`；附反例。
- [ ] **Step 4：** 只執行這三個檔案與 `tests/unit/pages/legacyRedirectPages.test.ts`、`tests/unit/utils/legacyRoutes.test.ts`；eslint 0 錯誤。不得執行 `nuxt build`。6C 同時在改實作檔，若因實作尚未完成而失敗，稍候重跑一次再回報。

Task 6.3 的合併驗證涵蓋 Task 6.4；提交時 `git add` 另加 `app/constants/navigation.ts app/pages/quiz-history.vue app/pages/my-notes.vue tests/unit/constants/navigation.test.ts tests/unit/components/AppSidebar.test.ts tests/unit/pages/studentPageTitles.test.ts`，提交訊息改為 `feat: redesign the learning report and drop 測驗紀錄 and 我的筆記 from the nav`。手動檢查 P18：側邊欄與手機抽屜只剩觀看課程、觀看紀錄、收藏影片、問答紀錄、學習報告；直接開 `/quiz-history`、`/my-notes` 與舊網址 `/student-area?tab=my-notes` 仍可用且標題正確。

### Task 6.5：浮水印限於影片畫面內（使用者 2026-10-15 追加「浮水印要能蓋到影片」，單元 6E、6F 與 6A–6D 並行）

使用者截圖：桌面影片框不是 16:9 後，浮水印出現在影片上方的黑邊（波 5 深度審查 F2：16:9 影片在桌面有 9–21% 的位置完全落在黑邊）。浮水印的位置是播放器（`.video-js`，也是 `watermarkContainer`）的百分比：`updateWatermarkPosition` 在 2–80% 隨機取 top／left，`clampWatermarkPosition` 只夾上限。改為在影片實際畫面的範圍內取位置與夾回。`useWatermarkGuard` 的偵測只要求浮水印在播放器內，畫面在播放器內，所以偵測不必改；顯示時程、顏色、樣式與偵測程式都不改。

**單元 6E（implementer / sonnet）**

**Files:**
- Create: `app/utils/videoPicture.ts`
- Modify: `app/components/player/BaseVideoPlayer.vue`（只有下列幾處）

**凍結的介面：`app/utils/videoPicture.ts`**

```ts
/** 矩形（px 或 %，視函式而定），相對於播放器左上角 */
export interface PictureBox {
  left: number
  top: number
  width: number
  height: number
}

/**
 * 影片畫面（object-fit: contain）在播放器內的位置與大小（px，四捨五入到小數一位）
 * 影片原始尺寸不可用時以 16:9 計算；播放器寬或高不是正的有限數值時回傳 null
 */
export function getPictureBox(
  playerWidth: number,
  playerHeight: number,
  videoWidth: number,
  videoHeight: number,
): PictureBox | null

/**
 * 把 px 的畫面矩形換成播放器的百分比（四捨五入到小數一位）
 * 播放器寬或高不是正的有限數值、或 box 為 null 時回傳整個播放器 { left: 0, top: 0, width: 100, height: 100 }
 */
export function pictureBoxToPercent(
  box: PictureBox | null,
  playerWidth: number,
  playerHeight: number,
): PictureBox
```

實作：`ratio` 的規則與 `getPictureBottomInset` 相同（影片寬高皆為正的有限數值時 `videoHeight / videoWidth`，否則 `9 / 16`）；`pictureWidth = Math.min(playerWidth, playerHeight / ratio)`、`pictureHeight = Math.min(playerHeight, playerWidth * ratio)`、`left = (playerWidth − pictureWidth) / 2`、`top = (playerHeight − pictureHeight) / 2`；四個值各自 `Math.round(x * 10) / 10`。

**`BaseVideoPlayer.vue` 的修改：**

- [ ] **Step 1：** 匯入 `getPictureBox`、`pictureBoxToPercent` 與型別 `PictureBox`。在浮水印狀態變數區（`watermarkContainer` 附近）新增非響應式的 `let watermarkArea: PictureBox = { left: 0, top: 0, width: 100, height: 100 } // 浮水印可放置的範圍（播放器的百分比）：影片實際畫面`。
- [ ] **Step 2：** `measurePlayerHeight()` 在寬高有效的 if 區塊內（Task 5.9 計算 `subtitlePictureBottom` 之後），以同一組 `width`、`height`、`video?.videoWidth ?? 0`、`video?.videoHeight ?? 0` 計算 `watermarkArea = pictureBoxToPercent(getPictureBox(...), width, height)`；接著若 `isProtectionActive && watermarkVisible.value`，呼叫 `clampWatermarkPosition()`，有調整時設定 `lastClampAt = Date.now()`（與 `showWatermarkPhase` 相同的做法，避免位置 transition 期間誤判）。
- [ ] **Step 3：** `updateWatermarkPosition()`：沿用既有的 `maxTop = 80`、`maxLeft = 80`、`minOffset = 2` 與兩個 `Math.floor(Math.random() * …) + minOffset` 的隨機整數（`randomTop`、`randomLeft`，代表在畫面內的百分比位置），改為 `top = watermarkArea.top + (watermarkArea.height * randomTop) / 100`、`left = watermarkArea.left + (watermarkArea.width * randomLeft) / 100`，以 `${Math.round(x * 10) / 10}%` 寫入 `watermarkPosition`。函式註解改為說明範圍是影片畫面。
- [ ] **Step 4：** `clampWatermarkPosition()`：上限改為畫面右緣與下緣扣掉浮水印尺寸：`maxLeftPct = watermarkArea.left + Math.max(0, watermarkArea.width − (nw / cRect.width) * 100)`、`maxTopPct = watermarkArea.top + Math.max(0, watermarkArea.height − (nh / cRect.height) * 100)`；新增下限：`curLeft < watermarkArea.left` 時夾到 `watermarkArea.left`、`curTop < watermarkArea.top` 時夾到 `watermarkArea.top`。上限的夾回值以 `${Math.floor(x * 10) / 10}%` 寫入（向下取到 0.1，不超過真正的上限；四捨五入可能多出 0.05%，下一次又判定超過而重複夾回，每次都重設 `lastClampAt`，偵測會一直被略過），下限的夾回值是 `watermarkArea.left`／`.top` 本身（已是小數一位）。`watermarkArea` 的四捨五入可能讓浮水印比畫面上緣高最多約 0.4px（高的直向全螢幕），肉眼看不出、不影響偵測，接受，其他邏輯（取得元素與容器、尺寸為 0 時 return false、回傳是否調整）不變。函式註解改為說明夾回畫面範圍。
- [ ] **Step 5：** 其他浮水印程式（`watermarkStyle`、顏色、時程、`inspectWatermark` 的呼叫、`initWatermarkProtection`、`handleTamperingDetected`、watchdog）不得修改；`useWatermarkGuard.ts` 不得修改。`node_modules/.bin/eslint` 兩個檔案 0 錯誤、警告不增加；`diff` 確認只有上述幾處；`BaseVideoPlayer.vue` 維持 CRLF、新檔 LF。以 headless Chrome（可複製 scratchpad 的 w5sub/deep 腳本）量測 1920×1080、1366×768、1024×768（右側面板展開）與原生全螢幕 390×844 直向、16:9 與 4:3 影片：以 `Math.random` 掃描（例如 0、0.01、…、0.99）的所有位置，浮水印矩形都在畫面內，回報最小邊距；沒有黑邊的情境（劇院 1366×768、390×844 一般頁）位置範圍與修改前相同（`watermarkArea` 為整個播放器，`top = randomTop`）。不得執行 vitest 或 `nuxt build`。

**單元 6F（test-writer / sonnet）**

**Files:**
- Create: `tests/unit/utils/videoPicture.test.ts`
- Create: `tests/unit/components/BaseVideoPlayerWatermarkArea.test.ts`

- [ ] **Step 1：** util 測試（預期值手算並寫出算式）：1308×936、1920×1080 → `{ left: 0, top: 100.1, width: 1308, height: 735.8 }`（735.75 四捨五入）；1308×936、640×480（4:3）→ `{ left: 30, top: 0, width: 1248, height: 936 }`；1280×720、16:9 → `{ 0, 0, 1280, 720 }`；390×844、16:9 → `{ 0, 312.3, 390, 219.4 }`；影片尺寸為 0、NaN、負數 → 以 16:9；播放器寬或高為 0、負數、NaN、Infinity → `null`。`pictureBoxToPercent`：上述 1308×936 的 box → `{ left: 0, top: 10.7, width: 100, height: 78.6 }`；4:3 → `{ left: 2.3, top: 0, width: 95.4, height: 100 }`；`null` 或播放器尺寸無效 → `{ 0, 0, 100, 100 }`。
- [ ] **Step 2：** 元件測試（沿用 `BaseVideoPlayerSubtitlePosition.test.ts` 的 Video.js 替身與 `BaseVideoPlayerQualitySwitch.test.ts` 等既有的浮水印相關替身；以 `vi.spyOn(Math, 'random')` 控制隨機值、fake timers 推進浮水印時程，afterEach 還原）：播放器 1308×936、影片 1920×1080 時，換位置後浮水印的 `top` 為 `10.7 + 78.6 × randomTop / 100`（以 `Math.random` 回傳 0 與 0.99 兩種情況驗證上下界），`left` 為 `randomLeft`；4:3 影片時 `left` 落在 2.3 起的範圍；沒有黑邊（1280×720、16:9）時 `top` 等於 `randomTop`（與修改前相同）；`clampWatermarkPosition` 的下限：位置在畫面上方黑邊時被夾到 `10.7%`；播放器尺寸改變（ResizeObserver）後，顯示中的浮水印被夾回新的畫面範圍；過程中沒有觸發 `handleTamperingDetected`（以既有的可觀察行為判斷，例如沒有清除浮水印、沒有呼叫暫停或 toast）。
- [ ] **Step 3：** 只執行這兩個檔案與既有的 `tests/unit/composables/useWatermarkGuard.test.ts`、`tests/unit/components/BaseVideoPlayerSubtitlePosition.test.ts`；eslint 兩個新檔 0 錯誤。不得執行 `nuxt build`。6E 同時在改實作檔，若因實作尚未完成而失敗，稍候重跑一次再回報。

Task 6.3 的合併驗證涵蓋 Task 6.5：deep-reviewer 另外以 headless Chrome 確認浮水印在 Step 5 的情境都在畫面內、`useWatermarkGuard` 沒有因位置變更而誤判（模擬數輪顯示週期）。提交時 `git add` 另加 `app/utils/videoPicture.ts app/components/player/BaseVideoPlayer.vue tests/unit/utils/videoPicture.test.ts tests/unit/components/BaseVideoPlayerWatermarkArea.test.ts`，提交分為兩個：學習報告與導覽一個（Task 6.1–6.4），浮水印一個（訊息 `fix: keep the watermark on the video picture when the player is letterboxed`）。手動檢查 P19：桌面播放 16:9 與 4:3 影片數分鐘，浮水印每次換位置都在影片畫面上，不在黑邊。

### Task 6.6：手機版字幕不蓋住控制列（使用者 2026-10-15 追加，併入單元 6E、6F）

Task 5.9 的深度審查 F2：≤ 640px 時控制列實際高 68px（規則 4 `.vjs-control { height: 34px !important }` 與規則 2 的進度列 `height: 12px !important` 權重相同、位置較後，進度列也有 `vjs-control` class，所以進度列變成 34px），不是註解寫的 46px；控制列顯示時字幕 `bottom: 54px`，字幕下緣蓋住控制列上緣 14px（390×844 一般頁與模擬全螢幕都是）。不改控制列本身（會改變手機控制列的外觀，設定選單 `bottom: 80px` 等位置也以現況為準），只把手機的字幕位置提高到控制列之上 8px。`BaseVideoPlayer.vue` 已由 6E 持有，本 Task 併入 6E；`BaseVideoPlayerSubtitlePosition.test.ts` 的靜態檢查寫死 54px，併入 6F。規格硬性限制第 4 項的「字幕依影片實際畫面定位」涵蓋本項。

- [ ] **6E Step 6：** `@media (max-width: 640px)` 的「10. 字幕定位」：`bottom: max(54px, calc(var(--subtitle-picture-bottom, 0px) + 12px)) !important;` 改為 `bottom: max(76px, calc(var(--subtitle-picture-bottom, 0px) + 12px)) !important;`，註解改為「10. 字幕定位：位於控制列（進度列與按鈕列各 34px，共 68px）上方 8px，不遮擋時間軸」。控制列與其他規則不動。以 headless Chrome 量測 360×780、390×844、640×900 一般頁與模擬全螢幕 390×844 直向，控制列顯示時字幕下緣與控制列上緣的距離（應為 8px 左右、不重疊），控制列隱藏時與修改前相同；字幕仍在影片畫面內（字級 22 單行；特大字體超出畫面頂時回報數字）。
- [ ] **6F Step 4：** `tests/unit/components/BaseVideoPlayerSubtitlePosition.test.ts`（Files 加上這個檔案）的靜態檢查改為 `max(76px, …)`，反例相應調整（例如改回 54px 時檢查器失敗）；其他案例不動。執行範圍同 Step 3。

Task 6.3 的合併驗證涵蓋本 Task；提交時併入浮水印那個提交，訊息改為 `fix: keep the watermark on the video picture and lift mobile subtitles above the control bar`。手動檢查 P20：手機（390 寬）播放時點一下顯示控制列，字幕在控制列上方、不蓋住進度條。

### Task 6.7：波 6 code review 修正（單元 6H implementer／sonnet、6I test-writer／sonnet，並行）

code-reviewer 的發現，主代理決定修正四項（其餘延後或不修）：

1. 中：`fetchRadarData` 失敗或 `success` 為 false 時只清空 `radarItems`，四個數值仍是上一個班級的，標頭卡（載入中與空狀態也顯示）與列印都會顯示錯誤的數字。
2. 中（既有）：有班級但 `authStore.user?.studentpid` 缺少時，提早 return 發生在 `isLoading = true` 之前，初始的 `isLoading` 為 true，畫面永遠停在「資料載入中...」。
3. 低：`onTabKeydown` 沒有略過帶 Ctrl／Meta／Alt 的按鍵，Alt+←（上一頁）、Ctrl+Home 被 `preventDefault` 吞掉。
4. 低（既有）：`onMounted` 內呼叫 `onUnmounted` 移除 resize 監聽，寫法易誤解。

**Files:**
- Modify: `app/components/student-area/DiagnosisTab.vue`（只改 `<script>`；6H）
- Modify: `tests/unit/components/DiagnosisTab.test.ts`（6I）

**契約：**

```ts
/** 清空報告資料：雷達清單與標頭卡的四個數值 */
const resetReportData = () => {
    radarItems.value = []
    avgPrValue.value = 0
    totalCoursesSum.value = 0
    inProgressCoursesSum.value = 0
    completedCoursesSum.value = 0
}
```

- [ ] **6H Step 1：** `fetchRadarData`：`else` 分支與 `catch` 分支（各自在既有的序號檢查之後）的 `radarItems.value = []` 改為 `resetReportData()`，`console.warn`／`console.error` 保留。開頭的提早 return 拆成兩段：`if (!selectedCourseSeq.value) return`（不變）；`if (!studentpid) { radarSeq++; resetReportData(); isLoading.value = false; return }`（`radarSeq++` 讓進行中的舊請求作廢）。成功分支不變。
- [ ] **6H Step 2：** `onTabKeydown` 開頭加 `if (event.ctrlKey || event.metaKey || event.altKey) return`。
- [ ] **6H Step 3：** resize 監聽改為：`handleResize` 移到頂層（`const handleResize = () => { windowWidth.value = window.innerWidth }`），第一個 `onMounted` 內只呼叫 `window.addEventListener('resize', handleResize)`，另加頂層 `onUnmounted(() => window.removeEventListener('resize', handleResize))`。`loadCourseList()` 的呼叫位置不變。
- [ ] **6H Step 4：** 其他程式、template 與樣式不動。`node_modules/.bin/eslint` 0 錯誤 0 警告；維持 LF、4 空格縮排。不得執行 vitest 或 `nuxt build`。
- [ ] **6I Step 1：** 新增案例：班級 A 成功（12／5／7、`avg_pr_value` 65.4）後切到班級 B，B 的請求失敗（reject）時三張統計卡為「0 堂」、`report-pr-total` 不再是 A 的值（顯示空狀態，分頁列不在）；B 的回應為 `success: false` 時同樣歸零；B 失敗後再切回 A 成功時數字恢復。auth store 有 user 但沒有 `studentpid`、有班級時：不請求 `/radar/data`、沒有 `.loading-state`、有 `.empty-state`、標頭卡仍在。分頁按鈕上按 Alt+←、Ctrl+Home、Meta+→ 時 `activeTab` 不變、事件沒有被 `preventDefault`（`event.defaultPrevented` 為 false）；不帶修飾鍵的 ← 仍切換且被 `preventDefault`。卸載元件後 `window.removeEventListener` 以 `'resize'` 被呼叫，且與 `addEventListener` 收到的是同一個函式。既有案例不刪、斷言強度不降低。
- [ ] **6I Step 2：** 只執行 `DiagnosisTab.test.ts`；eslint 0 錯誤。6H 同時在改實作，若因實作尚未完成而失敗，稍候重跑一次再回報。

**修正輪 code review 後追加（6H Step 5、6I Step 3）：** 審查認為實作符合契約，另指出請求進行中標頭卡仍顯示上一個班級的數字（標籤已是新班級），與第 1 項同類；以及測試缺口。

- [ ] **6H Step 5：** `fetchRadarData` 在 `isLoading.value = true` 之後呼叫 `resetReportData()`（載入中 template 以 `v-else-if` 移除雷達圖，所以先清空不會讓雷達圖多重建）。其他不動；eslint 0 錯誤 0 警告；維持 LF。
- [ ] **6I Step 3：** 新增：(a) A 成功後切到 B，B 的請求以 `defer()` 掛著時，三張統計卡為「0 堂」、有 `.loading-state`，B 回來後顯示 B 的數字；(b) A 的請求掛著時把 auth store 的 user 換成沒有 `studentpid`、切到 B，再讓 A 成功回來：統計卡與 `report-pr-total` 都不是 A 的值、沒有 `.loading-state`（驗證 `radarSeq++`）；(c) A 成功後移除 `studentpid` 再切到 B：三張卡為「0 堂」、有 `.empty-state`。加強：resize 案例改為取得 `addEventListener` 收到的 resize handler，斷言 `removeEventListener` 的 resize 呼叫中有同一個 handler；`success: false` 案例 spy `console.warn`（mockImplementation 靜音）並斷言被呼叫，afterEach 或 finally 還原；新增 Shift+← 仍切換分頁且被 `preventDefault` 的案例。只執行 `DiagnosisTab.test.ts`。
合併後由檢查代理重跑 eslint、全部 vitest 與 `nuxt build`，code-reviewer 再看一次這一輪的 diff。這兩個檔案的修改併入學習報告那個提交。延後：`videoPicture.ts` 與 `subtitlePosition.ts` 的畫面計算重複（日後讓 `getPictureBottomInset` 改用 `getPictureBox`）。

### Task 6.8：浮水印夾回的兩個回歸（波 6 深度審查 F1、F2；單元 6J implementer／sonnet、6K test-writer／sonnet，並行）

學習報告與導覽已提交為 `f1c62b6`。深度審查實測到 Task 6.5 新增的下限夾回造成兩個回歸（HEAD 沒有）：

- **F1（高）：只用 CSS 就能讓偵測永久停擺。** 浮水印比影片畫面高（例如 `transform: scale(30)`）時，上限等於 `watermarkArea.top`，可放範圍縮成一點；播放器尺寸只要來回變（例如 CSS 動畫改 padding），每秒都要夾回，`lastClampAt` 每秒重設，`shouldInspectWatermark` 一直回傳 false，所有偵測（隱藏、文字、顏色、裁切）與 MutationObserver 的節點移除偵測都不執行。實測 25 秒：HEAD 第 3 秒判定 `hidden`，修改後從未偵測。
- **F2（中）：浮水印比畫面寬時誤判並強制登出。** 390×844 一般頁、4:3 影片、文字寬 430px：新的下限把 left 夾到畫面左緣（12.6%），浮水印在播放器內的比例 73%，低於 80% 門檻，約 2 秒後判定 `out-of-bounds`。HEAD 的 left 為 0，比例 83%。

**Files:**
- Modify: `app/components/player/BaseVideoPlayer.vue`（6J，只有下列兩處）
- Modify: `tests/unit/components/BaseVideoPlayerWatermarkArea.test.ts`（6K）

- [ ] **6J Step 1：`clampWatermarkPosition()` 依軸判斷放不放得進畫面。** 以 `nwPct = (nw / cRect.width) * 100`、`nhPct = (nh / cRect.height) * 100`：

  ```ts
  const fitsX = nwPct <= watermarkArea.width
  const fitsY = nhPct <= watermarkArea.height
  // 放得進畫面的軸限於畫面內；放不進的軸改用整個播放器（與修改前相同），避免範圍縮成一點而反覆夾回
  const minLeftPct = fitsX ? watermarkArea.left : 0
  const minTopPct = fitsY ? watermarkArea.top : 0
  const maxLeftPct = fitsX ? watermarkArea.left + watermarkArea.width - nwPct : Math.max(0, 100 - nwPct)
  const maxTopPct = fitsY ? watermarkArea.top + watermarkArea.height - nhPct : Math.max(0, 100 - nhPct)
  ```

  上限分支不變（`curLeft > maxLeftPct` 時寫入 `Math.floor(maxLeftPct * 10) / 10`）；下限分支改為 `else if (curLeft < minLeftPct)`，寫入 `Math.round(minLeftPct * 10) / 10`（top 同理）。其他不變。函式註解補一句放不進畫面的軸改用整個播放器。
- [ ] **6J Step 2：夾回後的 1.5 秒只略過 `out-of-bounds`。** `shouldInspectWatermark` 刪除 `if (now - lastClampAt < WATERMARK_CLAMP_SETTLE_MS) return false` 一行，函式註解改為「應顯示、且迴圈顯示後已穩定」。`runWatermarkTick` 的判定改為：

  ```ts
  const reason = inspectWatermark(watermarkEl.value, watermarkContainer, watermarkExpectation)
  // 位置 transition 期間（夾回後 1.5 秒）只略過超出範圍的判定，其他竄改照常偵測
  const settling = now - lastClampAt < WATERMARK_CLAMP_SETTLE_MS
  if (reason && !(reason === 'out-of-bounds' && settling)) {
    handleTamperingDetected(reason)
    return
  }
  ```

  MutationObserver 仍呼叫 `shouldInspectWatermark`，因此節點移除偵測不再受夾回影響。`lastClampAt` 的宣告上方註解改為「上次夾回位置的時間；top/left 的 CSS transition 為 1s，故 1500ms 內不判定超出範圍」。`useWatermarkGuard.ts`、顯示時程、顏色、樣式、`updateWatermarkPosition`、`measurePlayerHeight`、字幕程式都不動。
- [ ] **6J Step 3：** eslint 0 錯誤、警告不增加（48）；維持 CRLF；`diff` 只有上述兩處。以深度審查的 scratchpad 腳本（`scratchpad/w6/deep/wm/`：`buildcycle.cjs`、`runcycle.cjs`、`runattack.cjs`、`run6.cjs`；複製到 `scratchpad/w6/6J/` 後修改來源路徑）對實際元件重跑：攻擊情境（F1 的 CSS）在 5 秒內判定、F2 情境沒有誤判且 left 為 0%、週期模擬 0 次誤判、顯示中最長連續未偵測 ≤ 1 秒、Task 6.5 Step 5 的位置掃描都在畫面內（浮水印放得進畫面時）。不得執行 vitest 或 `nuxt build`。
- [ ] **6K Step 1：** `BaseVideoPlayerWatermarkArea.test.ts` 新增：(a) 浮水印比畫面高（`getBoundingClientRect` 替身回傳很高的浮水印）且播放器尺寸在兩個值之間來回改變（ResizeObserver 多次觸發）、浮水印被設為 `visibility: hidden`：5 個 tick 內觸發竄改（以既有的可觀察行為判斷）；(b) 播放器 358×201.4、4:3 影片、浮水印寬 430px：left 夾到 0%（不是畫面左緣），數輪週期都不觸發竄改；(c) 浮水印放得進畫面時下限仍是畫面邊緣（既有案例保留）；(d) 夾回後 1.5 秒內，浮水印文字被改（或顏色被改）仍立即觸發，只有超出範圍的判定被略過；(e) 夾回後 1.5 秒內移除浮水印節點，MutationObserver 仍觸發 `missing`。既有案例不刪；只有與本契約衝突的斷言需要調整時才調整，並在報告中逐一說明。
- [ ] **6K Step 2：** 只執行這個檔案與 `tests/unit/composables/useWatermarkGuard.test.ts`、`tests/unit/components/BaseVideoPlayerSubtitlePosition.test.ts`、`tests/unit/utils/videoPicture.test.ts`，另 `grep -rln "WATERMARK_CLAMP_SETTLE\|lastClampAt\|clampWatermark" tests` 找出其他相關測試一併執行；eslint 0 錯誤。6J 同時在改實作，若因實作尚未完成而失敗，稍候重跑一次再回報。

合併後：檢查代理重跑 eslint、全部 vitest、`nuxt build`；deep-reviewer 以同一組攻擊、長文字與週期腳本對合併後的元件複驗；code-reviewer 看這一輪的 diff。浮水印提交的 `git add` 另加 `app/app.config.ts`（版本 `20261015003`，6G）與 `CLAUDE.md`（若有更新）。延後（後續項目）：深度審查 F3（洞察很多時列印第一頁幾乎全白，`break-inside: avoid` 改放在 `.insight-card` 與 `.pr-table tr`）、F4（≥ 1024px 列印時雷達圖維持螢幕尺寸，`beforeprint`／`afterprint` 呼叫 `chart.resize()`）、F5（1024–1280px 雷達圖太小）、`StudentAreaPage` 的白底外框造成卡片套卡片、洞察圖示缺 `aria-hidden`、`inspectWatermark` 本來就不檢查 `mix-blend-mode` 等效果。

### Task 6.9：連續夾回時「超出範圍」最多略過 10 秒（Task 6.8 複驗的 R1；6J、6K 續做）

Task 6.8 合併後的 code review 與深度審查複驗都指出（深度審查實測重現）：浮水印在兩種播放器尺寸下都放得進畫面、但兩邊的可放範圍不重疊時（例如 `.tool-stage` 的 `max-height` 以 CSS 動畫在 500px 與 754px 間切換、浮水印以 `scale` 調到約 388px 高），每次尺寸切換都要夾回，`settling` 一直為真，再以 `transform: translateY(-5000px)` 把浮水印移出播放器，「超出範圍」永遠不判定（HEAD 第 7 秒判定；現在 21 秒未判定）。其他判定照常。code review 另指出可放範圍小於 0.1% 時上限 `floor` 與下限 `round` 會來回夾，同樣讓 `settling` 一直為真；本 Task 一併涵蓋。

- [ ] **6J Step 4：** 在 `lastClampAt` 宣告附近新增：

  ```ts
  /** 連續夾回開始的時間；連續夾回超過 WATERMARK_CLAMP_BURST_MAX_MS 後不再略過超出範圍的判定 */
  let clampBurstStartedAt = 0
  const WATERMARK_CLAMP_BURST_MAX_MS = 10000
  ```

  `runWatermarkTick` 中 `settling` 改為：

  ```ts
  // 夾回後 1.5 秒內為 transition 期間；連續夾回（例如播放器尺寸被反覆改變）超過 10 秒則不再略過
  if (now - lastClampAt >= WATERMARK_CLAMP_SETTLE_MS) clampBurstStartedAt = 0
  else if (!clampBurstStartedAt) clampBurstStartedAt = lastClampAt
  const settling =
    now - lastClampAt < WATERMARK_CLAMP_SETTLE_MS &&
    now - clampBurstStartedAt < WATERMARK_CLAMP_BURST_MAX_MS
  ```

  其他不動。eslint 0 錯誤、警告不增加；維持 CRLF；diff 只有這兩處；以深度審查的腳本（`scratchpad/w6/deep/wm/runattack4.cjs`、`runcycle.cjs`、`runattack2.cjs`，從工作樹的實際元件抽出函式）重跑：R1 在 20 秒內判定 `out-of-bounds`、週期模擬 0 次誤判、V1–V10 結果不變差。
- [ ] **6K Step 3：** `BaseVideoPlayerWatermarkArea.test.ts` 新增：播放器高度在兩個值之間每秒交替（ResizeObserver）、浮水印在兩種尺寸下都放得進畫面但可放範圍不重疊（每個 tick 都夾回）、浮水印矩形移出播放器（`positionAware` 加偏移）：12 秒（穩定期加 10 秒）內觸發 `out-of-bounds`，且 10 秒前不觸發；單次夾回（既有 (d)）仍在 1.5 秒內略過、之後判定；夾回停止 1.5 秒以上後再出現一次夾回，略過期間重新起算（`clampBurstStartedAt` 歸零）。執行範圍同 Step 2。

**Task 6.9 審查後追加（6J Step 5、6K Step 4）：** code review 指出 `clampBurstStartedAt` 只在 `shouldInspectWatermark` 為真的分支內更新：連續夾回中進入隱藏階段（或保護重新初始化）後沒有任何偵測 tick，舊起點殘留；下一輪顯示後的一次單次夾回不再被略過，transition 中途可能誤判 `out-of-bounds` 而強制登出。改為在夾回當下記錄起點。

- [ ] **6J Step 5：** 在 `clampBurstStartedAt` 宣告之後新增：

  ```ts
  /** 記錄一次夾回；與上次夾回相隔 1.5 秒以上時，連續夾回從這次重新起算 */
  const markClamped = (now: number) => {
    if (now - lastClampAt >= WATERMARK_CLAMP_SETTLE_MS) clampBurstStartedAt = now
    lastClampAt = now
  }
  ```

  （`WATERMARK_CLAMP_SETTLE_MS` 的宣告若在其後，調整順序讓它先宣告。）三個設定 `lastClampAt` 的地方改呼叫 `markClamped`：`measurePlayerHeight` 的 `lastClampAt = Date.now()` → `markClamped(Date.now())`；`showWatermarkPhase` 的 nextTick 內 `lastClampAt = Date.now()` → `markClamped(Date.now())`；`runWatermarkTick` 的 `lastClampAt = now` → `markClamped(now)`。`runWatermarkTick` 刪除 Step 4 加入的兩行（`if (now - lastClampAt >= …) clampBurstStartedAt = 0` 與 `else if (!clampBurstStartedAt) …`），`settling` 的算式不變；`settling` 上方兩行註解合併為一行：`// 夾回後 1.5 秒（位置 transition 期間）只略過超出範圍的判定，其他竄改照常偵測；連續夾回（例如播放器尺寸被反覆改變）超過 10 秒後不再略過`。其他不動。eslint 0 錯誤、48 警告；維持 CRLF；diff 只有這幾處；以同一組腳本重跑 R1、V1–V10 與週期模擬。
- [ ] **6K Step 4：** 新增：連續夾回進行中（例如已連續 8 秒）進入隱藏階段，隱藏時不再夾回；下一輪顯示後在穩定期內發生一次單次夾回、同時浮水印矩形在播放器外：夾回後 1.5 秒內不觸發，之後才觸發 `out-of-bounds`（修正前會立即觸發）。既有 Task 6.9 的三個案例保留；執行範圍同 Step 2。
合併後同 Task 6.8：檢查代理重跑 eslint、全部 vitest、`nuxt build`；code-reviewer 看這一輪的 diff。延後（後續項目）：文字寬度超過播放器寬度約 1.25 倍時判定 `out-of-bounds`（HEAD 相同，只在 `check` 很長時發生）、`inspectWatermark` 不檢查 `mix-blend-mode` 等效果、夾回只依尺寸不看實際矩形。

### Task 6.3：波 6 合併驗證與提交（主代理）

- [ ] **Step 1：** 檢查 `git status` 與 diff：每個檔案只被一個單元修改，且都在該單元的 Files 內。
- [ ] **Step 2：** 檢查代理（sonnet，不得做 git 寫入）依序執行 eslint、全部 vitest，再單獨執行 `nuxt build`。
- [ ] **Step 3：** code-reviewer（sonnet）審查合併後的 diff；deep-reviewer（opus）以 headless Chrome 檢查 1920×1080、1366×768、1024×768、768×1024、390×844 的版面與原型的一致性、分頁的鍵盤與螢幕閱讀器語意、列印預覽（`emulateMedia print`）、雷達圖在切換分頁後的尺寸是否正確（`v-show` 隱藏時 Chart.js 量到 0 的問題）、沒有寫死的 hex。
- [ ] **Step 4：** 確認沒有秘密與 `.env` 值後提交：`git add app/components/student-area/DiagnosisTab.vue app/layouts/default.vue tests/unit/components/DiagnosisTab.test.ts tests/unit/layouts/defaultPrint.test.ts`，提交訊息 `feat: redesign the learning report with a summary card and three tabs`。
- [ ] **Step 5：** 推送分支。部署 `.96` 等使用者指示（部署時版本改為 `20261015003`）。

---

## 波 7：學習報告列印修正（使用者追加，2026-10-15）

使用者確認 P17–P20 後要求修正波 6 深度審查的 F3 與 F4，合併驗證後提交推送；這一波不改版本號、不部署（下次部署的版本為 `20261015004`）。

**F3：** 洞察很多時，列印第一頁只有標頭卡、其餘幾乎空白。原因是列印時 `.report-card` 整張卡設了 `break-inside: avoid`，卡片比第一頁剩下的高度高，整張被推到第二頁。

**F4：** 從 ≥ 1024px 的視窗列印學習診斷時，雷達圖畫布維持螢幕上的 inline 寬度（1024 寬 313px、1920 寬 591px），列印時卡片是單欄、內容欄約 613px，雷達圖小而且靠左。Chart.js 不會在列印時自動重排。

**F4 的量測（2026-10-15，headless Chrome 真的 `page.pdf()`、A4、邊界 1cm，不用 `emulateMedia`）：** `beforeprint` 與 `afterprint` 時仍是螢幕版面（容器 313／591px），在其中呼叫不帶參數的 `chart.resize()` 沒有效果；只有 `matchMedia('print')` 的 change 事件看得到列印版面（容器 613px）。在 `beforeprint` 以明確尺寸 `resize(600, 420)`、加上列印 CSS 讓畫布最寬 100% 並置中，PDF 中雷達圖置中、不溢出；寬度大於內容欄（試過 700）時等比例縮小。`afterprint` 再呼叫 `resize()` 會回到螢幕尺寸。採用這個做法（Chart.js 文件「Printing Resizable Charts」的做法，不依賴 Chromium 在列印版面中觸發 change 事件）。雷達圖受 420px 高度限制，寬度超過約 450px 後圖形大小不變，所以 600 只是讓標籤有空間。

### Task 7.1：列印修正（單元 7A，implementer／sonnet）

**Files:**
- Modify: `app/components/student-area/DiagnosisTab.vue`（4 空格縮排、LF）

**契約（凍結）：**

1. `@media print` 區塊：
   - `.report-hero, .report-card` 那條規則拆開：`.report-hero` 保留 `box-shadow: none` 與 `break-inside: avoid`；`.report-card` 只保留 `box-shadow: none`，不再 `break-inside: avoid`。
   - 新增 `break-inside: avoid` 的元素：`.insight-card`、`.pr-table tr`、`.radar-chart`、`.coming-soon`。
   - `.report-card__header` 加 `break-after: avoid`（卡片標題不單獨留在頁尾）。
   - `.radar-chart canvas`：`max-width: 100% !important; height: auto !important; margin: 0 auto;`（Chart.js 在畫布上設了 inline 寬高與 `display: block`，所以要 `!important`；`height: auto` 依畫布點陣圖的比例縮放）。
   - 區塊上方的註解改為說明三件事：不印列印卡與分頁列、其他面板已由 `v-show` 隱藏、卡片可以跨頁但單張洞察卡、表格列與雷達圖不跨頁。
2. `<script>`：
   - 常數 `RADAR_PRINT_WIDTH = 600`、`RADAR_PRINT_HEIGHT = 420`，附一行註解（列印時的畫布尺寸；高度與螢幕上的容器相同，寬度大於內容欄時由列印 CSS 縮小）。
   - `handleBeforePrint`：取 `radarChartRef.value?.getChart?.()`；只有在 `activeTab.value === 'learning'` 且 `chart?.ctx` 為真時才 `chart.stop()`、`chart.resize(RADAR_PRINT_WIDTH, RADAR_PRINT_HEIGHT)`，並記下這個實例（模組外的 `let` 或 ref，名稱自訂）。其他分頁的雷達圖不會被印出，而且在 `display: none` 的容器裡 resize 會量到 0，所以不處理。
   - `handleAfterPrint`：只有 `beforeprint` 時調整過的那個實例才呼叫 `resize()`（不帶參數，回到容器尺寸），然後清掉記錄。沒有調整過就什麼都不做。
   - `RadarChartInstance` 介面的 `resize` 改為 `resize: (width?: number, height?: number) => void`。
   - 在既有的 `onMounted`／`onUnmounted`（加 `resize` 監聽的那一組）以同一個函式加入與移除 `window` 的 `beforeprint` 與 `afterprint` 監聽。
   - 中文註解說明為什麼不能在 `beforeprint` 呼叫不帶參數的 `resize()`（那時仍是螢幕版面）。
3. 其他不動：`printReport` 仍只呼叫 `window.print()`；第一次顯示學習診斷時的 `revealedCharts` 處理不變。

**驗收：** `node_modules/.bin/eslint app/components/student-area/DiagnosisTab.vue` 0 錯誤；`node_modules/.bin/vitest run tests/unit/components/DiagnosisTab.test.ts` 全部通過（7B 的新案例可能同時加入）。不得執行 `nuxt build`。

**不在範圍內：** F5（1024–1280px 雷達圖太小、`.learning-grid` 的欄數）、洞察圖示的 `aria-hidden`、統計卡 `role="group"`、`StudentAreaPage` 外框、`app/layouts/default.vue` 的列印規則、版本號。

### Task 7.2：列印修正的測試（單元 7B，test-writer／sonnet）

**Files:**
- Modify: `tests/unit/components/DiagnosisTab.test.ts`（波 6 的區段是 2 空格縮排、LF；新案例放在 `describe('DiagnosisTab - 學習報告新版面')` 裡，新增 `describe('列印時的雷達圖尺寸')`）

**依據：** Task 7.1 的契約。現有的 `ChartStub` 沒有 `getChart`；新案例用另一個替身（或擴充現有替身但不影響既有案例），在 `setup(props, { expose })` 以 `expose({ getChart })` 提供，回傳 `{ ctx: {}, stop: vi.fn(), resize: vi.fn(), reset: vi.fn(), update: vi.fn() }`（render function 的替身不會自動暴露 setup 回傳值）。以 `window.dispatchEvent(new Event('beforeprint'))`／`'afterprint'` 觸發。

- [ ] **案例：**
  1. 在學習診斷分頁觸發 `beforeprint`：先 `stop()`，再 `resize(600, 420)`（恰好一次）。接著 `afterprint`：`resize()` 不帶參數呼叫一次。
  2. 在診斷分析或差距分析分頁觸發 `beforeprint` 與 `afterprint`：`resize` 完全沒有被呼叫（第一次切到學習診斷時 `revealedCharts` 的那次 `resize()` 要在觸發列印前歸零 mock 或另行計算）。
  3. `ctx` 為 `null` 的實例：觸發兩個事件都不呼叫 `resize`、不拋錯。
  4. 沒有 `beforeprint` 直接 `afterprint`：不呼叫 `resize`。
  5. 卸載後 `beforeprint` 與 `afterprint` 都以同一個函式 `removeEventListener`（比照既有的「resize 監聽」案例），卸載後觸發事件不再呼叫 `resize`。
  6. 列印樣式（讀 SFC 原始碼的 `@media print` 區塊，以字串或簡單解析檢查，比照 `tests/unit/styles/` 讀樣式的做法）：`.report-card` 的規則沒有 `break-inside: avoid`；`.report-hero`、`.insight-card`、`.pr-table tr`、`.radar-chart` 有 `break-inside: avoid`；`.radar-chart canvas` 有 `max-width: 100% !important` 與 `height: auto !important`。
- 既有案例不刪不改。只執行這個檔案：`node_modules/.bin/vitest run tests/unit/components/DiagnosisTab.test.ts`；`node_modules/.bin/eslint` 這個檔案 0 錯誤。不得執行 `nuxt build`。

### Task 7.4：afterprint 不對已銷毀的實例呼叫 resize（code review 低 1，使用者 2026-10-15 要求修正；單元 7C implementer／sonnet、7D test-writer／sonnet，並行）

**問題：** `beforeprint` 與 `afterprint` 之間 PrimeVue 若重建 Chart.js 實例（例如 `radarChartOptions` 或 `radarChartData` 改變），`printResizedChart` 指向已 `destroy()` 的實例（`ctx` 與 `canvas` 為 null），`afterprint` 對它呼叫 `resize()` 會在事件處理中拋出 TypeError，而且記錄不會被清掉。

**契約（凍結，7C 只改 `app/components/student-area/DiagnosisTab.vue` 的 `handleAfterPrint`）：** 先把 `printResizedChart` 取到區域變數並立即設為 `null`，再只有在該實例的 `ctx` 為真時呼叫不帶參數的 `resize()`。已銷毀的實例不呼叫；新建立的實例不必處理（它依容器尺寸建立）。註解說明這個情況。其他不動。

**測試（7D，只改 `tests/unit/components/DiagnosisTab.test.ts` 的 `describe('列印時的雷達圖尺寸')`）：** 新增案例：學習診斷分頁觸發 `beforeprint`（實例 A 被 `resize(600, 420)`），之後把 A 的 `ctx` 設為 `null` 模擬銷毀、`getChart` 改回傳新實例 B，觸發 `afterprint`：A 與 B 的 `resize` 都沒有在 `afterprint` 時被呼叫、不拋錯；再觸發一次 `afterprint` 仍不呼叫。既有案例不刪不改。

驗收同 Task 7.1／7.2（各自的檔案 eslint 0 錯誤、`DiagnosisTab.test.ts` 全部通過、不執行 `nuxt build`）；合併驗證併入 Task 7.3。

### Task 7.5：列印時單科要點掌握度卡片內容消失（波 7 headless 量測的回歸；單元 7E implementer／sonnet、7F test-writer／sonnet，並行）

**問題（2026-10-15 以 `page.pdf()` 量測，1024 與 1920 寬相同）：** Task 7.1 讓 `.report-card` 可以跨頁後，學習診斷分頁的「單科要點掌握度」卡片在 PDF 中只剩第一頁底部的空框與第二頁的標題，「即將推出」與說明文字在整份 PDF 中都不見了（修改前整張卡片移到第二頁、內容完整）。原因是 Chromium 分頁切割 `.learning-grid` 格子內 `display: flex` 的 `.report-card` 時，`break-inside: avoid` 的 `.coming-soon` 被推出卡片而遺失。實驗：列印時 `.report-card { display: block }` 後卡片完整移到第二頁（與修改前相同），診斷分析（20 張洞察卡，第一頁 6 張、沒有被切開的卡片）、差距分析（54 列、第一頁 10 列）與學習診斷的雷達圖結果都不變。只對 `.learning-grid > .report-card` 設 `break-inside: avoid` 也能修，但只要卡片內容超過一頁，同樣的機制又會出現，所以採用 `display: block`。

**契約（凍結，7E 只改 `app/components/student-area/DiagnosisTab.vue` 的 `@media print` 區塊）：** 列印時的 `.report-card` 規則加上 `display: block;`（保留 `box-shadow: none`，不加 `break-inside: avoid`），並以中文註解說明：卡片是 flex 欄時 Chromium 跨頁切割會讓不跨頁的內容消失，列印時是單欄，`flex: 1` 不需要。其他不動。

**測試（7F，只改 `tests/unit/components/DiagnosisTab.test.ts` 的 `describe('列印時的雷達圖尺寸')` 裡的列印樣式案例）：** 新增斷言：`@media print` 區塊中 `.report-card` 的規則有 `display: block`，且仍沒有 `break-inside: avoid`。既有案例不刪不改。

驗收同 Task 7.1／7.2；合併驗證併入 Task 7.3，並以同一套 headless 工具重跑全部情境，確認學習診斷的兩張卡片內容完整。

### Task 7.3：波 7 合併驗證與提交（主代理）

- [ ] **Step 1：** `git status` 與 diff：只有上述兩個檔案，各自只被一個單元修改。
- [ ] **Step 2：** 檢查代理（sonnet，不得做 git 寫入）依序執行 eslint、全部 vitest，再單獨執行 `nuxt build`。
- [ ] **Step 3：** 主代理核對契約；code-reviewer（sonnet）審查合併後的 diff（兩個檔案、一個模組，不觸發 deep-reviewer）。以波 6 的 headless 量測工具（`page.pdf()`，不用 `emulateMedia`）重跑：洞察很多時第一頁不再只有標頭卡、單張洞察卡不跨頁；1024 與 1920 寬從學習診斷列印時雷達圖置中、畫布約 600px；列印後畫布回到螢幕尺寸。
- [ ] **Step 4：** 主代理以 node 腳本更新 `CLAUDE.md`（CRLF）的學習報告段落：列印時卡片可以跨頁；雷達圖在 `beforeprint` 以固定尺寸重排、`afterprint` 回到容器尺寸。
- [ ] **Step 5：** 確認沒有秘密與 `.env` 值後提交：`git add app/components/student-area/DiagnosisTab.vue tests/unit/components/DiagnosisTab.test.ts CLAUDE.md`，提交訊息 `fix: let report cards break across printed pages and size the radar chart for print`。推送分支。不改版本號、不部署。

---

## 波 8：學習診斷在 1024–1280 寬時雷達圖太小（F5，使用者追加，2026-10-16）

使用者看過量測結果後要求照建議做法進行。這一波不改版本號、不部署。與波 11 同時進行（寫入檔案不重疊），合併驗證一起做、分開提交。

**量測（2026-10-15，headless Chrome 155、真實 SFC、側欄 180／60、有無 15px 捲軸）：** 雷達圖高 420px，圖例佔 39px；半徑在 `.radar-chart` 寬度到 462px 時達上限 150.2px（測試資料的科目名稱）。格線每欄寬度為 `.radar-chart` 寬度 + 42px（卡片邊框與內距）。目前的 `@media (min-width: 1024px) { 1fr 1fr }` 在 1024 寬、側欄展開時雷達圖容器 313px、半徑 74；1280 寬 441px、半徑 138。改為 `repeat(auto-fit, minmax(min(100%, 512px), 1fr))` 後，所有量測寬度（1024–1920）與兩種側欄狀態半徑都是 150.2：格線放得下兩個 ≥ 512px 的欄才兩欄（約為視窗 ≥ 1338px 側欄展開或 ≥ 1218px 收合），否則單欄。列印：A4 直式與波 7 相同（單欄、畫布 600px 置中、單科要點掌握度卡片完整）；A4 橫式原本兩欄、雷達圖縮小到約 69%，改後單欄全尺寸，多一頁。限制：512 依測試資料的科目名稱；實際名稱較長（如「勞工行政與勞工立法」）時兩欄的半徑可能低於上限，但在任何寬度都不小於現況。

### Task 8.1：學習診斷格線（單元 8A，implementer／sonnet）

**Files:** Modify: `app/components/student-area/DiagnosisTab.vue`（4 空格縮排、LF）

**契約（凍結）：**
1. `.learning-grid`：`grid-template-columns: minmax(0, 1fr);` 改為 `grid-template-columns: repeat(auto-fit, minmax(min(100%, 512px), 1fr));`，刪除整個 `@media (min-width: 1024px) { grid-template-columns: 1fr 1fr; }`；`gap: 1.25rem` 與 `@media (max-width: 640px) { gap: 1rem; }` 保留。
2. 規則上方的註解改為：`// 學習診斷：格線放得下兩個 ≥ 512px 的欄（雷達圖容器 ≥ 470px，半徑達上限）時兩欄，否則單欄；列印（A4 直、橫）都是單欄`。並註明 512 = 雷達圖半徑達上限的容器寬度 + 卡片邊框與內距 42px，改動 `.radar-chart` 高度、圖表選項或卡片內距時要重算。
3. `@media print` 中 `.report-card` 那段註解的「列印為單欄」維持正確（直、橫式都是單欄），若需要可補一句。
4. 其他不動（波 9 的 `selectedClassId` 已提交，不要改動）。

**驗收：** 這個檔案 eslint 0 錯誤；`node_modules/.bin/vitest run tests/unit/components/DiagnosisTab.test.ts` 通過（8B 同時加案例）。不得執行 `nuxt build`。

**不在範圍內：** 圖表選項（字體、padding、圖例）、`.radar-chart` 高度、列印的 JS、其他分頁、其他檔案、版本號。

### Task 8.2：測試（單元 8B，test-writer／sonnet）

**Files:** Modify: `tests/unit/components/DiagnosisTab.test.ts`（LF）

讀 SFC 原始碼的樣式（不要依賴列印樣式解析器的 `indexOf('@media print')`，獨立找出 `.learning-grid` 的螢幕規則）：`.learning-grid` 的規則含 `grid-template-columns: repeat(auto-fit, minmax(min(100%, 512px), 1fr))`；整個樣式中沒有任何規則把 `.learning-grid` 設為 `1fr 1fr`，也沒有 `min-width: 1024px` 的媒體查詢改它的欄數。既有案例不刪不改。驗收：這個檔案 eslint 0 錯誤、全部通過。不得執行 `nuxt build`。

### Task 8.3：波 8 合併驗證與提交（主代理，與波 11 一起）

- [ ] **Step 1：** `git status`：波 8 只有上述兩個檔案。
- [ ] **Step 2：** 與波 11 共用一次 eslint、全部 vitest、`nuxt build`。
- [ ] **Step 3：** code-reviewer 審查；以量測工具（scratchpad `w8/spike/`）對新的原始碼重跑螢幕寬度 1024–1920、側欄兩種狀態與列印（直、橫），半徑都是 150.2、列印單欄。
- [ ] **Step 4：** 提交：`git add app/components/student-area/DiagnosisTab.vue tests/unit/components/DiagnosisTab.test.ts`，訊息 `fix: size the learning diagnosis grid from its own width so the radar chart stays full size`。推送。CLAUDE.md 沒有寫這個斷點，不需修改。

---

## 波 9：學習報告依頂部列選中的班級（使用者追加，2026-10-15）

使用者附截圖：頂部列班級選「超函115年高考(三級)…」、科目未選，學習報告仍顯示另一個班級（116年高考(三級)勞工行政年度班），要求「學習報告一樣依最上方的班級篩選」。同時詢問的問答紀錄依頂部列篩選，使用者決定先不改。這一波不改版本號、不部署（下次部署的版本為 `20261015005`）。F5（波 8）的量測結果回來、使用者確認做法後另行進行，不與這一波重疊。

**原因：** 頂部列的班級選單只改 `useSubjectSwitcher` 內部的區域 ref `selectedClassId`（`selectCourse` 不寫 store），要選了科目才 `setCurrent`；`DiagnosisTab` 讀的是 `currentSubjectStore.classId`，所以只選班級時報告不變。

**做法：** 把頂部列選中的班級移到 `useCurrentSubjectStore`（不持久化），學習報告改讀它。只選班級不改 `classId`／`subjectId`，所以觀看紀錄、收藏影片與側邊欄「觀看課程」的行為不變。

### Task 9.1：選中班級移到 store（單元 9A，implementer／sonnet）

**Files:**
- Modify: `app/stores/currentSubject.ts`（4 空格縮排、LF）
- Modify: `app/composables/useSubjectSwitcher.ts`（2 空格縮排、LF）

**契約（凍結）：**

1. `useCurrentSubjectStore` 新增：
   - `selectedClassId: Ref<string>`：頂部列班級選單目前選中的班級（CourseSeq 字串）。初始值為 `classId` 的值。**不持久化**：`persist.pick` 維持 `['classId', 'subjectId']`。
   - `selectClass(newClassId: string | number): void`：只設 `selectedClassId = String(newClassId)`，不動 `classId`／`subjectId`。
   - `setCurrent` 與 `clear` 同時把 `selectedClassId` 設為新的 `classId`（`clear` 為 `''`）。這修正了原本「選了別的班級但沒選科目，再進入同一班級的看課頁時，選單仍停在別的班級」的情況（`classId` 沒變、舊的 watch 不會觸發）。
   - 以 `watch(classId, (v) => { selectedClassId.value = v }, { flush: 'sync' })` 讓持久化還原（外掛直接改 state，不經 `setCurrent`）與其他直接改 `classId` 的情況也同步。
   - 檔頭的契約註解補一句：`selectedClassId` 是頂部列選中的班級，只選班級時不改 `classId`／`subjectId`；學習報告依它決定班級。
   - 回傳物件加入 `selectedClassId` 與 `selectClass`。其他（`hasCurrent`、`playerPath`、`currentCourse`…）不變。
2. `useSubjectSwitcher`：
   - 拿掉區域 `ref` 與同步用的 `watch`；`selectedClassId` 改為 `computed<string>({ get: () => store.selectedClassId, set: (v) => store.selectClass(v) })`，回傳的名稱與型別用法不變（元件仍以 `selectedClassId` 的 `.value` 讀取）。
   - `selectCourse(classId)` 改為呼叫 `currentSubjectStore.selectClass(classId)`。
   - `selectSubject`、`selectedSubjectId`、`subjectOptions`、`SUBJECT_SWITCH_STAY_ROUTES` 的內容不變（`selectSubject` 仍以 `selectedClassId.value` 為班級）。
   - `selectedClassId` 那行註解改為說明它存在 store、跨頁保留，只選班級不改當前科目。

**驗收：** 兩個檔案 `node_modules/.bin/eslint` 0 錯誤；`node_modules/.bin/vitest run tests/unit/stores/currentSubject.test.ts tests/unit/composables/useSubjectSwitcher.test.ts tests/unit/components/SubjectSwitcher.test.ts tests/unit/components/AppTopbar.test.ts` 全部通過（9C 的新案例可能同時加入）。不得執行 `nuxt build`。

**不在範圍內：** `DiagnosisTab.vue`、`SubjectSwitcher.vue`、`AiHistoryTab.vue`（使用者決定先不改）、`WatchHistoryTab`／`SavedCoursesTab`、`plugins/current-subject.client.ts`、`stores/auth.ts` 的登出（已呼叫 `clear`）、版本號。

### Task 9.2：學習報告改讀選中的班級（單元 9B，implementer／sonnet）

**Files:**
- Modify: `app/components/student-area/DiagnosisTab.vue`（4 空格縮排、LF）

**契約（凍結）：** `selectedCourseSeq` 改以 `currentSubjectStore.selectedClassId` 找班級（取代 `currentSubjectStore.classId`）；找不到時（空字串、不在清單內）仍取第一個班級。註解改為「依頂部列選中的班級（只選班級、未選科目時也算）」。既有的 `watch(selectedCourseSeq, …)` 與請求序號不變，所以切換班級時會重新載入、舊回應作廢。其他不動。

**驗收：** `node_modules/.bin/eslint app/components/student-area/DiagnosisTab.vue` 0 錯誤；`node_modules/.bin/vitest run tests/unit/components/DiagnosisTab.test.ts` 全部通過（9D 的新案例可能同時加入；既有案例若以 `classId` 設定班級，經 `setCurrent` 設定者仍會通過，直接改 `classId` 者因 sync watch 也會通過）。不得執行 `nuxt build`。

**不在範圍內：** `@media`、`.learning-grid` 與雷達圖尺寸（F5，波 8）、列印、其他元件。

### Task 9.3：測試（單元 9C 與 9D，test-writer／sonnet，並行）

**9C** 只改 `tests/unit/stores/currentSubject.test.ts`（LF）與 `tests/unit/composables/useSubjectSwitcher.test.ts`（CRLF，保持 CRLF）：
1. store：初始 `selectedClassId` 等於 `classId`；`selectClass('1002')` 只改 `selectedClassId`，`classId`、`subjectId`、`hasCurrent`、`playerPath` 不變；`setCurrent` 後 `selectedClassId` 等於新班級（含新舊 `classId` 相同、但先 `selectClass` 到別班的情況）；`clear` 後為 `''`；直接以 `store.classId = 'x'`（或 `$patch`）改 `classId` 時同步；持久化只含 `classId` 與 `subjectId`（若既有測試有檢查 persist 設定的方式，比照；沒有就檢查 localStorage 寫入的內容不含 `selectedClassId`）。
2. switcher：`selectCourse('1002')` 後 store 的 `selectedClassId` 為 `'1002'`、`classId` 不變；兩個 `useSubjectSwitcher()` 實例共用同一個選中班級；`selectSubject` 在 stay 頁面以選中班級呼叫 `setCurrent`、其他頁面以選中班級導頁（既有案例應已涵蓋，確認仍通過）。
- 既有案例不刪；若某個既有案例依賴「選中班級是區域狀態」而失敗，回報而不是改寫斷言。

**9D** 只改 `tests/unit/components/DiagnosisTab.test.ts`（LF）：新增案例：已 `setCurrent` 為班級 A 時報告為 A；之後只 `selectClass(B)`（不選科目）→ 以 B 的選課序重新請求 `/radar/data`，標頭班級名稱為 B；`selectClass` 到不在清單內的值 → 回到第一個班級。既有案例不刪不改。

驗收：各自檔案 eslint 0 錯誤；各自的測試檔全部通過。不得執行 `nuxt build`。

### Task 9.4：波 9 合併驗證與提交（主代理）

- [ ] **Step 1：** `git status` 與 diff：只有上述六個檔案，各自只被一個單元修改。
- [ ] **Step 2：** 檢查代理（sonnet，不得做 git 寫入）依序執行 eslint、全部 vitest，再單獨執行 `nuxt build`。
- [ ] **Step 3：** 主代理核對契約；code-reviewer（sonnet）審查合併後的 diff；改了 store 契約、跨兩個模組，另由 deep-reviewer（opus）審查（SSR 與持久化還原、與看課頁路由同步外掛的互動）。
- [ ] **Step 4：** 主代理以 node 腳本更新 `CLAUDE.md`（CRLF）：`useCurrentSubjectStore` 有不持久化的 `selectedClassId`（頂部列選中的班級），學習報告依它決定班級；只選班級不改當前科目。
- [ ] **Step 5：** 確認沒有秘密與 `.env` 值後提交：`git add` 上述檔案與 `CLAUDE.md`，提交訊息 `fix: make the learning report follow the class picked in the top bar`。推送分支。不改版本號、不部署。

---

## 波 10：登入後先進觀看課程（使用者追加，2026-10-15）

使用者要求「登入後第一頁先進首頁：觀看課程，預設為第一個科目」。確認的決定：這台電腦記得當前科目且該科目仍存在、未過期時進該科目，否則進第一個班級的第一個未過期科目；已登入時直接開分站根路徑（`/`）也一樣。深度審查更正：`loginWithToken` 先呼叫 `logout(true)` 清掉當前科目，登入逾時按「重新登入」也會先登出，而且當前科目依分站網域分開保存，所以登入後一律進第一個未過期科目；記得的科目只在已登入時開分站 `/` 或 `/login` 時用到。程式不需修改。這一波不改版本號、不部署。波 9 提交後才開始。

**現況：** `app/middleware/brand.global.ts` 在分站以網址的 token 登入成功後（沒有 `return_to` 時）、已登入時開 `/`、已登入時開分站的 `/login`，以及本機已登入時開 `/`，都導向 `/myCourses`。中介層在測試環境直接 return（`import.meta.test`），無法以單元測試涵蓋，所以決定目的地的邏輯抽成可測的函式。

### Task 10.1：登入後的目的地（單元 10A，implementer／sonnet）

**Files:**
- Create: `app/utils/landingPath.ts`（2 空格縮排、LF）
- Modify: `app/middleware/brand.global.ts`（4 空格縮排；換行格式維持原檔）

**契約（凍結）：**

1. `app/utils/landingPath.ts` 匯出：
   - `LANDING_FALLBACK = '/myCourses'`。
   - `async function resolveLandingPath(): Promise<string>`：
     1. `courseStore.hasFetched` 為 false 時 `await courseStore.fetchCourses()`（它本身不拋錯；仍以 try/catch 包住，任何例外都回傳 `LANDING_FALLBACK`）。
     2. `courseStore.error` 有值或 `courses` 為空 → `LANDING_FALLBACK`。
     3. `currentSubjectStore.hasCurrent` 且 `currentSubjectStore.currentSubject` 不為 null 且其 `is_expire !== 1` → `playerPathOf(classId, subjectId)`。
     4. 否則依 `courseStore.courses` 的順序、各班級 `Subject` 的順序，取第一個 `is_expire !== 1` 的科目 → `playerPathOf(CourseSeq, SubjectString)`。
     5. 都沒有 → `LANDING_FALLBACK`。
   - 不寫入 `currentSubjectStore`（進入看課頁後由 `plugins/current-subject.client.ts` 記錄）。中文註解說明上述順序。
2. `brand.global.ts`：
   - token 登入成功、清掉網址參數後：有 `return_to` 時照舊；否則 `return navigateTo(await resolveLandingPath(), { replace: true })`。
   - 分站已登入時開 `/login`：改導向 `'/'`（`replace: true`），由下一條處理。
   - 分站與本機已登入時開 `/`：`import.meta.client` 時 `return navigateTo(await resolveLandingPath(), { replace: true })`；伺服器端直接 `return`（讓 `pages/index.vue` 的載入畫面先渲染，課程清單只在用戶端請求；Nuxt 會在用戶端初次載入時再執行一次中介層）。
   - 相關註解（「導向 myCourses」）改為新的說明。其他分支（未登入、主網域、第 7 站、`ch` 參數、重導計數）不動。

**驗收：** `node_modules/.bin/eslint app/utils/landingPath.ts app/middleware/brand.global.ts` 0 錯誤；`node_modules/.bin/vitest run tests/unit/utils/landingPath.test.ts`（10B 同時撰寫）通過。不得執行 `nuxt build`。

**不在範圍內：** `DIALOG_LANDING_ROUTE` 與彈窗的網址（仍為 `/myCourses`）、看課頁內導回 `/myCourses` 的情況、`currentSubjectStore.playerPath`、`pages/index.vue`、`pages/myCourses.vue`、`stores/auth.ts`、版本號。

### Task 10.2：目的地的測試（單元 10B，test-writer／sonnet）

**Files:** Create: `tests/unit/utils/landingPath.test.ts`（LF）

依 Task 10.1 的契約，以真的 Pinia（`setActivePinia(createPinia())`）與 `vi.mock('~/composables/useBackendApi', …)` 或直接設定 `courseStore.courses`／`hasFetched`／`error`（並 spy `fetchCourses`）：
1. 尚未載入時會呼叫一次 `fetchCourses`；已載入時不呼叫。
2. 記得的科目有效 → 該科目的看課頁。
3. 記得的科目已過期、或不在清單內 → 第一個未過期科目。
4. 沒有記得的科目 → 第一個班級的第一個未過期科目；第一個班級的科目全部過期時取下一個班級的。
5. 全部過期、清單為空、`error` 有值、`fetchCourses` 拋錯 → `/myCourses`。
6. 呼叫後 `currentSubjectStore` 的 `classId`／`subjectId` 不變。

驗收：這個檔案 eslint 0 錯誤、全部通過。不得執行 `nuxt build`。

### Task 10.3：波 10 合併驗證與提交（主代理）

- [ ] **Step 1：** `git status` 與 diff：只有上述三個檔案。
- [ ] **Step 2：** 檢查代理（sonnet，不得做 git 寫入）依序執行 eslint、全部 vitest，再單獨執行 `nuxt build`。
- [ ] **Step 3：** 主代理核對契約；code-reviewer（sonnet）審查 diff；改到登入流程的中介層，另由 deep-reviewer（opus）審查（伺服器與用戶端各執行一次中介層、重導計數、`return_to`、課程清單載入失敗、主網域與 POC 不受影響）。
- [ ] **Step 4：** 主代理以 node 腳本更新 `CLAUDE.md`（CRLF）登入流程第 4 步與「Pages」中 `/myCourses` 的說明。
- [ ] **Step 5：** 確認沒有秘密與 `.env` 值後提交：`git add app/utils/landingPath.ts app/middleware/brand.global.ts tests/unit/utils/landingPath.test.ts CLAUDE.md`，提交訊息 `feat: land on the player for the current or first subject after login`。推送分支。不改版本號、不部署。

---

## 波 11：看課頁影片放大、四周留白減半（使用者追加，2026-10-16）

使用者附原型截圖要求「觀看課程中間的影片區放大，左右上下皆要縮小」，選定「留白減半＋右側面板 340px」：頁面四邊 1rem → 0.5rem、影片欄與右側面板間距 1.25rem → 0.75rem、影片與按鈕列間距 0.75rem → 0.5rem、右側面板 380px → 340px（1366×768 側欄展開時影片約 754×424 → 818×460）。使用者自己改的 `BaseVideoPlayer.vue`（封鎖播放器右鍵選單、`controlslist="nodownload"`、`disablepictureinpicture`，未提交）依使用者指示一起納入這一波的合併驗證與提交；快照在 scratchpad `w11/`。這一波不改版本號、不部署。

### Task 11.1：留白與面板寬度（單元 11A，ui-tweaks／sonnet）

**Files:**
- Modify: `app/pages/courses/[classId]/[id].vue`（2 空格縮排、**CRLF**）
- Modify: `app/components/player/PlayerToolArea.vue`（2 空格縮排、LF）
- Modify: `app/components/player/PlayerSidePanel.vue`（2 空格縮排、LF）

**契約（凍結）：**
1. `[id].vue`：內層 `.player-page > .player-page` 的 `padding: 1rem` → `0.5rem`（劇院模式的 0 不變）；`.player-layout` 的 `grid-template-columns: minmax(0, 1fr) 380px` → `340px`、`gap: 1.25rem` → `0.75rem`（收合 48px、劇院與 < 1024px 不變）；兩段註解的數字（上下各 1rem、公式中的 2rem、展開 380px）改為新值。
2. `PlayerToolArea.vue`：`.player-tool-area` 的 `row-gap: 0.75rem` → `0.5rem`；寬度公式與桌面 `.tool-stage` 的 `max-height` 公式中的 `- 3.25rem - 0.75rem - 2rem` 都改為 `- 3.25rem - 0.5rem - 1rem`（`3.25rem` 按鈕列高度不變；劇院模式公式不變）；相關註解的數字一起改。
3. `PlayerSidePanel.vue`：桌面 sticky 的 `top: 1rem` → `0.5rem`、`width: 380px` → `340px`、`height: calc(100vh - var(--header-h) - 2rem)` → `- 1rem`；註解若有數字一起改。其他不動。
4. 其他規則、堆疊層限制（`tests/unit/styles/playerStacking.test.ts`）、手機版的其他間距都不動。合併量測發現：`.player-layout` 的 `gap` 與 `.player-tool-area` 的 `row-gap` 不在媒體查詢內，所以 < 1024px 時影片與按鈕（12 → 8px）、按鈕與下方卡片（20 → 12px）也一起縮小；與使用者「四周皆縮小」一致，保留。

**驗收：** 三個檔案 eslint 0 錯誤；`node_modules/.bin/vitest run tests/unit/styles/` 通過（11B 同時更新 `playerDesktopFill.test.ts`）。不得執行 `nuxt build`。

**不在範圍內：** `BaseVideoPlayer.vue`（使用者自己的修改，不得動）、側邊欄 rail 寬度、頂部列、`app/layouts/default.vue`、版本號、CLAUDE.md。

### Task 11.2：測試（單元 11B，test-writer／sonnet）

**Files:** Modify: `tests/unit/styles/playerDesktopFill.test.ts`（LF）

依 Task 11.1 的契約更新常數 `ROOT_WIDTH`、`MAX_HEIGHT` 與相關案例名稱、反例的替換規則（原本針對 `2rem`、`0.75rem` 的 regex 改為新值，每個反例仍須讓檢查器失敗）。新增檢查：`[id].vue` 內層 `.player-page` padding 為 `0.5rem`、`.player-layout` 為 `minmax(0, 1fr) 340px` 與 `gap: 0.75rem`、`PlayerSidePanel.vue` 桌面 `width: 340px`、`top: 0.5rem`、`height: calc(100vh - var(--header-h) - 1rem)`、`PlayerToolArea.vue` 的 `row-gap: 0.5rem`（比照檔案內既有讀 SFC 樣式的做法）。既有案例的意圖不變。驗收：這個檔案 eslint 0 錯誤、`vitest run tests/unit/styles/` 通過。不得執行 `nuxt build`。

### Task 11.3：波 11 合併驗證與提交（主代理）

- [ ] **Step 1：** `git status`：上述四個檔案加上使用者的 `BaseVideoPlayer.vue`；`BaseVideoPlayer.vue` 與快照相同。
- [ ] **Step 2：** 檢查代理（sonnet，不得做 git 寫入）依序執行 eslint、全部 vitest，再單獨執行 `nuxt build`。
- [ ] **Step 3：** 主代理核對契約；code-reviewer（sonnet）審查合併後的 diff（含 `BaseVideoPlayer.vue`）。以 headless Chrome 量測 1920×1080、1366×768、1024×768 影片框與影片大小、按鈕列底邊與右側面板底邊對齊、劇院模式與 390 寬不變。
- [ ] **Step 4：** 主代理以 node 腳本更新 `CLAUDE.md`（CRLF）：右欄 340px、按鈕列距視窗底部 0.5rem、side panel sticky `top: 0.5rem`（兩處）。
- [ ] **Step 5：** 確認沒有秘密與 `.env` 值後提交兩個提交：先 `git add app/components/player/BaseVideoPlayer.vue`，訊息 `feat: block the player context menu, downloads and picture-in-picture`；再 `git add` 上述四個檔案與 `CLAUDE.md`，訊息 `style: halve the player page spacing and narrow the side panel to 340px`。推送分支。不改版本號、不部署。

---

## 波 12：右側面板與影片下方按鈕縮小（使用者追加，2026-10-16）

使用者附截圖要求「右側的面板與影片下方的按鈕都縮小一點」。選定：右側面板 340px → 300px、按鈕列高度 3.25rem → 2.5rem、`.tool-btn` 字級 1rem → 0.9375rem（15px）。< 1024px 的規則不變。這一波不改版本號、不部署。

### Task 12.1：面板寬度、按鈕列高度與字級（單元 12A，ui-tweaks／sonnet）

**Files:**
- Modify: `app/pages/courses/[classId]/[id].vue`（2 空格縮排、**CRLF**）
- Modify: `app/components/player/PlayerToolArea.vue`（2 空格縮排、LF）
- Modify: `app/components/player/PlayerSidePanel.vue`（2 空格縮排、LF）

**契約（凍結）：**
1. `[id].vue`：`.player-layout` 的 `grid-template-columns: minmax(0, 1fr) 340px` → `300px`；註解中的「展開 340px」改為 300px。收合 48px、劇院與 < 1024px 不變。
2. `PlayerToolArea.vue`：寬度公式與桌面 `.tool-stage` 的 `max-height` 公式中的 `- 3.25rem` 改為 `- 2.5rem`，其餘 `- 0.5rem - 1rem` 不變；`.tool-buttons` 的 `height` 改為 `2.5rem`；`.tool-btn` 的 `font-size` 改為 `0.9375rem`（< 1024px 的規則不變）。相關註解的數字一起改。
3. `PlayerSidePanel.vue`：桌面 `width: 340px` → `300px`。其他不動。
4. 其他規則、堆疊層限制（`tests/unit/styles/playerStacking.test.ts`）與手機版間距都不動。
5. `CLAUDE.md`（CRLF）：「右欄 340px」改為 300px，「按鈕列高度（3.25rem）」改為 2.5rem。由主代理以 Edit 直接更改，不經派發。

**驗收：** 三個源碼檔 eslint 0 錯誤；`node_modules/.bin/vitest run tests/unit/styles/` 通過。不得執行 `nuxt build`。

**不在範圍內：** `BaseVideoPlayer.vue`、側邊欄 rail 寬度、頂部列、`app/layouts/default.vue`、版本號、部署。

### Task 12.2：測試（單元 12B，test-writer／sonnet）

**Files:** Modify: `tests/unit/styles/playerDesktopFill.test.ts`（LF）

依 Task 12.1 的契約更新 `playerDesktopFill.test.ts` 中與 340px、3.25rem、`.tool-btn` 字級有關的斷言、常數與反例的替換規則；每個反例仍須讓檢查器失敗。既有案例的意圖不變。驗收：這個檔案 eslint 0 錯誤、`vitest run tests/unit/styles/` 通過。不得執行 `nuxt build`。

### Task 12.3：波 12 合併驗證與提交（主代理）

- [ ] **Step 1：** `git status`：上述三個源碼檔、測試檔、`CLAUDE.md` 與本計畫文件，沒有其他檔案。
- [ ] **Step 2：** 檢查代理（sonnet，不得做 git 寫入）依序執行 eslint、`vitest run tests/unit/styles/`，再單獨執行 `nuxt build`。
- [ ] **Step 3：** 主代理核對契約；以 headless Chrome 量測 1920×1080、1366×768、1024×768 的右側面板寬度（300px）、按鈕列高度（2.5rem）與底邊對齊，390 寬不變。
- [ ] **Step 4：** 確認沒有秘密與 `.env` 值後提交並推送分支。不改版本號、不部署。

---

## 手動檢查

手動檢查由使用者在自己的瀏覽器執行；每一波提交後由主代理告知該檢查哪幾項。開發伺服器以 `node_modules/.bin/nuxt dev` 啟動（`superbox3.localhost:3000`），不可與 vitest 或 `nuxt build` 同時執行。

| # | 檢查 | 寬度 | 波 |
|---|---|---|---|
| P1 | 影片與三顆按鈕不必捲動即完整顯示；影片欄佔滿剩餘寬度；有 4:3 影片時，影片在 16:9 框內加黑邊、不蓋住按鈕 | 1920×1080、1366×768 | 1 |
| P2 | 三個工具面板開關、切換；影片在面板下繼續播放；電子筆記草稿在關閉後仍在；點筆記的時間跳轉後工具面板關閉、影片停在該秒；編輯筆記時點編輯區（內容、時間、儲存、取消）不跳轉、不關閉面板 | 1366 | 1 |
| P3 | 課堂／字幕／教材分頁；字幕點擊跳轉；教材下載；課程說明位於教材上方；沒有教材的課堂顯示「本課堂沒有教材」 | 1366 | 1、2 |
| P4 | ☰ 收合與展開；收合時影片變寬；劇院模式只剩影片，左側導覽列隱藏 | 1366 | 1 |
| P5 | AI助教 按鈕只在看課頁出現；發問、新對話、歷史、重試；關閉再開啟對話保留；切換課堂對話清空；注音輸入時按 Enter 選字不會送出；以 Enter 與點「發送」各送出一次，等待回覆時焦點都留在輸入框，按空白鍵不會暫停影片；390 寬度點「發送」後，鍵盤與「思考中」的顯示可以接受；按 × 關閉後頁面不跳動 | 1366、390 | 1 |
| P6 | 收合狀態下按 AI助教，面板先展開；劇院模式中按 AI助教，離開劇院模式並顯示面板；AI 面板開著時進入劇院模式，再按 AI助教，同樣離開劇院模式並顯示面板 | 1366 | 1 |
| P7 | 手機單欄順序；工具面板在按鈕下方展開；控制列沒有抽屜按鈕；開啟播放器設定選單，第一項「畫質」看得到也點得到；捲到清單下方點選課堂，頁面捲回影片 | 390、768 | 1 |
| P8 | 模擬全螢幕（以 iOS 使用者代理檢查）：播放器蓋滿視窗，頂部列、側邊欄、工具面板、右側面板都被蓋住；開著工具面板進入再離開，工具面板恢復 | 390、1024 | 1 |
| P9 | 快捷鍵在工具面板與 AI 面板的輸入框內不觸發 | 1366 | 1 |
| P10 | 切換課堂：課堂清單鎖定、續播位置、進度儲存、收藏與現在相同；目前課堂以標記色顯示 | 1366 | 1、2 |
| P11 | 開啟播放器設定選單與「播放速度」子選單：標題列（返回）在畫面內，選項在選單內捲動，捲到底時頁面不跟著捲；選 2x 生效；字體大小子選單的滑桿可用；1366×768 的選單外觀與修改前相同 | 390×844、360×780、1366×768 | 4 |
| P12 | 桌面影片框：填滿影片欄寬度，按鈕列底邊距視窗底部 1rem、與右側面板底邊對齊；影片在框內加黑邊；工具面板蓋滿影片框；1024×768 右側面板展開時影片框為正方形、收合後貼底；劇院模式、模擬全螢幕與 390 寬維持原樣 | 1920×1080、1366×768、1024×768、390×844 | 5 |
| P13 | 側邊欄與手機抽屜沒有「我的課程」；登入後仍落在課程列表；尚未選科目時「觀看課程」仍回到課程列表 | 1366、390 | 5 |
| P14 | 觀看紀錄：頂部列選定科目後只列出該班級該科目的紀錄；在觀看紀錄頁切換科目時留在頁面並重新載入；關鍵字、日期與分頁仍可用；在其他頁面切換科目照舊跳到看課頁 | 1366 | 5 |
| P15 | 學習報告：沒有班級按鈕；報告與 Tag 顯示頂部列的當前班級；在學習報告頁切換到另一班級的科目時留在頁面、報告換成該班級；尚未選科目時顯示第一個班級 | 1366、390 | 5 |
| P16 | 收藏影片：與 P14 相同（只列出當前班級與科目的收藏、在收藏影片頁切換科目時留在頁面）；取消收藏後清單仍只有當前科目 | 1366 | 5 |
| P17 | 學習報告新版面：標頭卡（頭像、姓名、班級、總課程／進行中／已完成）、三個分頁切換與鍵盤操作、學習診斷的雷達圖與「即將推出」、差距分析的 PR 表；列印預覽只有報告內容 | 1920×1080、1366×768、390×844 | 6 |
| P18 | 側邊欄與手機抽屜只剩觀看課程、觀看紀錄、收藏影片、問答紀錄、學習報告；直接開 `/quiz-history`、`/my-notes` 與 `/student-area?tab=my-notes` 仍可用且標題正確 | 1366、390 | 6 |
| P19 | 桌面播放 16:9 與 4:3 影片數分鐘，浮水印每次換位置都在影片畫面上，不在黑邊 | 1920×1080、1366×768 | 6 |
| P20 | 手機播放時點一下顯示控制列，字幕在控制列上方、不蓋住進度條 | 390×844 | 6 |
| P21 | 學習報告列印預覽：洞察很多時第一頁接著標頭卡印出洞察，單張洞察卡與 PR 表的列不被切開；從學習診斷列印時雷達圖置中、比螢幕上大或一樣大，關閉列印預覽後畫面上的雷達圖恢復原狀 | 1920×1080、1024×768 | 7 |
| P22 | 學習診斷：1024×768 與 1280 寬（側欄展開）雷達圖單欄、與 1920 寬時一樣大，「即將推出」卡片在下方；1366 寬以上（或側欄收合的 1280 寬）兩欄；切換側欄展開與收合時欄數跟著變；列印直式與橫式都是單欄、雷達圖置中 | 1024×768、1280×800、1366×768、1920×1080 | 8 |
| P23 | 學習報告頁在頂部列只選另一個班級（不選科目）：報告與標頭班級換成該班級；再選科目仍留在頁面；到觀看紀錄頁只選班級不影響清單；進入任一看課頁後頂部列班級回到該課的班級；重新整理後報告回到當前科目的班級 | 1366 | 9 |
| P24 | 從主網域登入後直接進觀看課程的第一個科目（不經過課程列表）；側邊欄「觀看課程」與頂部列顯示該科目；已登入時在網址列直接輸入分站 `/` 與 `/login`（整頁重新載入）進看課頁，且是剛才看的科目；帶 `return_to` 時仍回原頁；課程列表 `/myCourses` 仍可直接開啟 | 1366、390 | 10 |
| P25 | 看課頁四周留白變小、影片變大；按鈕列底邊與右側面板底邊對齊並距視窗底部約 8px；右側面板 340px 時課堂名稱、進度與字幕、教材分頁仍可讀；收合、劇院模式、模擬全螢幕與手機版正常；播放器上按右鍵不出現瀏覽器選單（字幕回報表單內仍可貼上），沒有下載與子母畫面選項 | 1920×1080、1366×768、1024×768、390×844 | 11 |
| P26 | 右側面板 300px 時課堂名稱、進度與字幕、教材分頁仍可讀；按鈕列變矮、影片變大；按鈕列底邊仍與右側面板底邊對齊；收合、劇院模式、模擬全螢幕與手機版正常 | 1920×1080、1366×768、1024×768、390×844 | 12 |

## 標準格式

每一份派發都使用 `delegation.md` 的單元規格（Goal、Owns、May read、Frozen contracts、Acceptance、Out of scope、Report format），並明確指定 `model`（opus 以下）。每一份回報都必須包含 Changed、Verified、Assumptions、Contract issues、Open items；缺少 Verified 視為未驗證，退回補齊。回報中的變更若含署名，退回移除。
