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
        </div>

        <div v-if="detail.status === 'grading'" class="state-box" data-testid="essay-grading">
          <ProgressSpinner style="width: 40px; height: 40px" stroke-width="4" />
          <p class="state-title">批改中，完成後會自動顯示結果，您可以先離開本頁</p>
        </div>

        <div v-else-if="detail.status === 'failed'" class="state-box" data-testid="essay-failed">
          <p class="state-title state-title--danger">批改失敗，請重新送出作答</p>
          <NuxtLink to="/ai-essay" class="back-link" data-testid="essay-failed-back">
            回 AI申論批改作答
          </NuxtLink>
        </div>

        <EssayReport v-else :detail="detail" @export="exportPdf" />
      </template>
    </div>
  </StudentAreaPage>
</template>

<script setup lang="ts">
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
/** done 但修改標記仍是 pending 時，連續輪詢的上限次數（72 × 5 秒 = 6 分鐘） */
const EDITS_POLL_LIMIT = 72
const DEFAULT_ERROR_MESSAGE = '系統忙碌中請稍後再試'

const route = useRoute()
const { getSubmission } = useEssayApi()

const detail = ref<EssaySubmissionDetail | null>(null)
const loading = ref(true)
const notFound = ref(false)
const errorMessage = ref(DEFAULT_ERROR_MESSAGE)

let timer: ReturnType<typeof setTimeout> | null = null
// 每次載入遞增；較舊的回應（換筆、卸載後才回來）會被丟棄
let loadSeq = 0
// 元件卸載後為 true；之後不再讀取、不再排程輪詢
let unmounted = false
// done＋pending 的連續輪詢次數；非 silent 載入時歸零
let editsPolls = 0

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
  if (!silent) editsPolls = 0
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
  const current = detail.value
  if (!current) return
  if (current.status === 'grading') {
    schedulePoll()
  } else if (current.status === 'done' && current.report?.answer_edits_status === 'pending') {
    editsPolls++
    if (editsPolls >= EDITS_POLL_LIMIT) {
      // 放棄等待：畫面改為 failed（換新物件，不改 API 回來的原物件）
      detail.value = { ...current, report: { ...current.report, answer_edits_status: 'failed' } }
    } else {
      schedulePoll()
    }
  } else {
    editsPolls = 0
  }
}

function schedulePoll() {
  if (unmounted) return
  clearTimer()
  timer = setTimeout(() => void load(true), POLL_INTERVAL_MS)
}

function reload() {
  void load()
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
