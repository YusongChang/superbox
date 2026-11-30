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
                    <Column field="course" header="課程" style="width: 20%">
                        <template #body="slotProps">
                            <span class="column-cell-text">{{ slotProps.data.course }}</span>
                        </template>
                    </Column>
                    <Column field="question" header="最後提問" style="width: 35%">
                        <template #body="slotProps">
                            <span class="column-cell-text">{{ slotProps.data.question }}</span>
                        </template>
                    </Column>
                    <Column header="操作" style="width: 10%">
                        <template #body="slotProps">
                            <Button label="詳情" size="small" outlined class="view-btn"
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
            <Paginator v-if="totalRecords > 0" v-model:first="firstRecordOffset" :rows="rowsPerPage"
                :total-records="totalRecords" :rows-per-page-options="[10, 20, 50]" class="history-paginator"
                @page="onPageChange" />

            <!-- 空狀態 -->
            <Card v-if="historyList.length === 0" class="empty-state">
                <template #content>
                    <div class="empty-content">
                        <i class="pi pi-comments empty-icon" />
                        <p class="empty-text">此日期範圍內沒有AI問答紀錄</p>
                    </div>
                </template>
            </Card>
        </template>

        <!-- 問答紀錄對話框 -->
        <Dialog v-model:visible="dialogVisible" :header="dialogTitle" modal class="ai-dialog"
            :style="{ width: '50rem' }" :breakpoints="{ '768px': '90vw' }" :draggable="false">
            <div v-if="selectedItem" class="dialog-meta">
                <Tag :value="selectedItem.course" severity="warn" />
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
                <Paginator v-if="dialogTotalRecords > 0" v-model:first="dialogFirstOffset" :rows="dialogRowsPerPage"
                    :total-records="dialogTotalRecords" :rows-per-page-options="[20, 50, 100]" class="dialog-paginator"
                    @page="onDialogPageChange" />
            </div>
            <div v-else class="empty-state" style="padding: 2rem 0;">
                <div class="empty-content">
                    <i class="pi pi-comments empty-icon" style="font-size: 2rem; margin-bottom: 0.5rem;" />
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
import { marked } from 'marked'
import { useBackendApi } from '~/composables/useBackendApi'
import { useCourseCache } from '~/composables/useCourseCache'
import { useProgressCache } from '~/composables/useProgressCache'

const api = useBackendApi()

// --- marked 設定 ---
marked.setOptions({
    breaks: true,
    gfm: true
})

const renderMarkdown = (content: string): string => {
    return marked.parse(content) as string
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
            search_condition?: string[]
        } = {
            page: currentPage.value,
            per_page: rowsPerPage.value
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

            const filteredList = list.filter((item: ApiAiTalkListItem) => {
                return courseCache.getNames(item.course_seq, item.video_name)
            })

            historyList.value = filteredList.map((item: ApiAiTalkListItem) => ({
                id: `${item.course_seq}_${item.video_name}`, // 使用複合鍵確保唯一性
                videoFile: item.video_name,  // 影片編碼(檔名)
                date: item.last_question_time || '',
                interactionDate: item.last_question_time ? (item.last_question_time as string).split(' ')[0] : '',
                course: (courseCache.getNames(item.course_seq, item.video_name)?.lesson || progressCache.getCourseName(item.course_seq, item.video_name) || item.course_name || item.video_name).replace(/;/g, ' '),
                question: item.last_question || '',
                question_count: item.question_count || 0,
                messages: [] // 點擊詳情時再讀取
            }))
            const filteredCount = list.length - filteredList.length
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
const fetchHistoryDetail = async (courseSeq: number | string, videoFile: string) => {
    loadingDetail.value = true
    try {
        const payload: {
            video_name: string
            page: number
            per_page: number
            course_seq?: number
        } = {
            video_name: videoFile,
            page: dialogCurrentPage.value,
            per_page: dialogRowsPerPage.value
        }
        // 如果後端需要 course_seq 則傳入，根據 ui/aiAnswerHistoryDetail.md 正確性可能只需 video_name
        if (courseSeq && typeof courseSeq === 'number') {
            payload.course_seq = courseSeq
        } else if (typeof courseSeq === 'string' && courseSeq.includes('_')) {
            // 從複合 ID 還原數字 ID (如果是複合 ID 的話)
            const idParts = (courseSeq as string).split('_')
            if (idParts.length > 0 && idParts[0]) {
                const realSeq = parseInt(idParts[0])
                if (!isNaN(realSeq)) {
                    payload.course_seq = realSeq
                }
            }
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
    const messages = await fetchHistoryDetail(item.id, item.videoFile)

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

    const messages = await fetchHistoryDetail(selectedItem.value.id, selectedItem.value.videoFile)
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
    color: #64748b;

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
            color: #0f172a;
            margin: 0 0 0.25rem 0;
        }

        .tab-description {
            font-size: 0.875rem;
            color: #64748b;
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
        background: #f8fafc;
        color: #475569;
        font-weight: 600;
        border-bottom: 1px solid #e2e8f0;
    }

    :deep(.p-datatable-tbody > tr) {
        &:hover {
            background: #f8fafc;
        }
    }

    .column-cell-text {
        display: -webkit-box;
        -webkit-line-clamp: 2;
        line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        color: #475569;
        font-size: 15px;
    }

    .view-btn {
        color: #f97316;
        border-color: #f97316;

        &:hover {
            background: rgba(249, 115, 22, 0.1);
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
            color: #94a3b8;
            text-transform: uppercase;
        }

        .card-value {
            font-size: 0.875rem;
            color: #0f172a;
        }

        .card-question,
        .card-summary {
            font-size: 0.875rem;
            color: #475569;
            margin: 0.25rem 0 0 0;
            line-height: 1.5;
        }
    }

    .view-btn {
        width: 100%;
        margin-top: 0.5rem;
        color: #f97316;
        border-color: #f97316;

        &:hover {
            background: rgba(249, 115, 22, 0.1);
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
            color: #cbd5e1;
            margin-bottom: 1rem;
        }

        .empty-text {
            color: #64748b;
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
    border-bottom: 1px solid #e2e8f0;

    .dialog-date {
        font-size: 0.85rem;
        color: #64748b;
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
        background: #fff7ed;
        border: 1px solid #fed7aa;

        .bubble-label {
            color: #ea580c;
        }

        .bubble-content {
            color: #9a3412;
        }
    }

    &.ai {
        align-self: flex-start;
        background: #f0f9ff;
        border: 1px solid #bae6fd;

        .bubble-label {
            color: #0284c7;
        }

        .bubble-content {
            color: #0c4a6e;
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
        background: #1e293b;
        color: #e2e8f0;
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
        border-left: 3px solid #0284c7;
        margin: 0.5em 0;
        padding: 0.25em 0.75em;
        color: #475569;
        background: rgba(2, 132, 199, 0.05);
        border-radius: 0 4px 4px 0;
    }

    :deep(table) {
        border-collapse: collapse;
        width: 100%;
        margin: 0.5em 0;
        font-size: 0.85em;

        th,
        td {
            border: 1px solid #e2e8f0;
            padding: 0.4em 0.6em;
            text-align: left;
        }

        th {
            background: #f8fafc;
            font-weight: 600;
        }
    }

    :deep(a) {
        color: #0284c7;
        text-decoration: underline;
    }

    :deep(hr) {
        border: none;
        border-top: 1px solid #e2e8f0;
        margin: 0.75em 0;
    }
}

@media (prefers-color-scheme: dark) {
    .ai-history-tab {
        background: white !important;
        background-color: white !important;
    }

    .history-card,
    .empty-state {
        background: white !important;
        background-color: white !important;
    }

    .history-table {
        :deep(.p-datatable-tbody > tr) {
            background: white !important;
            color: #475569 !important;

            &:hover {
                background: #f8fafc !important;
            }
        }

        :deep(.p-datatable-tbody > tr.p-datatable-row-striped) {
            background: #f8fafc !important;
            background-color: #f8fafc !important;
        }
    }
}
</style>
