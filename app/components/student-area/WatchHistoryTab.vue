<template>
    <div class="watch-history-tab">
        <!-- 頁面標題 -->
        <div class="tab-header">
            <h2 class="tab-title">觀看紀錄</h2>
            <p class="tab-description">最近觀看的課程記錄</p>
        </div>

        <!-- 日期篩選器 -->
        <DateRangeFilter :filtered-count="rawResponseData ? rawResponseData.length : 0" @filter="handleFilter" />

        <!-- 觀看紀錄列表 (Loading 或 資料展示) -->
        <div v-if="loading" class="loading-state">
            <ProgressSpinner stroke-width="4" />
            <p>載入中...</p>
        </div>

        <div v-else-if="rawResponseData && rawResponseData.length > 0" class="history-container">
            <div class="history-list">
                <Card v-for="item in rawResponseData" :key="item.id"
                    :class="['history-card', { 'is-expired': isItemExpired(item) }]">
                    <template #content>
                        <div class="card-content">
                            <div class="card-main">
                                <h3 class="card-title">{{ (courseCache.getNames(item.course_seq,
                                    item.video_name)?.lesson
                                    || item.course_name ||
                                    item.video_name).replace(/;/g, ' ') }}</h3>
                                <p class="card-course">{{ courseCache.getNames(item.course_seq,
                                    item.video_name)?.courseName
                                    || `選課序: ${item.course_seq}` }}</p>
                                <div class="card-meta">
                                    <span class="meta-item">
                                        <i class="pi pi-clock" />
                                        影片長度: {{ formatDuration(item.total_length) }}
                                    </span>
                                    <span class="meta-item">
                                        觀看時間: {{ formatDateTime(item.updated_at) }}
                                    </span>
                                </div>
                                <!-- 進度條 -->
                                <div class="progress-section">
                                    <div class="progress-header">
                                        <span class="progress-label">觀看進度 (已看 {{ formatDuration(item.now_length)
                                        }})</span>
                                        <span class="progress-value">{{ calculateProgress(item.now_length,
                                            item.total_length) }}%</span>
                                    </div>
                                    <ProgressBar :value="calculateProgress(item.now_length, item.total_length)"
                                        :show-value="false" class="progress-bar" />
                                </div>
                            </div>
                            <div class="card-action">
                                <Button v-if="!isItemExpired(item)" label="繼續觀看" icon="pi pi-play"
                                    class="continue-btn" @click="handleContinueWatch(item)" />
                            </div>
                        </div>
                    </template>
                </Card>
            </div>

            <!-- 分頁器 -->
            <Paginator v-if="totalRecords > 0" v-model:first="firstRecordOffset" :rows="rowsPerPage"
                :total-records="totalRecords" :rows-per-page-options="[10, 20, 50]" class="history-paginator"
                @page="onPageChange" />
        </div>

        <!-- 空狀態 (若未載入或無資料) -->
        <Card v-else class="empty-state">
            <template #content>
                <div class="empty-content">
                    <i class="pi pi-history empty-icon" />
                    <p class="empty-text">沒有觀看紀錄</p>
                </div>
            </template>
        </Card>
    </div>
</template>

<script setup lang="ts">
import DateRangeFilter from './DateRangeFilter.vue'
import { useBackendApi } from '~/composables/useBackendApi'
import { useCourseCache } from '~/composables/useCourseCache'
import { useCourseStore } from '~/stores/course'
import { useAuthStore } from '~/stores/auth'
import { useCurrentSubjectStore } from '~/stores/currentSubject'
import type { ApiPlayRecordListItem, ApiPlayRecordListResponse, PaginatorPageEvent } from '~/types'

const startDate = ref<Date | null>(null)
const endDate = ref<Date | null>(null)
const currentKeyword = ref('')
const loading = ref(false)
const rawResponseData = ref<ApiPlayRecordListItem[] | null>(null)

// 分頁狀態
const currentPage = ref(1)
const rowsPerPage = ref(20)
const totalRecords = ref(0)
const firstRecordOffset = ref(0) // 用於綁定 Paginator 的 v-model:first

const api = useBackendApi()
const courseCache = useCourseCache()
const courseStore = useCourseStore()
const currentSubjectStore = useCurrentSubjectStore()
const authStore = useAuthStore()

// 請求序號：快速切換科目、翻頁或篩選時，只採用最後一次請求的回應
let fetchSeq = 0

/**
 * 檢查單筆紀錄是否屬於已過期科目
 */
const isItemExpired = (item: { course_seq: number; video_name: string }): boolean => {
    const names = courseCache.getNames(item.course_seq, item.video_name)
    // 若匹配不到名稱 (names 為 null) 則視同過期，確保 UI 狀態一致
    return !names || names.is_expire === 1
}

// 格式化日期函數 (YYYY-MM-DD) 用於 API 參數
const formatDate = (date: Date): string => {
    const d = new Date(date)
    const month = '' + (d.getMonth() + 1)
    const day = '' + d.getDate()
    const year = d.getFullYear()

    return [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-')
}

// 格式化更新時間 (ISO to YYYY-MM-DD HH:mm) 用於 UI 顯示
const formatDateTime = (isoString: string): string => {
    if (!isoString) return ''
    const date = new Date(isoString)
    const yyyy = date.getFullYear()
    const mm = String(date.getMonth() + 1).padStart(2, '0')
    const dd = String(date.getDate()).padStart(2, '0')
    const hh = String(date.getHours()).padStart(2, '0')
    const min = String(date.getMinutes()).padStart(2, '0')
    return `${yyyy}-${mm}-${dd} ${hh}:${min}`
}

// 格式化影片長度 (秒轉換為 小時 分鐘 秒)
const formatDuration = (totalSeconds: number): string => {
    if (!totalSeconds || totalSeconds <= 0) return '0秒'
    const h = Math.floor(totalSeconds / 3600)
    const m = Math.floor((totalSeconds % 3600) / 60)
    const s = Math.floor(totalSeconds % 60)

    let result = ''
    if (h > 0) result += `${h}小時`
    if (m > 0) result += `${m}分`
    if (s > 0 || result === '') result += `${s}秒`

    return result
}

// 進度計算 (避免分母為 0，且 >= 95% 視為 100%)
const calculateProgress = (now: number, total: number): number => {
    if (!total || total <= 0) return 0
    const progress = Math.round((now / total) * 100)
    return progress >= 95 ? 100 : Math.min(progress, 100) // 確保超過95%為100%，且不超過 100
}

// 取得歷史紀錄 API
const fetchHistory = async (start: Date | null, end: Date | null, keyword: string = '') => {
    const seq = ++fetchSeq
    loading.value = true
    try {
        interface PlayRecordPayload {
            page: number
            per_page: number
            start_date?: string
            end_date?: string
            subject_string?: string[]
        }
        const payload: PlayRecordPayload = {
            page: currentPage.value,
            per_page: rowsPerPage.value
        }

        if (start) {
            payload.start_date = formatDate(start)
        }
        if (end) {
            payload.end_date = formatDate(end)
        }

        // 已選定科目時只查當前科目；尚未選定時行為不變
        const hasCurrent = currentSubjectStore.hasCurrent
        const currentClassId = currentSubjectStore.classId
        const currentSubjectId = currentSubjectStore.subjectId
        if (hasCurrent) {
            payload.subject_string = [currentSubjectId]
        }

        // 關鍵字模糊匹配科目編碼
        if (keyword) {
            const subjectStrings = courseCache.getSubjectStringsByKeyword(keyword)
            if (hasCurrent) {
                if (subjectStrings.length > 0 && !subjectStrings.includes(currentSubjectId)) {
                    // 關鍵字與當前科目沒有交集：不送請求，直接顯示空狀態
                    rawResponseData.value = []
                    totalRecords.value = 0
                    firstRecordOffset.value = 0
                    return
                }
            } else if (subjectStrings.length > 0) {
                payload.subject_string = subjectStrings
            }
        }
        const response = await api.post<ApiPlayRecordListResponse>('/play-record/list', payload)
        if (seq !== fetchSeq) return

        if (response.data.error_code === 0) {
            const list: ApiPlayRecordListItem[] = response.data.data || []
            rawResponseData.value = list.filter((item: ApiPlayRecordListItem) => {
                // 同一個科目代碼可能出現在多個班級，已選定科目時再比對班級
                if (hasCurrent && String(item.course_seq) !== currentClassId) return false
                return courseCache.getNames(item.course_seq, item.video_name)
            })
            const filteredCount = list.length - rawResponseData.value.length;
            if (response.data.pagination) {
                totalRecords.value = Math.max(0, (response.data.pagination.total || 0) - filteredCount)
                currentPage.value = response.data.pagination.current_page || 1
                rowsPerPage.value = response.data.pagination.per_page || 20
                firstRecordOffset.value = (currentPage.value - 1) * rowsPerPage.value
            }
        } else {
            rawResponseData.value = null // 清空資料以顯示空狀態
            totalRecords.value = 0
            firstRecordOffset.value = 0
        }
    } catch (error: unknown) {
        if (seq !== fetchSeq) return
        rawResponseData.value = null // 清空資料以顯示空狀態
        totalRecords.value = 0
        firstRecordOffset.value = 0
        // useBackendApi 的 interceptor 會處理全域錯誤提示，這裡只需要避免控制台報錯
        console.error('Failed to fetch watch history:', error)
    } finally {
        if (seq === fetchSeq) loading.value = false
    }
}

const handleFilter = (start: Date | null, end: Date | null, keyword: string = '') => {
    startDate.value = start
    endDate.value = end
    currentKeyword.value = keyword
    // 當篩選條件改變時，重置回第一頁
    currentPage.value = 1
    firstRecordOffset.value = 0
    fetchHistory(start, end, keyword)
}

const onPageChange = (event: PaginatorPageEvent) => {
    firstRecordOffset.value = event.first
    rowsPerPage.value = event.rows
    currentPage.value = event.page + 1 // Paginator 的 page 是從 0 開始的，API 需要從 1 開始
    fetchHistory(startDate.value, endDate.value, currentKeyword.value)
}

// 頂部列切換班級或科目：回到第一頁，以目前的日期與關鍵字重新載入
watch(() => [currentSubjectStore.classId, currentSubjectStore.subjectId], () => {
    // 登出時先清 token 再清當前科目；沒有 token 就不請求，避免誤跳出登入狀態已過期
    if (!authStore.token) return
    currentPage.value = 1
    firstRecordOffset.value = 0
    fetchHistory(startDate.value, endDate.value, currentKeyword.value)
})

// 監聽快取同步完成事件
watch(() => courseCache.isSyncing.value, (syncing: boolean) => {
    if (!syncing && (!rawResponseData.value || rawResponseData.value.length === 0)) {
        fetchHistory(startDate.value, endDate.value, currentKeyword.value)
    }
})

onMounted(() => {
    // 初始載入时不帶日期參數
    fetchHistory(null, null)
})

/**
 * 點擊「繼續觀看」導向播放頁
 * 路由格式：/courses/{course_seq}/{subject_string}?v={video_name}&t={now_length}
 */
const handleContinueWatch = (item: ApiPlayRecordListItem) => {
    // 過期科目不允許跳轉
    if (isItemExpired(item)) return

    const courseSeq = item.course_seq
    const subjectString = item.subject_string
    const videoName = item.video_name
    const nowLength = Math.floor(item.now_length || 0)

    courseStore.setActiveVideoFile(videoName)
    navigateTo(`/courses/${courseSeq}/${subjectString}?t=${nowLength}`)
}
</script>

<style scoped lang="scss">
.watch-history-tab {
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

.loading-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 3rem;
    gap: 1rem;
    color: var(--c-text-2);
}

.history-container {
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
}

.history-list {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.history-paginator {
    margin-top: 0.5rem;
    background: transparent;
    padding: 0;
}

.history-card {
    transition: box-shadow 0.2s;

    &:hover {
        box-shadow: var(--sh-lg);
    }
}

.card-content {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;

    @media (max-width: 640px) {
        flex-direction: column;
    }
}

.card-main {
    flex: 1;

    .card-title {
        font-size: 1rem;
        font-weight: 600;
        color: var(--c-text);
        margin: 0 0 0.25rem 0;
    }

    .card-course {
        font-size: 0.875rem;
        color: var(--c-text-2);
        margin: 0 0 0.75rem 0;
    }

    .card-meta {
        display: flex;
        flex-wrap: wrap;
        gap: 1rem;
        font-size: 0.875rem;
        color: var(--c-text-2);

        .meta-item {
            display: flex;
            align-items: center;
            gap: 0.25rem;

            i {
                font-size: 0.875rem;
            }
        }
    }
}

.progress-section {
    margin-top: 1rem;

    .progress-header {
        display: flex;
        justify-content: space-between;
        margin-bottom: 0.5rem;

        .progress-label {
            font-size: 0.875rem;
            color: var(--c-text-2);
        }

        .progress-value {
            font-size: 0.875rem;
            font-weight: 500;
            color: var(--c-highlight-dark);
        }
    }

    .progress-bar {
        height: 0.5rem;

        :deep(.p-progressbar-value) {
            background: var(--c-highlight);
        }
    }
}

.card-action {
    flex-shrink: 0;

    .continue-btn {
        background: var(--c-primary);
        border-color: var(--c-primary);

        &:hover {
            background: var(--c-primary-mid);
            border-color: var(--c-primary-mid);
        }
    }

    @media (max-width: 640px) {
        width: 100%;

        .continue-btn {
            width: 100%;
        }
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

/* 過期科目卡片樣式 */
.is-expired {
    background-color: var(--c-bg-deep) !important;
    filter: grayscale(60%);
    opacity: 0.7;
}
</style>
