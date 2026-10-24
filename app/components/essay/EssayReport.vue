<template>
  <article data-testid="essay-report" class="essay-report">
    <!-- 1. 總分 -->
    <section data-testid="report-hero" class="report-card report-hero">
      <!-- 分數環：圖形僅為裝飾，分數以旁邊的文字為準 -->
      <div class="score-ring" aria-hidden="true">
        <svg class="ring-svg" viewBox="0 0 120 120">
          <circle class="ring-track" cx="60" cy="60" :r="RING_RADIUS" />
          <circle
            v-if="scoreRatio > 0"
            class="ring-fill"
            cx="60"
            cy="60"
            :r="RING_RADIUS"
            :stroke-dasharray="RING_CIRCUMFERENCE"
            :stroke-dashoffset="ringOffset"
          />
        </svg>
        <div class="ring-center">
          <span class="ring-total">{{ totalScoreText }}</span>
          <span class="ring-max">/{{ detail.max_score }}</span>
        </div>
      </div>

      <div class="hero-main">
        <p class="hero-label">整體得分</p>
        <p class="hero-score">
          <span data-testid="report-total" class="hero-total">{{ totalScoreText }}</span>
          <span class="hero-max">/ {{ detail.max_score }}</span>
        </p>
        <span v-if="band" data-testid="report-band" class="band-badge" :class="`tone-${band.tone}`">{{
          band.label
        }}</span>
        <p class="hero-reason-label">為什麼是這個分數</p>
        <p data-testid="report-reason" class="hero-reason">{{ report.score_reason }}</p>
      </div>

      <div class="hero-side">
        <Button
          data-testid="essay-export"
          class="export-btn"
          label="匯出 PDF"
          icon="pi pi-file-pdf"
          size="small"
          outlined
          @click="emit('export')"
        />
        <!-- 裝飾插圖：一張批改好的考卷 -->
        <svg class="hero-deco" width="120" height="96" viewBox="0 0 120 96" aria-hidden="true">
          <rect class="deco-paper" x="22" y="10" width="62" height="78" rx="8" />
          <rect class="deco-line-strong" x="32" y="24" width="40" height="6" rx="3" />
          <rect class="deco-line" x="32" y="38" width="32" height="6" rx="3" />
          <rect class="deco-line" x="32" y="52" width="38" height="6" rx="3" />
          <circle class="deco-badge" cx="92" cy="66" r="18" />
          <path class="deco-check" d="M84 66l6 6 11-12" />
          <path class="deco-spark" d="M100 14l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" />
        </svg>
      </div>
    </section>

    <!-- 2. 提醒：AI 批改僅供參考 -->
    <aside data-testid="report-disclaimer" class="report-disclaimer">
      <i class="pi pi-info-circle disclaimer-icon" aria-hidden="true" />
      <p>{{ DISCLAIMER }}</p>
    </aside>

    <!-- 3. 基本資訊 -->
    <section data-testid="report-basic" class="report-card">
      <h2 class="card-heading"><i class="pi pi-id-card" aria-hidden="true" />基本資訊</h2>
      <dl class="info-tiles">
        <div class="info-tile">
          <dt>科目</dt>
          <dd data-testid="basic-subject">{{ detail.subject_name }}</dd>
        </div>
        <div class="info-tile">
          <dt>試卷</dt>
          <dd data-testid="basic-exam">{{ detail.exam_title }}</dd>
        </div>
        <div class="info-tile">
          <dt>題號</dt>
          <dd data-testid="basic-question-no">{{ detail.question_no }}</dd>
        </div>
        <div class="info-tile">
          <dt>批改時間</dt>
          <dd data-testid="basic-graded-at">{{ gradedAtText }}</dd>
        </div>
      </dl>
    </section>

    <!-- 4. 題目內容：Markdown，一律經 renderSafeMarkdown；本元件只在用戶端載入資料後才渲染 -->
    <section data-testid="report-question" class="report-card">
      <h2 class="card-heading"><i class="pi pi-file" aria-hidden="true" />題目內容</h2>
      <!-- eslint-disable-next-line vue/no-v-html -->
      <div class="soft-box markdown-body" v-html="renderSafeMarkdown(detail.question_text)" />
    </section>

    <!-- 5. 學生作答：純文字，不經 Markdown；有有效的 AI 修改時改用修改標記，否則太長先只顯示 6 行 -->
    <section data-testid="report-answer" class="report-card">
      <div class="card-head-row">
        <div class="head-title">
          <h2 class="card-heading"><i class="pi pi-pencil" aria-hidden="true" />學生作答</h2>
          <span data-testid="answer-count" class="count-badge">約 {{ answerChars }} 字</span>
        </div>
        <div v-if="answerMarkup" data-testid="markup-legend" class="markup-legend">
          <span class="legend-chip legend-del">刪修建議</span>
          <span class="legend-chip legend-add">AI 補充</span>
          <span class="legend-chip legend-rewrite">AI 改寫</span>
        </div>
      </div>
      <EssayAnswerMarkup
        v-if="answerMarkup"
        :key="detail.id"
        :answer="detail.answer_text"
        :markup="answerMarkup"
      />
      <template v-else>
        <p v-if="editsStatus === 'pending'" role="status" data-testid="markup-pending" class="markup-state">
          <i class="pi pi-spin pi-spinner" aria-hidden="true" />AI 正在標記修改建議…
        </p>
        <p v-else-if="editsStatus === 'failed'" data-testid="markup-failed" class="markup-state markup-state--muted">這次沒能產生修改標記</p>
        <p
          :id="answerId"
          data-testid="answer-text"
          class="soft-box answer-text"
          :class="{ 'is-clamped': answerClamped }"
        >{{ detail.answer_text }}</p>
        <button
          v-if="answerIsLong"
          type="button"
          data-testid="answer-toggle"
          class="text-btn toggle-btn"
          :aria-expanded="answerClamped ? 'false' : 'true'"
          :aria-controls="answerId"
          @click="answerClamped = !answerClamped"
        >
          {{ answerClamped ? '展開全文' : '收合' }}
          <i class="pi pi-chevron-down" :class="{ 'is-up': !answerClamped }" aria-hidden="true" />
        </button>
      </template>
    </section>

    <!-- 6. 各面向評分分析 -->
    <section data-testid="report-criteria" class="report-card">
      <h2 class="card-heading"><i class="pi pi-chart-bar" aria-hidden="true" />各面向評分分析</h2>
      <p class="card-hint">這題拆成幾個評分重點，看看每一項拿到幾分，以及 AI 給你的評語。</p>
      <div v-if="report.criteria_scores.length" class="criteria-grid">
        <div
          v-for="(item, index) in report.criteria_scores"
          :key="index"
          data-testid="criterion-card"
          class="criterion-card"
        >
          <span class="criterion-no">{{ item.criterion_no }}</span>
          <p class="criterion-desc">{{ item.description }}</p>
          <p data-testid="criterion-score" class="criterion-score"><strong>{{ item.score }}</strong> / {{ item.max_points }}</p>
          <div data-testid="criterion-bar" class="criterion-bar" aria-hidden="true">
            <span
              class="criterion-fill"
              :class="`tone-${scoreTone(item.score, item.max_points)}`"
              :style="{ width: `${criterionPercent(item)}%` }"
            />
          </div>
          <button
            type="button"
            data-testid="criterion-toggle"
            class="text-btn toggle-btn criterion-toggle"
            :aria-expanded="openCriteria[index] ? 'true' : 'false'"
            :aria-controls="`${idPrefix}-comment-${index}`"
            @click="toggleCriterion(index)"
          >
            {{ openCriteria[index] ? '收合' : '看評語' }}
            <i
              class="pi pi-chevron-down"
              :class="{ 'is-up': openCriteria[index] }"
              aria-hidden="true"
            />
          </button>
          <p
            :id="`${idPrefix}-comment-${index}`"
            data-testid="criterion-comment"
            class="criterion-comment"
            :class="{ 'is-collapsed': !openCriteria[index] }"
          >{{ item.comment }}</p>
        </div>
      </div>
      <p v-else class="empty-text">這次沒有各面向的評分資料。</p>
    </section>

    <!-- 7. 優點與待改進 -->
    <div class="two-col">
      <section data-testid="report-strengths" class="report-card card-strengths">
        <h2 class="card-heading"><i class="pi pi-thumbs-up" aria-hidden="true" />優點</h2>
        <p class="card-hint">這些地方寫得很好，下次繼續保持。</p>
        <ul v-if="report.strengths.length" class="marker-list">
          <li v-for="(text, index) in report.strengths" :key="`s${index}`">
            <span class="marker marker-good" aria-hidden="true"><i class="pi pi-check" /></span>
            <span class="marker-text">{{ text }}</span>
          </li>
        </ul>
        <p v-else class="empty-text">這次沒有列出優點。</p>
      </section>

      <section data-testid="report-improvements" class="report-card card-improvements">
        <h2 class="card-heading">
          <i class="pi pi-exclamation-circle" aria-hidden="true" />待改進
        </h2>
        <p class="card-hint">照著這些方向修改，分數最有機會提升。</p>
        <ol v-if="report.improvements.length" class="marker-list">
          <li v-for="(text, index) in report.improvements" :key="`i${index}`">
            <span class="marker marker-bad" aria-hidden="true">{{ index + 1 }}</span>
            <span class="marker-text">{{ text }}</span>
          </li>
        </ol>
        <p v-else class="empty-text">這次沒有需要改進的地方。</p>
      </section>
    </div>

    <!-- 8. AI 綜合建議 -->
    <section data-testid="report-suggestions" class="report-card">
      <h2 class="card-heading"><i class="pi pi-lightbulb" aria-hidden="true" />AI 綜合建議</h2>
      <p class="card-hint">下次寫申論題時，可以試著這樣做。</p>
      <ol v-if="report.concrete_suggestions.length" class="number-cards">
        <li v-for="(text, index) in report.concrete_suggestions" :key="`c${index}`" class="number-card">
          <span class="number-dot" aria-hidden="true">{{ index + 1 }}</span>
          <span class="number-text">{{ text }}</span>
        </li>
      </ol>
      <p v-else class="empty-text">這次沒有額外建議。</p>
    </section>

    <!-- 9. 延伸提問 -->
    <section data-testid="report-extension" class="report-card">
      <h2 class="card-heading"><i class="pi pi-comments" aria-hidden="true" />延伸提問</h2>
      <p class="card-hint">想一想這個問題，幫自己把觀念再往前推一步；參考解答在下方「完整分析」裡。</p>
      <div class="number-card">
        <span class="number-dot" aria-hidden="true">1</span>
        <span class="number-text">{{ report.extension_question }}</span>
      </div>
    </section>

    <!-- 10. 完整分析：預設收合；列印時一律展開 -->
    <section data-testid="report-full" class="report-card">
      <div class="card-head-row">
        <h2 class="card-heading"><i class="pi pi-book" aria-hidden="true" />完整分析</h2>
        <button
          type="button"
          data-testid="full-toggle"
          class="text-btn toggle-btn"
          :aria-expanded="fullOpen ? 'true' : 'false'"
          :aria-controls="fullId"
          @click="fullOpen = !fullOpen"
        >
          {{ fullOpen ? '收合' : '展開' }}
          <i class="pi pi-chevron-down" :class="{ 'is-up': fullOpen }" aria-hidden="true" />
        </button>
      </div>
      <p class="card-hint">包含 AI 解題分析、結構分析、高分策略和延伸問題參考解答。</p>
      <div :id="fullId" data-testid="full-body" class="full-body" :class="{ 'is-collapsed': !fullOpen }">
        <div data-testid="full-solution" class="full-part">
          <h3 class="part-heading">AI 解題分析</h3>
          <!-- eslint-disable-next-line vue/no-v-html -->
          <div class="markdown-body" v-html="renderSafeMarkdown(report.solution_analysis)" />
        </div>
        <div data-testid="full-structure" class="full-part">
          <h3 class="part-heading">結構分析</h3>
          <p class="plain-text">{{ report.structure_analysis }}</p>
        </div>
        <div data-testid="full-strategies" class="full-part">
          <h3 class="part-heading">高分策略</h3>
          <ul v-if="report.high_score_strategies.length" class="marker-list">
            <li v-for="(text, index) in report.high_score_strategies" :key="`h${index}`">
              <span class="marker marker-good" aria-hidden="true"><i class="pi pi-check" /></span>
              <span class="marker-text">{{ text }}</span>
            </li>
          </ul>
          <p v-else class="empty-text">這次沒有列出高分策略。</p>
        </div>
        <div data-testid="full-extension-answer" class="full-part">
          <h3 class="part-heading">延伸問題參考解答</h3>
          <!-- eslint-disable-next-line vue/no-v-html -->
          <div class="markdown-body" v-html="renderSafeMarkdown(report.extension_answer)" />
        </div>
      </div>
    </section>
  </article>
</template>

<script setup lang="ts">
import type { EssayCriterionScore, EssayReport, EssaySubmissionDetail } from '~/types/essay'
import { countChars, scoreBand, scoreTone } from '~/utils/essay'
import { buildAnswerSegments } from '~/utils/essayMarkup'
import { renderSafeMarkdown } from '~/utils/safeMarkdown'

/**
 * AI 申論批改報告
 *
 * 只有 question_text、solution_analysis、extension_answer 是 Markdown，經 renderSafeMarkdown
 * 消毒後才進 v-html；學生作答與其餘 AI 產生的字串一律以文字插值顯示。
 * renderSafeMarkdown 在沒有 DOM（SSR）時會輸出跳脫文字，與用戶端 HTML 不同，
 * 所以呼叫端必須在用戶端取得 detail 後才渲染本元件（頁面於 onMounted 才讀資料）。
 *
 * 收合（is-collapsed、is-clamped）只是畫面上的 class，內容一直留在 DOM 裡；
 * 這兩個 class 只在 @media screen 生效，所以匯出 PDF（列印）時所有內容都是展開的。
 */
const props = defineProps<{
  /** 已完成批改的單筆作答 */
  detail: EssaySubmissionDetail
}>()

const emit = defineEmits<{
  /** 按下「匯出 PDF」，由頁面呼叫 window.print() */
  export: []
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

/** 學生作答超過這個行數或字數就先收成 6 行 */
const ANSWER_CLAMP_LINES = 6
const ANSWER_CLAMP_CHARS = 180

/** 分數環的半徑與周長（viewBox 120×120，線寬 12） */
const RING_RADIUS = 52
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

const report = computed<EssayReport>(() => props.detail.report ?? EMPTY_REPORT)

const totalScoreText = computed(() => props.detail.total_score ?? '—')

const band = computed(() => scoreBand(props.detail.total_score, props.detail.max_score))

/** 總分占滿分的比例（0–1），沒有總分或滿分 <= 0 時為 0 */
const scoreRatio = computed(() => {
  const { total_score: total, max_score: max } = props.detail
  if (total === null || !(max > 0)) return 0
  return Math.min(Math.max(total / max, 0), 1)
})

const ringOffset = computed(() => RING_CIRCUMFERENCE * (1 - scoreRatio.value))

/** 批改時間只顯示到分鐘：YYYY-MM-DD HH:mm */
const gradedAtText = computed(() => props.detail.graded_at?.slice(0, 16) || '—')

const answerChars = computed(() => countChars(props.detail.answer_text))

// AI 修改標記：answer_edits 缺漏或與作答對不上時為 null，維持原本的純文字顯示
const answerMarkup = computed(() =>
  buildAnswerSegments(props.detail.answer_text, report.value.answer_edits),
)

// 修改標記的產生狀態：pending／failed 時在純文字作答上方顯示一行說明
const editsStatus = computed(() => report.value.answer_edits_status)

const answerIsLong = computed(
  () =>
    props.detail.answer_text.split('\n').length > ANSWER_CLAMP_LINES ||
    answerChars.value > ANSWER_CLAMP_CHARS,
)

/** 單項得分的進度條寬度（百分比，0–100） */
function criterionPercent(item: EssayCriterionScore): number {
  if (!(item.max_points > 0)) return 0
  return Math.min(Math.max(Math.round((item.score / item.max_points) * 100), 0), 100)
}

// 收合狀態：作答（長答案預設收成 6 行）、各面向評語（依卡片位置記錄）、完整分析
const answerClamped = ref(answerIsLong.value)
const openCriteria = ref<Record<number, boolean>>({})
const fullOpen = ref(false)

function toggleCriterion(index: number) {
  openCriteria.value = { ...openCriteria.value, [index]: !openCriteria.value[index] }
}

// 換成另一筆作答時，收合狀態回到預設
watch(
  () => props.detail.id,
  () => {
    answerClamped.value = answerIsLong.value
    openCriteria.value = {}
    fullOpen.value = false
  },
)

const idPrefix = useId()
const answerId = `${idPrefix}-answer`
const fullId = `${idPrefix}-full`
</script>

<style scoped lang="scss">
.essay-report {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  color: var(--c-text);
  line-height: 1.7;
}

// ---------- 通用卡片 ----------
.report-card {
  min-width: 0;
  border: 1px solid var(--c-border);
  border-radius: var(--r-lg);
  background: var(--c-surface);
  box-shadow: var(--sh-card);
  padding: 1.125rem 1.375rem;

  @media (max-width: 768px) {
    padding: 1rem;
  }
}

.card-heading {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0 0 0.75rem;
  font-size: 1.0625rem;
  font-weight: 700;
  line-height: 1.4;
  color: var(--c-text);

  .pi {
    color: var(--c-ai);
    font-size: 1rem;
  }
}

.card-hint {
  margin: -0.375rem 0 0.75rem;
  font-size: 0.875rem;
  color: var(--c-text-2);
}

.card-head-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.75rem;

  .card-heading {
    margin: 0;
  }
}

.soft-box {
  margin: 0;
  padding: 0.75rem 1rem;
  background: var(--c-bg);
  border-radius: var(--r-md);
}

.plain-text {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  color: var(--c-text-2);
}

.empty-text {
  margin: 0;
  font-size: 0.875rem;
  color: var(--c-text-muted);
}

// 文字按鈕（展開全文、看評語、展開完整分析）
.text-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.25rem 0;
  border: 0;
  background: none;
  color: var(--c-info);
  font: inherit;
  font-size: 0.875rem;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }

  &:focus-visible {
    outline: 2px solid var(--c-info);
    outline-offset: 2px;
    border-radius: var(--r-xs);
  }

  .pi {
    font-size: 0.75rem;
    transition: var(--tr-fast);
  }

  .pi.is-up {
    transform: rotate(180deg);
  }
}

// ---------- 1. 總分 ----------
.report-hero {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  grid-template-areas: 'ring main side';
  align-items: center;
  gap: 1.5rem;
  background: linear-gradient(120deg, var(--c-surface) 55%, var(--c-ai-light));

  @media (max-width: 768px) {
    grid-template-columns: auto minmax(0, 1fr);
    grid-template-areas:
      'ring side'
      'main main';
    gap: 1rem;
  }
}

.score-ring {
  grid-area: ring;
  position: relative;
  width: 128px;
  height: 128px;

  @media (max-width: 768px) {
    width: 104px;
    height: 104px;
  }
}

.ring-svg {
  display: block;
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);

  circle {
    fill: none;
    stroke-width: 12;
  }
}

.ring-track {
  stroke: var(--c-bg-deep);
}

.ring-fill {
  stroke: var(--c-ai);
  stroke-linecap: round;
}

.ring-center {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  line-height: 1.1;

  .ring-total {
    font-size: 2rem;
    font-weight: 700;
    color: var(--c-text);
  }

  .ring-max {
    font-size: 0.8125rem;
    color: var(--c-text-muted);
  }
}

.hero-main {
  grid-area: main;
  min-width: 0;
}

.hero-label {
  margin: 0;
  font-size: 0.875rem;
  color: var(--c-text-2);
}

.hero-score {
  display: flex;
  align-items: baseline;
  gap: 0.375rem;
  margin: 0;
  line-height: 1.3;

  .hero-total {
    font-size: 1.875rem;
    font-weight: 700;
    color: var(--c-text);
  }

  .hero-max {
    font-size: 1.125rem;
    color: var(--c-text-muted);
  }
}

.band-badge {
  display: inline-block;
  margin: 0.25rem 0 0.5rem;
  padding: 0.125rem 0.75rem;
  border-radius: var(--r-pill);
  font-size: 0.875rem;
  font-weight: 500;

  &.tone-good {
    background: var(--c-success-light);
    color: var(--c-success);
  }

  &.tone-mid {
    background: var(--c-ai-light);
    color: var(--c-ai);
    box-shadow: inset 0 0 0 1px rgba(var(--c-ai-rgb), 0.2);
  }

  // --c-warning 作為文字對比不足，文字改用 --c-warning-dark
  &.tone-low {
    background: var(--c-warning-light);
    color: var(--c-warning-dark);
  }
}

.hero-reason-label {
  margin: 0.25rem 0 0;
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--c-text-2);
}

.hero-reason {
  max-width: 40rem;
  margin: 0;
  color: var(--c-text-2);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.hero-side {
  grid-area: side;
  align-self: stretch;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem;

  @media (max-width: 768px) {
    justify-content: flex-start;
  }
}

.export-btn {
  white-space: nowrap;
}

.hero-deco {
  flex: none;

  @media (max-width: 768px) {
    display: none;
  }

  .deco-paper {
    fill: rgba(var(--c-ai-rgb), 0.12);
  }

  .deco-line-strong {
    fill: rgba(var(--c-ai-rgb), 0.45);
  }

  .deco-line {
    fill: rgba(var(--c-ai-rgb), 0.25);
  }

  .deco-badge {
    fill: var(--c-ai);
  }

  .deco-check {
    fill: none;
    stroke: var(--c-text-inverse);
    stroke-width: 4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .deco-spark {
    fill: rgba(var(--c-ai-rgb), 0.45);
  }
}

// ---------- 2. 提醒 ----------
.report-disclaimer {
  display: flex;
  align-items: flex-start;
  gap: 0.625rem;
  padding: 0.75rem 1rem;
  border: 1px solid rgba(var(--c-warning-rgb), 0.3);
  border-radius: var(--r-lg);
  background: var(--c-warning-light);
  color: var(--c-warning-dark);
  font-size: 0.875rem;
  line-height: 1.6;

  p {
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .disclaimer-icon {
    flex: none;
    margin-top: 0.1875rem;
    font-size: 1rem;
  }
}

// ---------- 3. 基本資訊 ----------
.info-tiles {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.75rem;
  margin: 0;

  @media (max-width: 768px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.info-tile {
  min-width: 0;
  padding: 0.625rem 0.875rem;
  border-radius: var(--r-md);
  background: var(--c-bg);

  dt {
    font-size: 0.8125rem;
    color: var(--c-text-2);
  }

  dd {
    margin: 0;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
}

// ---------- 5. 學生作答 ----------
.head-title {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-width: 0;
  flex-wrap: wrap;
}

.markup-legend {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.5rem;
}

.legend-chip {
  padding: 0.0625rem 0.625rem;
  border-radius: var(--r-pill);
  font-size: 0.8125rem;
  white-space: nowrap;
}

.legend-del {
  background: var(--c-danger-light);
  color: var(--c-danger);
}

.legend-add {
  background: var(--c-success-light);
  color: var(--c-success);
}

.legend-rewrite {
  background: var(--c-ai-light);
  color: var(--c-ai-dark);
}

.markup-state {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0 0 0.5rem;
  font-size: 0.875rem;
  color: var(--c-text-2);

  &--muted {
    color: var(--c-text-muted);
  }
}

.count-badge {
  flex: none;
  padding: 0.0625rem 0.625rem;
  border-radius: var(--r-pill);
  background: var(--c-bg-deep);
  color: var(--c-text-2);
  font-size: 0.8125rem;
  white-space: nowrap;
}

.answer-text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.toggle-btn {
  margin-top: 0.375rem;
}

// ---------- 6. 各面向評分分析 ----------
.criteria-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 13.5rem), 1fr));
  gap: 0.75rem;
}

.criterion-card {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
  padding: 0.75rem 0.875rem;
  border: 1px solid var(--c-border);
  border-radius: var(--r-lg);
  background: var(--c-surface);
}

.criterion-no {
  font-size: 0.75rem;
  color: var(--c-text-muted);
  overflow-wrap: anywhere;
}

.criterion-desc {
  margin: 0;
  font-size: 0.875rem;
  font-weight: 600;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.criterion-score {
  margin: 0.25rem 0 0;
  color: var(--c-text-2);
  line-height: 1.3;

  strong {
    font-size: 1.5rem;
    font-weight: 700;
    color: var(--c-text);
  }
}

.criterion-bar {
  height: 6px;
  overflow: hidden;
  border-radius: var(--r-pill);
  background: var(--c-bg-deep);
}

.criterion-fill {
  display: block;
  height: 100%;
  border-radius: var(--r-pill);

  &.tone-good {
    background: var(--c-success-mid);
  }

  &.tone-mid {
    background: var(--c-ai);
  }

  &.tone-low {
    background: var(--c-warning);
  }
}

.criterion-toggle {
  align-self: flex-start;
  margin-top: 0.125rem;
}

.criterion-comment {
  margin: 0;
  font-size: 0.8125rem;
  color: var(--c-text-2);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

// ---------- 7. 優點與待改進 ----------
.two-col {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1rem;

  @media (max-width: 768px) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.card-strengths {
  background: var(--c-success-xl);
  border-color: rgba(var(--c-success-rgb), 0.2);

  .card-heading .pi {
    color: var(--c-success);
  }
}

.card-improvements {
  background: var(--c-danger-xl);
  border-color: rgba(var(--c-danger-rgb), 0.18);

  .card-heading .pi {
    color: var(--c-danger);
  }
}

.marker-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    gap: 0.625rem;
  }
}

.marker {
  flex: none;
  display: grid;
  place-items: center;
  width: 1.375rem;
  height: 1.375rem;
  margin-top: 0.125rem;
  border-radius: 50%;
  color: var(--c-text-inverse);
  font-size: 0.75rem;
  font-weight: 600;
  line-height: 1;

  .pi {
    font-size: 0.6875rem;
  }
}

.marker-good {
  background: var(--c-success-mid);
}

.marker-bad {
  background: var(--c-danger-mid);
}

.marker-text {
  min-width: 0;
  overflow-wrap: anywhere;
}

// ---------- 8. AI 綜合建議、9. 延伸提問 ----------
.number-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 18rem), 1fr));
  gap: 0.75rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.number-card {
  display: flex;
  gap: 0.625rem;
  min-width: 0;
  padding: 0.75rem 0.875rem;
  border-radius: var(--r-md);
  background: var(--c-ai-light);
}

.number-dot {
  flex: none;
  display: grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  margin-top: 0.0625rem;
  border-radius: 50%;
  background: var(--c-ai);
  color: var(--c-text-inverse);
  font-size: 0.8125rem;
  font-weight: 600;
  line-height: 1;
}

.number-text {
  min-width: 0;
  font-size: 0.9375rem;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

// ---------- 10. 完整分析 ----------
.full-part + .full-part {
  margin-top: 1rem;
  padding-top: 1rem;
  border-top: 1px solid var(--c-border-light);
}

.part-heading {
  margin: 0 0 0.375rem;
  font-size: 0.9375rem;
  font-weight: 700;
  color: var(--c-text);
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

// 收合只在螢幕上生效；列印（匯出 PDF）時內容一律展開
@media screen {
  .is-collapsed {
    display: none;
  }

  .answer-text.is-clamped {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 6;
    line-clamp: 6;
    overflow: hidden;
  }
}

// 列印（匯出 PDF）：隱藏操作按鈕；各卡片維持 block，卡片與清單項不跨頁截斷。
// 版面外框（側邊欄、頂部列、頁尾）由 layouts/default.vue 的 @media print 隱藏
@media print {
  :global(.essay-report-actions) {
    display: none !important;
  }

  .markup-state {
    display: none !important;
  }

  .export-btn,
  .text-btn {
    display: none !important;
  }

  .essay-report {
    display: block;
  }

  .essay-report > * + * {
    margin-top: 0.875rem;
  }

  .report-card,
  .report-disclaimer {
    display: block;
    box-shadow: none;
  }

  .report-hero {
    display: grid;
  }

  .report-disclaimer {
    .disclaimer-icon {
      display: none;
    }
  }

  .two-col {
    display: block;

    > * + * {
      margin-top: 0.875rem;
    }
  }

  .report-hero,
  .report-disclaimer,
  .info-tile,
  .criterion-card,
  .number-card,
  .marker-list li {
    break-inside: avoid;
  }

  .part-heading {
    break-after: avoid;
  }

  // 背景色預設不會印出：分數環、進度條、徽章與標記要保留顏色
  .report-hero,
  .band-badge,
  .count-badge,
  .legend-chip,
  .criterion-bar,
  .criterion-fill,
  .marker,
  .number-card,
  .number-dot,
  .card-strengths,
  .card-improvements,
  .report-disclaimer,
  .info-tile,
  .soft-box {
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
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
