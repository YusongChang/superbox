# AI 申論批改：學生作答修改標記 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** AI 批改時從學生作答挑出 3～5 處修改（刪除／補充／改寫）並附白話理由，後端驗證並定位後存進報告，報告頁在學生原文上標示，並可切換原文。

**Architecture:** 後端：`GradingReport` 的 schema 新增 `answer_edits`；`normalize` 多收學生作答，逐項驗證、以 code point 定位、丟掉無效項目；`EssayGrader` 傳入作答；`EssayPrompt` 新增一節指示。前端：純函式 `buildAnswerSegments` 把作答與修改切成段落，新元件 `EssayAnswerMarkup.vue` 顯示，`EssayReport.vue` 在有有效修改時改用它。資料表與其他 API 不變。

**Tech Stack:** Laravel 11（PHP 8.3）、PHPUnit 11（Docker `essay-php-test`）；Nuxt 4、Vue 3、Vitest（happy-dom）、Tailwind `sr-only`。

**Spec:** `frontend/docs/superpowers/specs/2026-10-24-ai-essay-answer-markup-design.md`（示意畫面：同目錄 `2026-10-24-ai-essay-answer-markup-mockup.html`）

## Global Constraints

- 分支：兩個 repo 都在 `feat/ai-essay-grading` 上繼續。後端工作樹的 `artisan` 檔案模式變更不要 commit。
- 子代理不 commit，由主代理在每個 wave 合併驗證後 commit。不加任何署名（`Co-Authored-By`、「Generated with」、作者註解）。
- 報告欄位名 `answer_edits`。AI 輸出每項 `{type, quote, text, reason}`；存檔每項依序為 `{type, start, length, quote, text, reason}`。`type` ∈ `delete`、`add`、`rewrite`。
- 要求 AI 給 3～5 處；後端最多保留 5 處。長度上限（Unicode 字元）：`quote` 200、`text` 300、`reason` 300。
- `start`、`length` 以 Unicode code point 計，相對於 `answer_text`；依 `start` 由小到大排序。前端一律用 `Array.from(answer)` 切，不得用 UTF-16 索引。
- 畫面文字：圖例「刪修建議」「AI 補充」「AI 改寫」；切換鈕「AI 修改」「原文」；清單標題「為什麼這樣改」；種類小標「刪除」「補充」「改寫」；編號按鈕 `aria-label`「第 N 處修改說明」；螢幕閱讀器前綴「建議刪除：」「補充：」「改寫為：」。
- 顏色只用 token：刪除 `--c-danger`／`--c-danger-light`，補充 `--c-success`／`--c-success-light`，改寫 `--c-ai`／`--c-ai-light`。學生原文、`text`、`reason` 只用文字插值，不得用 `v-html`。
- 後端只用 PHP 8.3 語法。
- 驗證指令：
  - 後端測試：`MSYS_NO_PATHCONV=1 docker run --rm -v "D:/superbox/backend/backend:/src:ro" essay-php-test run-tests tests/Unit/Essay tests/Feature/Essay`
  - 後端語法：`MSYS_NO_PATHCONV=1 docker run --rm -v "D:/superbox/backend/backend:/src:ro" php:8.3-cli php -l /src/<file>`
  - 前端（在 `frontend/`）：`node_modules/.bin/vitest run <files>`、`node_modules/.bin/eslint <files>`；全量 `node_modules/.bin/vitest run`、`node_modules/.bin/eslint .`、`node_modules/.bin/nuxt build`。vitest 與 build 不可同時跑。

## Review Focus

1. **AI 引用的原文與作答只差標點或空白**（例如作答是全形「，」，AI 回半形「,」）→ 該處修改被丟掉，不標在錯的位置。由 Task 1 `test_quote_differing_only_in_punctuation_is_dropped` 釘住。
2. **作答在修改之前含 emoji 或擴充區漢字** → 後端算的 `start` 與前端 `Array.from` 切出的位置一致。兩邊用同一組資料：作答 `😀甲乙丙丁。`、`quote` `丙丁` → `start` 3、`length` 2。由 Task 1 `test_offsets_are_code_points_after_emoji` 與 Task 4 `emoji 之後的位置正確` 釘住。
3. **作答含 HTML 或 `<student_answer>` 標記**→ 前端以純文字顯示 `<b>x</b>`；AI 引用跳脫後的 `&lt;/student_answer&gt;` 時對不到原文而被丟掉。由 Task 1 `test_quote_with_escaped_fence_tag_is_dropped` 與 Task 5 `原文與修改中的 HTML 以純文字顯示` 釘住。
4. **修改在作答開頭、結尾，或兩處緊鄰**（前一處結尾 = 下一處開頭）→ 都保留、都正確顯示。由 Task 1 `test_adjacent_and_boundary_edits_are_kept` 與 Task 4 `開頭、結尾與緊鄰的修改` 釘住。
5. **資料庫裡的報告格式不對**（`answer_edits` 是 `null`、字串、項目缺欄位、位移超界或與 `quote` 不符）→ 前端退回原本的純文字顯示，不報錯。由 Task 4 `格式不對時回傳 null` 與 Task 6 `answer_edits 格式不對時維持原本顯示` 釘住。

## 執行順序

- **Wave 0（主代理）**：Task 0。
- **Wave 1（並行，寫入範圍互不重疊）**：Task 1、2、3（後端），Task 4、5（前端）。每個 task 由 implementer 寫程式、test-writer 寫測試，同時派出。
- **Wave 2**：Task 6（整合）、Task 7（文件）。
- **Wave 3**：Task 8（上線前評測），結果給使用者看。
- **Wave 4**：Task 9（部署），使用者同意後才做。
- 每個 wave 結束後做合併驗證：衝突檢查、全量測試／lint／build、契約符合、code-reviewer 看合併後的 diff。Wave 1 動到 AI 輸出的驗證（輸入驗證），另加 deep-reviewer 與 codex-reviewer（送 codex 前先做機密掃描）。

---

### Task 0: 凍結契約（主代理）

**Files:**
- Modify: `backend/API說明.md`（POST /essay/submissions/detail 的 `report` 範例與說明；此檔不在 git）
- Modify: `frontend/app/types/essay.ts`

**Interfaces:**
- Produces（前端型別，之後的 task 都依此）：

```ts
export type EssayAnswerEditType = 'delete' | 'add' | 'rewrite'
export interface EssayAnswerEdit {
  type: EssayAnswerEditType
  /** Unicode code point 位移，相對於 answer_text */
  start: number
  length: number
  quote: string
  text: string
  reason: string
}
// EssayReport 新增選填欄位（舊報告沒有）
answer_edits?: EssayAnswerEdit[]
```

- Produces（後端簽名）：`GradingReport::normalize(array $ai, array $criteria, string $answerText): array`（第三個參數必填）。

- [ ] **Step 1:** 在 `API說明.md` 的 detail `report` 範例加上 `"answer_edits":[{"type":"rewrite","start":57,"length":11,"quote":"…","text":"…","reason":"…"}]`，並加一段說明：三種 `type` 的意義、`start`/`length` 為 code point、依 `start` 排序、最多 5 處、舊報告沒有此欄位。
- [ ] **Step 2:** 在 `types/essay.ts` 加上述型別；執行 `node_modules/.bin/vitest run tests/unit` 與 `eslint app/types/essay.ts`，預期全過（只是新增選填欄位）。
- [ ] **Step 3: Commit**（前端）`git add app/types/essay.ts && git commit -m "feat(ai-essay): 報告新增 answer_edits 型別"`

---

### Task 1: 報告 schema 與修改的驗證定位（後端）

**Files:**
- Modify: `backend/backend/app/Services/Essay/GradingReport.php`
- Test: `backend/backend/tests/Unit/Essay/GradingReportTest.php`

**Interfaces:**
- Consumes: Task 0 的 `normalize` 簽名。
- Produces: `schema()` 多 `answer_edits`；`normalize(...)['report']['answer_edits']` 為 list，每項 `['type','start','length','quote','text','reason']`（依此鍵序）；`OUTPUT_ORDER` 最後一項是 `answer_edits`。

- [ ] **Step 1: 改既有測試**：`validAi()` 加 `'answer_edits' => []`；所有 `normalize(` 呼叫加第三個參數（新增 `private const ANSWER = '😀甲乙丙丁。第二段戊己庚，再寫辛壬。';`）；`test_report_shape_matches_essay_report_type` 與 schema 欄位測試的欄位清單加 `answer_edits`。
- [ ] **Step 2: 新增測試**（`$this->edit(type, quote, text, reason='理由')` 小工具產生 AI 項目）：
  - `test_schema_answer_edits_items_are_strict`：`items.required` 為 `['type','quote','text','reason']`、`additionalProperties` false、`type.enum` 為 `['delete','add','rewrite']`，且 `answer_edits` 在頂層 `required`。
  - `test_valid_edits_are_located_and_sorted`：AI 依序給 rewrite `戊己`→`戊與己`、delete `😀`、add `辛壬`+`（補充）`；結果依 start 排序為 delete(0,1)、rewrite(9,2)、add(15,2)；每項鍵序與值正確。
  - `test_offsets_are_code_points_after_emoji`：rewrite `丙丁` → `start` 3、`length` 2。
  - `test_quote_not_found_is_dropped`、`test_quote_differing_only_in_punctuation_is_dropped`（quote `庚,再寫` 用半形逗號，作答是 `庚，再寫`）、`test_quote_occurring_twice_is_dropped`（作答 `甲乙甲乙丙`，quote `甲乙`）、`test_quote_with_escaped_fence_tag_is_dropped`（作答含 `</student_answer>`，quote 用 `&lt;/student_answer&gt;`）。
  - `test_quote_with_surrounding_spaces_matches_trimmed`：quote `  丙丁 ` → 對到 `丙丁`，存的 `quote` 是 `丙丁`。
  - `test_overlapping_edit_is_dropped_keeping_the_first_given`：先 `乙丙` 後 `丙丁`，只留 `乙丙`。
  - `test_adjacent_and_boundary_edits_are_kept`：`😀`（開頭）、`甲乙`（緊接）、`辛壬。`（結尾）都保留。
  - `test_type_and_text_rules`（data provider）：delete 且 text 非空、add 或 rewrite 且 text 空、rewrite 且 text 等於 quote、type 不在 enum、quote 或 reason 只有空白、缺欄位、欄位非字串、項目不是陣列 → 都被丟掉，其他項目保留。
  - `test_length_caps`：quote 201 字、text 301 字、reason 301 字各自被丟；剛好 200／300／300 保留。
  - `test_at_most_five_are_kept_in_given_order`：AI 給 7 處皆有效 → 留前 5 處（依 AI 順序挑，再依位置排序）。
  - `test_missing_or_non_list_answer_edits_throws`：缺欄位、`null`、字串、關聯陣列 → `InvalidGradingReportException`。
  - `test_dropped_edits_do_not_change_scores_or_other_fields` 與 `test_dropped_edits_are_logged_without_answer_text`（`Log::spy()`，有一筆 `info`，context 不含作答內容）。
- [ ] **Step 3:** 執行後端測試，預期新測試 FAIL。
- [ ] **Step 4: 實作**：`schema()` 加 `answer_edits`（items 如上，strict）；`normalize` 在字串清單之後呼叫 `private static function normalizeEdits(mixed $edits, string $answerText): array`。規則照 spec §4.2，處理順序：結構檢查 → type/text 規則 → 長度上限（`mb_strlen`）→ 定位 → 重疊 → 數量。定位：先用原 `quote` 以 `strpos` 找，找不到再用 `preg_replace('/^\s+|\s+$/u', '', $quote)` 找；以 `strpos($answer, $q, $first + 1)` 判斷是否出現第二次；`start = mb_strlen(substr($answer, 0, $bytePos), 'UTF-8')`、`length = mb_strlen($q, 'UTF-8')`。丟掉的項目只記數量與原因代碼。
- [ ] **Step 5:** 執行後端測試與 PHP 8.3 語法檢查，預期全過。
- [ ] **Step 6: Commit**（後端）`feat(essay): 報告新增 answer_edits，驗證並以 code point 定位`

---

### Task 2: 批改流程傳入作答（後端）

**Files:**
- Modify: `backend/backend/app/Services/Essay/EssayGrader.php:58`
- Test: `backend/backend/tests/Unit/Essay/EssayGraderTest.php`

**Interfaces:**
- Consumes: Task 0 的 `normalize` 簽名。

- [ ] **Step 1: 測試**：`validAi()` 加 `'answer_edits' => []`；`test_saves_normalized_report_and_total_with_claimed_attempt` 的期望改為 `normalize($this->validAi(), $this->criteria(), <submission 的 answer_text>)`；新增 `test_answer_edits_are_located_in_the_submission_answer`：AI 回一處 `quote` 為 submission 作答中的片段，`saveReport` 收到的 report 該項 `start`／`length` 正確。
- [ ] **Step 2:** 執行，預期 FAIL。
- [ ] **Step 3: 實作**：`GradingReport::normalize($ai, $criteria, (string) $row['answer_text'])`。
- [ ] **Step 4:** 執行後端測試，預期全過。
- [ ] **Step 5: Commit**（與 Task 1 同一 wave 一起 commit）。

---

### Task 3: 批改指示新增「作答修改建議」（後端）

**Files:**
- Modify: `backend/backend/app/Services/Essay/EssayPrompt.php`
- Test: `backend/backend/tests/Unit/Essay/EssayPromptTest.php`

- [ ] **Step 1: 測試** `test_instructions_include_answer_edit_rules`：含「【作答修改建議（answer_edits）】」、「3 到 5 處」、「逐字複製」、「只出現一次」、「不可重疊」、「不得照抄 <model_answer>」、「回傳空陣列」；且這一節在「【寫作對象與用語】」之後、「【輸出要求】」之前（比較 `mb_strpos`）。既有測試保留。
- [ ] **Step 2:** 執行，預期 FAIL。
- [ ] **Step 3: 實作**：在【寫作對象與用語】與【輸出要求】之間插入以下文字（照抄）：

```
【作答修改建議（answer_edits）】
從學生作答中挑出 3 到 5 處「改了最能提高分數」的地方，每處用下列一種方式修改：
- delete：刪掉重抄題目、離題或錯誤的文字。text 填空字串。
- add：補上漏寫的重點。quote 是補充位置前面緊接的那段原文，text 是接在它後面的補充文字。
- rewrite：改寫不精準或錯誤的說法。quote 是原文，text 是改寫後的文字。
規則：
1. quote 必須從 <student_answer> 逐字複製，標點與空白都不能改；長度盡量在 5 到 40 字之間，而且這段文字在作答中只出現一次。
2. 各處修改的 quote 不可重疊。
3. text 要能直接放進學生的句子裡讀得通，用你自己的話寫，不得照抄 <model_answer> 的句子。
4. reason 用一到兩句白話告訴學生為什麼這樣改、改了對分數有什麼幫助，遵守【寫作對象與用語】。
5. 作答已經很好、可改之處不到 3 處時可以少於 3 處；作答空白或與題目無關時，answer_edits 回傳空陣列。
```

- [ ] **Step 4:** 執行後端測試與語法檢查，預期全過。
- [ ] **Step 5: Commit**（與 Task 1、2 同一 wave）。

---

### Task 4: 切段函式（前端）

**Files:**
- Create: `frontend/app/utils/essayMarkup.ts`
- Test: `frontend/tests/unit/utils/essayMarkup.test.ts`

**Interfaces:**
- Consumes: Task 0 的 `EssayAnswerEdit`。
- Produces:

```ts
export type AnswerSegment =
  | { kind: 'text'; text: string }
  | { kind: 'delete'; n: number; quote: string }
  | { kind: 'add'; n: number; text: string } // 錨點原文在前一個 text 段，不標記
  | { kind: 'rewrite'; n: number; quote: string; text: string }
export interface AnswerMarkupItem { n: number; type: EssayAnswerEditType; reason: string }
export interface AnswerMarkup { segments: AnswerSegment[]; items: AnswerMarkupItem[] }
export function buildAnswerSegments(answer: string, edits: unknown): AnswerMarkup | null
```

- [ ] **Step 1: 測試**（共用作答 `const ANSWER = '😀甲乙丙丁。\n第二行戊己庚。'`）：
  - `三種修改依位置編號並切段`：edits（故意亂序）rewrite(2,2,'乙丙'→'乙和丙')、add(10,2,'戊己'+'（補充）')、delete(0,1,'😀') → `segments` 等於 `[{delete,n:1,'😀'},{text,'甲'},{rewrite,n:2,'乙丙','乙和丙'},{text,'丁。\n第二行戊己'},{add,n:3,'（補充）'},{text,'庚。'}]`，`items` 為 n 1–3 對應 delete、rewrite、add 與各自的 reason。
  - `emoji 之後的位置正確`：作答 `😀甲乙丙丁。`、rewrite(3,2,'丙丁') → 切出 `😀甲乙` + rewrite + `。`。
  - `開頭、結尾與緊鄰的修改`：start 0、緊接的下一處、結尾 add → 都在，沒有空的 text 段。
  - `位移與 quote 不符、超界、重疊的項目被丟掉`：其餘項目照常編號（編號連續）。
  - `格式不對時回傳 null`：`undefined`、`null`、`'x'`、`[]`、`[{ type: 'delete' }]`、全部項目無效 → `null`。
- [ ] **Step 2:** 執行 `vitest run tests/unit/utils/essayMarkup.test.ts`，預期 FAIL。
- [ ] **Step 3: 實作**：`Array.from(answer)` 取 code points；過濾欄位型別正確、`length ≥ 1`、不超界、切出來等於 `quote`、`type` 合法（delete 的 text 為空、add/rewrite 的 text 非空）的項目；依 `start` 排序（同 start 保留先出現者），丟掉與前一個接受者重疊的；依序編號並組段落，相鄰 text 合併、不產生空 text 段。
- [ ] **Step 4:** 執行測試與 eslint，預期全過。
- [ ] **Step 5: Commit**（Wave 1 前端一起）`feat(ai-essay): 學生作答修改的切段函式`

---

### Task 5: 修改標記元件（前端）

**Files:**
- Create: `frontend/app/components/essay/EssayAnswerMarkup.vue`
- Test: `frontend/tests/unit/components/EssayAnswerMarkup.test.ts`、`frontend/tests/unit/styles/essayAnswerMarkupPrint.test.ts`

**Interfaces:**
- Consumes: Task 4 的 `AnswerMarkup`（測試直接用手寫的 `AnswerMarkup` 物件，不依賴 Task 4 實作）。
- Produces: props `{ answer: string; markup: AnswerMarkup }`；無 emit。data-testid：`markup-tab-marked`、`markup-tab-original`（`aria-pressed`）、`markup-marked`、`markup-original`、`markup-reasons`、`markup-mark`（每處修改的外框，`data-n`）、`markup-marker`（編號按鈕，`data-n`）、`markup-reason`（清單項，`data-n`）。標亮的元素加 class `is-active`；非目前畫面加 class `is-hidden`。

- [ ] **Step 1: 元件測試**：
  - `預設顯示 AI 修改`：`markup-tab-marked` 的 `aria-pressed="true"`；`markup-marked` 沒有 `is-hidden`、`markup-original` 有；清單標題「為什麼這樣改」。
  - `三種修改的標記`：delete 是 `<del>` 含 quote；add 是 `<ins>` 含 text；rewrite 是 `<del>`＋`<ins>`；各帶「建議刪除：」「補充：」「改寫為：」的 `sr-only` 文字；編號按鈕 `aria-label="第 2 處修改說明"`。
  - `理由清單依編號`：每列含編號、種類小標（刪除／補充／改寫）、reason。
  - `點編號與理由互相標亮`：點 n=2 的 marker → n=2 的 mark 與 reason 有 `is-active`，其他沒有；再點 n=3 的 reason → 標亮換到 3。
  - `切到原文`：點 `markup-tab-original` → `markup-original` 顯示原文全文、沒有 `<del>`／`<ins>`；`markup-marked` 與 `markup-reasons` 有 `is-hidden`。
  - `原文與修改中的 HTML 以純文字顯示`：answer 與 text 含 `<b>x</b>` → `innerHTML` 含 `&lt;b&gt;`，沒有 `<b>` 元素。
- [ ] **Step 2: 列印樣式測試**（比照 `tests/unit/styles/essayReportPrint.test.ts` 讀 SFC `<style>`）：`.is-hidden` 只在 `@media screen` 內隱藏；`@media print` 內切換鈕隱藏、`markup-original` 對應的 class `display: none`、`markup-marked` 與 `markup-reasons` 對應的 class 顯示。
- [ ] **Step 3:** 執行兩個測試檔，預期 FAIL。
- [ ] **Step 4: 實作**：照示意畫面與 Global Constraints 的文字與顏色。編號按鈕點擊時 `activeN` 設為該號，並對理由元素呼叫 `scrollIntoView?.({ block: 'nearest' })`；點理由時對文中的 mark 做同樣的事。兩個畫面都一直渲染，用 `is-hidden` 切換。
- [ ] **Step 5:** 執行測試與 eslint，預期全過。
- [ ] **Step 6: Commit**（Wave 1 前端一起）`feat(ai-essay): 學生作答修改標記元件`

---

### Task 6: 報告頁整合（前端）

**Files:**
- Modify: `frontend/app/components/essay/EssayReport.vue`（`report-answer` 區塊與 script）
- Test: `frontend/tests/unit/components/EssayReport.test.ts`

**Interfaces:**
- Consumes: Task 4 `buildAnswerSegments`、Task 5 `EssayAnswerMarkup`。

- [ ] **Step 1: 測試**：
  - `有有效修改時改用修改標記`：`report.answer_edits` 有一處有效修改 → 出現 `EssayAnswerMarkup`（props `answer` 為作答、`markup` 為 `buildAnswerSegments` 的結果）、卡片標題列出現 `markup-legend`（三個圖例文字），沒有 `answer-text` 與 `answer-toggle`，長作答也不收合；字數徽章照舊。
  - `沒有 answer_edits 時維持原本顯示`（舊報告）與 `answer_edits 格式不對時維持原本顯示`（`null`、項目位移不符）：原本的 `answer-text`、6 行收合與「展開全文」都在，沒有 `markup-legend`。
  - `換到另一筆作答時重設`：setProps 換 id → `EssayAnswerMarkup` 重新掛載（`markup-tab-marked` 回到 `aria-pressed="true"`、無 `is-active`）。
- [ ] **Step 2:** 執行，預期 FAIL。
- [ ] **Step 3: 實作**：`const answerMarkup = computed(() => buildAnswerSegments(props.detail.answer_text, report.value.answer_edits))`；有值時標題列右側顯示 `markup-legend`，內容改為 `<EssayAnswerMarkup :key="detail.id" :answer="detail.answer_text" :markup="answerMarkup" />`；`answerIsLong`／收合只在沒有修改時作用。
- [ ] **Step 4:** 執行 `tests/unit/components/EssayReport.test.ts`、`tests/unit/styles/essayReportPrint.test.ts` 與 eslint，預期全過。
- [ ] **Step 5: Commit**（Wave 2）`feat(ai-essay): 報告頁顯示學生作答修改標記`

---

### Task 7: 文件（Wave 2，與 Task 6 並行）

**Files:**
- Modify: `frontend/CLAUDE.md`（Pages 段的 `/ai-essay/[id]` 說明；Rendering untrusted HTML 段註明 `answer_edits` 以純文字顯示）
- Modify: `backend/CLAUDE.md`（AI essay grading 段：報告含 `answer_edits`，`normalize` 需要作答原文）— 不在 git
- Modify: `frontend/docs/superpowers/specs/2026-10-24-ai-essay-grading-design.md` 末尾加一行指向本功能的 spec

- [ ] **Step 1:** 更新上述三處，內容只描述已實作的行為。
- [ ] **Step 2: Commit**（前端，與 Task 6 同一 wave）。

---

### Task 8: 上線前評測（Wave 3，主代理主持）

使用 2026-10-24 session scratchpad 的 `bench/`（`runner.py`、`run-php.sh`、`export_payloads.php`、`validate.php`、`metrics.py`、`gold.json`）。

- [ ] **Step 1:** 備份 `payloads.json` 為 `payloads_plain.json`；以 Wave 1 後的後端重新匯出 payload（新 schema 與指示）。確認 payload 的 `schema` 有 `answer_edits`、指示有新的一節。
- [ ] **Step 2:** `validate.php` 改為 `normalize($ai, $criteria, <payload 的 student_answer 原文>)`，並記錄 AI 原始修改數與保留數；`metrics.py`（另存 `metrics_markup.py`）加：保留比例、每份顯示幾處（依優／中／差分開）、修改 `text` 與擬答的最長共同字串。
- [ ] **Step 3:** 新設定 `luna-high-markup`（gpt-6-luna、high、1 次）批改 20 份，與 `luna-high-plain` 比：MAE、偏差、排序、操弄作答分數、費用、p50/p95 延遲。
- [ ] **Step 4:** AI 評審（Opus，兩位各自獨立）：每份作答的修改是否最重要、理由是否易懂、是否寫錯原文；報告其他部分 A/B 盲評（去掉修改，第二位對調）。
- [ ] **Step 5:** 對照 spec §8 的門檻整理結果，回報使用者；p95 延遲增加超過 50% 或任何門檻沒過，先問使用者。

---

### Task 9: 部署到 .96（Wave 4，使用者同意後）

- [ ] **Step 1:** 前置檢查：線上前端版本等於上次部署的版本、PM2 四個 worker online、後端三個檔案的 sha256 等於 `8bf6367` 的版本、沒有 `essay:grade` 在跑。
- [ ] **Step 2:** 後端：沿用 `be96b/deploy-essay-prompt-96.sh` 的做法（暫存檔＋`mv`、先備份、php -l、部署後確認新一節存在、無 token 請求回 401），檔案為 `GradingReport.php`、`EssayGrader.php`、`EssayPrompt.php`。
- [ ] **Step 3:** 前端：版本號依日期＋當日序號 bump（implementer），commit，`feat/new-ui-migration` fast-forward，從乾淨的主工作樹 build，用 `deploy-fe-96.sh` 部署（含健康檢查與自動回復）。
- [ ] **Step 4:** 問使用者是否用測試帳號送一份作答做煙霧測試（會在正式資料庫留下一筆）。
- [ ] **Step 5:** 更新記憶與部署紀錄；提醒使用者 push（`! git -C D:/superbox/frontend push origin feat/new-ui-migration feat/ai-essay-grading`）。
