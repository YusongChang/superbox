<template>
  <Dialog v-model:visible="visible" modal :draggable="false" :style="{ width: '40rem', maxWidth: '95vw' }"
    class="opinion-submit-dialog" data-testid="opinion-submit-dialog">
    <template #header>
      <div class="opinion-header-title">
        <i class="pi pi-envelope" aria-hidden="true" />
        <span>提交問題</span>
      </div>
    </template>

    <div class="opinion-field">
      <label class="opinion-field-label" for="opinion-content">
        問題內容
        <span class="required-mark">*</span>
      </label>
      <div class="opinion-textarea-wrapper">
        <Textarea id="opinion-content" v-model="content" rows="6" :maxlength="MAX_LENGTH" auto-resize
          placeholder="請輸入您的問題或建議" class="opinion-textarea" data-testid="opinion-content-input" />
        <span class="char-count">{{ content.length }} / {{ MAX_LENGTH }}</span>
      </div>
    </div>

    <template #footer>
      <Button label="取消" severity="secondary" outlined @click="visible = false" />
      <Button label="送出問題" icon="pi pi-send" :disabled="!canSubmit" :loading="isSubmitting"
        data-testid="opinion-submit-btn" @click="submit" />
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { useToast } from 'primevue/usetoast'
import { useAuthStore } from '~/stores/auth'
import type { OpinionCreateRequest, OpinionCreateResponse } from '~/types'

/**
 * 提交問題
 * 輸入問題內容後呼叫 4.2 儲存意見反映（POST /reports/feedback）。
 */
const emit = defineEmits<{
  /** 送出成功 */
  submitted: []
}>()

const visible = defineModel<boolean>('visible', { default: false })

const api = useBackendApi()
const authStore = useAuthStore()
const toast = useToast()

const MAX_LENGTH = 500

const content = ref('')
const isSubmitting = ref(false)

const canSubmit = computed(() => content.value.trim().length > 0)

// 每次開啟都從空白開始
watch(visible, (open) => {
  if (open) content.value = ''
})

async function submit() {
  if (!canSubmit.value || isSubmitting.value) return
  isSubmitting.value = true
  try {
    const payload: OpinionCreateRequest = {
      student_id: authStore.user?.studentpid || '',
      feedback_content: content.value.trim()
    }
    const response = await api.post<OpinionCreateResponse>('/reports/feedback', payload)
    if (!response.data?.success) throw new Error(response.data?.message || '送出失敗')

    toast.add({
      severity: 'success',
      summary: '問題已送出',
      detail: '感謝您的問題，我們會盡快處理。',
      life: 3000
    })
    visible.value = false
    emit('submitted')
  } catch (e) {
    // 後端原始訊息僅輸出至 console，不顯示給使用者；保留輸入內容讓使用者重試
    console.warn('送出問題失敗:', e)
    toast.add({
      severity: 'error',
      summary: '送出失敗',
      detail: '送出失敗，請稍後再試。',
      life: 3000
    })
  } finally {
    isSubmitting.value = false
  }
}
</script>

<style scoped lang="scss">
:deep(.opinion-submit-dialog) {
  .p-dialog-header {
    padding: 1.25rem 1.5rem 0;
    border-bottom: 1px solid #e2e8f0;
  }

  .p-dialog-content {
    padding: 1rem 1.5rem 1.5rem;
  }

  .p-dialog-footer {
    padding: 0 1.5rem 1.25rem;
  }
}

.opinion-header-title {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 1.15rem;
  font-weight: 700;
  color: #0f172a;

  i {
    color: #f97316;
    font-size: 1.25rem;
  }
}

.opinion-field-label {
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

.opinion-textarea-wrapper {
  position: relative;
}

.opinion-textarea {
  width: 100%;
  border-radius: 0.5rem;
  font-size: 0.9rem;
  line-height: 1.7;
  padding-bottom: 1.75rem;
}

.char-count {
  position: absolute;
  bottom: 0.5rem;
  right: 0.75rem;
  font-size: 0.72rem;
  color: #94a3b8;
  pointer-events: none;
}

@media (prefers-color-scheme: dark) {
  :deep(.opinion-submit-dialog) {
    .p-dialog-header,
    .p-dialog-content,
    .p-dialog-footer {
      background: white !important;
      color: #0f172a !important;
    }
  }
}
</style>

