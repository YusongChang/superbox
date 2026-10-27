<template>
  <Dialog v-model:visible="visible" modal :style="{ width: '48rem', maxWidth: '95vw' }"
    :draggable="false" class="feedback-quiz-dialog" data-testid="feedback-quiz-dialog">
    <template #header>
      <div class="report-header">
        <div class="report-header-title">
          <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="9 11 12 14 22 4" />
            <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
          </svg>
          <span>答案疑義回報</span>
        </div>
        <div v-if="courseTitle" class="report-header-course">
          {{ courseTitle }}
        </div>
      </div>
    </template>
    <template v-if="detail">
      <!-- 題目訂正內容 -->
      <div class="dispute-question-preview">
        <div class="dispute-question-header">
          <span>第 {{ detail.questionIndex + 1 }} 題</span>
          <Tag :value="isCorrect(detail.question) ? '正確' : '錯誤'"
            :severity="isCorrect(detail.question) ? 'success' : 'danger'"
            :icon="isCorrect(detail.question) ? 'pi pi-check-circle' : 'pi pi-times-circle'" />
        </div>
        <div class="dispute-question-text">{{ detail.question.Question }}</div>
        <div class="dispute-options-list">
          <div v-for="opt in detail.question.Options" :key="opt.option_id ?? opt.id" class="dispute-option-item"
            :class="getOptionClass(detail.question, opt)">
            <span class="option-icon">
              <i v-if="opt.is_answer" class="pi pi-check-circle" />
              <i v-else-if="isStudentAnswer(detail.question, opt)" class="pi pi-times-circle" />
              <i v-else class="pi pi-circle" />
            </span>
            <span class="option-label">({{ opt.id }})</span>
            <span class="option-content">{{ opt.text }}</span>
          </div>
        </div>
        <!-- 解析 -->
        <div v-if="getSelectedOptionReason(detail.question)" class="reason-container mt-3">
          <Message :severity="isCorrect(detail.question) ? 'success' : 'error'" :closable="false"
            class="reason-message m-0">
            <div class="reason-content flex items-center gap-2">
              <span class="font-bold">{{ isCorrect(detail.question) ? '正確原因：' : '錯誤原因：' }}</span>
              <span>{{ getSelectedOptionReason(detail.question) }}</span>
            </div>
          </Message>
        </div>
      </div>

      <!-- 分隔線 -->
      <Divider />

      <!-- 回報區塊 -->
      <div class="dispute-report-section">
        <div class="dispute-report-title">
          <i class="pi pi-question-circle" />
          <span>答案疑義回報</span>
        </div>
        <p class="dispute-report-desc">如果你認為本題答案有誤，請填寫以下內容送交老師審核。</p>

        <!-- 你覺得答案應該是哪一個 -->
        <div class="dispute-field">
          <label class="dispute-field-label">
            你覺得這題的答案應該是哪一個？
            <span class="required-mark">*</span>
          </label>
          <div class="dispute-answer-options">
            <div v-for="opt in detail.question.Options" :key="opt.option_id ?? opt.id" class="dispute-answer-option"
              :class="{ 'selected': detail.suggestedAnswerId === opt.id }">
              <RadioButton :model-value="detail.suggestedAnswerId" :value="opt.id" name="feedback-dispute-answer"
                disabled />
              <span class="dispute-answer-label">({{ opt.id }})</span>
            </div>
          </div>
        </div>

        <!-- 原因為何 -->
        <div class="dispute-field">
          <label class="dispute-field-label">
            原因為何？
            <span class="required-mark">*</span>
          </label>
          <Textarea :model-value="detail.reason" rows="4" class="dispute-textarea" auto-resize readonly />
        </div>
      </div>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import type { QuizFeedbackDetail, QuizQuestion, QuizQuestionOption } from '~/types'

/**
 * 測驗答案疑義回報詳情（唯讀）
 * 版面沿用測驗紀錄的「答案疑義回報」視窗，拿掉底部審核提示與送出按鈕，
 * 學員主張的答案與疑義原因只能檢視。
 */
defineProps<{
  /** 要顯示的測驗回報內容；null 時不顯示欄位 */
  detail: QuizFeedbackDetail | null
  /** 課程名稱（含單元） */
  courseTitle?: string
}>()

const visible = defineModel<boolean>('visible', { default: false })

/** 該選項是否為學員當時的作答 */
const isStudentAnswer = (q: QuizQuestion, opt: QuizQuestionOption) =>
  q.Student_answer === opt.id
  || (opt.option_id != null && String(q.Student_answer) === String(opt.option_id))

/** 判斷作答是否正確 */
const isCorrect = (q: QuizQuestion) => {
  const correctOption = q.Options.find(opt => opt.is_answer)
  if (!correctOption) return false
  return isStudentAnswer(q, correctOption)
}

/** 根據作答結果回傳選項的樣式 class */
const getOptionClass = (q: QuizQuestion, opt: QuizQuestionOption) => {
  if (opt.is_answer) return 'option-correct'
  if (isStudentAnswer(q, opt)) return 'option-wrong'
  return 'option-default'
}

/** 取得學員所選選項的解析（正確或錯誤原因） */
const getSelectedOptionReason = (q: QuizQuestion) => {
  if (!q.Student_answer) return undefined
  const selected = q.Options.find(opt => isStudentAnswer(q, opt))
  if (!selected) return undefined
  return selected.is_answer ? selected.correct_reason : selected.wrong_reason
}
</script>

<style scoped lang="scss">
:deep(.feedback-quiz-dialog) {
  .p-dialog-header {
    padding: 1.25rem 1.5rem;
    border-bottom: 1px solid var(--c-border);
  }

  .p-dialog-content {
    padding: 1.5rem;
  }
}

.report-header {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.report-header-title {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 1.15rem;
  font-weight: 700;
  color: #b45309;

  svg {
    stroke: #d97706;
    flex-shrink: 0;
  }
}

.report-header-course {
  font-size: 1.25rem;
  font-weight: 600;
  color: var(--c-text, #1e293b);
  line-height: 1.4;
  word-break: break-word;
  padding-left: 32px;
}

/* --- 題目預覽 --- */

.dispute-question-preview {
  background: var(--c-bg);
  border: 1px solid var(--c-border);
  border-radius: 0.5rem;
  padding: 1.25rem;
}

.dispute-question-header {
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--c-text-2);
  margin-bottom: 0.75rem;
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.dispute-question-text {
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--c-text);
  line-height: 1.7;
  margin-bottom: 1rem;
}

.dispute-options-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.dispute-option-item {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  border: 2px solid var(--c-border);
  border-radius: 0.5rem;
  padding: 0.75rem 1rem;
  font-size: 0.875rem;
  color: var(--c-text);
  line-height: 1.5;

  &.option-correct {
    border-color: var(--c-success-mid);
    background: var(--c-success-xl);

    .option-icon i {
      color: var(--c-success);
    }
  }

  &.option-wrong {
    border-color: var(--c-danger-mid);
    background: var(--c-danger-xl);

    .option-icon i {
      color: var(--c-danger);
    }
  }

  &.option-default {
    .option-icon i {
      color: var(--c-text-muted);
    }
  }
}

.option-icon {
  flex-shrink: 0;
  margin-top: 0.1rem;

  i {
    font-size: 1rem;
  }
}

.option-label {
  flex-shrink: 0;
  font-weight: 600;
  color: var(--c-text-2);
}

.option-content {
  flex: 1;
}

/* ============ 答案解析 ============ */
.reason-container {
  margin-top: 1rem;

  :deep(.p-message) {
    margin: 0;
    border-radius: 0.5rem;
  }

  .reason-content {
    line-height: 1.5;
    font-size: 0.9rem;
  }
}

/* --- 回報區塊 --- */

.dispute-report-section {
  padding: 0;
}

.dispute-report-title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--c-text);
  margin-bottom: 0.375rem;

  i {
    color: var(--c-info);
    font-size: 1.15rem;
  }
}

.dispute-report-desc {
  font-size: 0.85rem;
  color: var(--c-text-2);
  margin: 0 0 1.25rem 0;
}

.dispute-field {
  margin-bottom: 0;

  & + & {
    margin-top: 1.25rem;
  }
}

.dispute-field-label {
  display: block;
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--c-text);
  margin-bottom: 0.5rem;

  .required-mark {
    color: var(--c-danger);
    margin-left: 0.125rem;
  }
}

.dispute-answer-options {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 0.5rem;
}

.dispute-answer-option {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.75rem 1rem;
  border: 2px solid var(--c-border);
  border-radius: 0.5rem;
  cursor: default;
  background: var(--c-surface);

  &.selected {
    border-color: var(--c-primary);
    background: var(--c-primary-light);
  }

  .dispute-answer-label {
    font-size: 0.9rem;
    font-weight: 600;
    color: var(--c-text);
  }
}

.dispute-textarea {
  width: 100%;
  border-color: var(--c-border);
  border-radius: 0.5rem;
  font-size: 0.875rem;
}
</style>
