<template>
  <Dialog v-model:visible="visible" modal :draggable="false" :style="{ width: '680px', maxWidth: '95vw' }"
    class="feedback-caption-dialog" data-testid="feedback-caption-dialog">
    <template #header>
      <div class="report-header">
        <div class="report-header-title">
          <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <span>字幕問題回報</span>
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

    <div v-else-if="detail" class="report-body">
      <!-- 問題時間軸 -->
      <div class="report-field">
        <label class="report-label">
          問題時間軸
          <span class="required-mark">*</span>
        </label>
        <div class="report-time-row">
          <!-- 開始時間 -->
          <div class="time-input-group">
            <span class="time-label">開始時間</span>
            <input :value="detail.caption_start_hms" type="text" class="report-input time-input" readonly aria-label="開始時間">
          </div>

          <span class="time-separator">至</span>

          <!-- 結束時間 -->
          <div class="time-input-group">
            <span class="time-label">結束時間</span>
            <input :value="detail.caption_end_hms" type="text" class="report-input time-input" readonly aria-label="結束時間">
          </div>
        </div>
      </div>

      <!-- 原字幕內容 -->
      <div class="report-field">
        <label class="report-label">原字幕內容</label>
        <div class="original-subtitle-box">
          <span v-if="detail.caption_fetch_failed" class="original-subtitle-empty">（無法取得原始字幕）</span>
          <span v-else-if="detail.caption_original_text" class="original-subtitle-text">{{ detail.caption_original_text }}</span>
          <span v-else class="original-subtitle-empty">（此時間區間無字幕）</span>
        </div>
      </div>

      <!-- 問題類型 -->
      <div class="report-field">
        <label class="report-label">問題類型</label>
        <div class="report-radio-group">
          <label class="report-radio">
            <input type="radio" name="feedback-issue-type" value="content_error" :checked="isContentError" disabled>
            <span class="radio-custom" />
            <span>字幕內容有誤</span>
          </label>
          <label class="report-radio">
            <input type="radio" name="feedback-issue-type" value="missing" :checked="!isContentError" disabled>
            <span class="radio-custom" />
            <span>此段沒有字幕</span>
          </label>
        </div>
      </div>

      <!-- 你認為正確的字幕 -->
      <div class="report-field">
        <label class="report-label">
          你認為正確的字幕
          <span v-if="isContentError" class="required-mark">*</span>
          <span v-else class="optional-mark">（選填）</span>
        </label>
        <div class="report-textarea-wrapper">
          <textarea :value="detail.caption_text" class="report-textarea" rows="3" maxlength="500" readonly
            aria-label="你認為正確的字幕" />
          <span class="char-count">{{ detail.caption_text.length }} / 500</span>
        </div>
      </div>

      <!-- 補充說明 -->
      <div v-if="detail.caption_note" class="report-field">
        <label class="report-label">補充說明（選填）</label>
        <div class="report-textarea-wrapper">
          <textarea :value="detail.caption_note" class="report-textarea" rows="3" maxlength="500" readonly
            aria-label="補充說明" />
          <span class="char-count">{{ detail.caption_note.length }} / 500</span>
        </div>
      </div>
    </div>
  </Dialog>
</template>

<script setup lang="ts">
import { useToast } from 'primevue/usetoast'
import { useAuthStore } from '~/stores/auth'
import type { CaptionFeedbackDetail, FeedbackDetailResponse } from '~/types'

/**
 * 字幕問題回報詳情（唯讀）
 * 版面沿用看課頁的字幕回報視窗，拿掉說明、上下段與帶入播放時間按鈕、
 * 時間警告、底部感謝提示與送出按鈕，所有欄位只能檢視。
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

const detail = ref<CaptionFeedbackDetail | null>(null)
const isLoading = ref(false)
const loadFailed = ref(false)

const isContentError = computed(() => detail.value?.caption_issue_type === '字幕內容有誤')

async function fetchDetail(id: number) {
  isLoading.value = true
  loadFailed.value = false
  detail.value = null
  try {
    const response = await api.get<FeedbackDetailResponse<CaptionFeedbackDetail>>(`/reports/${id}`, {
      params: { student_id: authStore.user?.studentpid || '' }
    })
    if (!response.data?.success) throw new Error('載入失敗')
    detail.value = response.data.data
  } catch (e) {
    console.warn('取得字幕回報詳情失敗:', e)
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
:deep(.feedback-caption-dialog) {
  .p-dialog-header {
    padding: 20px 24px 0;
    border-bottom: 1px solid #e2e8f0;
  }

  .p-dialog-content {
    padding: 0;
    color: #1e293b;
    font-size: 14px;
    line-height: 1.6;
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
  color: #312e81;

  svg {
    stroke: #6366f1;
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
  padding: 2rem 24px;
  color: #64748b;
}

.report-body {
  padding: 16px 24px 24px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.report-field {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.report-label {
  font-size: 0.875rem;
  font-weight: 600;
  color: #334155;
  display: flex;
  align-items: center;
  gap: 4px;
}

.required-mark {
  color: #ef4444;
  font-weight: 700;
}

.optional-mark {
  font-size: 0.75rem;
  color: #94a3b8;
  font-weight: normal;
}

.report-time-row {
  display: flex;
  align-items: flex-end;
  gap: 10px;
  flex-wrap: wrap;
}

.time-input-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.time-label {
  font-size: 0.75rem;
  color: #94a3b8;
}

.report-input {
  border: 1px solid #d1d5db;
  border-radius: 6px;
  padding: 8px 12px;
  font-size: 0.875rem;
  color: #1e293b;
  background: #f8fafc;
  outline: none;
  cursor: default;
}

.time-input {
  width: 140px;
  text-align: center;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.05em;
}

.time-separator {
  font-size: 0.875rem;
  color: #64748b;
  padding-bottom: 8px;
}

/* 原字幕內容唯讀框 */
.original-subtitle-box {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 10px 14px;
  min-height: 44px;
  display: flex;
  align-items: center;
  font-size: 0.875rem;
  line-height: 1.5;
  color: #1e293b;
  box-sizing: border-box;
}

.original-subtitle-text {
  color: #1e293b;
  white-space: pre-wrap;
  word-break: break-word;
}

.original-subtitle-empty {
  color: #94a3b8;
  font-style: italic;
}

/* Radio Group（唯讀：只顯示選取結果，不可操作） */
.report-radio-group {
  display: flex;
  gap: 28px;
  flex-wrap: wrap;
}

.report-radio {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: default;
  font-size: 0.875rem;
  color: #475569;
  user-select: none;

  input[type="radio"] {
    display: none;
  }

  input[type="radio"]:checked~span:last-child {
    color: #1e293b;
    font-weight: 600;
  }
}

.radio-custom {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 2px solid #cbd5e1;
  position: relative;
  flex-shrink: 0;
}

.report-radio input[type="radio"]:checked+.radio-custom {
  border-color: #6366f1;
}

.report-radio input[type="radio"]:checked+.radio-custom::after {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #6366f1;
}

/* Textarea */
.report-textarea-wrapper {
  position: relative;
}

.report-textarea {
  width: 100%;
  border: 1px solid #d1d5db;
  border-radius: 6px;
  padding: 10px 12px;
  padding-bottom: 28px;
  font-size: 0.875rem;
  color: #1e293b;
  background: #f8fafc;
  outline: none;
  resize: none;
  min-height: 70px;
  font-family: inherit;
  box-sizing: border-box;
  cursor: default;
}

.char-count {
  position: absolute;
  bottom: 8px;
  right: 12px;
  font-size: 0.72rem;
  color: #94a3b8;
  pointer-events: none;
}

@media (prefers-color-scheme: dark) {
  :deep(.feedback-caption-dialog) {
    .p-dialog-header,
    .p-dialog-content {
      background: white !important;
      color: #1e293b !important;
    }
  }
}
</style>

