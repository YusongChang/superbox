<template>
  <Dialog v-model:visible="visible" modal :draggable="false" :style="{ width: '40rem', maxWidth: '95vw' }"
    class="opinion-detail-dialog" data-testid="opinion-detail-dialog">
    <template #header>
      <div class="opinion-header-title">
        <i class="pi pi-envelope" aria-hidden="true" />
        <span>問題反應</span>
      </div>
    </template>

    <div v-if="isLoading" class="opinion-state">
      <i class="pi pi-spin pi-spinner" aria-hidden="true" />
      <span>載入中...</span>
    </div>

    <div v-else-if="loadFailed" class="opinion-state">載入失敗，請稍後再試。</div>

    <div v-else-if="detail" class="opinion-detail-body">
      <dl class="opinion-meta" data-testid="opinion-detail-meta">
        <div class="opinion-meta-item">
          <dt>問題編號</dt>
          <dd data-testid="opinion-detail-report-no">{{ formatReportNo(detail.report_no) }}</dd>
        </div>
        <div class="opinion-meta-item">
          <dt>問題分類</dt>
          <dd data-testid="opinion-detail-category">{{ categoryText }}</dd>
        </div>
        <div class="opinion-meta-item">
          <dt>處理狀態</dt>
          <dd data-testid="opinion-detail-status">{{ detail.status_label }}</dd>
        </div>
      </dl>

      <div class="opinion-field">
        <label class="opinion-field-label">反映內容</label>
        <Textarea :model-value="detail.feedback_content" :rows="4" class="opinion-content" auto-resize readonly
          aria-label="反映內容" />
      </div>

      <div class="opinion-field">
        <label class="opinion-field-label">回覆內容</label>
        <Textarea :model-value="detail.admin_reply || '尚未回覆'" rows="4" class="opinion-content opinion-reply"
          auto-resize readonly aria-label="回覆內容" />
      </div>
    </div>
  </Dialog>
</template>

<script setup lang="ts">
import { useToast } from 'primevue/usetoast'
import { useAuthStore } from '~/stores/auth'
import { categoryPathLabel, formatReportNo } from '~/utils/opinionCategories'
import type { OpinionDetailResponse, OpinionRecord } from '~/types'

/**
 * 問題反應詳情（唯讀）
 * 開啟時呼叫 4.4 回報詳情（GET /reports/{id}?student_id=...），顯示反映內容與回覆內容。
 */
const props = defineProps<{
  /** 要顯示的問題 ID；null 時不載入 */
  recordId: number | null
}>()

const visible = defineModel<boolean>('visible', { default: false })

const api = useBackendApi()
const authStore = useAuthStore()
const toast = useToast()

const detail = ref<OpinionRecord | null>(null)
const isLoading = ref(false)
const loadFailed = ref(false)

/** 「大類 › 細項」；分類功能上線前的舊資料顯示「未分類」 */
const categoryText = computed(() => categoryPathLabel(detail.value ?? {}))

async function fetchDetail(id: number) {
  isLoading.value = true
  loadFailed.value = false
  detail.value = null
  try {
    const response = await api.get<OpinionDetailResponse>(`/reports/${id}`, {
      params: { student_id: authStore.user?.studentpid || '' }
    })
    if (!response.data?.success) throw new Error('載入失敗')
    detail.value = response.data.data
  } catch (e) {
    console.warn('取得問題詳情失敗:', e)
    loadFailed.value = true
    toast.add({
      severity: 'error',
      summary: '載入失敗',
      detail: '無法取得問題詳情，請稍後再試。',
      life: 3000
    })
  } finally {
    isLoading.value = false
  }
}

// 每次開啟都重新取得最新詳情（含管理員回覆）
watch(visible, (open) => {
  if (open && props.recordId !== null) fetchDetail(props.recordId)
})
</script>

<style scoped lang="scss">
:deep(.opinion-detail-dialog) {
  .p-dialog-header {
    padding: 1.25rem 1.5rem 0;
    border-bottom: 1px solid #e2e8f0;
  }

  .p-dialog-content {
    padding: 1rem 1.5rem 1.5rem;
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
    color: #94a3b8;
    font-size: 1.25rem;
  }
}

.opinion-state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 2rem 0;
  color: #64748b;
}

.opinion-detail-body {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.opinion-meta {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.75rem;
  margin: 0;
  padding: 0.75rem 1rem;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 0.5rem;

  @media (max-width: 575px) {
    grid-template-columns: minmax(0, 1fr);
  }

  dt {
    font-size: 0.75rem;
    color: #64748b;
    margin-bottom: 0.125rem;
  }

  dd {
    margin: 0;
    font-size: 0.9rem;
    font-weight: 600;
    color: #0f172a;
    word-break: break-word;
  }
}

.opinion-field {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.opinion-field-label {
  font-size: 0.875rem;
  font-weight: 600;
  color: #0f172a;
}

.opinion-content {
  width: 100%;
  border-color: #e2e8f0;
  border-radius: 0.5rem;
  font-size: 0.9rem;
  line-height: 1.7;
  white-space: pre-wrap;
  color: #0f172a;
}

.opinion-reply {
  background-color: #f8fafc;
}

@media (prefers-color-scheme: dark) {
  :deep(.opinion-detail-dialog) {
    .p-dialog-header,
    .p-dialog-content {
      background: white !important;
      color: #0f172a !important;
    }
  }

  .opinion-reply {
    background-color: #f8fafc !important;
  }
}
</style>

