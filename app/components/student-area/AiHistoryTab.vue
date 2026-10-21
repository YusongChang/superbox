<template>
    <div class="ai-history-tab">
        <!-- 頁面標題 -->
        <div class="tab-header">
            <h2 class="tab-title">AI問答紀錄</h2>
            <p class="tab-description">您與AI助教的對話記錄</p>
        </div>

        <!-- 日期篩選器 -->
        <DateRangeFilter :filtered-count="historyList.length" @filter="handleFilter" />

        <!-- 載入中狀態 -->
        <div v-if="loading" class="loading-state">
            <ProgressSpinner stroke-width="4" />
            <p>載入中...</p>
        </div>

        <template v-else>
            <!-- 桌面版表格 -->
            <div v-if="historyList.length > 0" class="desktop-table">
                <DataTable :value="historyList" striped-rows class="history-table">
                    <Column field="date" header="提問時間" style="width: 20%">
                        <template #body="slotProps">
                            <span class="column-cell-text">{{ slotProps.data.date }}</span>
                        </template>
                    </Column>
                    <Column header="類型" style="width: 8%">
                        <template #body="slotProps">
                            <Tag :value="typeLabel(slotProps.data)" severity="secondary" />
                        </template>
                    </Column>
                    <Column field="course" header="課程" style="width: 20%">
                        <template #body="slotProps">
                            <span class="column-cell-text">{{ slotProps.data.course }}</span>
                        </template>
                    </Column>
                    <Column field="question" header="最後提問" style="width: 30%">
                        <template #body="slotProps">
                            <span class="column-cell-text">{{ slotProps.data.question }}</span>
                        </template>
                    </Column>
                    <Column header="操作" style="width: 10%">
                        <template #body="slotProps">
                            <Button
label="詳情" size="small" outlined class="view-btn"
                                @click="openDialog(slotProps.data)" />
                        </template>
                    </Column>
                </DataTable>
            </div>

            <!-- 手機版卡片 -->
            <div v-if="historyList.length > 0" class="mobile-cards">
                <Card v-for="item in historyList" :key="item.id" class="history-card">
                    <template #content>
                        <div class="card-content">
                            <div class="card-row">
                                <span class="card-label">提問時間</span>
                                <span class="card-value">{{ item.date }}</span>
                            </div>
                            <div class="card-row">
                                <span class="card-label">類型</span>
                                <Tag :value="typeLabel(item)" severity="secondary" />
                            </div>
                            <div class="card-row">
                                <span class="card-label">課程</span>
                                <span class="card-value">{{ item.course }}</span>
                            </div>
                            <div class="card-row full">
                                <span class="card-label">最後提問</span>
                                <p class="card-question">{{ item.question || '無' }}</p>
                            </div>
                            <Button label="查看完整對話" outlined class="view-btn" @click="openDialog(item)" />
                        </div>
                    </template>
                </Card>
            </div>

            <!-- 分頁器 -->
            <Paginator
v-if="totalRecords > 0" v-model:first="firstRecordOffset" :rows="rowsPerPage"
                :total-records="totalRecords" :rows-per-page-options="[10, 20, 50]" class="history-paginator"
                @page="onPageChange" />

            <!-- 空狀態 -->
            <Card v-if="historyList.length === 0" class="empty-state">
                <template #content>
                    <div class="empty-content">
                        <i class="pi pi-comments empty-icon"/>
                        <p class="empty-text">此日期範圍內沒有AI問答紀錄</p>
                    </div>
                </template>
            </Card>
        </template>

        <!-- 問答紀錄對話框 -->
        <Dialog
v-model:visible="dialogVisible" :header="dialogTitle" modal class="ai-dialog"
            :style="{ width: '50rem' }" :breakpoints="{ '768px': '90vw' }" :draggable="false">
            <div v-if="selectedItem" class="dialog-meta">
                <Tag :value="typeLabel(selectedItem)" severity="secondary" />
                <Tag :value="selectedItem.course" severity="secondary" />
                <span class="dialog-date">{{ selectedItem.date }}</span>
            </div>

            <div v-if="loadingDetail" class="loading-state detail-loading">
                <ProgressSpinner stroke-width="4" />
                <p>載入對話中...</p>
            </div>
            <div v-else-if="selectedItem && selectedItem.messages.length > 0" class="chat-container">
                <div v-for="(msg, index) in selectedItem.messages" :key="index" class="chat-bubble" :class="msg.role">
                    <div class="bubble-label">
                        <i :class="msg.role === 'user' ? 'pi pi-user' : 'pi pi-sparkles'" />
                        {{ msg.role === 'user' ? '我的提問' : 'AI 助教' }}
                    </div>
                    <div v-if="msg.role === 'user'" class="bubble-content">{{ msg.content }}</div>
                    <div v-else class="bubble-content markdown-body" v-html="renderMarkdown(msg.content)" />
                </div>

                <!-- 對話框分頁器 -->
                <Paginator
v-if="dialogTotalRecords > 0" v-model:first="dialogFirstOffset" :rows="dialogRowsPerPage"
                    :total-records="dialogTotalRecords" :rows-per-page-options="[20, 50, 100]" class="dialog-paginator"
                    @page="onDialogPageChange" />
            </div>
            <div v-else class="empty-state" style="padding: 2rem 0;">
                <div class="empty-content">
                    <i class="pi pi-comments empty-icon" style="font-size: 2rem; margin-bottom: 0.5rem;"/>
                    <p class="empty-text">沒有對話詳情紀錄</p>
                </div>
            </div>
        </Dialog>
    </div>
</template>

<script setup lang="ts">
import type {
    AiInteraction,
    ApiAiTalkListItem,
    ApiAiTalkListResponse,
    ApiAiHistoryMessageItem,
    ApiAiHistoryResponse,
    PaginatorPageEvent
} from '~/types/student-area'
import DateRangeFilter from './DateRangeFilter.vue'
import { renderSafeMarkdown } from '~/utils/safeMarkdown'
import { useBackendApi } from '~/composables/useBackendApi'
import { useCourseCache } from '~/composables/useCourseCache'
import { useProgressCache } from '~/composables/useProgressCache'

const api = useBackendApi()

// AI 回答一律經 renderSafeMarkdown 轉換並消毒後才可進 v-html
const renderMarkdown = (content: string): string => {
    return renderSafeMarkdown(content)
}

const courseCache = useCourseCache()
const progressCache = useProgressCache()

// 列表狀態
const loading = ref(false)
const historyList = ref<AiInteraction[]>([])
const totalRecords = ref(0)
const currentPage = ref(1)
const rowsPerPage = ref(20)
const firstRecordOffset = ref(0)
const startDate = ref<Date | null>(null)
const endDate = ref<Date | null>(null)
const currentKeyword = ref('')

// 對話框狀態
const dialogVisible = ref(false)
const loadingDetail = ref(false)
const selectedItem = ref<AiInteraction | null>(null)

// 對話框分頁狀態
const dialogCurrentPage = ref(1)
const dialogRowsPerPage = ref(100)
const dialogTotalRecords = ref(0)
const dialogFirstOffset = ref(0)

const dialogTitle = computed(() =>
    selectedItem.value ? `AI 問答紀錄 — ${selectedItem.value.course}` : 'AI 問答紀錄'
)

// 類型標籤：source 1 為科目問答，其餘（含舊版後端未回傳）為影片問答
const typeLabel = (item: AiInteraction): string => (item.source === 1 ? '科目' : '影片')

// 格式化日期函數 (YYYY-MM-DD)
const formatDate = (date: Date): string => {
    const d = new Date(date)
    const month = '' + (d.getMonth() + 1)
    const day = '' + d.getDate()
    const year = d.getFullYear()

    return [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-')
}

// 取得歷史紀錄列表 API
const fetchHistoryList = async (start: Date | null, end: Date | null, keyword: string = '') => {
    loading.value = true
    try {
        const payload: {
            page: number
            per_page: number
            start_date?: string
            end_date?: string
            search_condition?: { video_name: string[]; course_seq: number }[]
            source: 'all'
        } = {
            page: currentPage.value,
            per_page: rowsPerPage.value,
            source: 'all' // 影片與科目問答合併列出
        }

        if (start) {
            payload.start_date = formatDate(start)
        }
        if (end) {
            payload.end_date = formatDate(end)
        }

        // 關鍵字模糊匹配搜尋條件
        if (keyword) {
            const searchConditions = courseCache.getCourseSearchConditionsByKeyword(keyword)
            // 科目名稱符合者，另加一筆科目問答條件（科目問答的 course_seq 為 0）
            const subjectStrings = courseCache.getSubjectStringsByKeyword(keyword)
            if (subjectStrings.length > 0) {
                searchConditions.push({ video_name: subjectStrings, course_seq: 0 })
            }
            if (searchConditions.length > 0) {
                payload.search_condition = searchConditions
            }
        }

        const response = await api.post<ApiAiTalkListResponse>('/ai-talk/list', payload)

        if (response.data?.error_code === 0) {
            // 兼容兩種資料格式：
            // 1. { data: { list: [], pagination: {} } }
            // 2. { data: [], pagination: {} }
            const dataObj = response.data.data
            const list: ApiAiTalkListItem[] = Array.isArray(dataObj) ? dataObj : (dataObj?.list || [])
            const pagination = response.data.pagination || (dataObj && !Array.isArray(dataObj) ? dataObj.pagination : undefined)

            // 只過濾影片問答（source 0）；科目問答（source 1）不在影片快取內，一律保留
            const filteredList = list.filter((item: ApiAiTalkListItem) => {
                if (item.source === 1) return true
                return courseCache.getNames(item.course_seq, item.video_name)
            })

            // 科目名稱對照表只在列表含科目問答時才建，且每次列表只建一次，不在每一列重複解壓縮快取
            const subjectNames = list.some((item: ApiAiTalkListItem) => item.source === 1)
                ? courseCache.getSubjectNameMap()
                : new Map<string, string>()
            historyList.value = filteredList.map((item: ApiAiTalkListItem): AiInteraction => {
                const source: 0 | 1 = item.source === 1 ? 1 : 0 // 舊版後端沒有 source，視為影片問答
                const courseSeq = source === 1 ? 0 : item.course_seq
                const course = source === 1
                    ? (subjectNames.get(item.video_name) ?? item.video_name)
                    : (courseCache.getNames(item.course_seq, item.video_name)?.lesson || progressCache.getCourseName(item.course_seq, item.video_name) || item.course_name || item.video_name)
                return {
                    id: `${source}_${courseSeq}_${item.video_name}`, // 含 source 的複合鍵，科目編碼不會與影片衝突
                    source,
                    courseSeq,
                    videoFile: item.video_name,  // 影片編碼(檔名)；科目問答為科目編碼
                    date: item.last_question_time || '',
                    interactionDate: item.last_question_time ? (item.last_question_time as string).split(' ')[0] : '',
                    course: course.replace(/;/g, ' '),
                    question: item.last_question || '',
                    question_count: item.question_count || 0,
                    messages: [] // 點擊詳情時再讀取
                }
            })
            const filteredCount = list.filter((item: ApiAiTalkListItem) => item.source !== 1).length
                - filteredList.filter((item: ApiAiTalkListItem) => item.source !== 1).length
            totalRecords.value = Math.max(0, (pagination?.total || 0) - filteredCount)
            currentPage.value = pagination?.current_page || 1
        } else {
            historyList.value = []
        }
    } catch (error: unknown) {
        historyList.value = []
        console.error('Failed to fetch ai history list:', error)
    } finally {
        loading.value = false
    }
}

// 取得單一對話詳情 API
const fetchHistoryDetail = async (source: 0 | 1, courseSeq: number, videoFile: string) => {
    loadingDetail.value = true
    try {
        // 科目問答：video_name 為科目編碼、course_seq 固定 0
        const payload = {
            video_name: videoFile,
            course_seq: source === 1 ? 0 : courseSeq,
            source,
            page: dialogCurrentPage.value,
            per_page: dialogRowsPerPage.value
        }

        const response = await api.post<ApiAiHistoryResponse>('/ai-talk/history', payload)

        if (response.data?.error_code === 0 && response.data?.data) {
            const dataObj = response.data.data
            const list: ApiAiHistoryMessageItem[] = Array.isArray(dataObj) ? dataObj : (dataObj.list || [])
            const pagination = response.data.pagination || (dataObj && !Array.isArray(dataObj) ? dataObj.pagination : undefined)

            // 更新對話框分頁資訊
            if (pagination) {
                dialogTotalRecords.value = pagination.total || 0
                dialogCurrentPage.value = pagination.current_page || 1
                dialogRowsPerPage.value = pagination.per_page || 100
                dialogFirstOffset.value = (dialogCurrentPage.value - 1) * dialogRowsPerPage.value
            }

            return list.map((msg: ApiAiHistoryMessageItem) => ({
                // API 定義：role 0:學生, 1:AI。
                role: (msg.role_text === 'student' || msg.role === 0) ? ('user' as const) : ('ai' as const),
                content: msg.context || ''
            }))
        } else {
            return []
        }
    } catch (error: unknown) {
        console.error('Failed to fetch ai history detail:', error)
        return []
    } finally {
        loadingDetail.value = false
    }
}

async function openDialog(item: AiInteraction) {
    selectedItem.value = Object.assign({}, item) // 客製一份以避免直接修改列表
    dialogVisible.value = true

    // 重置對話框分頁狀態
    dialogCurrentPage.value = 1
    dialogFirstOffset.value = 0
    dialogTotalRecords.value = 0

    // 清空舊對話紀錄以防之前資料殘留
    selectedItem.value.messages = []

    // 從 API 取得對話詳情
    const messages = await fetchHistoryDetail(item.source === 1 ? 1 : 0, Number(item.courseSeq ?? 0), item.videoFile)

    // 如果對話框未關閉，且點擊的仍是同一筆，則更新內容
    if (selectedItem.value && selectedItem.value.id === item.id) {
        selectedItem.value.messages = messages
    }
}

/**
 * 對話框內的分頁切換
 */
const onDialogPageChange = async (event: PaginatorPageEvent) => {
    dialogFirstOffset.value = event.first
    dialogRowsPerPage.value = event.rows
    dialogCurrentPage.value = event.page + 1

    if (!selectedItem.value) return

    const messages = await fetchHistoryDetail(
        selectedItem.value.source === 1 ? 1 : 0,
        Number(selectedItem.value.courseSeq ?? 0),
        selectedItem.value.videoFile
    )
    if (selectedItem.value) {
        selectedItem.value.messages = messages
    }
}

const handleFilter = (start: Date | null, end: Date | null, keyword: string = '') => {
    startDate.value = start
    endDate.value = end
    currentKeyword.value = keyword
    currentPage.value = 1 // 重置頁碼
    firstRecordOffset.value = 0
    fetchHistoryList(start, end, keyword)
}

const onPageChange = (event: PaginatorPageEvent) => {
    firstRecordOffset.value = event.first
    rowsPerPage.value = event.rows
    currentPage.value = event.page + 1
    fetchHistoryList(startDate.value, endDate.value, currentKeyword.value)
}

// 監聽快取同步完成事件
watch(() => courseCache.isSyncing.value, (syncing: boolean) => {
    if (!syncing && historyList.value.length === 0) {
        fetchHistoryList(startDate.value, endDate.value, currentKeyword.value)
    }
})

onMounted(() => {
    fetchHistoryList(null, null)
})
</script>

<style scoped lang="scss">
.loading-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 3rem;
    gap: 1rem;
    color: var(--c-text-2);

    &.detail-loading {
        padding: 5rem 0;
    }
}

.ai-history-tab {
    .tab-header {
        margin-bottom: 1.5rem;

        .tab-title {
            font-size: 1.5rem;
            font-weight: 700;
            color: var(--c-text);
            margin: 0 0 0.25rem 0;
        }

        .tab-description {
            font-size: 0.875rem;
            color: var(--c-text-2);
            margin: 0;
        }
    }
}

.desktop-table {
    display: none;

    @media (min-width: 768px) {
        display: block;
    }
}

.history-table {
    :deep(.p-datatable-thead > tr > th) {
        background: var(--c-bg);
        color: var(--c-text-2);
        font-weight: 600;
        border-bottom: 1px solid var(--c-border);
    }

    :deep(.p-datatable-tbody > tr) {
        &:hover {
            background: var(--c-bg);
        }
    }

    .column-cell-text {
        display: -webkit-box;
        -webkit-line-clamp: 2;
        line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        color: var(--c-text-2);
        font-size: 15px;
    }

    .view-btn {
        color: var(--c-primary);
        border-color: var(--c-primary);

        &:hover {
            background: rgba(var(--c-primary-rgb), 0.1);
        }
    }
}

.mobile-cards {
    display: flex;
    flex-direction: column;
    gap: 1rem;

    @media (min-width: 768px) {
        display: none;
    }
}

.history-card {
    .card-content {
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
    }

    .card-row {
        display: flex;
        justify-content: space-between;
        align-items: center;

        &.full {
            flex-direction: column;
            align-items: flex-start;
        }

        .card-label {
            font-size: 0.75rem;
            font-weight: 500;
            color: var(--c-text-2);
            text-transform: uppercase;
        }

        .card-value {
            font-size: 0.875rem;
            color: var(--c-text);
        }

        .card-question,
        .card-summary {
            font-size: 0.875rem;
            color: var(--c-text-2);
            margin: 0.25rem 0 0 0;
            line-height: 1.5;
        }
    }

    .view-btn {
        width: 100%;
        margin-top: 0.5rem;
        color: var(--c-primary);
        border-color: var(--c-primary);

        &:hover {
            background: rgba(var(--c-primary-rgb), 0.1);
        }
    }
}

.history-paginator {
    margin-top: 1.5rem;
    background: transparent;
    border: none;
    padding: 0;

    :deep(.p-paginator-content) {
        background: transparent;
    }
}

.empty-state {
    .empty-content {
        text-align: center;
        padding: 3rem;

        .empty-icon {
            font-size: 3rem;
            color: var(--c-text-muted);
            margin-bottom: 1rem;
        }

        .empty-text {
            color: var(--c-text-2);
            margin: 0;
        }
    }
}

/* 對話框樣式 */
.dialog-meta {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin-bottom: 1.25rem;
    padding-bottom: 1rem;
    border-bottom: 1px solid var(--c-border);

    .dialog-date {
        font-size: 0.85rem;
        color: var(--c-text-2);
    }
}

.chat-container {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    max-height: 60vh;
    overflow-y: auto;
    padding-right: 0.5rem;
}

.chat-bubble {
    max-width: 85%;
    padding: 0.75rem 1rem;
    border-radius: 0.75rem;
    line-height: 1.6;

    .bubble-label {
        font-size: 0.75rem;
        font-weight: 600;
        margin-bottom: 0.35rem;
        display: flex;
        align-items: center;
        gap: 0.35rem;
    }

    .bubble-content {
        font-size: 0.9rem;
    }

    &.user {
        align-self: flex-end;
        background: var(--c-highlight-light);
        border: 1px solid rgba(var(--c-highlight-rgb), 0.25);

        .bubble-label {
            color: var(--c-highlight-dark);
        }

        .bubble-content {
            color: var(--c-text);
        }
    }

    &.ai {
        align-self: flex-start;
        background: var(--c-ai-light);
        border: 1px solid rgba(var(--c-ai-rgb), 0.25);

        .bubble-label {
            color: var(--c-ai);
        }

        .bubble-content {
            color: var(--c-text);
        }
    }
}

// Markdown 渲染樣式
.markdown-body {
    :deep(p) {
        margin: 0 0 0.5em 0;

        &:last-child {
            margin-bottom: 0;
        }
    }

    :deep(h1),
    :deep(h2),
    :deep(h3),
    :deep(h4),
    :deep(h5),
    :deep(h6) {
        margin: 0.75em 0 0.5em 0;
        font-weight: 600;
        line-height: 1.3;

        &:first-child {
            margin-top: 0;
        }
    }

    :deep(h1) {
        font-size: 1.15em;
    }

    :deep(h2) {
        font-size: 1.1em;
    }

    :deep(h3) {
        font-size: 1.05em;
    }

    :deep(ul),
    :deep(ol) {
        margin: 0.5em 0;
        padding-left: 1.5em;
    }

    :deep(li) {
        margin-bottom: 0.25em;
    }

    :deep(code) {
        background: rgba(0, 0, 0, 0.06);
        padding: 0.15em 0.4em;
        border-radius: 4px;
        font-size: 0.85em;
        font-family: 'Fira Code', 'Consolas', monospace;
    }

    :deep(pre) {
        background: var(--c-code-bg);
        color: var(--c-code-text);
        padding: 0.75em 1em;
        border-radius: 6px;
        overflow-x: auto;
        margin: 0.5em 0;

        code {
            background: none;
            padding: 0;
            color: inherit;
        }
    }

    :deep(blockquote) {
        border-left: 3px solid var(--c-ai);
        margin: 0.5em 0;
        padding: 0.25em 0.75em;
        color: var(--c-text-2);
        background: rgba(var(--c-ai-rgb), 0.05);
        border-radius: 0 4px 4px 0;
    }

    :deep(table) {
        border-collapse: collapse;
        width: 100%;
        margin: 0.5em 0;
        font-size: 0.85em;

        th,
        td {
            border: 1px solid var(--c-border);
            padding: 0.4em 0.6em;
            text-align: left;
        }

        th {
            background: var(--c-bg);
            font-weight: 600;
        }
    }

    :deep(a) {
        color: var(--c-ai);
        text-decoration: underline;
    }

    :deep(hr) {
        border: none;
        border-top: 1px solid var(--c-border);
        margin: 0.75em 0;
    }
}
</style>
