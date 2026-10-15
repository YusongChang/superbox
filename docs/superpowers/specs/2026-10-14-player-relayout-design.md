# 新 UI 遷移設計（規格 2）：播放頁重排、AI 助教面板、播放器配色

日期：2026-10-14
狀態：設計已確認，待撰寫實作計畫
依據：`docs/看課系統前端_新UI比對與遷移規劃_20261013.docx` 第七節階段 3；原型 https://www01.public.com.tw/AIPilot/Web8/index.html 的看課畫面
前置：規格 1（`docs/superpowers/specs/2026-10-13-new-ui-migration-design.md`）已實作
分支：`feat/new-ui-migration`

## 目標與成功條件

把看課頁的版面、影片大小與功能入口改成原型的樣子：左側是影片加三顆工具按鈕，右側是課堂／字幕／教材面板，AI 助教改由頂部列開啟、取代右側面板。現行播放器（Video.js、浮水印、HD/SD 備援、續播、倍速、快捷鍵、劇院模式、模擬全螢幕）原樣保留，只改外框。

| # | 需求 | 成功條件 |
|---|---|---|
| 1 | 影片大小 | 桌面（≥ 1024px）在 1920×1080 與 1366×768 下，影片與下方三顆按鈕不必捲動就能完整看到；影片欄佔滿右側面板以外的全部寬度。2026-10-15 使用者追加（波 5）：影片框填滿影片欄寬度，按鈕列剛好在版面最下面一排（底邊與右側面板對齊）。 |
| 2 | 左欄 | 影片下方有「重點摘要」「隨堂測驗」「電子筆記」三顆按鈕；按下後在影片上方開啟對應的工具面板，有 × 可關閉，再按一次同一顆按鈕也會關閉。 |
| 3 | 右側面板 | 有「課堂」「字幕」「教材」三個分頁與 ☰ 收合按鈕；收合後影片欄變寬，☰ 留在右緣可再展開。 |
| 4 | AI 助教 | 頂部列在看課頁顯示「AI助教」按鈕；按下後 AI 面板取代右側面板的分頁，提供「新對話」與本課堂的唯讀歷史問答。 |
| 5 | 移除舊元素 | 「正在播放」提示列、橘色 AI 助教橫幅、五個分頁的分頁列、手機版課程 Drawer 與播放器控制列的抽屜按鈕、`AiAssistantModal.vue` 都不再存在。 |
| 6 | 手機版 | < 1024px 為單欄：影片 → 三顆按鈕 → 開啟中的工具面板 → 課堂／字幕／教材卡片。 |
| 7 | 配色 | 播放頁與 `app/components/player/**` 不再出現寫死的橘色；其餘寫死的 hex 改為 `tokens.scss` 的變數，例外見「配色」一節。 |
| 8 | 不倒退 | 續播、畫質切換、進度儲存、收藏、劇院模式、Apple 裝置的模擬全螢幕、快捷鍵、字幕顯示、測驗與筆記的資料流程與現在相同。lint 與全部既有測試通過。 |

## 已確認的決定

| 事項 | 決定 |
|---|---|
| 範圍 | 只做播放頁與頂部列的 AI助教 按鈕。頂部列其他標籤（當前課程：、當前科目：、網路診斷：）與側邊欄問候語位置維持規格 1 的樣子。 |
| 工具面板開啟時的播放 | 影片繼續播放；電子筆記的時間戳跟著實際播放時間，與現在相同。 |
| 手機版 | 單欄；工具面板在按鈕下方展開，不蓋住影片；拿掉控制列的抽屜按鈕與課程 Drawer。 |
| AI 歷史 | 時鐘按鈕顯示本課堂過去全部問答的唯讀清單（`/ai-talk/history` 只回傳一串訊息、沒有 session 編號，無法分辨或接續個別對話）。 |
| ☰ 的作用 | 只收合右側面板，左側導覽列不受影響；播放器控制列的劇院模式按鈕維持現行行為（只剩影片）。兩者是不同的狀態。 |
| 寬度 | 看課頁取消 `.layout-main` 的 1400px 上限，與劇院模式一樣滿版。 |
| 課程說明 | 放在「教材」分頁，位於下載講義清單上方。 |
| 播放器本體 | 保留現行 `BaseVideoPlayer.vue`，只拿掉抽屜按鈕並把控制列的橘色強調換成 token。原型的 ⋮ 選單是瀏覽器原生控制列，不需仿製。 |
| 側邊欄「我的課程」 | 2026-10-15 使用者要求拿掉（波 5）。規格 1 的 `NAV_ITEMS` 少一項；`/myCourses` 頁面保留（登入後的落地頁、觀看課程的備援路徑、舊公告與通知網址的轉址目的地）。 |
| 觀看紀錄 | 2026-10-15 使用者要求（波 5）：依頂部列的當前班級與科目篩選；在觀看紀錄頁切換科目時留在原頁，其他頁面維持導向看課頁。做法見計畫 Task 5.3。 |
| 學習報告 | 2026-10-15 使用者要求（波 5）：拿掉 `DiagnosisTab.vue` 頂端的班級按鈕，報告依頂部列的當前班級；在學習報告頁切換科目時同樣留在原頁。2026-10-15 使用者追加（波 9）：在頂部列只選班級、還沒選科目時，學習報告也改為該班級。做法見計畫的波 9。 |
| 學習報告版面 | 2026-10-15 使用者要求照原型改版（波 6，第一階段只用 `/radar/data`）：標頭卡（頭像、姓名、班級、總課程／進行中／已完成、列印）與診斷分析／學習診斷／差距分析三個分頁；單科要點掌握度顯示「即將推出」；匯出用瀏覽器列印。練習題數、申論批閱次數、AI 錯題分析、章節掌握度與真正的 PDF 屬規格 3。做法見計畫的波 6；列印時卡片可跨頁、雷達圖依列印尺寸重排，見波 7。 |
| 登入後的第一頁 | 2026-10-15 使用者要求（波 10）：登入後與已登入時開分站 `/`，直接進觀看課程：記得的當前科目仍有效時進它，否則進第一個班級的第一個未過期科目；沒有可看的科目時才進 `/myCourses`。帶 `return_to` 時照舊回原頁。做法見計畫的波 10。 |

## 不在範圍內

- 字幕審核狀態徽章（原型的審核中、字幕回報、已審核）：需要新的後端端點，屬於階段 5。
- 隨堂測驗的「快速練習／歷程紀錄」子分頁：維持現行 `QuizPlayer.vue` 的內容與流程，只換色與調整外層容器。
- 側邊欄的新導覽項（命題熱點、選擇題庫、申論題庫、學習指南）：階段 5。
- 頂部列與側邊欄的其他差異（見「已確認的決定」的範圍一列）。
- 重新設計各工具元件的內部版面：`CourseOutline`、`QuizPlayer`、`NoteTaker`、`SubtitleHelper`、`CourseDescription`、`CourseStructure` 只換色與調整外層容器，不改資料流程與互動；內容變更只有兩項：拿掉 `CourseOutline` 的「課程大綱」標題（工具面板的標題列已顯示「重點摘要」）；`CourseDescription` 在沒有課程說明也沒有講義時顯示「本課堂沒有教材」。

## 硬性限制

1. 模擬全螢幕（Apple 裝置）以 `position: fixed; z-index: 9999` 把播放器蓋滿視窗。從 `<slot />` 到播放器之間的每一層（包含本規格新增的元件）都不得使用 `transform`、`filter`、`backdrop-filter`、`perspective`、`contain`、`will-change`，也不得同時設定定位與 `z-index`。工具面板（overlay）可以設定 `z-index`，因為它是播放器的兄弟元素而不是祖先。
2. 頁內 `z-index` 一律小於 90（側邊欄的層級）。工具面板用 20，高於影片的載入遮罩（10、11）。
3. 版面與播放頁繼續共用 `useState<boolean>('theater-mode')`，名稱不變。
4. `BaseVideoPlayer.vue` 只允許五項修改（第五項：浮水印的隨機位置與夾回範圍限於影片實際畫面，2026-10-15 使用者追加「浮水印要能蓋到影片」，做法見計畫的 Task 6.5；浮水印偵測 `useWatermarkGuard`、顯示時程、顏色與樣式不改；浮水印在某一軸放不進畫面時那一軸改用整個播放器，夾回後 1.5 秒只略過超出範圍的判定、其他竄改照常偵測，見計畫的 Task 6.8）。其餘四項：移除抽屜按鈕（建立按鈕的程式碼與 `open-drawer` emit）、把控制列的橘色強調換成 token、設定選單的高度上限與內部捲動（2026-10-15 使用者追加：小螢幕上倍速子選單的標題列會跑出畫面上方；做法見計畫的波 4），以及字幕依影片實際畫面定位（2026-10-15 使用者追加：桌面影片框不是 16:9 後，16:9 影片的字幕落在下方黑邊；做法見計畫的 Task 5.9）。播放、浮水印、畫質、快捷鍵、全螢幕的程式碼不得修改。
5. 播放頁 `[id].vue` 的資料與播放邏輯（讀取影片清單、取得播放網址、畫質備援、進度儲存、收藏、字幕、切換課堂）不得修改，只改 template 與樣式，以及接上新元件需要的少量狀態。
6. 播放器的快捷鍵已在 `BaseVideoPlayer.vue` 第 1164 行略過 INPUT、TEXTAREA 與 contenteditable，工具面板與 AI 面板的輸入框不必另外處理，也不得另外加 keydown 處理。
7. 介面文字與程式註解使用繁體中文；Prettier 規則為無分號、單引號、尾隨逗號、寬度 100。
8. 任何檔案與提交訊息都不得出現署名（作者、產生工具、`Co-Authored-By` 等）。

## 現況清點

| 檔案 | 行數 | 寫死的 hex | 本規格的處理 |
|---|---|---|---|
| `app/pages/courses/[classId]/[id].vue` | 1263 | 13 | 重寫 template 與樣式 |
| `app/components/player/BaseVideoPlayer.vue` | 2968 | 83 | 只做硬性限制第 4 項 |
| `app/components/player/QuizPlayer.vue` | 1134 | 86 | 換色 |
| `app/components/player/NoteTaker.vue` | 569 | 34 | 換色 |
| `app/components/player/AiAssistantModal.vue` | 460 | 26 | 刪除，邏輯移到 `AiAssistantPanel.vue` |
| `app/components/player/CourseStructure.vue` | 313 | 21 | 換色，目前課堂改用標記色 |
| `app/components/player/CourseOutline.vue` | 270 | 14 | 換色，拿掉「課程大綱」標題 |
| `app/components/player/SubtitleHelper.vue` | 256 | 25 | 換色 |
| `app/components/player/CourseDescription.vue` | 244 | 12 | 換色 |

現行版面：桌面兩欄（主內容與 sticky 的課程清單），< 1024px 時課程清單隱藏，改由控制列的抽屜按鈕開啟右側 Drawer。主內容由上到下是正在播放提示列、影片、橘色 AI 橫幅、五個分頁（課程大綱、隨堂測驗、電子筆記、搭配教材與課程說明、字幕小幫手）。AI 助教是 Teleport 到 body 的彈窗，每次開啟都重設對話。

## 共用契約（波 0，由主代理撰寫並凍結）

### 波 0 修改：`app/stores/ui.ts`

```ts
/** 看課頁右側的 AI 助教面板是否開啟；不持久化 */
const isAiPanelOpen = ref(false)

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

四者都加入 store 的回傳值。`persist.pick` 維持 `['isSidebarCollapsed']`，不加入 `isAiPanelOpen`。播放頁卸載時呼叫 `closeAiPanel()`，所以離開看課頁後面板一定是關閉的。

### 凍結的介面：`app/components/player/PlayerToolArea.vue`（新增）

影片與三顆工具按鈕的容器。影片由插槽傳入，工具面板蓋在插槽的範圍上。

```ts
type PlayerTool = 'outline' | 'quiz' | 'notes'

const props = defineProps<{
  videoName: string     // 目前影片編碼（activeVideoFile）
  subjectString: string // 科目代碼（route.params.id）
  courseSeq: string     // 班級選課序（route.params.classId）
  courName: string      // 目前課堂名稱
  currentTime: number   // 目前播放秒數
  hideTools?: boolean   // 劇院模式或模擬全螢幕時為 true：不顯示按鈕與工具面板
}>()

const emit = defineEmits<{
  jump: [seconds: number] // 由電子筆記觸發，播放頁照現行 handleJumpTime 處理
}>()

// 插槽
// default：影片區（現行的 .video-player-wrapper 整塊，含載入與畫質切換遮罩）
```

| 按鈕 | 工具 | 元件 | 面板標題 |
|---|---|---|---|
| 重點摘要 | `outline` | `CourseOutline :video-name` | 重點摘要 |
| 隨堂測驗 | `quiz` | `QuizPlayer :video-name :subject-string :course-seq :cour-name` | 隨堂測驗 |
| 電子筆記 | `notes` | `NoteTaker :subject-string :course-seq :video-name :current-time @jump` | 電子筆記 |

行為：

- 一次最多開一個工具；按另一顆按鈕直接切換；再按目前的按鈕或按 × 則關閉。開啟中的按鈕有選中樣式與 `aria-pressed="true"`。
- 每個工具第一次開啟時才掛載，之後以 `v-show` 保留，切換或關閉不會遺失尚未儲存的筆記草稿。
- 排版機制：元件根元素是單欄 CSS grid，不設定 `position`。
  - 桌面（≥ 1024px）：插槽（影片區）與工具面板共用第 1 列的同一格（兩者都是 `grid-area: 1 / 1`），工具面板加 `z-index: 20` 蓋在影片上；按鈕列在第 2 列。工具面板有標題列與 ×，內容區自行捲動，高度等於影片區。
  - 手機（< 1024px）：工具面板移到第 3 列，位於按鈕下方，不蓋住影片，高度依內容。
  - 不使用 `position: absolute` 與包住影片的定位容器，所以播放器的祖先不會因本元件產生定位或堆疊層（硬性限制第 1 項）。
- 影片區（`.video-player-wrapper`）仍寫在 `[id].vue` 的 template 裡、以插槽傳入，所以播放頁 scoped 樣式中模擬全螢幕的規則（`.video-player-wrapper` 改為 `position: fixed; z-index: 9999`）照樣生效。
- 切換課堂時工具面板維持開啟，內容由各元件依 `videoName` 重新讀取（與現行相同）。
- `hideTools` 為 true 時（劇院模式或模擬全螢幕）不顯示按鈕與工具面板，但已掛載的工具不卸載，原本開啟的工具保留；變回 false 時恢復顯示。
- 電子筆記的時間跳轉：桌面的工具面板蓋住影片，發出 `jump` 後關閉工具面板（與 × 相同，焦點回到「電子筆記」按鈕），學員才看得到跳轉後的影片；手機的面板在影片下方，維持開啟。編輯中的筆記不跳轉：編輯區內的點擊（時間欄位、內容、儲存、取消）不會冒泡成跳轉，否則桌面一點編輯區，工具面板就會關閉（任務 1.7）。

### 凍結的介面：`app/components/player/PlayerSidePanel.vue`（新增）

```ts
type SideTab = 'lessons' | 'subtitles' | 'materials'

const props = defineProps<{
  // 課堂分頁：原樣轉交給 CourseStructure
  videos: ApiVideoItem[]
  activeVideoFile: string
  classId: string
  courseTitle: string
  totalDuration: string
  globalProgress: number
  favoriteIds: string[]
  favoriteLoading: boolean
  // 字幕分頁：轉交給 SubtitleHelper
  currentTime: number
  // 教材分頁與 AI 面板：videoName 用 activeVideoFile
  courseSeq: string
  subjectName: string // AI 面板標題旁的科目標籤，用 courseTitle
  // 收合狀態
  collapsed: boolean
  // 切換課堂期間鎖定課堂分頁（播放頁傳入 videoLoading || isSwitchingVideo，含儲存進度期間）
  locked: boolean
}>()

const emit = defineEmits<{
  navigate: [videoFile: string]     // CourseStructure 的 navigate
  'toggle-favorite': [videoFile: string]
  jump: [seconds: number]           // SubtitleHelper 的 jump
  'update:collapsed': [value: boolean]
}>()
```

| 分頁 | 元件 |
|---|---|
| 課堂 | `CourseStructure`（現行全部 props 與 emits） |
| 字幕 | `SubtitleHelper :current-time @jump` |
| 教材 | `CourseDescription :video-name`（課程說明在上，下載講義在下） |

行為：

- 選中的分頁存在元件內，預設「課堂」，不持久化。
- `uiStore.isAiPanelOpen` 為 true 時，以 `AiAssistantPanel` 取代分頁列與分頁內容；關閉後回到原本選的分頁。
- 桌面：寬約 380px，sticky、高度為視窗高度減去上下間距，內容區自行捲動。標題列最左邊是 ☰，按下 emit `update:collapsed`。`collapsed` 為 true 時面板縮成只有 ☰ 的窄條，影片欄變寬。
- `uiStore.isAiPanelOpen` 由 false 變 true 且 `collapsed` 為 true 時，emit `update:collapsed(false)`，先展開再顯示 AI 面板。
- 手機：一般排版的全寬卡片，不顯示 ☰，`collapsed` 視為 false。AI 面板開啟時捲動到卡片位置。從課堂清單切換到另一堂課時捲回頁面頂端（影片），取代舊版 Drawer 選完自動關閉的效果。
- `locked` 為 true 時，課堂分頁的內容不可點擊並呈半透明（沿用現行 `.sidebar-locked` 的樣式，移入本元件）；分頁列與其他分頁不受影響。`favoriteLoading` 是另一回事，轉交給 `CourseStructure` 的 `loading`（收藏讀取中的遮罩）。

播放頁的對應行為：`uiStore.isAiPanelOpen` 由 false 變 true 且劇院模式開啟時，播放頁把 `theater-mode` 設為 false，讓 AI 面板看得到。反過來，進入劇院模式時若 AI 面板開著，播放頁呼叫 `closeAiPanel()`（對話以 `v-show` 保留），之後按 AI助教 一定是由 false 變 true，不會出現「AI 面板開著進劇院，第一次按 AI助教 沒反應」的情況。

### 凍結的介面：`app/components/player/AiAssistantPanel.vue`（新增）

```ts
const props = defineProps<{
  videoName: string   // 目前影片編碼
  courseSeq: string   // 班級選課序
  subjectName: string // 標題旁的科目標籤
}>()

// 關閉由元件內部呼叫 uiStore.closeAiPanel()，不使用 emit
```

畫面：標題列依序為「AI 助教」、科目標籤、「＋ 新對話」、歷史（時鐘圖示）、×；下方是對話區與輸入列（輸入框加「發送」按鈕），或歷史檢視。

對話：

- 發問沿用 `AiAssistantModal.vue` 現行的請求：`POST /ai-talk/ask`，body 為 `video_name`、`course_seq`、`question`、`session_id`，timeout 用 `API_TIMEOUT.ai`；回應的 `data.session_id` 存起來供下次發問使用；失敗時在對話中顯示「抱歉，請稍後再嘗試發問。」。
- 第一則訊息是 AI 的問候語。
- 關閉再開啟面板時對話保留。按「新對話」或 `videoName` 改變時，清空訊息、回到問候語、`session_id` 設為 null；若有發問中的請求，其回應丟棄（序號計數器）。
- 發問中輸入框設為唯讀（`readonly`，保留焦點，等待回覆時按鍵不會觸發播放器快捷鍵）、發送按鈕停用，顯示「AI 助教思考中...」。不論按 Enter 或點「發送」，送出後焦點都在輸入框：點「發送」時焦點在按鈕上，按鈕停用後焦點會掉到 body，所以送出時把焦點交回輸入框（任務 1.7）。
- 按 Enter 送出（`keydown.enter`）；`event.isComposing` 為 true 或 `keyCode` 為 229 時（輸入法選字中）不送出。
- 面板由關閉變為開啟時捲到對話底部；按 × 關閉後焦點回到頂部列的 AI助教 按鈕，不改變頁面捲動位置（`focus({ preventScroll: true })`：看課頁的頂部列不固定，手機開啟面板時頁面已捲到面板，預設的 focus 會把頁面瞬間捲回頂端；任務 1.7）。
- AI 回覆以 markdown 呈現，沿用現行的 `renderMarkdown`。

歷史：

- 按時鐘圖示切換到歷史檢視，再按一次或按「返回對話」回到對話，對話內容不受影響。
- 每次進入歷史檢視都重新讀取 `POST /ai-talk/history`，payload 與 `AiHistoryTab.vue` 讀取對話紀錄時相同（`video_name`、`page`、`per_page`，可解析時加 `course_seq`），回應的解析方式也相同（`data` 可能是陣列或 `{ list, pagination }`；`role_text === 'student'` 或 `role === 0` 為學生）。
- 以序號計數器丟棄過期回應（同 `AnnouncementsDialog.vue`），例如快速切換課堂或來回切換檢視。
- 狀態：載入中顯示 ProgressSpinner；空資料顯示「本課堂還沒有問答紀錄」；失敗顯示「讀取失敗，請稍後再試」與「重試」按鈕。
- 歷史檢視唯讀，不能接續舊對話。

### 頂部列：`app/components/shell/AppTopbar.vue`

- 只在 `route.path.startsWith('/courses/')` 時顯示「AI助教」按鈕，位置在科目選單右側、測速左側（原型的位置）。
- 按下呼叫 `uiStore.toggleAiPanel()`；面板開啟時 `aria-pressed="true"` 並有按下樣式。
- 底色用 `--c-ai`、文字用 `--c-text-inverse`。
- 手機（≤ 768px）也顯示，但只有圖示（`pi pi-sparkles`），以 tooltip 與 `aria-label` 顯示「AI助教」。

## 版面

### 桌面（≥ 1024px）

```
┌ 側邊欄 ┬────────────── 頂部列（看課頁多一顆 AI助教）──────────────┐
│        │ ┌──────────── 影片欄 ────────────┐ ┌─ 右側面板 ~380px ─┐ │
│        │ │ PlayerToolArea                 │ │ ☰ 課堂 字幕 教材   │ │
│        │ │ ┌ 影片（16:9）────────────────┐ │ │ CourseStructure / │ │
│        │ │ │ ┌ 工具面板（開啟時）──── × ┐ │ │ │ SubtitleHelper /  │ │
│        │ │ │ │ 重點摘要／隨堂測驗／電子筆記│ │ │ │ CourseDescription │ │
│        │ │ │ └──────────────────────────┘ │ │ │  或              │ │
│        │ │ └──────────────────────────────┘ │ │ AiAssistantPanel  │ │
│        │ │ [ 重點摘要 ][ 隨堂測驗 ][ 電子筆記 ] │ └───────────────────┘ │
└────────┴─────────────────────────────────────────────────────────────┘
```

- 兩欄用 grid：`minmax(0, 1fr) 380px`；右側面板收合時第二欄縮成 ☰ 窄條的寬度。
- 2026-10-15 使用者改為照原型（波 5，取代本項的桌面部分）：桌面非劇院模式時影片框填滿影片欄寬度，高度為 `min(寬度, 100vh − 頂部列 − 按鈕列 − 間距 − 頁面上下 padding)`，按鈕列底邊與右側面板對齊；播放器填滿影片框，影片在框內加黑邊（16:9 影片也會有黑邊，浮水印與字幕可能落在黑邊上）。影片欄比可用高度窄時影片框最多為正方形。手機與劇院模式維持下述 16:9。尺寸與 CSS 見計畫 Task 5.2。
- （波 1 的原始決定）影片維持 16:9。寬度為影片欄寬度，但高度不超過「視窗高度 − 頂部列高度 − 按鈕列高度 − 上下間距」；超過時以高度為準縮小並水平置中。成功條件第 1 項以此為準。播放器本身也固定為 16:9（播放頁 scoped 樣式覆寫 Video.js fluid 模式依影片原始比例算出的高度），非 16:9 影片在框內加黑邊，不會超出影片框蓋住按鈕；模擬全螢幕與原生全螢幕不套用。接受的取捨：浮水印以整個播放器為範圍隨機定位，非 16:9 影片的浮水印可能有一部分落在黑邊上（模擬全螢幕與原生全螢幕原本就是如此）；`aspect-ratio` 需要 Safari 15、Chrome 88 以上，與建置目標一致。
- 頁面上方的空白縮小到與按鈕列間距一致（現行截圖中影片上方約 100px 的空白要拿掉）。
- 影片框圓角用 `--r-*` token，背景黑色。
- 劇院模式：沿用現行行為（版面隱藏側邊欄並滿版），右側面板、按鈕列、工具面板都不顯示，只剩影片。

### 手機與平板（< 1024px）

單欄，由上到下：影片、三顆按鈕、開啟中的工具面板、右側面板卡片（課堂／字幕／教材，或 AI 面板）。

### 版面檔：`app/layouts/default.vue`

`.layout-main` 的 `fluid-width` 條件由 `isTheaterMode` 改為 `isTheaterMode || isPlayerRoute`。看課頁頂部列的 `position: static` 規則加上 `z-index: auto`：頂部列是 flex 項目，static 時 `z-index: 100` 仍會建立堆疊層，播放器外層加上 `isolation: isolate` 後，手機的設定選單會被它蓋住。其他部分不修改；硬性限制第 1 項對版面同樣適用。

## 配色

範圍：`app/pages/courses/[classId]/[id].vue` 與 `app/components/player/**`。對應規則沿用規格 1 的「色碼對應規則」，播放頁另外確定下列幾項：

| 現行用途 | 改為 |
|---|---|
| 品牌橘色的按鈕、選中的分頁、工具按鈕的選中樣式 | `--c-primary`（深藍），強調用 `--c-accent`（香檳金） |
| 目前播放的課堂 | 底色 `--c-highlight-light`、左邊框 `--c-highlight`，與原型相同 |
| 進度條填色、進度百分比文字 | 填色 `--c-highlight`；文字 `--c-highlight-dark` |
| 字幕清單中目前的字幕、自動尋找開啟中 | `--c-highlight` 標記，文字 `--c-highlight-dark` |
| 收藏的愛心 | `--c-danger` |
| 正確、錯誤、警告等狀態色 | 對應的 `--c-success`、`--c-danger`、`--c-warning` 系列 |
| 灰階文字、邊框、背景 | `--c-text*`、`--c-border*`、`--c-surface*`、`--c-bg*` |
| 半透明色 | `rgba(var(--c-*-rgb), a)` |

- PrimeVue 元件不再使用 `severity="warn"` 與 `severity="success"`（`CourseDescription` 的下載按鈕、現行 AI 橫幅的發問按鈕）；一般動作按鈕不帶 severity。
- `BaseVideoPlayer.vue` 的例外：影片上的黑、白與半透明遮罩、浮水印的顏色屬於影片本身的視覺，保留原本的 hex；字幕回報視窗的配色也保留（本規格對 `BaseVideoPlayer.vue` 只換橘色強調，見硬性限制第 4 項）。橘色強調（劇院模式按鈕、設定選單的選中項目、滑桿、開關徽章、勾選圖示、網路錯誤的轉圈，都在深色底上）改為 `--c-accent-vivid`，半透明的改為 `rgba(var(--c-accent-rgb), a)`；進度條與音量條在這個檔案沒有自訂顏色。
- 完成後更新 CLAUDE.md 的「Styling」與「Migration status」兩節：播放頁與 `player/**` 不再是色碼例外，只保留 `BaseVideoPlayer.vue` 的上述例外。

## 單元（供實作計畫參考）

| 波 | 單元 | 負責 | 擁有的檔案 |
|---|---|---|---|
| 0 | 契約 | 主代理 | `app/stores/ui.ts`；本規格 |
| 1 | 版面與工具區 | ui-designer | `[id].vue`、`PlayerToolArea.vue`、`PlayerSidePanel.vue`、`app/layouts/default.vue`、`BaseVideoPlayer.vue`（只限拿掉抽屜按鈕） |
| 1 | AI 面板 | implementer | `AiAssistantPanel.vue`；刪除 `AiAssistantModal.vue` |
| 1 | 頂部列按鈕 | ui-tweaks | `AppTopbar.vue` |
| 1 | 測試 | test-writer | 新元件、`AppTopbar`、`ui` store 的測試檔 |
| 2 | 換色 | ui-tweaks（依檔案分 2～3 個單元） | `QuizPlayer.vue`、`NoteTaker.vue`、`SubtitleHelper.vue`、`CourseStructure.vue`、`CourseOutline.vue`、`CourseDescription.vue`、`BaseVideoPlayer.vue`（只限控制列強調色） |
| 3 | 文件 | docs-writer | `CLAUDE.md` |

波 1 與波 2 都會修改 `BaseVideoPlayer.vue`，但分屬不同的波，不會同時修改。

## 驗證

### 自動測試

- `PlayerToolArea`：按鈕開啟對應工具；再按一次與 × 關閉；切換工具；第一次開啟才掛載，關閉後仍保留；`hideTools` 隱藏按鈕與面板，變回 false 時恢復原本的工具；`jump` 轉發。
- 播放頁：劇院模式中開啟 AI 面板會離開劇院模式；AI 面板開著時進入劇院模式會收起 AI 面板；模擬全螢幕時 `hideTools` 為 true。
- 堆疊層：以靜態檢查讀取 `default.vue`、`[id].vue`、`PlayerToolArea.vue` 的樣式，播放器的祖先不得宣告建立堆疊層或包含區塊的屬性，看課頁頂部列為 `position: static; z-index: auto`（happy-dom 不套用樣式，無法以元件測試驗證）。
- `PlayerSidePanel`：分頁切換；☰ emit `update:collapsed`；`locked` 時課堂分頁不可點擊；AI 面板開啟時取代分頁、關閉後回到原分頁；收合時開啟 AI 面板會 emit `update:collapsed(false)`。
- `AiAssistantPanel`（以 `vi.mock('~/composables/useBackendApi', ...)`）：發問帶入 `session_id`；新對話與 `videoName` 改變時清空訊息並重設 `session_id`；過期的發問回應被丟棄；歷史的載入中、空資料、錯誤與重試；歷史的過期回應被丟棄；`isComposing` 為 true 的 Enter 不送出。
- `CourseDescription`：沒有課程說明也沒有講義時顯示「本課堂沒有教材」。
- `AppTopbar`：按鈕只在 `/courses/` 路由出現；按下切換 `isAiPanelOpen`。
- `ui` store：三個新函式；`isAiPanelOpen` 不寫入持久化儲存。
- 既有的 `coursePlayUrl`、`courseQualitySwitch`、`VideoPlayer`、`BaseVideoPlayer*`、`CourseOutline`、`defaultLayout` 測試照樣通過（`CourseOutline` 若有斷言「課程大綱」標題，依本規格更新）。
- `pnpm lint` 與 `pnpm test` 全部通過；`pnpm build` 成功。

### 手動檢查（開發伺服器，`superbox3.localhost:3000`）

| # | 檢查 | 寬度 |
|---|---|---|
| P1 | 影片與三顆按鈕不必捲動即完整顯示；影片欄佔滿剩餘寬度；有 4:3 影片時，影片在 16:9 框內加黑邊、不蓋住按鈕 | 1920×1080、1366×768 |
| P2 | 三個工具面板開關、切換；影片在面板下繼續播放；電子筆記草稿在關閉後仍在；點筆記的時間跳轉後工具面板關閉；編輯筆記時點編輯區（內容、時間、儲存、取消）不跳轉、不關閉面板 | 1366 |
| P3 | 課堂／字幕／教材分頁；字幕點擊跳轉；教材下載；課程說明位於教材上方 | 1366 |
| P4 | ☰ 收合與展開；收合時影片變寬；劇院模式只剩影片，左側導覽列隱藏 | 1366 |
| P5 | AI助教 按鈕只在看課頁出現；發問、新對話、歷史、重試；關閉再開啟對話保留；切換課堂對話清空；以 Enter 與點「發送」各送出一次，等待回覆時焦點都留在輸入框；按 × 關閉後頁面不跳動 | 1366、390 |
| P6 | 收合狀態下按 AI助教，面板先展開；AI 面板開著時進入劇院模式，再按 AI助教，離開劇院模式並顯示面板 | 1366 |
| P7 | 手機單欄順序；工具面板在按鈕下方展開；控制列沒有抽屜按鈕；設定選單第一項點得到；從清單下方點選課堂後捲回影片 | 390、768 |
| P8 | 模擬全螢幕（以 iOS 使用者代理檢查）：播放器蓋滿視窗，頂部列、側邊欄、工具面板、右側面板都被蓋住 | 390、1024 |
| P9 | 快捷鍵在工具面板與 AI 面板的輸入框內不觸發 | 1366 |
| P10 | 切換課堂：課堂清單鎖定、續播位置、進度儲存、收藏與現在相同 | 1366 |

## 風險

| 風險 | 對策 |
|---|---|
| 工具面板蓋在影片上，可能遮到播放器的控制列或模擬全螢幕。 | 工具面板與影片區是同一格 grid 中的兄弟元素，不包住播放器；模擬全螢幕的 `z-index: 9999` 設在 `.video-player-wrapper` 本身（`[id].vue` 第 1229～1236 行），高於工具面板的 20。手動檢查 P8。 |
| 影片高度以視窗高度限制，16:9 計算錯誤會讓影片變形或出現上下黑邊以外的空白。 | 影片框以 `aspect-ratio: 16 / 9` 加 `max-height` 計算寬度；手動檢查 P1。 |
| 播放頁重用而不是重新掛載時（只改路由參數），`isAiPanelOpen` 會在切換科目後保留。 | 可接受：使用者仍在看課頁；對話會因 `videoName` 改變而清空。 |
| 工具元件改為首次開啟才掛載，會改變它們發出 API 請求的時機（進頁面時不再讀取）。 | 這是預期的變更；各元件的請求參數不變；手動檢查 P2、P3 確認開啟後資料正確。 |
| AI 面板的狀態在 store，頁面卸載沒有重設會讓下次進入時面板自動開啟。 | 播放頁卸載時呼叫 `closeAiPanel()`；store 測試確認不持久化。 |
| 拿掉抽屜按鈕需修改 `BaseVideoPlayer.vue`，可能牽動控制列其他按鈕的插入位置。 | 只移除該按鈕的建立、插入與 emit；既有 `BaseVideoPlayer*` 測試必須通過；deep-reviewer 審查該段 diff。 |

## 提交與版本

每一波開始前提交一次。全部完成並通過審查後，把 `app/app.config.ts` 的 `version` 往上調。規格 1 的風險表規定，分支要等本規格完成才能上線。

## 後續規格

規格 3：階段 5 的新功能（選擇題庫、申論題庫、命題熱點、學習報告的 AI 診斷與 PDF、字幕審核狀態、學習指南），等後端 API 時程確定後另開。
