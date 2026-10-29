<template>
  <div data-testid="essay-submission-list" class="essay-submission-list">
    <div v-if="loading && rows.length === 0" data-testid="essay-list-loading" class="list-state">
      <ProgressSpinner style="width: 36px; height: 36px" stroke-width="4" />
      <p>載入中...</p>
    </div>

    <p v-else-if="rows.length === 0" data-testid="essay-list-empty" class="list-state">
      尚無作答紀錄
    </p>

    <template v-else>
      <div class="list-scroll">
        <table class="list-table">
          <thead>
            <tr>
              <th>作答時間</th>
              <th>科目</th>
              <th>試卷</th>
              <th>題號</th>
              <th>狀態</th>
              <th>分數</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in rows"
              :key="row.id"
              :data-testid="`essay-row-${row.id}`"
              class="list-row"
              tabindex="0"
              @click="openRow(row)"
              @keydown.enter="openRow(row)"
            >
              <td>{{ row.created_at }}</td>
              <td>{{ row.subject_name }}</td>
              <td>{{ row.exam_title }}</td>
              <td>{{ row.question_no }}</td>
              <td>
                <Tag :value="statusLabel(row.status)" :severity="statusSeverity(row.status)" />
              </td>
              <td data-testid="essay-row-score">{{ scoreText(row) }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <Paginator
        v-if="pagination.total > PER_PAGE"
        :first="(page - 1) * PER_PAGE"
        :rows="PER_PAGE"
        :total-records="pagination.total"
        data-testid="essay-paginator"
        @page="onPageChange"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
import { useToast } from 'primevue/usetoast'
import { useEssayApi } from '~/composables/useEssayApi'
import { hasGrading, statusLabel } from '~/utils/essay'
import type {
  EssayPagination,
  EssaySubmissionStatus,
  EssaySubmissionSummary,
} from '~/types/essay'

/**
 * AI 申論批改的作答紀錄列表
 * 有「批改中」的紀錄時，每 10 秒自動重新載入目前這一頁，全部完成後停止。
 */
const PER_PAGE = 20
const POLL_INTERVAL_MS = 10_000

const toast = useToast()
const { listSubmissions } = useEssayApi()

const rows = ref<EssaySubmissionSummary[]>([])
const pagination = ref<EssayPagination>({
  current_page: 1,
  per_page: PER_PAGE,
  total: 0,
  last_page: 1,
})
const page = ref(1)
const loading = ref(false)

let timer: ReturnType<typeof setInterval> | null = null
let unmounted = false
// 只採用最新一次請求的結果
let loadSeq = 0

const stopPolling = () => {
  if (timer !== null) {
    clearInterval(timer)
    timer = null
  }
}

const load = async (silent = false) => {
  const seq = ++loadSeq
  if (!silent) loading.value = true
  try {
    const result = await listSubmissions(page.value, PER_PAGE)
    if (unmounted || seq !== loadSeq) return
    rows.value = result.rows
    pagination.value = result.pagination
  } catch (error) {
    if (unmounted || seq !== loadSeq) return
    // 背景輪詢失敗不打擾使用者，下一輪再試
    if (!silent) {
      const detail =
        error instanceof Error && error.message ? error.message : '系統忙碌中請稍後再試'
      toast.add({ severity: 'error', summary: '無法取得作答紀錄', detail, life: 5000 })
    }
  } finally {
    if (!unmounted && seq === loadSeq) loading.value = false
  }
}

// 列表內容變動時，依是否仍有批改中的紀錄啟動或停止輪詢
watch(rows, (list) => {
  if (unmounted) return
  if (hasGrading(list)) {
    if (timer === null) timer = setInterval(() => void load(true), POLL_INTERVAL_MS)
  } else {
    stopPolling()
  }
})

const onPageChange = (event: { page: number }) => {
  page.value = event.page + 1
  void load()
}

const statusSeverity = (status: EssaySubmissionStatus): 'info' | 'success' | 'danger' => {
  if (status === 'done') return 'success'
  if (status === 'failed') return 'danger'
  return 'info'
}

const scoreText = (row: EssaySubmissionSummary): string =>
  row.total_score === null ? '—' : `${row.total_score} / ${row.max_score}`

const openRow = (row: EssaySubmissionSummary) => {
  void navigateTo(`/ai-essay/${row.id}`)
}

/** 回到第 1 頁並重新載入（送出新作答後由頁面呼叫，新的一筆在第 1 頁才看得到、也才會開始輪詢） */
const reload = () => {
  page.value = 1
  return load()
}

defineExpose({ reload })

onMounted(() => {
  void load()
})

onBeforeUnmount(() => {
  unmounted = true
  stopPolling()
})
</script>

<style scoped lang="scss">
.essay-submission-list {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.list-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  padding: 1.5rem 0;
  color: var(--c-text-muted);
  text-align: center;
}

.list-scroll {
  overflow-x: auto;
}

.list-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.9rem;

  th,
  td {
    padding: 0.625rem 0.75rem;
    border-bottom: 1px solid var(--c-border-light);
    text-align: left;
    white-space: nowrap;
  }

  th {
    color: var(--c-text-2);
    font-weight: 600;
    background: var(--c-surface-2);
  }

  td {
    color: var(--c-text);
  }
}

.list-row {
  cursor: pointer;
  transition: background var(--tr-fast);

  &:hover,
  &:focus-visible {
    background: var(--c-surface-2);
    outline: none;
  }
}
</style>
