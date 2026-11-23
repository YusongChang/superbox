<template>
    <div class="opinion-history-tab">
        <!-- 頁面標題與提交入口 -->
        <div class="tab-header">
            <h2 class="tab-title">問題反應</h2>
            <div class="tab-actions">
                <Button label="提交問題" icon="pi pi-plus" data-testid="opinion-open-submit"
                    @click="submitDialogVisible = true" />
            </div>
        </div>

        <!-- 桌面版表格 -->
        <div v-if="records.length > 0" class="desktop-table">
            <DataTable :value="records" :loading="isLoading" striped-rows class="history-table">
                <Column header="編號" style="width: 14%">
                    <template #body="slotProps">
                        <span class="column-cell-text report-no"
                            :data-testid="`opinion-row-report-no-${slotProps.data.id}`">{{
                                formatReportNo(slotProps.data.report_no) }}</span>
                    </template>
                </Column>
                <Column header="分類" style="width: 18%">
                    <template #body="slotProps">
                        <div class="category-cell" :data-testid="`opinion-row-category-${slotProps.data.id}`">
                            <Tag :value="categoryTagLabel(slotProps.data)" severity="secondary" />
                            <span v-if="resolveSubCategoryLabel(slotProps.data)" class="category-sub">{{
                                resolveSubCategoryLabel(slotProps.data) }}</span>
                        </div>
                    </template>
                </Column>
                <Column header="狀態" style="width: 12%">
                    <template #body="slotProps">
                        <Tag :value="slotProps.data.status_label"
                            :severity="statusTag(slotProps.data.status_label).severity"
                            :class="statusTag(slotProps.data.status_label).class"
                            :data-testid="`opinion-row-status-${slotProps.data.id}`" />
                    </template>
                </Column>
                <Column header="內容" style="width: 24%">
                    <template #body="slotProps">
                        <span class="column-cell-text" :title="slotProps.data.feedback_content"
                            :data-testid="`opinion-row-content-${slotProps.data.id}`">{{ slotProps.data.feedback_content
                            }}</span>
                    </template>
                </Column>
                <Column header="反應時間" style="width: 17%">
                    <template #body="slotProps">
                        <span class="column-cell-text">{{ formatDisplayDate(slotProps.data.created_at) }}</span>
                    </template>
                </Column>
                <Column header="操作" style="width: 15%">
                    <template #body="slotProps">
                        <Button label="詳情" size="small" outlined class="view-btn"
                            :data-testid="`opinion-row-detail-${slotProps.data.id}`" @click="openDetail(slotProps.data)" />
                    </template>
                </Column>
            </DataTable>
        </div>

        <!-- 手機版卡片 -->
        <div v-if="records.length > 0" class="mobile-cards">
            <Card v-for="item in records" :key="item.id" class="history-card">
                <template #content>
                    <div class="card-content">
                        <div class="card-header">
                            <div class="card-info">
                                <h3 class="card-title">{{ formatDisplayDate(item.created_at) }}</h3>
                                <p class="card-report-no">{{ formatReportNo(item.report_no) }}</p>
                            </div>
                            <div class="card-tags">
                                <Tag :value="categoryTagLabel(item)" severity="secondary" />
                                <Tag :value="item.status_label" :severity="statusTag(item.status_label).severity"
                                    :class="statusTag(item.status_label).class" />
                            </div>
                        </div>
                        <div class="card-body">
                            <p v-if="resolveSubCategoryLabel(item)" class="card-sub-category">{{
                                resolveSubCategoryLabel(item) }}</p>
                            <p class="card-content-preview">{{ item.feedback_content }}</p>
                        </div>
                        <div class="card-footer">
                            <div />
                            <Button label="查看詳情" size="small" outlined class="view-btn" @click="openDetail(item)" />
                        </div>
                    </div>
                </template>
            </Card>
        </div>

        <!-- 空狀態 -->
        <Card v-if="!isLoading && records.length === 0" class="empty-state">
            <template #content>
                <div class="empty-content">
                    <i class="pi pi-envelope empty-icon" />
                    <p class="empty-text">尚未提交任何問題</p>
                </div>
            </template>
        </Card>

        <Paginator v-if="totalRecords > 0" v-model:first="firstRecordOffset" :rows="rowsPerPage"
            :total-records="totalRecords" :rows-per-page-options="[10, 20, 50]" class="history-paginator"
            @page="onPageChange" />

        <!-- 問題詳情 -->
        <OpinionDetailDialog v-model:visible="detailDialogVisible" :record-id="selectedRecordId" />

        <!-- 提交問題 -->
        <OpinionSubmitDialog v-model:visible="submitDialogVisible" @submitted="onSubmitted" />
    </div>
</template>

<script setup lang="ts">
import OpinionDetailDialog from './OpinionDetailDialog.vue'
import OpinionSubmitDialog from './OpinionSubmitDialog.vue'
import { useToast } from 'primevue/usetoast'
import { useAuthStore } from '~/stores/auth'
import {
    categoryTagLabel,
    formatReportNo,
    resolveSubCategoryLabel
} from '~/utils/opinionCategories'
import type { OpinionListResponse, OpinionRecord, PaginatorPageEvent } from '~/types'

/**
 * 問題反應紀錄列表
 * 呼叫 4.3 回報列表（GET /reports/list，type=feedback），由後端分頁。
 */
const api = useBackendApi()
const authStore = useAuthStore()
const toast = useToast()

/**
 * 狀態標籤顏色，依後端 status_label 精確比對：
 * 處理中為灰色、修正結案為綠色、未修正結案為橘黃色（自訂色見 .status-tag--warn）；其他一律灰色
 */
function statusTag(label: string): { severity: 'secondary' | 'success' | 'warn', class?: string } {
    if (label === '修正結案') return { severity: 'success' }
    if (label === '未修正結案') return { severity: 'warn', class: 'status-tag--warn' }
    return { severity: 'secondary' }
}

const records = ref<OpinionRecord[]>([])
const totalRecords = ref(0)
const isLoading = ref(true)

// 分頁狀態
const rowsPerPage = ref(10)
const firstRecordOffset = ref(0) // 用於 Paginator 的 v-model:first

// Dialog 狀態
const selectedRecordId = ref<number | null>(null)
const detailDialogVisible = ref(false)
const submitDialogVisible = ref(false)

/** 取得目前頁的問題列表 */
async function fetchRecords() {
    isLoading.value = true
    try {
        const response = await api.get<OpinionListResponse>('/reports/list', {
            params: {
                student_id: authStore.user?.studentpid || '',
                type: 'feedback',
                page: Math.floor(firstRecordOffset.value / rowsPerPage.value) + 1,
                per_page: rowsPerPage.value
            }
        })
        if (!response.data?.success) throw new Error('取得列表失敗')
        records.value = response.data.data.items
        totalRecords.value = response.data.data.total
    } catch (e) {
        console.warn('取得問題反應列表失敗:', e)
        toast.add({
            severity: 'error',
            summary: '載入失敗',
            detail: '無法取得問題紀錄，請稍後再試。',
            life: 3000
        })
    } finally {
        isLoading.value = false
    }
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

function openDetail(item: OpinionRecord) {
    selectedRecordId.value = item.id
    detailDialogVisible.value = true
}

/** 提交成功後回到第一頁並重新取得列表 */
function onSubmitted() {
    firstRecordOffset.value = 0
    fetchRecords()
}

onMounted(fetchRecords)
</script>

<style scoped lang="scss">
.opinion-history-tab {
    .tab-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 0.75rem;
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

        // 外層頁面隱藏標題與說明後，提交按鈕靠右
        .tab-actions {
            margin-left: auto;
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
        word-break: break-word;
        font-size: 15px;
    }

    .report-no {
        font-variant-numeric: tabular-nums;
        color: #475569;
    }

    .category-cell {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 0.25rem;

        .category-sub {
            font-size: 0.8125rem;
            color: #64748b;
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
                margin: 0;
            }

            .card-report-no {
                font-size: 0.8125rem;
                color: #64748b;
                margin: 0.125rem 0 0;
                font-variant-numeric: tabular-nums;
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

    .card-body {
        .card-sub-category {
            font-size: 0.8125rem;
            font-weight: 600;
            color: #475569;
            margin: 0 0 0.25rem;
        }

        .card-content-preview {
            display: -webkit-box;
            -webkit-line-clamp: 2;
            line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
            word-break: break-word;
            font-size: 0.9375rem;
            color: #64748b;
            margin: 0;
            line-height: 1.5;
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
    .opinion-history-tab {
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
