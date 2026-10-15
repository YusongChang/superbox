<template>
    <div class="saved-courses-tab">
        <!-- 頁面標題 -->
        <div class="tab-header">
            <h2 class="tab-title">收藏課程</h2>
            <p class="tab-description">您收藏的課程列表</p>
        </div>

        <!-- 日期篩選器 -->
        <DateRangeFilter :filtered-count="rawResponseData ? rawResponseData.length : 0" @filter="handleFilter" />

        <!-- 載入中 -->
        <div v-if="loading" class="loading-state">
            <ProgressSpinner stroke-width="4" />
            <p>載入中...</p>
        </div>

        <!-- 課程卡片網格 -->
        <div v-else-if="rawResponseData && rawResponseData.length > 0" class="courses-container">
            <div class="courses-grid">
                <Card v-for="item in rawResponseData" :key="item.id"
                    :class="['course-card', { 'is-expired': isItemExpired(item) }]">
                    <template #content>
                        <div class="card-content">
                            <!-- 標題區 -->
                            <div class="card-header">
                                <div class="card-info">
                                    <h3 class="card-title">{{ (courseCache.getNames(item.course_seq,
                                        item.video_name)?.lesson || progressCache.getCourseName(item.course_seq,
                                            item.video_name) || item.course_name || item.video_name).replace(/;/g, ' ') }}
                                    </h3>
                                    <p class="card-instructor">{{ courseCache.getNames(item.course_seq,
                                        item.video_name)?.courseName || `選課序: ${item.course_seq}` }}</p>
                                    <p class="card-date">收藏於: {{ formatDateTime(item.created_at) }}</p>
                                </div>
                                <Button
                                    icon="pi pi-heart-fill"
                                    severity="danger"
                                    text
                                    rounded
                                    class="favorite-btn"
                                    title="取消收藏"
                                    :loading="removingIds.has(getFavoriteKey(item))"
                                    @click.stop="confirmRemoveFavorite(item)"
                                />
                            </div>

                            <!-- 進度區 -->
                            <div class="progress-section">
                                <div class="progress-header">
                                    <span class="progress-label">
                                        已觀看 {{ formatDuration(getItemProgress(item).nowLength) }} / {{
                                            formatDuration(getItemProgress(item).totalLength)
                                        }}
                                    </span>
                                    <span class="progress-value">{{ calculateProgress(getItemProgress(item).nowLength,
                                        getItemProgress(item).totalLength) }}%</span>
                                </div>
                                <ProgressBar
                                    :value="calculateProgress(getItemProgress(item).nowLength, getItemProgress(item).totalLength)"
                                    :show-value="false" class="progress-bar" />
                            </div>

                            <!-- 操作按鈕 -->
                            <Button v-if="!isItemExpired(item)" label="前往課程" class="goto-btn"
                                @click="handleGotoCourse(item)" />
                        </div>
                    </template>
                </Card>
            </div>

            <!-- 分頁器 -->
            <Paginator v-if="totalRecords > 0" v-model:first="firstRecordOffset" :rows="rowsPerPage"
                :total-records="totalRecords" :rows-per-page-options="[10, 20, 50]" class="courses-paginator"
                @page="onPageChange" />
        </div>

        <!-- 空狀態 -->
        <Card v-else class="empty-state">
            <template #content>
                <div class="empty-content">
                    <i class="pi pi-heart empty-icon" />
                    <p class="empty-text">沒有收藏課程</p>
                </div>
            </template>
        </Card>

        <!-- 取消收藏確認對話框 -->
        <ConfirmDialog group="saved-course" />
    </div>
</template>

<script setup lang="ts">
import DateRangeFilter from './DateRangeFilter.vue'
import { useBackendApi } from '~/composables/useBackendApi'
import { useCourseCache } from '~/composables/useCourseCache'
import { useFavoriteCache } from '~/composables/useFavoriteCache'
import { useProgressCache } from '~/composables/useProgressCache'
import { useCourseStore } from '~/stores/course'
import { useAuthStore } from '~/stores/auth'
import { useCurrentSubjectStore } from '~/stores/currentSubject'
import { useConfirm } from 'primevue/useconfirm'
import { useToast } from 'primevue/usetoast'
import type { CachedFavoriteItem, FavoriteListResponse, PaginatorPageEvent } from '~/types'

const startDate = ref<Date | null>(null)
const endDate = ref<Date | null>(null)
const currentKeyword = ref('')
const loading = ref(false)
const rawResponseData = ref<CachedFavoriteItem[] | null>(null)

// 分頁狀態
const currentPage = ref(1)
const rowsPerPage = ref(20)
const totalRecords = ref(0)
const firstRecordOffset = ref(0) // 用於綁定 Paginator 的 v-model:first

const api = useBackendApi()
const courseCache = useCourseCache()
const favoriteCache = useFavoriteCache()
const progressCache = useProgressCache()
const courseStore = useCourseStore()
const currentSubjectStore = useCurrentSubjectStore()
const authStore = useAuthStore()
const confirm = useConfirm()
const toast = useToast()
// 取消收藏進行中的項目識別鍵（以單筆項目為單位，不影響相同影片的其他收藏卡片）
const removingIds = ref(new Set<number | string>())
// 最新一次取得收藏清單的請求編號；重疊請求時只套用最新請求的結果
let latestFetchRequestId = 0

/**
 * 取得收藏項目的識別鍵
 * 優先使用 id；若資料缺少 id，則以 科目代碼|選課序|影片名稱 組合，避免多筆資料共用同一個鍵
 */
const getFavoriteKey = (item: CachedFavoriteItem): number | string => {
    if (item.id !== undefined && item.id !== null) return item.id
    return `${item.subject_string}|${item.course_seq}|${item.video_name}`
}

/**
 * 檢查單筆紀錄是否屬於已過期科目
 */
const isItemExpired = (item: { course_seq: number; video_name: string }): boolean => {
    const names = courseCache.getNames(item.course_seq, item.video_name)
    // 若匹配不到名稱 (names 為 null) 則視同過期，確保 UI 狀態一致
    return !names || names.is_expire === 1
}

/**
 * 取得單一收藏項目的最新進度
 * 優先使用 progressCache 記憶體中的最新資料，若無則回退使用收藏 API 原始值
 */
const getItemProgress = (item: { course_seq: number; video_name: string; now_length?: number; total_length?: number }): { nowLength: number, totalLength: number } => {
    const cached = progressCache.getVideoProgress(item.course_seq, item.video_name)
    if (cached) {
        return {
            nowLength: cached.now_length,
            totalLength: cached.total_length
        }
    }
    // 回退使用收藏 API 原始回傳值
    return {
        nowLength: item.now_length || 0,
        totalLength: item.total_length || 0
    }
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

// 取得收藏課程 API
// keepDataOnError：請求失敗時保留目前畫面上的資料與分頁狀態（用於取消收藏成功後的重新拉取）
const fetchFavorites = async (
    start: Date | null,
    end: Date | null,
    keyword: string = '',
    options: { keepDataOnError?: boolean } = {}
) => {
    const { keepDataOnError = false } = options
    const requestId = ++latestFetchRequestId
    loading.value = true
    try {
        interface FavoriteListPayload {
            page: number
            per_page: number
            start_date?: string
            end_date?: string
            subject_string?: string[]
        }
        const payload: FavoriteListPayload = {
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
                    // （requestId 已遞增，舊請求的回應會被忽略；finally 會結束載入狀態）
                    rawResponseData.value = []
                    totalRecords.value = 0
                    firstRecordOffset.value = 0
                    return
                }
            } else if (subjectStrings.length > 0) {
                payload.subject_string = subjectStrings
            }
        }

        const response = await api.post<FavoriteListResponse>('/favorite-list/list', payload)

        // 已有更新的請求，忽略這筆過期的回應
        if (requestId !== latestFetchRequestId) return

        if (response.data.error_code === 0) {
            const list: CachedFavoriteItem[] = response.data.data || []
            rawResponseData.value = list.filter((item: CachedFavoriteItem) => {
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
        } else if (keepDataOnError) {
            // 保留目前資料，只記錄失敗
            console.error('Failed to fetch favorite courses:', response.data.message || response.data.error_code)
        } else {
            rawResponseData.value = null // 清空資料以顯示空狀態
            totalRecords.value = 0
            firstRecordOffset.value = 0
        }
    } catch (error: unknown) {
        // 過期請求的失敗不處理，避免覆蓋較新請求的結果
        if (requestId !== latestFetchRequestId) return
        if (!keepDataOnError) {
            rawResponseData.value = null // 清空資料以顯示空狀態
            totalRecords.value = 0
            firstRecordOffset.value = 0
        }
        console.error('Failed to fetch favorite courses:', error)
    } finally {
        // 只有最新請求才結束載入狀態
        if (requestId === latestFetchRequestId) {
            loading.value = false
        }
    }
}

const handleFilter = (start: Date | null, end: Date | null, keyword: string = '') => {
    startDate.value = start
    endDate.value = end
    currentKeyword.value = keyword
    // 當篩選條件改變時，重置回第一頁
    currentPage.value = 1
    firstRecordOffset.value = 0
    fetchFavorites(start, end, keyword)
}

const onPageChange = (event: PaginatorPageEvent) => {
    firstRecordOffset.value = event.first
    rowsPerPage.value = event.rows
    currentPage.value = event.page + 1 // Paginator 的 page 是從 0 開始的，API 需要從 1 開始
    fetchFavorites(startDate.value, endDate.value, currentKeyword.value)
}

// 頂部列切換班級或科目：回到第一頁，以目前的日期與關鍵字重新載入
watch(() => [currentSubjectStore.classId, currentSubjectStore.subjectId], () => {
    // 登出時先清 token 再清當前科目；沒有 token 就不請求，避免誤跳出登入狀態已過期
    if (!authStore.token) return
    currentPage.value = 1
    firstRecordOffset.value = 0
    fetchFavorites(startDate.value, endDate.value, currentKeyword.value)
})

// 監聽快取同步完成事件
watch(() => courseCache.isSyncing.value, (syncing: boolean) => {
    if (!syncing && (!rawResponseData.value || rawResponseData.value.length === 0)) {
        fetchFavorites(startDate.value, endDate.value, currentKeyword.value)
    }
})

onMounted(() => {
    // 初始載入時不帶日期參數
    fetchFavorites(null, null)
})

/**
 * 點擊「前往課程」導向播放頁
 * 路由格式：/courses/{course_seq}/{subject_string}?v={video_name}&t={now_length}
 */
const handleGotoCourse = (item: CachedFavoriteItem) => {
    // 過期科目不允許跳轉
    if (isItemExpired(item)) return

    const courseSeq = item.course_seq
    const subjectString = item.subject_string
    const videoName = item.video_name
    const progress = getItemProgress(item)
    const nowLength = Math.floor(progress.nowLength || 0)

    courseStore.setActiveVideoFile(videoName)
    navigateTo(`/courses/${courseSeq}/${subjectString}?t=${nowLength}`)
}

/**
 * 取消收藏確認對話框
 */
const confirmRemoveFavorite = (item: CachedFavoriteItem) => {
    const title = (
        courseCache.getNames(item.course_seq, item.video_name)?.lesson ||
        progressCache.getCourseName(item.course_seq, item.video_name) ||
        item.course_name ||
        item.video_name
    ).replace(/;/g, ' ')

    confirm.require({
        group: 'saved-course',
        message: `確定要取消收藏「${title}」嗎？`,
        header: '取消收藏確認',
        icon: 'pi pi-exclamation-triangle',
        rejectLabel: '取消',
        acceptLabel: '確定',
        acceptClass: 'p-button-danger',
        accept: () => removeFavorite(item)
    })
}

/**
 * 執行取消收藏
 */
const removeFavorite = async (item: CachedFavoriteItem) => {
    const itemKey = getFavoriteKey(item)
    removingIds.value.add(itemKey)
    try {
        const response = await api.post('/favorite-list/remove', {
            subject_string: item.subject_string,
            course_seq: Number(item.course_seq),
            video_name: item.video_name
        })

        const data = response.data
        if (data.error_code !== 0) {
            throw new Error(data.message || '取消收藏失敗')
        }

        toast.add({
            severity: 'success',
            summary: '提示',
            detail: '已取消收藏',
            life: 2000
        })

        // 在本地移除項目前，先判斷該筆是否仍在當前清單中，以及是否為當前頁面唯一的一筆且不是第一頁
        // （移除請求進行期間使用者可能已翻頁或改變篩選，故需確認清單中的那一筆確實是被移除的項目）
        const currentList = rawResponseData.value
        const wasPresent = !!currentList && currentList.some((i: CachedFavoriteItem) => getFavoriteKey(i) === itemKey)
        const wasLastOnPage = wasPresent && currentList?.length === 1 && currentPage.value > 1

        // API 已成功，立即從清單移除該筆收藏並同步調整總筆數
        // 若之後重新拉取失敗（keepDataOnError），畫面仍會保留這份已移除該筆的清單
        rawResponseData.value = currentList?.filter((i: CachedFavoriteItem) => getFavoriteKey(i) !== itemKey) ?? null
        if (wasPresent) {
            totalRecords.value = Math.max(0, totalRecords.value - 1)
        }

        // 強制重新同步收藏快取（使用靜默模式，避免觸發全域 Loading 遮罩）
        // 不等待結果，且失敗只記錄、不顯示錯誤提示，也不阻擋後續清單重新拉取
        const refreshPromise = (async () => {
            try {
                await favoriteCache.forceRefresh(true)
            } catch (refreshErr: unknown) {
                console.error('收藏快取重新同步失敗:', refreshErr)
            }
        })()

        // 若當前頁面只剩最後一筆且不是第一頁，則往前翻一頁
        if (wasLastOnPage) {
            currentPage.value -= 1
            firstRecordOffset.value = (currentPage.value - 1) * rowsPerPage.value
        }

        // 重新拉取當前篩選條件與分頁下的收藏清單，並等待快取同步結束
        // 取消收藏已成功，若重新拉取失敗則保留本地已移除該筆的清單，不顯示空狀態
        await fetchFavorites(startDate.value, endDate.value, currentKeyword.value, { keepDataOnError: true })
        await refreshPromise
    } catch (err: unknown) {
        toast.add({
            severity: 'error',
            summary: '錯誤',
            detail: '取消收藏失敗，請稍後再試',
            life: 3000
        })
        console.error('取消收藏失敗:', err)
    } finally {
        removingIds.value.delete(itemKey)
    }
}
</script>

<style scoped lang="scss">
.saved-courses-tab {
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

.courses-container {
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
}

.courses-grid {
    display: grid;
    grid-template-columns: repeat(1, 1fr);
    gap: 1.5rem;

    @media (min-width: 768px) {
        grid-template-columns: repeat(2, 1fr);
    }

    @media (min-width: 1024px) {
        grid-template-columns: repeat(3, 1fr);
    }
}

.courses-paginator {
    margin-top: 0.5rem;
    background: transparent;
    padding: 0;
}

.course-card {
    transition: box-shadow 0.2s;

    &:hover {
        box-shadow: var(--sh-lg);
    }
}

.card-content {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.card-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;

    .card-info {
        flex: 1;

        .card-title {
            font-size: 1.125rem;
            font-weight: 700;
            color: var(--c-text);
            margin: 0 0 0.25rem 0;
        }

        .card-instructor {
            font-size: 0.875rem;
            color: var(--c-text-2);
            margin: 0 0 0.25rem 0;
        }

        .card-date {
            font-size: 0.75rem;
            color: var(--c-text-2);
            margin: 0;
        }
    }

    .favorite-btn {
        color: var(--c-danger-mid);

        :deep(.p-button-icon) {
            font-size: 0.875rem;
            color: var(--c-danger-mid);
        }

        // :not(:disabled) 讓權重高於 PrimeVue 文字按鈕 hover 規則，不依賴樣式載入順序
        &:hover:not(:disabled) {
            background: rgba(var(--c-danger-rgb), 0.1);
            color: var(--c-danger);

            :deep(.p-button-icon) {
                color: var(--c-danger);
            }
        }
    }
}

.progress-section {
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

.goto-btn {
    width: 100%;
    background: var(--c-primary);
    border-color: var(--c-primary);

    &:hover {
        background: var(--c-primary-mid);
        border-color: var(--c-primary-mid);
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
