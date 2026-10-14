# 新 UI 遷移（規格 1）決策紀錄

日期：2026-10-13 至 2026-10-14

本紀錄記錄實作規格 1 期間所做的裁定，以及每項裁定若判斷錯誤的代價。之後的工作（特別是規格 2）可依此重新檢討這些裁定，不必從提交歷史重建判斷過程。

- 規格：[`2026-10-13-new-ui-migration-design.md`](../specs/2026-10-13-new-ui-migration-design.md)
- 實作計畫：[`2026-10-13-new-ui-migration.md`](../plans/2026-10-13-new-ui-migration.md)
- 分支：`feat/new-ui-migration`（尚未推送、尚未合併）
- 提交範圍：自 `9926fee` 之後依序為 `e74553c`（規格與計畫）、`8531acc`（契約）、`9626f9c`（色碼清除）、`1176a83`（外殼）、`7deaea8`（學員專區拆頁與彈窗）、`c65f0b0`（CLAUDE.md 交接說明）、`16a2ad2`（決策紀錄與規格更正）、`e57081a`（.gitignore 規則與文件更新）

## 裁定

| 編號 | 裁定 | 理由 | 若判斷錯誤的代價 |
|---|---|---|---|
| R1 | 依負責人的委派規則，以平行波次執行，取代串行的子代理流程（每任務各自審查與提交）。每波結束後提交一次。 | 負責人的全域規則優先於流程技能；核准的計畫即以波次撰寫。 | 只影響流程：單一任務的審查粒度不再，缺陷要到波次審查時才會發現。 |
| R2 | 派工不使用 Workflow 工具，改用一般的子代理派工：同一則訊息內並行呼叫，每個代理都明確指定 model。 | 當時多代理編排模式為關閉狀態。 | 只影響流程，無產品影響。 |
| R3 | 平行建置波次中，只有指定的一個單元執行 vitest（第 2、3 波為 test-writer，第 1 波無人執行）；vitest 與 `nuxt build` 不同時執行。其他單元以 grep 與 eslint 檢查自己的檔案，完整的 lint 與測試於合併後執行。 | 並行的 vitest 共用 `node_modules/.cache/nuxt`，曾互相衝突。 | 對產品無影響；若某單元破壞了自己的測試，要到合併驗證時才會發現，晚一輪。 |
| R4 | 第 0 波（共用契約）在提交前同時經過正確性審查與架構審查。 | 依委派規則，提交前需審查；契約與認證相關檔案（`app/stores/auth.ts` 的登出清除）有變動，屬於需要深度審查的情況。計畫原本只列 lint 與測試。 | 審查時間。 |
| R5 | 第 1 波（色碼清除）在一般審查之外，另加 deep-reviewer 審查，涵蓋設計語意（同類用途是否選了同一個 token）。 | 該波涉及 17 個檔案、跨多個模組，符合委派規則的深度審查條件。 | 審查時間與 token 消耗。 |
| R6 | 波 3 的驗收 grep 預期剛好一行結果：`app/app.vue` 的 `path.startsWith('/student-area')`，而非「無輸出」。 | 計畫中的 grep 樣式會命中該行。 | 無。該分支現在是不可達的死碼（`app/app.vue` 第 123 行），可以移除。 |
| R7 | `AppSidebar.vue` 自行持有 mounted 旗標：收合狀態與「觀看課程」連結，只有在掛載後才採用從 localStorage 還原的值；版面不傳入任何值。 | 避免伺服器渲染與用戶端的 class、`href` 不一致造成的 hydration 不符。 | 若要改由版面持有此旗標，需同時修改 `AppSidebar.vue` 與 `app/layouts/default.vue` 兩個檔案。 |
| R8 | 第 2 波提交後，先由負責人以手動檢查 H1–H5、H9、H10 驗證，確認通過後才開始第 3 波。 | 負責人要求在波次結束時自行檢查；第 3 波會改寫其開發伺服器正在顯示的工作目錄。 | 只影響流程；若檢查失敗，需多一次修正提交，並等待負責人回報。 |
| R9 | 半透明色一律寫成 `rgba(var(--c-*-rgb), 透明度)`。`app/assets/styles/tokens.scss` 為主色、強調色、高亮色、成功、警告、危險、資訊、AI 等八個色彩各提供一個 `-rgb` 分量變數；不使用 `color-mix()`。 | 專案目前沒有使用 `color-mix()`，而舊版 Safari（16.2 之前）會丟棄該宣告。`-rgb` 變數在所有支援 CSS 變數的環境都可運作，色碼替換因此是一對一。 | 修改色碼時，需同時維護色碼與對應的 `-rgb` 變數兩處；`tests/unit/styles/tokens.test.ts` 負責檢查兩者一致。 |
| R10 | `logout()` 會清除記住的班級與科目（`useCurrentSubjectStore().clear()`），而 `loginWithToken` 會先呼叫 logout，因此記住的科目只在同一次登入期間有效。 | 避免在共用電腦上，前一位學員的科目被下一位學員沿用。 | 若要做到跨登入續播，需在持久化紀錄上加入所屬學員的識別（學員編號）作為擁有者鍵，並修改 store、auth 與一個測試。產品負責人已確認保留目前的做法。 |
| R11 | PrimeVue 的 `severity="warn"`（Aura 主題的橘色）視為殘留的橘色：從動作按鈕移除；徽章與標籤改為 `secondary`（共九處）；兩個品牌的登入按鈕改為 `primary`（深藍）。 | 規格的判準為「範圍內不得有橘色」；兩個品牌共用深藍與香檳金。 | 需在九處還原 `severity` 屬性。 |
| R12 | 看課頁（路由 `/courses/`）的頂部列不固定。外殼會加上 `is-player-route` 類別，`app/layouts/default.vue` 的樣式規則將頂部列設為非固定。這與規格「全站固定」不同。 | 播放頁為凍結檔案，其自身的固定大綱與播放器內 z-index 999–1100 的覆蓋層，會與 z-index 100 的固定頂部列重疊（`app/components/shell/AppTopbar.vue`）。 | 刪除一條 CSS 規則與該類別即可還原；於規格 2 重新檢討。 |
| R13 | `app/components/ui/StudentAreaPage.vue` 以 `:deep` 隱藏各分頁元件自帶的 `.tab-title` 與 `.tab-description`，並以 `:has()` 規則收合只剩空殼的 `.tab-header`；不修改分頁元件本身。 | 波 3 中分頁元件已凍結；標題改由 `PageHero` 提供。 | 刪除上述規則即可還原。已知殘留：學習報告頁頂端約 1.5rem 的空白。 |
| R14 | 版面在 `app/layouts/default.vue` 以 document 層級的 keydown 監聽器（`blockShortcutKeys`）於彈窗開啟時攔下非 Escape 的按鍵。彈窗內容根元素原有的 keydown 處理器保留，但目前已屬冗餘。 | 播放器在 `window` 上監聽快捷鍵（`app/components/player/BaseVideoPlayer.vue`）；彈窗開啟時焦點可能不在內容根元素之內（例如標題列的關閉鈕或 body），內容根的處理器攔不到。 | 彈窗開啟期間，任何 window 層級的監聽器都收不到非 Escape 的按鍵（目前只有播放器有此監聽）。播放器的快捷鍵改為限定範圍後，應移除此守衛。 |
| R15 | 初始未修改 `.gitignore`，`app/components/ui/` 下的三個檔案（`PageHero.vue`、`EmptyState.vue`、`StudentAreaPage.vue`）以 `git add -f` 加入；2026-10-14 負責人反轉此決定，規則由 `ui` 收斂為 `/ui/`，該資料夾現在正常被追蹤，並由 eslint 檢查。 | 裸的規則在任何深度都會匹配，因此該資料夾內的檔案從未被追蹤，eslint 也因遵循 .gitignore 而略過它們；最終審查建議收斂此規則。 | 預期無。儲存庫沒有根層級的 `ui/` 資料夾；若日後在根層級新增模板用的 `ui/` 資料夾，仍會被忽略，與先前相同。 |

## 未編號的裁定

| 編號 | 裁定 | 理由 | 若判斷錯誤的代價 |
|---|---|---|---|
| — | 契約新增五個色彩 token：`--c-highlight-dark`、`--c-warning-dark`、`--c-border-strong`、`--c-code-bg`、`--c-code-text`。規則：`--c-highlight` 只作標記，不作文字或文字背後的底色。 | `--c-highlight` 與 `--c-warning` 作為文字色時對比不足。 | 多維護五個變數。 |
| — | Tailwind 色名 `highlight` 改為 `hl`（`tailwind.config.ts`）。 | 與 tailwindcss-primeui 的 `bg-highlight` 工具類衝突，檔內註解已記載。 | 無。 |
| — | 測速元件（`app/components/shared/SpeedTest.vue`）的根元素由 `div` 改為 `button`。 | 讓測速可以用鍵盤操作；超出「只調整外觀」的範圍。 | 還原約數行。 |
| — | 清除網址參數（`dialog`、`dialogId`）時保留 hash。 | 否則 vue-router 會清空 hash（`app/composables/useDialogQuery.ts`）。 | 還原約數行。 |
| — | 抽屜關閉時，焦點回到頂部列的選單按鈕。 | 無障礙需求；規格未寫。 | 還原約數行。 |

### 已撤回的項目

以下四項彈窗行為於實作時加入，規格沒有要求。2026-10-14 依產品負責人決定全部移除（理由：這一期不加規格以外的行為）。

- **點擊遮罩關閉與鎖定背景捲動**：原本在公告、通知兩個彈窗加上 `dismissable-mask` 與 `block-scroll`，點擊遮罩即關閉，開啟時鎖定背景捲動。移除後兩個屬性都不再設定，點擊遮罩不關閉。事實：PrimeVue 的 modal `Dialog` 本來就會在開啟時鎖住背景捲動，所以移除 `block-scroll` 屬性後，彈窗開啟時背景仍然不能捲動；要讓背景可捲動需要另外處理，目前沒有做。
- **公告載入失敗的說明與「重新載入」按鈕**：原本公告彈窗載入失敗時顯示「公告載入失敗，請稍後再試。」與「重新載入」按鈕。移除後，一般公告請求失敗時回到舊頁面的做法：以 `console.error` 記錄，列表為空；置頂也為空時顯示 `EmptyState`「暫無資料」（不帶說明、不帶按鈕），有置頂時顯示「目前沒有其他公告。」。
- **通知工具列的「本頁未讀 N 則」**：原本工具列顯示「本頁未讀 N 則」，讓學員知道未讀數量只計算目前這一頁。移除後工具列不再顯示該文字；「全部標為已讀」按鈕保留，停用條件不變。
- **指定通知時自動捲動**：原本開啟指定的通知時會呼叫 `scrollIntoView`，捲到該通知。移除後不再捲動；`dialogTargetId` 對應的面板仍然展開（並因而標為已讀）。

## 產品負責人的決定

以下於 2026-10-13 至 2026-10-14 之間確認：

- 保留手機抽屜選單。
- 導覽項目依契約為八項（我的課程、觀看課程、觀看紀錄、收藏影片、問答紀錄、測驗紀錄、我的筆記、學習報告）。
- 通知與公告以彈窗呈現，舊網址轉址至 `/myCourses` 並自動開啟彈窗。
- 劇院模式隱藏側邊欄，改由頂部列的選單按鈕以抽屜開啟。
- 手機頂部列的配置維持現狀（360–375px 寬度下較擁擠）。
- 接受播放頁的影片欄因側邊欄而變窄。
- 數字未讀徽章改為紅點。
- 769–1023px 顯示側邊欄加單欄的播放頁。
- 登入頁不使用品牌色。
- 雷達圖維持綠色與橘色。
- 分支完成後保留、不合併，也不推送。
- `.gitignore` 的 `ui` 規則收斂為 `/ui/`（2026-10-14）。
- 移除實作時多加的四項彈窗行為（規格未要求，這一期不加規格以外的行為）：通知彈窗的「本頁未讀 N 則」、公告載入失敗的說明與「重新載入」按鈕、彈窗點擊遮罩關閉與鎖定背景捲動、指定通知時自動捲動（2026-10-14）。

## 已知限制與後續項目

- 舊網址轉址的測試只比對原始碼文字，沒有行為測試（`tests/unit/pages/legacyRedirectPages.test.ts`）。
- 通知彈窗換頁、新的一頁還在載入時，「全部標為已讀」仍可點擊，會把上一頁的通知標為已讀。
- 零門課的學員，在六個學員專區頁面各會看到一次全螢幕同步遮罩；修正應放在 `app/composables/useCourseCache.ts`。
- 六個頁面之間，篩選、分頁、筆記明細不再被保留（每頁各自重設）。
- 通知的紅點反映彈窗內最後載入的那一頁。
- 科目選單在載入中顯示「尚未選擇課程」，且載入失敗後不會重試。
- 死碼：`app/types/student-area.ts` 中兩個未使用的型別；`PageHero.vue` 未使用的 `chip` 屬性；`StudentAreaPage.vue` 未使用的 `subtitle`、`actions` 屬性；`app/app.vue` 中不可達的 `/student-area` 分支。
- 兩個彈窗之間有重複的樣式與邏輯。
- `StudentAreaPage.vue` 放在 `components/ui/` 不一定合適，可考慮移至 `components/student-area/`。
- `app/app.config.ts` 的 `version` 未調整（為 `20261013001`），留待發版提交處理。

## 待決定

- `main` 是否可在帶有深藍外殼與橘色播放器的狀態下發版，或維持規格「規格 2 完成前不上線」的規則。若維持，熱修補應從哪個分支切出？
- 手機版的頂部列不顯示品牌名稱與問候語，是否可接受？
- 側邊欄的標籤與舊的分頁名稱不同（學習診斷→學習報告、收藏課程→收藏影片、AI 問答紀錄→問答紀錄、隨堂測驗紀錄→測驗紀錄），且「返回上一頁」按鈕已移除。支援文件是否要更新？
- 舊網址的轉址頁要永久保留，還是訂定移除日期？
- Toast 的 `severity: 'warn'`（`app/pages/login.vue`、`app/components/login/LoginContent.vue`、`app/components/shared/SpeedTest.vue`）未列入 R11 的九處，是否也視為橘色殘留？

## 規格 2 的承接事項

- 播放器在 `window` 上的快捷鍵監聽器，是 R14 的守衛與 `SubjectSwitcher.vue` 的 `@keydown.stop` 存在的原因。
- 看課頁的頂部列維持非固定（R12）。
- 播放頁的影片欄因側邊欄而窄了約 180px；需決定看課頁的側邊欄預設是否收合。
- 從頂部列切換科目會重新掛載頁面，並退出劇院模式。
- 將圖表色彩輔助函式（`DiagnosisTab.vue` 中的 `tokenColor` 等）移至共用工具檔。
- 移除六個分頁元件內的標題，並刪除 R13 的規則。
- 對齊 PrimeVue 主題（`app/theme/preset.ts`）的 `warn` 色與卡片陰影和 token。
- 播放頁中的死選擇器 `.fake-fullscreen-mode :deep(.layout-header)`（`app/pages/courses/[classId]/[id].vue`）。
- 播放頁色碼清除後，清除未使用的 token 與 Tailwind 色名。
