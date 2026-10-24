<template>
  <StudentAreaPage :title="navLabel('ai-essay')">
    <div class="essay-detail" data-testid="essay-detail">
      <div v-if="loading" class="state-box" data-testid="essay-loading">
        <ProgressSpinner style="width: 40px; height: 40px" stroke-width="4" />
        <p class="state-text">讀取中...</p>
      </div>

      <div v-else-if="notFound" class="state-box" data-testid="essay-not-found">
        <p class="state-title">找不到這筆作答</p>
        <NuxtLink to="/ai-essay" class="back-link">返回 AI申論批改</NuxtLink>
      </div>

      <div v-else-if="!detail" class="state-box" data-testid="essay-error">
        <p class="state-title">{{ errorMessage }}</p>
        <div class="state-actions">
          <Button label="重新讀取" outlined @click="reload" />
          <NuxtLink to="/ai-essay" class="back-link">返回 AI申論批改</NuxtLink>
        </div>
      </div>

      <template v-else>
        <div class="essay-report-actions">
          <NuxtLink to="/ai-essay" class="back-link">返回 AI申論批改</NuxtLink>
          <Button
            v-if="detail.status === 'done'"
            label="匯出 PDF"
            icon="pi pi-file-pdf"
            data-testid="essay-export"
            @click="exportPdf"
          />
        </div>

        <div v-if="detail.status === 'grading'" class="state-box" data-testid="essay-grading">
          <ProgressSpinner style="width: 40px; height: 40px" stroke-width="4" />
          <p class="state-title">批改中，完成後會自動顯示結果，您可以先離開本頁</p>
        </div>

        <div v-else-if="detail.status === 'failed'" class="state-box" data-testid="essay-failed">
          <p class="state-title state-title--danger">批改失敗</p>
          <div v-if="detail.can_regrade" class="state-actions">
            <Button
              label="重新批改"
              icon="pi pi-refresh"
              :loading="regrading"
              :disabled="regrading"
              data-testid="essay-regrade"
              @click="onRegrade"
            />
          </div>
        </div>

        <EssayReport v-else :detail="detail" />
      </template>
    </div>
  </StudentAreaPage>
</template>

<script setup lang="ts">
import { useToast } from 'primevue/usetoast'
import { navLabel } from '~/constants/navigation'
import StudentAreaPage from '~/components/ui/StudentAreaPage.vue'
import EssayReport from '~/components/essay/EssayReport.vue'
import { EssayApiError, useEssayApi } from '~/composables/useEssayApi'
import type { EssaySubmissionDetail } from '~/types/essay'

definePageMeta({
  middleware: 'auth',
})

/** 批改中時重新讀取的間隔（毫秒） */
const POLL_INTERVAL_MS = 5000
const DEFAULT_ERROR_MESSAGE = '系統忙碌中請稍後再試'

const route = useRoute()
const toast = useToast()
const { getSubmission, regrade } = useEssayApi()

const detail = ref<EssaySubmissionDetail | null>(null)
const loading = ref(true)
const notFound = ref(false)
const errorMessage = ref(DEFAULT_ERROR_MESSAGE)
const regrading = ref(false)

let timer: ReturnType<typeof setTimeout> | null = null
// 每次載入遞增；較舊的回應（換筆、卸載後才回來）會被丟棄
let loadSeq = 0
// 元件卸載後為 true；之後不再讀取、不再排程輪詢（含卸載後才回來的重新批改請求）
let unmounted = false

const submissionId = computed(() => Number(route.params.id))

function clearTimer() {
  if (timer !== null) {
    clearTimeout(timer)
    timer = null
  }
}

/**
 * 讀取單筆作答；批改中時 5 秒後再讀一次，其他狀態不再輪詢。
 * 輪詢（silent）失敗時保留畫面上既有的內容，下一輪再試。
 */
async function load(silent = false) {
  if (unmounted) return
  clearTimer()
  const seq = ++loadSeq
  const id = submissionId.value
  if (!Number.isInteger(id) || id <= 0) {
    detail.value = null
    notFound.value = true
    loading.value = false
    return
  }
  if (!silent) {
    loading.value = true
    notFound.value = false
  }
  try {
    const result = await getSubmission(id)
    if (seq !== loadSeq) return
    detail.value = result
    notFound.value = false
  } catch (error) {
    if (seq !== loadSeq) return
    if (error instanceof EssayApiError && error.status === 404) {
      detail.value = null
      notFound.value = true
    } else if (!silent || !detail.value) {
      detail.value = null
      errorMessage.value = error instanceof EssayApiError ? error.message : DEFAULT_ERROR_MESSAGE
    }
  } finally {
    if (seq === loadSeq) loading.value = false
  }
  if (seq !== loadSeq) return
  if (detail.value?.status === 'grading') schedulePoll()
}

function schedulePoll() {
  if (unmounted) return
  clearTimer()
  timer = setTimeout(() => void load(true), POLL_INTERVAL_MS)
}

function reload() {
  void load()
}

async function onRegrade() {
  const current = detail.value
  if (!current || regrading.value) return
  regrading.value = true
  try {
    await regrade(current.id)
    // 卸載或已換到別筆作答時，不再套用這次的結果
    if (unmounted || submissionId.value !== current.id) return
    // 不依賴馬上重新讀取成功：先在本地切到批改中，再每 5 秒輪詢到 done / failed
    detail.value = { ...current, status: 'grading', can_regrade: false, report: null }
    schedulePoll()
  } catch (error) {
    // 逾時或網路中斷（status 0）時，後端可能已受理：結果未確定，重新讀取狀態
    // （若已是批改中，load 會接著每 5 秒輪詢）
    if (error instanceof EssayApiError && error.status === 0) {
      if (unmounted || submissionId.value !== current.id) return
      toast.add({
        severity: 'info',
        summary: '重新批改結果未確定，正在重新整理狀態',
        life: 4000,
      })
      void load(true)
      return
    }
    toast.add({
      severity: 'error',
      summary: '重新批改失敗',
      detail: error instanceof EssayApiError ? error.message : DEFAULT_ERROR_MESSAGE,
      life: 4000,
    })
  } finally {
    regrading.value = false
  }
}

// 匯出 PDF：交給瀏覽器的列印對話框另存為 PDF
function exportPdf() {
  window.print()
}

// 資料只在用戶端讀取：報告裡的 Markdown 經 renderSafeMarkdown，SSR 與用戶端輸出不同
onMounted(() => {
  void load()
})

// 同一頁面元件在 /ai-essay/5 與 /ai-essay/6 之間切換時重新讀取
watch(submissionId, () => {
  detail.value = null
  reload()
})

onBeforeUnmount(() => {
  unmounted = true
  loadSeq++
  clearTimer()
})
</script>

<style scoped lang="scss">
.essay-detail {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.essay-report-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.back-link {
  color: var(--c-primary);
  font-weight: 600;
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
}

.state-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  padding: 2.5rem 1rem;
  text-align: center;
  background: var(--c-bg);
  border: 1px solid var(--c-border-light);
  border-radius: var(--r-lg);
}

.state-title {
  margin: 0;
  font-size: 1.0625rem;
  font-weight: 600;
  color: var(--c-text);

  &--danger {
    color: var(--c-danger);
  }
}

.state-text {
  margin: 0;
  color: var(--c-text-2);
}

.state-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 1rem;
  flex-wrap: wrap;
}
</style>
