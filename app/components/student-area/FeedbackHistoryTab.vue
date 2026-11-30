<template>
    <div class="feedback-history-tab">
        <!-- 頁面標題 -->
        <div class="tab-header">
            <h2 class="tab-title">回報查詢</h2>
        </div>

        <!-- 載入中 -->
        <div v-if="isLoading" class="loading-state">
            <ProgressSpinner style="width: 40px; height: 40px" stroke-width="4" />
        </div>

        <!-- 桌面版表格 -->
        <div v-if="!isLoading && records.length > 0" class="desktop-table">
            <DataTable :value="records" striped-rows class="history-table">
                <Column header="類型" style="width: 12%">
                    <template #body="slotProps">
                        <Tag :value="slotProps.data.type_label"
                            :severity="typeMeta[slotProps.data.type as FeedbackType].severity"
                            :icon="typeMeta[slotProps.data.type as FeedbackType].icon"
                            :data-testid="`feedback-type-${slotProps.data.id}`" />
                    </template>
                </Column>
                <Column header="狀態" style="width: 13%">
                    <template #body="slotProps">
                        <Tag :value="slotProps.data.status_label"
                            :severity="statusTag(slotProps.data.status_label).severity"
                            :class="statusTag(slotProps.data.status_label).class"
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
        <div v-if="!isLoading && records.length > 0" class="mobile-cards">
            <Card v-for="item in records" :key="item.id" class="history-card">
                <template #content>
                    <div class="card-content">
                        <div class="card-header">
                            <div class="card-info">
                                <h3 class="card-title">{{ courseTitle(item) }}</h3>
                                <p class="card-date">{{ formatDisplayDate(item.created_at) }}</p>
                            </div>
                            <div class="card-tags">
                                <Tag :value="item.type_label" :severity="typeMeta[item.type as FeedbackType].severity"
                                    :icon="typeMeta[item.type as FeedbackType].icon" />
                                <Tag :value="item.status_label" :severity="statusTag(item.status_label).severity"
                                    :class="statusTag(item.status_label).class" />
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

        <!-- 空狀態 -->
        <Card v-if="!isLoading && records.length === 0" class="empty-state">
            <template #content>
                <div class="empty-content">
                    <i class="pi pi-flag empty-icon" />
                    <p class="empty-text">尚未送出任何回報</p>
                </div>
            </template>
        </Card>

        <Paginator v-if="totalRecords > 0" v-model:first="firstRecordOffset" :rows="rowsPerPage"
            :total-records="totalRecords" :rows-per-page-options="[10, 20, 50]" class="history-paginator"
            @page="onPageChange" />

        <!-- 字幕回報詳情 -->
        <FeedbackCaptionDialog v-model:visible="captionDialogVisible" :record-id="selectedRecord?.id ?? null"
            :course-title="selectedRecord ? courseTitle(selectedRecord) : ''" />

        <!-- 測驗回報詳情 -->
        <FeedbackQuizDialog v-model:visible="quizDialogVisible" :record-id="selectedRecord?.id ?? null"
            :course-title="selectedRecord ? courseTitle(selectedRecord) : ''" />
    </div>
</template>

<script setup lang="ts">
import FeedbackCaptionDialog from './FeedbackCaptionDialog.vue'
import FeedbackQuizDialog from './FeedbackQuizDialog.vue'
import { useToast } from 'primevue/usetoast'
import { useAuthStore } from '~/stores/auth'
import type { FeedbackListResponse, FeedbackRecord, FeedbackType, PaginatorPageEvent } from '~/types'

/**
 * 回報查詢紀錄列表
 * 呼叫 4.3 回報列表（GET /reports/list，不傳 type），由後端分頁；
 * 後端會連同意見反應（feedback）一併回傳，前端只保留字幕（caption）與題庫（exam）。
 */
const api = useBackendApi()
const authStore = useAuthStore()
const toast = useToast()

/** 類型欄位的標籤顏色與圖示（文字直接顯示後端的 type_label） */
const typeMeta: Record<FeedbackType, { severity: 'info' | 'warn', icon: string }> = {
    caption: { severity: 'info', icon: 'pi pi-comment' },
    exam: { severity: 'warn', icon: 'pi pi-check-square' }
}

/**
 * 狀態標籤顏色，依後端 status_label 精確比對：
 * 處理中為灰色、修正結案為綠色、未修正結案為橘黃色（自訂色見 .status-tag--warn）；其他一律灰色
 */
function statusTag(label: string): { severity: 'secondary' | 'success' | 'warn', class?: string } {
    if (label === '修正結案') return { severity: 'success' }
    if (label === '未修正結案') return { severity: 'warn', class: 'status-tag--warn' }
    return { severity: 'secondary' }
}

const records = ref<FeedbackRecord[]>([])
const totalRecords = ref(0)
const isLoading = ref(true)

// 分頁狀態
const rowsPerPage = ref(10)
const firstRecordOffset = ref(0) // 用於 Paginator 的 v-model:first

// Dialog 狀態
const selectedRecord = ref<FeedbackRecord | null>(null)
const captionDialogVisible = ref(false)
const quizDialogVisible = ref(false)

/** 取得目前頁的回報列表 */
async function fetchRecords() {
    isLoading.value = true
    try {
        const response = await api.get<FeedbackListResponse>('/reports/list', {
            params: {
                student_id: authStore.user?.studentpid || '',
                page: Math.floor(firstRecordOffset.value / rowsPerPage.value) + 1,
                per_page: rowsPerPage.value
            }
        })
        if (!response.data?.success) throw new Error('取得列表失敗')
        records.value = response.data.data.items.filter(item => item.type === 'caption' || item.type === 'exam')
        totalRecords.value = response.data.data.total
    } catch (e) {
        console.warn('取得回報列表失敗:', e)
        toast.add({
            severity: 'error',
            summary: '載入失敗',
            detail: '無法取得回報紀錄，請稍後再試。',
            life: 3000
        })
    } finally {
        isLoading.value = false
    }
}

/** 課程名稱欄位的顯示文字：課程名稱為空時顯示影片編碼 */
function courseTitle(item: FeedbackRecord) {
    return item.course_name || item.video_code || ''
}

/** 格式化日期顯示（後端格式為 YYYY-MM-DD HH:mm:ss，以 T 取代空白確保各瀏覽器可解析） */
function formatDisplayDate(dateStr: string) {
    if (!dateStr) return ''
    const date = new Date(dateStr.replace(' ', 'T'))
    const y = date.getFullYear()
    const m = String(date.getMonth() + 1).padStart(2, '0')
    const d = String(date.getDate()).padStart(2, '0')
    const hh = String(date.getHours()).padStart(2, '0')
    const mm = String(date.getMinutes()).padStart(2, '0')
    return `${y}-${m}-${d} ${hh}:${mm}`
}

function onPageChange(event: PaginatorPageEvent) {
    firstRecordOffset.value = event.first
    rowsPerPage.value = event.rows
    fetchRecords()
}

/** 依回報類型開啟對應的詳情 Dialog */
function openDialog(item: FeedbackRecord) {
    selectedRecord.value = item
    captionDialogVisible.value = item.type === 'caption'
    quizDialogVisible.value = item.type === 'exam'
}

onMounted(fetchRecords)
</script>

<style scoped lang="scss">
.feedback-history-tab {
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

/* 載入狀態 */
.loading-state {
    display: flex;
    justify-content: center;
    padding: 3rem;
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

    .view-btn {
        color: #f97316;
        border-color: #f97316;

        &:hover {
            background: rgba(249, 115, 22, 0.1);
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
                color: #0f172a;
                margin: 0 0 0.25rem 0;
            }

            .card-date {
                font-size: 0.75rem;
                color: #64748b;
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
            color: #f97316;
            border-color: #f97316;

            &:hover {
                background: rgba(249, 115, 22, 0.1);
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
            color: #cbd5e1;
            margin-bottom: 1rem;
        }

        .empty-text {
            color: #64748b;
            margin: 0;
        }
    }
}

:deep(.status-tag--warn) {
    background-color: #ffc107 !important;
    color: #212529 !important;

    .p-tag-label,
    .p-tag-icon {
        color: #212529 !important;
    }
}

@media (prefers-color-scheme: dark) {
    .feedback-history-tab {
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
