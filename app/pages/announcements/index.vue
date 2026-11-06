<template>
    <div class="announcements-page">
        <!-- 頁面標題區塊 -->
        <div class="page-header mb-6">
            <h1 class="text-2xl font-bold text-gray-800">學員公告</h1>
        </div>

        <!-- 工具列：類別篩選 + 全部標為已讀 -->
        <div class="ann-toolbar mb-6">
            <div class="category-tabs" role="group" aria-label="公告分類">
                <button
                    v-for="cat in categoryTabs" :key="cat.id ?? 'null'" type="button" class="category-btn"
                    :class="{ active: activeCategoryId === cat.id }" @click="handleCategoryChange(cat.id)">
                    {{ cat.name }}
                </button>
            </div>
            <button
                type="button" data-testid="ann-mark-all" class="mark-all-btn" :disabled="unreadIds.length === 0"
                @click="markAllAsRead">
                全部標為已讀
            </button>
        </div>

        <!-- 置頂公告區塊 -->
        <div v-if="pinnedAnnouncements.length > 0" class="pinned-section mb-6">
            <div class="section-title">
                <i class="pi pi-thumbtack"/>
            </div>
            <Accordion v-model:value="expandedPinnedPanels" multiple class="announcement-accordion">
                <AccordionPanel v-for="ann in pinnedAnnouncements" :key="ann.id" :value="String(ann.id)">
                    <AccordionHeader>
                        <div class="flex items-center gap-3 text-left w-full">
                            <span class="category-badge" :class="getSeverity(ann)">{{ ann.category_name }}</span>
                            <span class="announcement-title">{{ ann.title }}</span>
                            <span v-if="!isAnnouncementRead(ann.id)" class="read-badge unread">未讀</span>
                            <span v-else class="read-badge read">已讀</span>
                        </div>
                    </AccordionHeader>
                    <AccordionContent>
                        <div class="announcement-detail" v-html="ann.content"/>
                    </AccordionContent>
                </AccordionPanel>
            </Accordion>
        </div>

        <!-- 載入中狀態 -->
        <div v-if="loadingGeneral" class="loading-state">
            <ProgressSpinner stroke-width="4" />
            <p>載入中...</p>
        </div>

        <!-- 一般公告區塊 -->
        <div v-else-if="generalAnnouncements.length > 0" class="general-section">
            <h2 class="section-title">公告</h2>
            <Accordion v-model:value="expandedGeneralPanels" multiple class="announcement-accordion">
                <AccordionPanel v-for="ann in generalAnnouncements" :key="ann.id" :value="String(ann.id)">
                    <AccordionHeader>
                        <div class="flex items-center gap-3 text-left w-full">
                            <span class="category-badge" :class="getSeverity(ann)">{{ ann.category_name }}</span>
                            <span class="announcement-title">{{ ann.title }}</span>
                            <span v-if="!isAnnouncementRead(ann.id)" class="read-badge unread">未讀</span>
                            <span v-else class="read-badge read">已讀</span>
                        </div>
                    </AccordionHeader>
                    <AccordionContent>
                        <div class="announcement-detail" v-html="ann.content"/>
                    </AccordionContent>
                </AccordionPanel>
            </Accordion>

            <!-- 分頁器 -->
            <Paginator
                v-if="totalRecords > 0" v-model:first="firstRecordOffset" :rows="rowsPerPage"
                :total-records="totalRecords" :rows-per-page-options="[10, 20, 50]" class="general-paginator"
                @page="onPageChange" />
        </div>

        <!-- 空狀態 -->
        <div v-else-if="!loadingGeneral" class="empty-state">
            暫無資料
        </div>
    </div>
</template>

<script setup lang="ts">
import type {
    AnnouncementItem,
    AnnouncementCategory,
    AnnouncementListResponse,
    AnnouncementCategoryResponse
} from '~/types'
import { useAnnouncementCache } from '~/composables/useAnnouncementCache'

definePageMeta({
    middleware: 'auth'
})

const api = useBackendApi()
const {
    isRead: isAnnouncementRead,
    markAsRead: markAnnouncementRead,
    markMultipleAsRead: markMultipleAnnouncementsRead,
    loadReadStatus: loadAnnouncementReadStatus,
    syncCloudReads: syncAnnouncementCloudReads
} = useAnnouncementCache()

// === 分類狀態 ===
const categories = ref<AnnouncementCategory[]>([])
/** activeCategoryId 為 null 時代表「全部公告」 */
const activeCategoryId = ref<number | null>(null)

/** 組合出 tab 按鈕清單：前面插入「全部公告」選項 */
const categoryTabs = computed(() => {
    return [
        { id: null as number | null, name: '全部公告', sort: 0 },
        ...categories.value
    ]
})

// === 置頂公告狀態 ===
const pinnedAnnouncements = ref<AnnouncementItem[]>([])
const loadingPinned = ref(false)

// === 一般公告狀態 ===
const generalAnnouncements = ref<AnnouncementItem[]>([])
const loadingGeneral = ref(false)

// === 分頁狀態 ===
const currentPage = ref(1)
const rowsPerPage = ref(20)
const totalRecords = ref(0)
const firstRecordOffset = ref(0) // 用於綁定 Paginator 的 v-model:first

// === Accordion 展開狀態 ===
const expandedPinnedPanels = ref<string[]>([])
const expandedGeneralPanels = ref<string[]>([])

/**
 * 監聽置頂公告 Accordion 展開狀態變化，展開即標記已讀
 */
watch(expandedPinnedPanels, (newValues) => {
    newValues.forEach(panelValue => {
        const id = Number(panelValue)
        if (!isNaN(id)) {
            markAnnouncementRead(id)
        }
    })
}, { deep: true })

/**
 * 監聽一般公告 Accordion 展開狀態變化，展開即標記已讀
 */
watch(expandedGeneralPanels, (newValues) => {
    newValues.forEach(panelValue => {
        const id = Number(panelValue)
        if (!isNaN(id)) {
            markAnnouncementRead(id)
        }
    })
}, { deep: true })

/** 目前已載入（置頂 + 當頁一般）中尚未讀取的公告 ID */
const unreadIds = computed(() =>
    [...pinnedAnnouncements.value, ...generalAnnouncements.value]
        .filter((ann) => !isAnnouncementRead(ann.id))
        .map((ann) => ann.id)
)

/** 全部標為已讀（限流批次送出，各筆獨立回滾） */
const markAllAsRead = () => {
    markMultipleAnnouncementsRead(unreadIds.value)
}

// === 資料獲取函式 ===

/**
 * 取得公告分類列表
 */
const fetchCategories = async () => {
    try {
        const response = await api.get<AnnouncementCategoryResponse>('/announcements/categories')
        if (response.data.success) {
            categories.value = response.data.data.sort((a: AnnouncementCategory, b: AnnouncementCategory) => a.sort - b.sort)
        }
    } catch (error: unknown) {
        console.error('取得公告分類失敗:', error)
    }
}

/**
 * 取得置頂公告（不分類，一次取得全部）
 */
const fetchPinnedAnnouncements = async () => {
    loadingPinned.value = true
    try {
        const payload: Record<string, unknown> = {
            isTop: 1,
            per_page: 100
        }
        const response = await api.post<AnnouncementListResponse>('/announcements/list', payload)
        if (response.data.success) {
            pinnedAnnouncements.value = response.data.data.list
        }
    } catch (error: unknown) {
        console.error('取得置頂公告失敗:', error)
        pinnedAnnouncements.value = []
    } finally {
        loadingPinned.value = false
    }
}

/**
 * 取得一般公告（依分類與分頁）
 */
const fetchGeneralAnnouncements = async (page: number = 1) => {
    loadingGeneral.value = true
    try {
        const payload: Record<string, unknown> = {
            isTop: 0,
            page,
            per_page: rowsPerPage.value
        }

        // 若有選擇特定分類，則帶入 category 參數
        if (activeCategoryId.value !== null) {
            payload.category = activeCategoryId.value
        }

        const response = await api.post<AnnouncementListResponse>('/announcements/list', payload)
        if (response.data.success) {
            generalAnnouncements.value = response.data.data.list
            const pagination = response.data.data.pagination
            totalRecords.value = pagination.total
            currentPage.value = pagination.current_page
            rowsPerPage.value = pagination.per_page
            firstRecordOffset.value = (pagination.current_page - 1) * pagination.per_page
        } else {
            generalAnnouncements.value = []
            totalRecords.value = 0
            firstRecordOffset.value = 0
        }
    } catch (error: unknown) {
        console.error('取得一般公告失敗:', error)
        generalAnnouncements.value = []
        totalRecords.value = 0
        firstRecordOffset.value = 0
    } finally {
        loadingGeneral.value = false
    }
}

// === 事件處理 ===

/**
 * 切換分類標籤
 */
const handleCategoryChange = (categoryId: number | null) => {
    activeCategoryId.value = categoryId
    currentPage.value = 1
    firstRecordOffset.value = 0
    fetchGeneralAnnouncements(1)
}

/**
 * 分頁切換事件
 */
const onPageChange = (event: { first: number; rows: number; page: number }) => {
    firstRecordOffset.value = event.first
    rowsPerPage.value = event.rows
    currentPage.value = event.page + 1 // Paginator 的 page 是從 0 開始的，API 需要從 1 開始
    fetchGeneralAnnouncements(currentPage.value)
}

// === 顏色映射 ===

/**
 * 根據公告的分類 ID 與置頂狀態取得對應的嚴重程度樣式
 * - 系統維護 (ID: 4)：一律 danger
 * - 置頂公告：依分類 ID 映射（1: info, 2: warn, 3: success）
 * - 一般公告：預設 info
 */
const getSeverity = (ann: AnnouncementItem): string => {
    // 系統維護一律 danger
    if (ann.category === 4) return 'danger'

    // 置頂公告依分類 ID 映射
    if (ann.is_top === 1) {
        const severityMap: Record<number, string> = {
            1: 'info',
            2: 'warn',
            3: 'success'
        }
        return severityMap[ann.category] || 'info'
    }

    // 一般公告預設 info
    return 'info'
}

// === 初始化 ===
onMounted(async () => {
    loadAnnouncementReadStatus()
    syncAnnouncementCloudReads?.()
    await fetchCategories()
    // 同時取得置頂公告與一般公告（預設全部）
    await Promise.all([
        fetchPinnedAnnouncements(),
        fetchGeneralAnnouncements(1)
    ])
})
</script>

<style scoped lang="scss">
.announcements-page {
    max-width: 1400px;
    margin: 0 auto;
    width: 100%;
    padding: 2rem;

    @media (max-width: 768px) {
        padding: 1rem;
    }
}

.ann-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem 1rem;
    padding-bottom: 1rem;
    border-bottom: 1px solid #e2e8f0;
}

.category-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
}

.mark-all-btn {
    padding: 0.4rem 0.875rem;
    border: 1px solid #cbd5e1;
    border-radius: 0.25rem;
    background-color: white;
    color: #475569;
    font-size: 0.8125rem;
    font-weight: 600;
    line-height: 1.4;
    white-space: nowrap;
    cursor: pointer;
    transition: all 0.2s;

    &:hover:not(:disabled) {
        background-color: #f1f5f9;
        border-color: #f97316;
        color: #f97316;
    }

    &:focus-visible {
        outline: 2px solid #f97316;
        outline-offset: 2px;
    }

    &:disabled {
        color: #94a3b8;
        border-color: #e2e8f0;
        opacity: 0.6;
        cursor: not-allowed;
    }
}

.category-btn {
    padding: 0.4rem 0.75rem;
    border-radius: 0.25rem;
    font-size: 0.875rem;
    font-weight: 500;
    border: 1px solid #cbd5e1;
    background-color: white;
    color: #475569;
    cursor: pointer;
    transition: all 0.2s;

    &:hover {
        background-color: #f1f5f9;
        border-color: #94a3b8;
    }

    &.active {
        background-color: #f97316;
        border-color: #f97316;
        color: white;
    }
}

.section-title {
    font-size: 1rem;
    font-weight: 600;
    color: #334155;
    margin-bottom: 0.75rem;
    display: flex;
    align-items: center;
    gap: 0.5rem;

    i {
        color: #f97316;
    }
}

.announcement-accordion {
    border: none !important;

    --p-accordion-panel-border-color: #e2e8f0;
    --p-accordion-header-background: transparent;
    --p-accordion-header-hover-background: rgba(0, 0, 0, 0.02);
    --p-accordion-header-active-background: transparent;
    --p-accordion-header-active-hover-background: rgba(0, 0, 0, 0.02);
    --p-accordion-header-color: #334155;
    --p-accordion-header-hover-color: #334155;
    --p-accordion-header-active-color: #334155;
    --p-accordion-header-toggle-icon-color: #64748b;
    --p-accordion-header-toggle-icon-hover-color: #64748b;
    --p-accordion-header-toggle-icon-active-color: #64748b;
    --p-accordion-header-toggle-icon-active-hover-color: #64748b;
    --p-accordion-content-background: transparent;
    --p-accordion-content-color: #475569;
    --p-accordion-content-border-color: transparent;

    :deep(.p-accordionpanel) {
        border-bottom: 1px solid #e2e8f0;
        border-top: none;
        border-left: none;
        border-right: none;
        background: transparent;

        &:last-child {
            border-bottom: none;
        }
    }

    :deep(.p-accordionheader) {
        background: transparent;
        padding: 1rem 1rem;
        border: none;
        color: #334155;

        &:hover {
            background: rgba(0, 0, 0, 0.02);
        }
    }

    :deep(.p-accordionpanel:not(.p-accordionpanel-active):not(.p-disabled) > .p-accordionheader:hover) {
        background: rgba(0, 0, 0, 0.02);
        color: #334155;
    }

    :deep(.p-accordionpanel:not(.p-disabled).p-accordionpanel-active > .p-accordionheader) {
        background: transparent;
        color: #334155;

        &:hover {
            background: rgba(0, 0, 0, 0.02);
        }
    }

    :deep(.p-accordionpanel:not(.p-disabled).p-accordionpanel-active > .p-accordionheader:hover) {
        background: rgba(0, 0, 0, 0.02);
        color: #334155;
    }

    :deep(.p-accordionheader-toggle-icon) {
        color: #64748b;
    }

    :deep(.p-accordioncontent) {
        background: transparent;
        border: none;
    }

    :deep(.p-accordioncontent-content) {
        background: transparent;
        background-color: transparent;
        border: none;
        color: #475569;
    }
}

.category-badge {
    display: inline-block;
    padding: 0.2rem 0.5rem;
    border-radius: 0.25rem;
    font-size: 0.75rem;
    font-weight: 600;
    border: 1px solid currentColor;
    white-space: nowrap;

    &.info {
        background-color: #f0f9ff;
        color: #0369a1;
    }

    &.warn {
        background-color: #fffbeb;
        color: #b45309;
    }

    &.success {
        background-color: #f0fdf4;
        color: #15803d;
    }

    &.danger {
        background-color: #fef2f2;
        color: #b91c1c;
    }
}

.announcement-title {
    color: #334155;
    font-weight: 500;
    flex: 1;
    min-width: 0;
}

.read-badge {
    margin-left: auto;
    margin-right: 0.5rem;
    flex-shrink: 0;
    padding: 0.15rem 0.5rem;
    border-radius: 0.25rem;
    font-size: 0.7rem;
    font-weight: 600;
    white-space: nowrap;
    background: transparent;

    &.unread {
        color: #0369a1;
        border: 1px solid #0369a1;
    }

    &.read {
        color: #94a3b8;
        border: 1px solid #cbd5e1;
    }
}

.announcement-detail {
    color: #475569;
    line-height: 1.6;
}

.loading-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 3rem;
    gap: 1rem;
    color: #64748b;
}

.empty-state {
    text-align: center;
    padding: 3rem;
    color: #94a3b8;
    font-style: italic;
}

.general-paginator {
    margin-top: 0.5rem;
    padding: 0;

    :deep(.p-paginator) {
        background-color: transparent;
    }
}


/* 宣傳內容樣式 */
:deep(.promo-content) {
    .promo-header {
        font-size: 2.25rem;
        font-weight: 900;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 1rem;

        .icon {
            color: #ef4444;
        }
    }

    .promo-subtitle {
        font-size: 1.5rem;
        font-weight: 600;
        color: #1e293b;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 0.5rem;

        .arrow-bg {
            background: #3b82f6;
            color: white;
            width: 32px;
            height: 32px;
            display: flex;
            align-items: center;
            justify-content: center;
            border-radius: 4px;
            font-size: 1rem;
        }
    }
}

// 瀏覽器外觀設定深色時，強制維持頁面內容、分類標籤、滑入滑出與展開摺疊時原背景色
@media (prefers-color-scheme: dark) {
    .announcements-page {
        color: #334155;
    }

    .mark-all-btn {
        background-color: white !important;
        color: #475569 !important;
        border-color: #cbd5e1 !important;

        &:hover:not(:disabled) {
            background-color: #f1f5f9 !important;
            border-color: #f97316 !important;
            color: #f97316 !important;
        }

        &:disabled {
            color: #94a3b8 !important;
            border-color: #e2e8f0 !important;
        }
    }

    .category-btn {
        background-color: white !important;
        color: #475569 !important;
        border-color: #cbd5e1 !important;

        &:hover {
            background-color: #f1f5f9 !important;
            border-color: #94a3b8 !important;
        }

        &.active {
            background-color: #f97316 !important;
            border-color: #f97316 !important;
            color: white !important;
        }
    }

    .announcement-accordion {
        --p-accordion-panel-border-color: #e2e8f0 !important;
        --p-accordion-header-background: transparent !important;
        --p-accordion-header-hover-background: rgba(0, 0, 0, 0.02) !important;
        --p-accordion-header-active-background: transparent !important;
        --p-accordion-header-active-hover-background: rgba(0, 0, 0, 0.02) !important;
        --p-accordion-header-color: #334155 !important;
        --p-accordion-header-hover-color: #334155 !important;
        --p-accordion-header-active-color: #334155 !important;
        --p-accordion-header-toggle-icon-color: #64748b !important;
        --p-accordion-header-toggle-icon-hover-color: #64748b !important;
        --p-accordion-header-toggle-icon-active-color: #64748b !important;
        --p-accordion-header-toggle-icon-active-hover-color: #64748b !important;
        --p-accordion-content-background: transparent !important;
        --p-accordion-content-color: #475569 !important;
        --p-accordion-content-border-color: transparent !important;

        :deep(.p-accordionpanel) {
            background: transparent !important;
            background-color: transparent !important;
            border-bottom: 1px solid #e2e8f0 !important;

            &:last-child {
                border-bottom: none !important;
            }
        }

        :deep(.p-accordionheader) {
            background: transparent !important;
            background-color: transparent !important;
            color: #334155 !important;

            &:hover {
                background: rgba(0, 0, 0, 0.02) !important;
                background-color: rgba(0, 0, 0, 0.02) !important;
            }
        }

        :deep(.p-accordionpanel:not(.p-accordionpanel-active):not(.p-disabled) > .p-accordionheader:hover) {
            background: rgba(0, 0, 0, 0.02) !important;
            background-color: rgba(0, 0, 0, 0.02) !important;
            color: #334155 !important;
        }

        :deep(.p-accordionpanel:not(.p-disabled).p-accordionpanel-active > .p-accordionheader) {
            background: transparent !important;
            background-color: transparent !important;
            color: #334155 !important;

            &:hover {
                background: rgba(0, 0, 0, 0.02) !important;
                background-color: rgba(0, 0, 0, 0.02) !important;
            }
        }

        :deep(.p-accordionpanel:not(.p-disabled).p-accordionpanel-active > .p-accordionheader:hover) {
            background: rgba(0, 0, 0, 0.02) !important;
            background-color: rgba(0, 0, 0, 0.02) !important;
            color: #334155 !important;
        }

        :deep(.p-accordionheader-toggle-icon) {
            color: #64748b !important;
        }

        :deep(.p-accordioncontent) {
            background: transparent !important;
            border: none !important;
        }

        :deep(.p-accordioncontent-content) {
            background: transparent !important;
            background-color: transparent !important;
            border: none !important;
            color: #475569 !important;
        }
    }

    .announcement-title {
        color: #334155 !important;
    }

    .announcement-detail {
        color: #475569 !important;
    }

    .general-paginator :deep(.p-paginator) {
        background-color: transparent !important;
    }
}
</style>
