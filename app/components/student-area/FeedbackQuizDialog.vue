<template>
  <Dialog v-model:visible="visible" modal :style="{ width: '48rem', maxWidth: '95vw' }" :draggable="false"
    class="feedback-quiz-dialog" data-testid="feedback-quiz-dialog">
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
    <div v-if="isLoading" class="report-state">
      <i class="pi pi-spin pi-spinner" aria-hidden="true" />
      <span>載入中...</span>
    </div>

    <div v-else-if="loadFailed" class="report-state">載入失敗，請稍後再試。</div>

    <template v-else-if="detail">
      <!-- 題目內容 -->
      <div class="dispute-question-preview">
        <div class="dispute-question-header">
          <span>題目</span>
          <Tag v-if="selectedOption" :value="isCorrect ? '正確' : '錯誤'" :severity="isCorrect ? 'success' : 'danger'"
            :icon="isCorrect ? 'pi pi-check-circle' : 'pi pi-times-circle'" />
        </div>
        <div v-if="detail.question" class="dispute-question-text">{{ detail.question.content }}</div>
        <div v-else class="dispute-question-text">此題目已不存在</div>
        <div class="dispute-options-list">
          <div v-for="opt in detail.options" :key="opt.id" class="dispute-option-item" :class="getOptionClass(opt)">
            <span class="option-icon">
              <i v-if="isCorrectOption(opt)" class="pi pi-check-circle" />
              <i v-else-if="isSelectedOption(opt)" class="pi pi-times-circle" />
              <i v-else class="pi pi-circle" />
            </span>
            <span class="option-label">({{ opt.option_key }})</span>
            <span class="option-content">{{ opt.option_text }}</span>
          </div>
        </div>
        <!-- 解析 -->
        <div v-if="reasonText" class="reason-container mt-3">
          <Message :severity="isCorrect ? 'success' : 'error'" :closable="false" class="reason-message m-0">
            <div class="reason-content flex items-center gap-2">
              <span class="font-bold">{{ isCorrect ? '正確原因：' : '錯誤原因：' }}</span>
              <span>{{ reasonText }}</span>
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
            <div v-for="opt in detail.options" :key="opt.id" class="dispute-answer-option"
              :class="{ 'selected': suggestedKey === opt.option_key }">
              <RadioButton :model-value="suggestedKey" :value="opt.option_key" name="feedback-dispute-answer"
                disabled />
              <span class="dispute-answer-label">({{ opt.option_key }})</span>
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
import { useToast } from 'primevue/usetoast'
import { useAuthStore } from '~/stores/auth'
import type { ExamFeedbackDetail, ExamFeedbackOption, FeedbackDetailResponse } from '~/types'

/**
 * 測驗答案疑義回報詳情（唯讀）
 * 版面沿用測驗紀錄的「答案疑義回報」視窗，拿掉底部審核提示與送出按鈕，
 * 學員主張的答案與疑義原因只能檢視。
 * 開啟時呼叫 4.4 回報詳情（GET /reports/{id}?student_id=...）。
 */
const props = defineProps<{
  /** 要顯示的回報 ID；null 時不載入 */
  recordId: number | null
  /** 課程名稱 */
  courseTitle?: string
}>()

const visible = defineModel<boolean>('visible', { default: false })

const api = useBackendApi()
const authStore = useAuthStore()
const toast = useToast()

const detail = ref<ExamFeedbackDetail | null>(null)
const isLoading = ref(false)
const loadFailed = ref(false)

/** 後端 is_correct 可能是 boolean 或 0/1，統一轉成 boolean */
const toBool = (v: unknown) => v === true || v === 1 || v === '1' || v === 'true'

/** 該選項是否為正確答案 */
const isCorrectOption = (opt: ExamFeedbackOption) => toBool(opt.is_correct)

/**
 * 學員當時選擇的選項（只用來取代號與判斷對錯）
 * 優先用後端的 student_selected_option，沒有時依 option_id 在完整選項中找；都沒有為 undefined
 */
const selectedOption = computed(() => {
  const d = detail.value
  if (!d) return undefined
  return d.student_selected_option ?? d.options.find(opt => String(opt.id) === String(d.option_id))
})

/** 正確答案的選項代號；優先用完整選項的 is_correct，沒有時退回 correct_option */
const correctKey = computed(() => {
  const d = detail.value
  if (!d) return undefined
  return d.options.find(isCorrectOption)?.option_key ?? d.correct_option?.option_key
})

/** 該選項是否為學員當時選擇的選項：以選項代號比對，代號缺少時才比對 ID */
const isSelectedOption = (opt: ExamFeedbackOption) => {
  const picked = selectedOption.value
  if (!picked) return false
  if (picked.option_key && opt.option_key) return picked.option_key === opt.option_key
  return String(picked.id) === String(opt.id)
}

/** 學員當時的作答是否正確 */
const isCorrect = computed(() => {
  const picked = selectedOption.value
  return !!picked && !!correctKey.value && picked.option_key === correctKey.value
})

/** 學員建議的答案代號（如 A） */
const suggestedKey = computed(() => detail.value?.student_suggested_option?.option_key ?? detail.value?.suggested_answer ?? '')

/** 根據作答結果回傳選項的樣式 class */
const getOptionClass = (opt: ExamFeedbackOption) => {
  if (isCorrectOption(opt)) return 'option-correct'
  if (isSelectedOption(opt)) return 'option-wrong'
  return 'option-default'
}

/** 解析：優先學員所選選項的 wrong_reason（答對時取正確答案的解析），都沒有則退回題目解析 */
const reasonText = computed(() => {
  const d = detail.value
  if (!d) return undefined
  const selectedFull = d.options.find(isSelectedOption)
  const picked = selectedFull?.wrong_reason
    || (isCorrect.value ? d.correct_option?.wrong_reason : null)
  return picked || d.question?.explanation || undefined
})

async function fetchDetail(id: number) {
  isLoading.value = true
  loadFailed.value = false
  detail.value = null
  try {
    const response = await api.get<FeedbackDetailResponse<ExamFeedbackDetail>>(`/reports/${id}`, {
      params: { student_id: authStore.user?.studentpid || '' }
    })
    if (!response.data?.success) throw new Error('載入失敗')
    detail.value = response.data.data
  } catch (e) {
    console.warn('取得題庫回報詳情失敗:', e)
    loadFailed.value = true
    toast.add({
      severity: 'error',
      summary: '載入失敗',
      detail: '無法取得回報詳情，請稍後再試。',
      life: 3000
    })
  } finally {
    isLoading.value = false
  }
}

// 每次開啟都重新取得最新詳情
watch(visible, (open) => {
  if (open && props.recordId !== null) fetchDetail(props.recordId)
})
</script>

<style scoped lang="scss">
:deep(.feedback-quiz-dialog) {
  .p-dialog-header {
    padding: 1.25rem 1.5rem;
    border-bottom: 1px solid #e2e8f0;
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
  color: #1e293b;
  line-height: 1.4;
  word-break: break-word;
  padding-left: 32px;
}

.report-state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 2rem 0;
  color: #64748b;
}

/* --- 題目預覽 --- */

.dispute-question-preview {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 0.5rem;
  padding: 1.25rem;
}

.dispute-question-header {
  font-size: 0.9rem;
  font-weight: 600;
  color: #64748b;
  margin-bottom: 0.75rem;
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.dispute-question-text {
  font-size: 0.9rem;
  font-weight: 600;
  color: #0f172a;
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
  border: 2px solid #e2e8f0;
  border-radius: 0.5rem;
  padding: 0.75rem 1rem;
  font-size: 0.875rem;
  color: #334155;
  line-height: 1.5;

  &.option-correct {
    border-color: #86efac;
    background: #f0fdf4;

    .option-icon i {
      color: #22c55e;
    }
  }

  &.option-wrong {
    border-color: #fca5a5;
    background: #fef2f2;

    .option-icon i {
      color: #ef4444;
    }
  }

  &.option-default {
    .option-icon i {
      color: #94a3b8;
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
  color: #64748b;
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
  color: #0f172a;
  margin-bottom: 0.375rem;

  i {
    color: #0284c7;
    font-size: 1.15rem;
  }
}

.dispute-report-desc {
  font-size: 0.85rem;
  color: #64748b;
  margin: 0 0 1.25rem 0;
}

.dispute-field {
  margin-bottom: 0;

  &+& {
    margin-top: 1.25rem;
  }
}

.dispute-field-label {
  display: block;
  font-size: 0.9rem;
  font-weight: 600;
  color: #0f172a;
  margin-bottom: 0.5rem;

  .required-mark {
    color: #ef4444;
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
  border: 2px solid #e2e8f0;
  border-radius: 0.5rem;
  cursor: default;
  background: #ffffff;

  &.selected {
    border-color: #f97316;
    background: #fff7ed;
  }

  .dispute-answer-label {
    font-size: 0.9rem;
    font-weight: 600;
    color: #334155;
  }
}

.dispute-textarea {
  width: 100%;
  border-color: #e2e8f0;
  border-radius: 0.5rem;
  font-size: 0.875rem;
}

@media (prefers-color-scheme: dark) {
  :deep(.feedback-quiz-dialog) {
    .p-dialog-header,
    .p-dialog-content {
      background: white !important;
      color: #1e293b !important;
    }
  }

  .dispute-question-preview {
    background: #f8fafc !important;
  }

  .dispute-answer-option {
    background: white !important;

    &.selected {
      background: #fff7ed !important;
    }
  }
}
</style>

