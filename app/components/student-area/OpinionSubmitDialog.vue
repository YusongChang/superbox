<template>
  <Dialog v-model:visible="visible" modal :draggable="false" :closable="!isSubmitting" :close-on-escape="!isSubmitting"
    :style="{ width: '40rem', maxWidth: '95vw' }" class="opinion-submit-dialog" data-testid="opinion-submit-dialog">
    <template #header>
      <div class="opinion-header-title">
        <i class="pi pi-envelope" aria-hidden="true" />
        <span>提交問題</span>
      </div>
    </template>

    <!-- 問題大類 -->
    <div class="opinion-field">
      <span id="opinion-category-label" class="opinion-field-label">
        請選擇您遇到的問題類型
        <span class="required-mark">*</span>
      </span>
      <div v-if="isCategoriesLoading" class="category-state" data-testid="opinion-categories-loading">
        <i class="pi pi-spin pi-spinner" aria-hidden="true" />
        <span>載入中...</span>
      </div>
      <div v-else-if="categoriesLoadFailed" class="category-state" data-testid="opinion-categories-error">
        <span>問題分類載入失敗</span>
        <Button label="重試" size="small" outlined data-testid="opinion-categories-retry" @click="loadCategories" />
      </div>
      <div v-else class="category-grid" role="group" aria-labelledby="opinion-category-label">
        <button v-for="category in categories" :key="category.id" type="button" class="category-card"
          :class="{ 'is-selected': selectedCategoryId === category.id }" :disabled="isSubmitting"
          :aria-pressed="selectedCategoryId === category.id" :data-testid="`opinion-category-${category.id}`"
          @click="selectCategory(category.id)">
          <span class="category-title">
            <i :class="categoryIcon(category.code)" aria-hidden="true" />
            {{ category.name }}
          </span>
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
        <button v-for="sub in currentCategory.subcategories" :key="sub.id" type="button" class="sub-category-chip"
          :class="{ 'is-selected': selectedSubCategoryId === sub.id }" :disabled="isSubmitting"
          :aria-pressed="selectedSubCategoryId === sub.id" :data-testid="`opinion-sub-category-${sub.id}`"
          @click="selectedSubCategoryId = sub.id">
          {{ sub.name }}
        </button>
      </div>
    </div>

    <!-- 問題描述 -->
    <div class="opinion-field">
      <label class="opinion-field-label" for="opinion-content">
        問題描述
        <span class="required-mark">*</span>
      </label>
      <div class="opinion-textarea-wrapper">
        <Textarea id="opinion-content" v-model="content" rows="6" :maxlength="MAX_LENGTH" :disabled="isSubmitting"
          auto-resize placeholder="請描述您遇到的狀況" class="opinion-textarea" data-testid="opinion-content-input" />
        <span class="char-count">{{ content.length }} / {{ MAX_LENGTH }}</span>
      </div>
    </div>

    <template #footer>
      <Button label="取消" severity="secondary" outlined :disabled="isSubmitting" @click="visible = false" />
      <Button label="送出問題" icon="pi pi-send" :disabled="!canSubmit" :loading="isSubmitting"
        data-testid="opinion-submit-btn" @click="submit" />
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { useToast } from 'primevue/usetoast'
import { useAuthStore } from '~/stores/auth'
import { useOpinionCategories } from '~/composables/useOpinionCategories'
import { categoryIcon } from '~/utils/opinionCategories'
import type { OpinionCreateRequest, OpinionCreateResponse } from '~/types'

/**
 * 提交問題
 * 問題大類與問題細項由 4.5 取得清單（第一次開啟時才取，之後共用記憶體快取）；
 * 選好大類、細項並輸入描述後，呼叫 4.2 儲存意見反應（POST /reports/feedback），送出兩者的 ID。
 */
const emit = defineEmits<{
  /** 送出成功 */
  submitted: []
}>()

const visible = defineModel<boolean>('visible', { default: false })

const api = useBackendApi()
const authStore = useAuthStore()
const toast = useToast()
const {
  categories,
  isLoading: isCategoriesLoading,
  loadFailed: categoriesLoadFailed,
  load: loadCategories
} = useOpinionCategories()

const MAX_LENGTH = 500

const selectedCategoryId = ref<number | null>(null)
const selectedSubCategoryId = ref<number | null>(null)
const content = ref('')
const isSubmitting = ref(false)

// 每次開啟視窗遞增；送出中的請求若在視窗重新開啟後才回來，結果不得寫進新的表單
let openSeq = 0

const currentCategory = computed(() =>
  categories.value.find(c => c.id === selectedCategoryId.value) ?? null
)

/** 已選的細項；必須屬於目前的大類，否則視為未選 */
const currentSubCategory = computed(() =>
  currentCategory.value?.subcategories.find(s => s.id === selectedSubCategoryId.value) ?? null
)

const canSubmit = computed(() =>
  currentCategory.value !== null && currentSubCategory.value !== null && content.value.trim().length > 0
)

/** 切換大類時清空細項，避免送出不屬於該大類的細項 */
function selectCategory(id: number) {
  if (selectedCategoryId.value === id) return
  selectedCategoryId.value = id
  selectedSubCategoryId.value = null
}

// 每次開啟都從空白表單開始，並確保分類清單已載入（已有快取時不會重打 API）
watch(visible, (open) => {
  if (!open) return
  openSeq++
  isSubmitting.value = false
  selectedCategoryId.value = null
  selectedSubCategoryId.value = null
  content.value = ''
  loadCategories()
})

async function submit() {
  const category = currentCategory.value
  const subCategory = currentSubCategory.value
  if (!canSubmit.value || !category || !subCategory || isSubmitting.value) return
  isSubmitting.value = true
  const seq = openSeq
  try {
    const payload: OpinionCreateRequest = {
      student_id: authStore.user?.studentpid || '',
      feedback_content: content.value.trim(),
      feedback_category_id: category.id,
      feedback_subcategory_id: subCategory.id
    }
    const response = await api.post<OpinionCreateResponse>('/reports/feedback', payload)
    if (!response.data?.success) throw new Error(response.data?.message || '送出失敗')

    // 問題已建立，無論視窗目前的狀態如何，都要讓列表重新整理
    emit('submitted')
    if (seq !== openSeq) return

    toast.add({
      severity: 'success',
      summary: '問題已送出',
      detail: '感謝您的問題，我們會盡快處理。您可於「問題反應」查看處理進度。',
      life: 3000
    })
    visible.value = false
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

.opinion-field+.opinion-field {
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

.category-state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  padding: 1.25rem 0;
  font-size: 0.9rem;
  color: #64748b;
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
