<template>
  <article class="essay-report">
    <!-- 1. 基本資訊 -->
    <section data-testid="report-basic" class="report-section">
      <h2 class="report-heading">基本資訊</h2>
      <dl class="info-list">
        <div class="info-row">
          <dt>選擇科目</dt>
          <dd>{{ detail.subject_name }}</dd>
        </div>
        <div class="info-row">
          <dt>試卷</dt>
          <dd>{{ detail.exam_title }}</dd>
        </div>
        <div class="info-row">
          <dt>題號</dt>
          <dd>{{ detail.question_no }}</dd>
        </div>
      </dl>
      <h3 class="report-subheading">題目內容</h3>
      <!-- 題目為 Markdown：一律經 renderSafeMarkdown；本元件只在用戶端載入資料後才渲染 -->
      <!-- eslint-disable-next-line vue/no-v-html -->
      <div class="markdown-body" v-html="renderSafeMarkdown(detail.question_text)" />
    </section>

    <!-- 2. 學生作答：純文字，不經 Markdown -->
    <section data-testid="report-answer" class="report-section">
      <h2 class="report-heading">學生作答</h2>
      <p class="answer-text">{{ detail.answer_text }}</p>
    </section>

    <!-- 3. AI 批改結果 -->
    <section data-testid="report-score" class="report-section">
      <h2 class="report-heading">AI 批改結果</h2>
      <p class="score-line">
        <span class="score-total">{{ totalScoreText }}</span>
        <span class="score-sep"> / </span>
        <span class="score-max">{{ detail.max_score }}</span>
        <span class="score-unit">分</span>
      </p>
      <h3 class="report-subheading">給分原因</h3>
      <p class="plain-text">{{ report.score_reason }}</p>
    </section>

    <!-- 4. 各規準得分 -->
    <section data-testid="report-criteria" class="report-section">
      <h2 class="report-heading">各規準得分</h2>
      <div class="table-wrap">
        <table class="criteria-table">
          <thead>
            <tr>
              <th>規準</th>
              <th>說明</th>
              <th>得分</th>
              <th>評語</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in report.criteria_scores" :key="item.criterion_no">
              <td class="col-no">{{ item.criterion_no }}</td>
              <td>{{ item.description }}</td>
              <td class="col-score">{{ item.score }} / {{ item.max_points }}</td>
              <td>{{ item.comment }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- 5. AI解題分析：Markdown -->
    <section data-testid="report-solution" class="report-section">
      <h2 class="report-heading">AI解題分析</h2>
      <!-- eslint-disable-next-line vue/no-v-html -->
      <div class="markdown-body" v-html="renderSafeMarkdown(report.solution_analysis)" />
    </section>

    <!-- 6. 學生作答分析 -->
    <section data-testid="report-analysis" class="report-section">
      <h2 class="report-heading">學生作答分析</h2>
      <h3 class="report-subheading">結構分析</h3>
      <p class="plain-text">{{ report.structure_analysis }}</p>
      <h3 class="report-subheading">優點</h3>
      <ul class="bullet-list">
        <li v-for="(text, index) in report.strengths" :key="`s${index}`">{{ text }}</li>
      </ul>
      <h3 class="report-subheading">需要改進</h3>
      <ul class="bullet-list">
        <li v-for="(text, index) in report.improvements" :key="`i${index}`">{{ text }}</li>
      </ul>
    </section>

    <!-- 7. 最佳化AI建議 -->
    <section data-testid="report-advice" class="report-section">
      <h2 class="report-heading">最佳化AI建議</h2>
      <h3 class="report-subheading">高分策略</h3>
      <ul class="bullet-list">
        <li v-for="(text, index) in report.high_score_strategies" :key="`h${index}`">{{ text }}</li>
      </ul>
      <h3 class="report-subheading">具體建議</h3>
      <ul class="bullet-list">
        <li v-for="(text, index) in report.concrete_suggestions" :key="`c${index}`">{{ text }}</li>
      </ul>
    </section>

    <!-- 8. 延伸問題 -->
    <section data-testid="report-extension" class="report-section">
      <h2 class="report-heading">延伸問題</h2>
      <h3 class="report-subheading">延伸題目</h3>
      <p class="plain-text">{{ report.extension_question }}</p>
      <h3 class="report-subheading">參考解答</h3>
      <!-- eslint-disable-next-line vue/no-v-html -->
      <div class="markdown-body" v-html="renderSafeMarkdown(report.extension_answer)" />
    </section>

    <!-- 9. 頁尾 -->
    <footer data-testid="report-footer" class="report-footer">
      <p class="disclaimer">{{ DISCLAIMER }}</p>
      <p class="generated-at">報告生成時間：{{ detail.graded_at ?? '—' }}</p>
    </footer>
  </article>
</template>

<script setup lang="ts">
import type { EssayReport, EssaySubmissionDetail } from '~/types/essay'
import { renderSafeMarkdown } from '~/utils/safeMarkdown'

/**
 * AI 申論批改報告
 *
 * 只有 question_text、solution_analysis、extension_answer 是 Markdown，經 renderSafeMarkdown
 * 消毒後才進 v-html；學生作答與其餘 AI 產生的字串一律以文字插值顯示。
 * renderSafeMarkdown 在沒有 DOM（SSR）時會輸出跳脫文字，與用戶端 HTML 不同，
 * 所以呼叫端必須在用戶端取得 detail 後才渲染本元件（頁面於 onMounted 才讀資料）。
 */
const props = defineProps<{
  /** 已完成批改的單筆作答 */
  detail: EssaySubmissionDetail
}>()

const DISCLAIMER =
  '本網站的AI申論批閱工具旨在為您的學習提供一個啟發性的參考方向，幫助您審視答題思路，快速掌握作答優勢與不足之處。AI可能會有不盡完美之處，僅能有效輔助您進行自我評估與調整。若需更權威的見解，請向專業老師求證以獲得更全面的解答。'

// 報告缺漏時（理論上只在未完成的紀錄）用空報告，避免模板出錯
const EMPTY_REPORT: EssayReport = {
  criteria_scores: [],
  score_reason: '',
  solution_analysis: '',
  structure_analysis: '',
  strengths: [],
  improvements: [],
  high_score_strategies: [],
  concrete_suggestions: [],
  extension_question: '',
  extension_answer: '',
}

const report = computed<EssayReport>(() => props.detail.report ?? EMPTY_REPORT)

const totalScoreText = computed(() => props.detail.total_score ?? '—')
</script>

<style scoped lang="scss">
.essay-report {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  color: var(--c-text);
  line-height: 1.7;
}

.report-section {
  border: 1px solid var(--c-border);
  border-radius: var(--r-lg);
  background: var(--c-surface);
  padding: 1.25rem 1.5rem;

  @media (max-width: 768px) {
    padding: 1rem;
  }
}

.report-heading {
  margin: 0 0 0.75rem;
  padding-left: 0.625rem;
  border-left: 4px solid var(--c-primary);
  font-size: 1.125rem;
  font-weight: 700;
  color: var(--c-text);
}

.report-subheading {
  margin: 1rem 0 0.375rem;
  font-size: 1rem;
  font-weight: 600;
  color: var(--c-text);
}

.info-list {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  margin: 0;
}

.info-row {
  display: flex;
  gap: 0.75rem;

  dt {
    flex: 0 0 5.5rem;
    color: var(--c-text-2);
    font-weight: 600;
  }

  dd {
    flex: 1;
    min-width: 0;
    margin: 0;
    overflow-wrap: anywhere;
  }
}

.answer-text {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  padding: 0.75rem 1rem;
  background: var(--c-bg);
  border-radius: var(--r-md);
}

.plain-text {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.score-line {
  margin: 0;
  display: flex;
  align-items: baseline;
  gap: 0.25rem;
  color: var(--c-text-2);

  .score-total {
    font-size: 2rem;
    font-weight: 800;
    color: var(--c-primary);
  }

  .score-max {
    font-size: 1.25rem;
    font-weight: 600;
  }
}

.table-wrap {
  overflow-x: auto;
}

.criteria-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.9375rem;

  th,
  td {
    border: 1px solid var(--c-border);
    padding: 0.5rem 0.75rem;
    text-align: left;
    vertical-align: top;
    overflow-wrap: anywhere;
  }

  th {
    background: var(--c-bg-deep);
    color: var(--c-text);
    font-weight: 600;
    white-space: nowrap;
  }

  .col-no {
    white-space: nowrap;
  }

  .col-score {
    white-space: nowrap;
    font-weight: 600;
  }
}

.bullet-list {
  margin: 0;
  padding-left: 1.5rem;

  li {
    margin: 0.25rem 0;
    overflow-wrap: anywhere;
  }
}

// Markdown 內容（已消毒）：表格、清單與程式碼的基本樣式
.markdown-body {
  overflow-wrap: anywhere;

  :deep(p) {
    margin: 0.5rem 0;
  }

  :deep(h1),
  :deep(h2),
  :deep(h3),
  :deep(h4) {
    margin: 1rem 0 0.375rem;
    font-size: 1rem;
    font-weight: 600;
  }

  :deep(ul),
  :deep(ol) {
    margin: 0.5rem 0;
    padding-left: 1.5rem;
  }

  :deep(table) {
    display: block;
    max-width: 100%;
    overflow-x: auto;
    border-collapse: collapse;
    margin: 0.5rem 0;
  }

  :deep(th),
  :deep(td) {
    border: 1px solid var(--c-border);
    padding: 0.375rem 0.625rem;
    text-align: left;
  }

  :deep(th) {
    background: var(--c-bg-deep);
  }

  :deep(pre) {
    overflow-x: auto;
    padding: 0.75rem 1rem;
    background: var(--c-bg);
    border-radius: var(--r-md);
  }

  :deep(code) {
    font-size: 0.9em;
  }

  :deep(blockquote) {
    margin: 0.5rem 0;
    padding-left: 0.875rem;
    border-left: 3px solid var(--c-border);
    color: var(--c-text-2);
  }
}

.report-footer {
  padding: 0.75rem 0.25rem 0;
  color: var(--c-text-2);
  font-size: 0.875rem;

  .disclaimer {
    margin: 0 0 0.5rem;
  }

  .generated-at {
    margin: 0;
    color: var(--c-text-muted);
  }
}

// 列印（匯出 PDF）：隱藏操作按鈕；各段維持 block，表格列與清單項不跨頁截斷。
// 版面外框（側邊欄、頂部列、頁尾）由 layouts/default.vue 的 @media print 隱藏
@media print {
  :global(.essay-report-actions) {
    display: none !important;
  }

  .essay-report {
    display: block;
  }

  .report-section {
    display: block;
    margin-bottom: 1rem;
    box-shadow: none;
  }

  .criteria-table tr,
  .bullet-list li {
    break-inside: avoid;
  }

  .table-wrap {
    overflow: visible;
  }

  .markdown-body :deep(tr),
  .markdown-body :deep(li) {
    break-inside: avoid;
  }

  .markdown-body :deep(table) {
    display: table;
    overflow: visible;
  }
}
</style>
