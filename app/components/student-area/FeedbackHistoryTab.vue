<template>
    <div class="feedback-history-tab">
        <!-- 頁面標題 -->
        <div class="tab-header">
            <h2 class="tab-title">問題回饋紀錄</h2>
            <p class="tab-description">您送出的字幕問題回報與測驗答案疑義回報</p>
        </div>

        <!-- 日期與關鍵字篩選器（暫時停用）
        <DateRangeFilter :filtered-count="filteredRecords.length" @filter="handleFilter" />
        -->
        <!-- 桌面版表格 -->
        <div v-if="pagedRecords.length > 0" class="desktop-table">
            <DataTable :value="pagedRecords" striped-rows class="history-table">
                <Column header="類型" style="width: 12%">
                    <template #body="slotProps">
                        <Tag :value="typeMeta[slotProps.data.type as FeedbackType].label"
                            :severity="typeMeta[slotProps.data.type as FeedbackType].severity"
                            :icon="typeMeta[slotProps.data.type as FeedbackType].icon"
                            :data-testid="`feedback-type-${slotProps.data.id}`" />
                    </template>
                </Column>
                <Column header="狀態" style="width: 13%">
                    <template #body="slotProps">
                        <Tag :value="statusMeta[slotProps.data.status as FeedbackStatus].label"
                            :severity="statusMeta[slotProps.data.status as FeedbackStatus].severity"
                            :class="statusMeta[slotProps.data.status as FeedbackStatus].class"
                            :data-testid="`feedback-status-${slotProps.data.id}`" />
                    </template>
                </Column>
                <Column header="課程名稱" style="width: 35%">
                    <template #body="slotProps">
                        <span class="column-cell-text">{{ courseTitle(slotProps.data) }}</span>
                    </template>
                </Column>
                <Column header="回報時間" style="width: 25%">
                    <template #body="slotProps">
                        <span class="column-cell-text">{{ formatDisplayDate(slotProps.data.created_at) }}</span>
                    </template>
                </Column>
                <Column header="操作" style="width: 15%">
                    <template #body="slotProps">
                        <Button label="詳情" size="small" outlined class="view-btn"
                            :data-testid="`feedback-detail-${slotProps.data.id}`" @click="openDialog(slotProps.data)" />
                    </template>
                </Column>
            </DataTable>
        </div>

        <!-- 手機版卡片 -->
        <div v-if="pagedRecords.length > 0" class="mobile-cards">
            <Card v-for="item in pagedRecords" :key="item.id" class="history-card">
                <template #content>
                    <div class="card-content">
                        <div class="card-header">
                            <div class="card-info">
                                <h3 class="card-title">{{ courseTitle(item) }}</h3>
                                <p class="card-date">{{ formatDisplayDate(item.created_at) }}</p>
                            </div>
                            <div class="card-tags">
                                <Tag :value="typeMeta[item.type].label" :severity="typeMeta[item.type].severity"
                                    :icon="typeMeta[item.type].icon" />
                                <Tag :value="statusMeta[item.status].label" :severity="statusMeta[item.status].severity"
                                    :class="statusMeta[item.status].class" />
                            </div>
                        </div>
                        <div class="card-footer">
                            <div />
                            <Button label="查看詳情" size="small" outlined class="view-btn" @click="openDialog(item)" />
                        </div>
                    </div>
                </template>
            </Card>
        </div>

        <Paginator v-if="totalRecords > 0" v-model:first="firstRecordOffset" :rows="rowsPerPage"
            :total-records="totalRecords" :rows-per-page-options="[10, 20, 50]" class="history-paginator"
            @page="onPageChange" />

        <!-- 空狀態 -->
        <Card v-if="filteredRecords.length === 0" class="empty-state">
            <template #content>
                <div class="empty-content">
                    <i class="pi pi-flag empty-icon" />
                    <p class="empty-text">沒有符合條件的問題回饋紀錄</p>
                </div>
            </template>
        </Card>

        <!-- 字幕回報詳情 -->
        <FeedbackCaptionDialog v-model:visible="captionDialogVisible"
            :detail="selectedRecord?.caption_detail ?? null"
            :course-title="selectedRecord ? courseTitle(selectedRecord) : ''" />

        <!-- 測驗回報詳情 -->
        <FeedbackQuizDialog v-model:visible="quizDialogVisible"
            :detail="selectedRecord?.quiz_detail ?? null"
            :course-title="selectedRecord ? courseTitle(selectedRecord) : ''" />
    </div>
</template>

<script setup lang="ts">
// import DateRangeFilter from './DateRangeFilter.vue' // 篩選器暫時停用
import FeedbackCaptionDialog from './FeedbackCaptionDialog.vue'
import FeedbackQuizDialog from './FeedbackQuizDialog.vue'
import { MOCK_FEEDBACK_RECORDS } from '~/constants/feedbackMock'
import type { FeedbackRecord, FeedbackStatus, FeedbackType, PaginatorPageEvent } from '~/types'

/**
 * 問題回饋紀錄列表
 * 目前使用展示用假資料；日期與關鍵字（課程名稱）篩選、分頁皆在前端處理。
 */

/** 類型欄位的標籤呈現 */
const typeMeta: Record<FeedbackType, { label: string, severity: 'info' | 'warn', icon: string }> = {
    caption: { label: '字幕', severity: 'info', icon: 'pi pi-comment' },
    quiz: { label: '測驗', severity: 'warn', icon: 'pi pi-check-square' }
}

/** 狀態欄位的標籤呈現：處理中為橘黃色（自訂色見 .status-tag--processing）、已處理為綠色 */
const statusMeta: Record<FeedbackStatus, { label: string, severity: 'warn' | 'success', class?: string }> = {
    processing: { label: '處理中', severity: 'warn', class: 'status-tag--processing' },
    resolved: { label: '已處理', severity: 'success' }
}

const records = ref<FeedbackRecord[]>(MOCK_FEEDBACK_RECORDS)

// 分頁狀態
const rowsPerPage = ref(10)
const firstRecordOffset = ref(0) // 用於 Paginator 的 v-model:first

// 篩選狀態
const startDate = ref<Date | null>(null)
const endDate = ref<Date | null>(null)
const currentKeyword = ref('')

// Dialog 狀態
const selectedRecord = ref<FeedbackRecord | null>(null)
const captionDialogVisible = ref(false)
const quizDialogVisible = ref(false)

/** 取日期的「日」（去掉時分秒），供日期區間比較 */
const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())

/** 日期、關鍵字篩選後的資料 */
const filteredRecords = computed(() => {
    const keyword = currentKeyword.value.trim().toLowerCase()

    return records.value.filter((item) => {
        if (keyword && !courseTitle(item).toLowerCase().includes(keyword)) return false

        const itemDay = startOfDay(new Date(item.created_at))
        if (startDate.value && itemDay < startOfDay(startDate.value)) return false
        if (endDate.value && itemDay > startOfDay(endDate.value)) return false
        return true
    })
})

/** 總筆數 (篩選後) */
const totalRecords = computed(() => filteredRecords.value.length)

/** 前端分頁後的資料 */
const pagedRecords = computed(() => {
    const start = firstRecordOffset.value
    return filteredRecords.value.slice(start, start + rowsPerPage.value)
})

/** 課程名稱欄位的顯示文字：課程 — 單元 */
function courseTitle(item: FeedbackRecord) {
    return `${item.course_name} — ${item.lesson_title}`
}

/** 格式化日期顯示 */
function formatDisplayDate(dateStr: string) {
    if (!dateStr) return ''
    const date = new Date(dateStr)
    const y = date.getFullYear()
    const m = String(date.getMonth() + 1).padStart(2, '0')
    const d = String(date.getDate()).padStart(2, '0')
    const hh = String(date.getHours()).padStart(2, '0')
    const mm = String(date.getMinutes()).padStart(2, '0')
    return `${y}-${m}-${d} ${hh}:${mm}`
}

function handleFilter(start: Date | null, end: Date | null, keyword: string = '') {
    startDate.value = start
    endDate.value = end
    currentKeyword.value = keyword
    // 篩選條件改變時回到第一頁
    firstRecordOffset.value = 0
}

function onPageChange(event: PaginatorPageEvent) {
    firstRecordOffset.value = event.first
    rowsPerPage.value = event.rows
}

/** 依回報類型開啟對應的詳情 Dialog */
function openDialog(item: FeedbackRecord) {
    selectedRecord.value = item
    captionDialogVisible.value = item.type === 'caption'
    quizDialogVisible.value = item.type === 'quiz'
}
</script>

<style scoped lang="scss">
.feedback-history-tab {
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

.history-paginator {
    margin-top: 0.5rem;
    background: transparent;
    padding: 0;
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

    .view-btn {
        color: var(--c-primary);
        border-color: var(--c-primary);

        &:hover {
            background: rgba(var(--c-primary-rgb), 0.1);
        }
    }

    .column-cell-text {
        display: -webkit-box;
        -webkit-line-clamp: 2;
        line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        font-size: 15px;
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
        gap: 1rem;
    }

    .card-header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 0.75rem;

        .card-info {
            flex: 1;

            .card-title {
                font-size: 1rem;
                font-weight: 600;
                color: var(--c-text);
                margin: 0 0 0.25rem 0;
            }

            .card-date {
                font-size: 0.75rem;
                color: var(--c-text-2);
                margin: 0;
            }
        }

        .card-tags {
            display: flex;
            flex-direction: column;
            align-items: flex-end;
            gap: 0.375rem;
            flex-shrink: 0;
        }
    }

    .card-footer {
        display: flex;
        justify-content: space-between;
        align-items: center;

        .view-btn {
            color: var(--c-primary);
            border-color: var(--c-primary);

            &:hover {
                background: rgba(var(--c-primary-rgb), 0.1);
            }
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

:deep(.status-tag--processing) {
    background-color: #ffc107 !important;
    color: #212529 !important;

    .p-tag-label,
    .p-tag-icon {
        color: #212529 !important;
    }
}
</style>
