<template>
  <Dialog v-model:visible="visible" modal :draggable="false" :closable="!isSubmitting"
    :close-on-escape="!isSubmitting" :style="{ width: '40rem', maxWidth: '95vw' }"
    class="opinion-submit-dialog" data-testid="opinion-submit-dialog">
    <template #header>
      <div class="opinion-header-title">
        <i class="pi pi-envelope" aria-hidden="true" />
        <span>{{ successInfo ? '問題已建立' : '提交問題' }}</span>
      </div>
    </template>

    <!-- 送出成功：顯示問題編號、負責單位與預計回覆時間 -->
    <div v-if="successInfo" class="opinion-success" data-testid="opinion-success">
      <i class="pi pi-check-circle success-icon" aria-hidden="true" />
      <p class="success-lead">您的問題已建立</p>
      <dl class="success-info">
        <div class="success-row">
          <dt>問題編號</dt>
          <dd data-testid="opinion-success-report-no">{{ successInfo.report_no }}</dd>
        </div>
        <div v-if="successInfo.assigned_unit_label" class="success-row">
          <dt>已通知負責單位</dt>
          <dd data-testid="opinion-success-unit">{{ successInfo.assigned_unit_label }}</dd>
        </div>
        <div v-if="successInfo.expected_reply_text" class="success-row">
          <dt>預計回覆時間</dt>
          <dd data-testid="opinion-success-eta">{{ successInfo.expected_reply_text }}</dd>
        </div>
      </dl>
      <p class="success-hint">您可於「問題反應」查看處理進度。</p>
    </div>

    <template v-else>
      <!-- 問題大類 -->
      <div class="opinion-field">
        <span id="opinion-category-label" class="opinion-field-label">
          請選擇您遇到的問題類型
          <span class="required-mark">*</span>
        </span>
        <div class="category-grid" role="group" aria-labelledby="opinion-category-label">
          <button v-for="category in OPINION_CATEGORIES" :key="category.code" type="button" class="category-card"
            :class="{ 'is-selected': selectedCategory === category.code }" :disabled="isSubmitting"
            :aria-pressed="selectedCategory === category.code" :data-testid="`opinion-category-${category.code}`"
            @click="selectCategory(category.code)">
            <span class="category-title">
              <i :class="category.icon" aria-hidden="true" />
              {{ category.label }}
            </span>
            <span class="category-description">{{ category.description }}</span>
          </button>
        </div>
      </div>

      <!-- 問題細項：選好大類後才出現 -->
      <div v-if="currentCategory" class="opinion-field">
        <span id="opinion-sub-category-label" class="opinion-field-label">
          問題細項
          <span class="required-mark">*</span>
        </span>
        <div class="sub-category-list" role="group" aria-labelledby="opinion-sub-category-label">
          <button v-for="sub in currentCategory.subCategories" :key="sub.code" type="button"
            class="sub-category-chip" :class="{ 'is-selected': selectedSubCategory === sub.code }"
            :disabled="isSubmitting" :aria-pressed="selectedSubCategory === sub.code"
            :data-testid="`opinion-sub-category-${sub.code}`"
            @click="selectedSubCategory = sub.code">
            {{ sub.label }}
          </button>
        </div>
        <Message v-if="selectedSubCategory === SUBTITLE_OVERLAP_SUB_CATEGORY" severity="info" :closable="false"
          class="subtitle-hint" data-testid="opinion-subtitle-hint">
          若是特定影片的字幕錯誤，建議在播放頁使用「字幕回報」，可直接帶入影片與時間點，處理會更快。
        </Message>
      </div>

      <!-- 問題描述 -->
      <div class="opinion-field">
        <label class="opinion-field-label" for="opinion-content">
          問題描述
          <span class="required-mark">*</span>
        </label>
        <div class="opinion-textarea-wrapper">
          <Textarea id="opinion-content" v-model="content" rows="6" :maxlength="MAX_LENGTH" :disabled="isSubmitting" auto-resize
            placeholder="請描述您遇到的狀況" class="opinion-textarea" data-testid="opinion-content-input" />
          <span class="char-count">{{ content.length }} / {{ MAX_LENGTH }}</span>
        </div>
      </div>
    </template>

    <template #footer>
      <Button v-if="successInfo" label="知道了" data-testid="opinion-success-close" @click="visible = false" />
      <template v-else>
        <Button label="取消" severity="secondary" outlined :disabled="isSubmitting" @click="visible = false" />
        <Button label="送出問題" icon="pi pi-send" :disabled="!canSubmit" :loading="isSubmitting"
          data-testid="opinion-submit-btn" @click="submit" />
      </template>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { useToast } from 'primevue/usetoast'
import { useAuthStore } from '~/stores/auth'
import { OPINION_CATEGORIES, SUBTITLE_OVERLAP_SUB_CATEGORY, toOpinionSelection } from '~/utils/opinionCategories'
import type {
  OpinionCategoryCode,
  OpinionCreateRequest,
  OpinionCreateResponse,
  OpinionCreateResult,
  OpinionSubCategoryCode
} from '~/types'

/**
 * 提交問題
 * 選擇問題大類、問題細項並輸入描述後，呼叫 4.2 儲存意見反映（POST /reports/feedback）。
 * 後端回傳問題編號時，原地切換為成功畫面（負責單位、預計回覆時間缺漏的那一行不顯示）；
 * 沒有問題編號時降級為 toast。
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

const selectedCategory = ref<OpinionCategoryCode | null>(null)
const selectedSubCategory = ref<OpinionSubCategoryCode | null>(null)
const content = ref('')
const isSubmitting = ref(false)
const successInfo = ref<(OpinionCreateResult & { report_no: string }) | null>(null)

// 每次開啟視窗遞增；送出中的請求若在視窗重新開啟後才回來，結果不得寫進新的表單
let openSeq = 0

const currentCategory = computed(() =>
  OPINION_CATEGORIES.find(c => c.code === selectedCategory.value) ?? null
)

/** 相符的大類與細項；未選齊或不相符時為 null */
const selection = computed(() => toOpinionSelection(selectedCategory.value, selectedSubCategory.value))

const canSubmit = computed(() => selection.value !== null && content.value.trim().length > 0)

/** 切換大類時清空細項，避免送出不屬於該大類的細項 */
function selectCategory(code: OpinionCategoryCode) {
  if (selectedCategory.value === code) return
  selectedCategory.value = code
  selectedSubCategory.value = null
}

// 每次開啟都從空白表單開始
watch(visible, (open) => {
  if (!open) return
  openSeq++
  isSubmitting.value = false
  selectedCategory.value = null
  selectedSubCategory.value = null
  content.value = ''
  successInfo.value = null
})

async function submit() {
  const currentSelection = selection.value
  if (!canSubmit.value || !currentSelection || isSubmitting.value) return
  isSubmitting.value = true
  const seq = openSeq
  try {
    const payload: OpinionCreateRequest = {
      student_id: authStore.user?.studentpid || '',
      feedback_content: content.value.trim(),
      ...currentSelection
    }
    const response = await api.post<OpinionCreateResponse>('/reports/feedback', payload)
    if (!response.data?.success) throw new Error(response.data?.message || '送出失敗')

    // 問題已建立，無論視窗目前的狀態如何，都要讓列表重新整理
    emit('submitted')
    if (seq !== openSeq) return

    const data = response.data.data
    if (data?.report_no) {
      successInfo.value = { ...data, report_no: data.report_no }
    } else {
      // 後端尚未提供問題編號時，維持原本的 toast 提示
      toast.add({
        severity: 'success',
        summary: '問題已送出',
        detail: '感謝您的問題，我們會盡快處理。',
        life: 3000
      })
      visible.value = false
    }
  } catch (e) {
    // 後端原始訊息僅輸出至 console，不顯示給使用者；保留輸入內容讓使用者重試
    console.warn('送出問題失敗:', e)
    if (seq !== openSeq) return
    toast.add({
      severity: 'error',
      summary: '送出失敗',
      detail: '送出失敗，請稍後再試。',
      life: 3000
    })
  } finally {
    if (seq === openSeq) isSubmitting.value = false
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

.opinion-field + .opinion-field {
  margin-top: 1.25rem;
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

.category-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.625rem;
}

.category-card {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.75rem;
  text-align: left;
  background: white;
  border: 1px solid #e2e8f0;
  border-radius: 0.5rem;
  cursor: pointer;
  transition: border-color 0.15s, background-color 0.15s;

  &:hover {
    border-color: #fdba74;
  }

  &:focus-visible {
    outline: 2px solid #f97316;
    outline-offset: 2px;
  }

  &.is-selected {
    border-color: #f97316;
    background: #fff7ed;
  }

  .category-title {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    font-size: 0.9rem;
    font-weight: 600;
    color: #0f172a;

    i {
      color: #f97316;
    }
  }

  .category-description {
    font-size: 0.78rem;
    line-height: 1.45;
    color: #64748b;
  }
}

.sub-category-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.sub-category-chip {
  padding: 0.375rem 0.875rem;
  font-size: 0.85rem;
  color: #334155;
  background: white;
  border: 1px solid #e2e8f0;
  border-radius: 999px;
  cursor: pointer;
  transition: border-color 0.15s, background-color 0.15s, color 0.15s;

  &:hover {
    border-color: #fdba74;
  }

  &:focus-visible {
    outline: 2px solid #f97316;
    outline-offset: 2px;
  }

  &.is-selected {
    color: white;
    background: #f97316;
    border-color: #f97316;
  }
}

.subtitle-hint {
  margin-top: 0.75rem;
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

.opinion-success {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 0.5rem 0;

  .success-icon {
    font-size: 2.5rem;
    color: #22c55e;
    margin-bottom: 0.5rem;
  }

  .success-lead {
    font-size: 1rem;
    font-weight: 600;
    color: #0f172a;
    margin: 0 0 1rem;
  }

  .success-info {
    width: 100%;
    margin: 0;
    padding: 0.75rem 1rem;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 0.5rem;
  }

  .success-row {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.375rem 0;
    font-size: 0.9rem;

    dt {
      color: #64748b;
    }

    dd {
      margin: 0;
      font-weight: 600;
      color: #0f172a;
      text-align: right;
    }
  }

  .success-hint {
    margin: 1rem 0 0;
    font-size: 0.85rem;
    color: #64748b;
  }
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
