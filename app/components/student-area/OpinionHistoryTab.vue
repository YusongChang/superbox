<template>
    <div class="opinion-history-tab">
        <!-- 頁面標題與提交入口 -->
        <div class="tab-header">
            <h2 class="tab-title">意見反映紀錄</h2>
            <p class="tab-description">您提交的意見與處理狀態</p>
            <div class="tab-actions">
                <Button label="提交意見" icon="pi pi-plus" data-testid="opinion-open-submit"
                    @click="submitDialogVisible = true" />
            </div>
        </div>

        <!-- 桌面版表格 -->
        <div v-if="pagedRecords.length > 0" class="desktop-table">
            <DataTable :value="pagedRecords" striped-rows class="history-table">
                <Column header="類型" style="width: 12%">
                    <template #body="slotProps">
                        <Tag :value="typeMeta[slotProps.data.type as OpinionType].label"
                            :severity="typeMeta[slotProps.data.type as OpinionType].severity"
                            :icon="typeMeta[slotProps.data.type as OpinionType].icon"
                            :data-testid="`opinion-type-${slotProps.data.id}`" />
                    </template>
                </Column>
                <Column header="狀態" style="width: 13%">
                    <template #body="slotProps">
                        <Tag :value="statusMeta[slotProps.data.status as FeedbackStatus].label"
                            :severity="statusMeta[slotProps.data.status as FeedbackStatus].severity"
                            :class="statusMeta[slotProps.data.status as FeedbackStatus].class"
                            :data-testid="`opinion-status-${slotProps.data.id}`" />
                    </template>
                </Column>
                <Column header="內容" style="width: 40%">
                    <template #body="slotProps">
                        <span class="column-cell-text" :title="slotProps.data.content"
                            :data-testid="`opinion-content-${slotProps.data.id}`">{{ slotProps.data.content }}</span>
                    </template>
                </Column>
                <Column header="反映時間" style="width: 20%">
                    <template #body="slotProps">
                        <span class="column-cell-text">{{ formatDisplayDate(slotProps.data.created_at) }}</span>
                    </template>
                </Column>
                <Column header="操作" style="width: 15%">
                    <template #body="slotProps">
                        <Button label="詳情" size="small" outlined class="view-btn"
                            :data-testid="`opinion-detail-${slotProps.data.id}`" @click="openDetail(slotProps.data)" />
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
                                <h3 class="card-title">{{ formatDisplayDate(item.created_at) }}</h3>
                            </div>
                            <div class="card-tags">
                                <Tag :value="typeMeta[item.type].label" :severity="typeMeta[item.type].severity"
                                    :icon="typeMeta[item.type].icon" />
                                <Tag :value="statusMeta[item.status].label" :severity="statusMeta[item.status].severity"
                                    :class="statusMeta[item.status].class" />
                            </div>
                        </div>
                        <div class="card-body">
                            <p class="card-content-preview">{{ item.content }}</p>
                        </div>
                        <div class="card-footer">
                            <div />
                            <Button label="查看詳情" size="small" outlined class="view-btn" @click="openDetail(item)" />
                        </div>
                    </div>
                </template>
            </Card>
        </div>

        <Paginator v-if="totalRecords > 0" v-model:first="firstRecordOffset" :rows="rowsPerPage"
            :total-records="totalRecords" :rows-per-page-options="[10, 20, 50]" class="history-paginator"
            @page="onPageChange" />

        <!-- 空狀態 -->
        <Card v-if="records.length === 0" class="empty-state">
            <template #content>
                <div class="empty-content">
                    <i class="pi pi-envelope empty-icon" />
                    <p class="empty-text">尚未提交任何意見</p>
                </div>
            </template>
        </Card>

        <!-- 意見詳情 -->
        <OpinionDetailDialog v-model:visible="detailDialogVisible" :detail="selectedRecord" />

        <!-- 提交意見 -->
        <OpinionSubmitDialog v-model:visible="submitDialogVisible" @submit="addOpinion" />
    </div>
</template>

<script setup lang="ts">
import OpinionDetailDialog from './OpinionDetailDialog.vue'
import OpinionSubmitDialog from './OpinionSubmitDialog.vue'
import { useToast } from 'primevue/usetoast'
import { MOCK_OPINION_RECORDS } from '~/constants/opinionMock'
import type { FeedbackStatus, OpinionRecord, OpinionType, PaginatorPageEvent } from '~/types'

/**
 * 意見反映紀錄列表
 * 目前使用展示用假資料；新提交的意見只存在畫面上（重新整理後消失），
 * 後端 API 就緒後改為送出並重新取得列表。
 */
const toast = useToast()

/** 類型欄位的標籤呈現（目前只有「其它」） */
const typeMeta: Record<OpinionType, { label: string, severity: 'secondary', icon: string }> = {
    other: { label: '其它', severity: 'secondary', icon: 'pi pi-envelope' }
}

/** 狀態欄位的標籤呈現：處理中為橘黃色（自訂色見 .status-tag--processing）、已處理為綠色 */
const statusMeta: Record<FeedbackStatus, { label: string, severity: 'warn' | 'success', class?: string }> = {
    processing: { label: '處理中', severity: 'warn', class: 'status-tag--processing' },
    resolved: { label: '已處理', severity: 'success' }
}

const records = ref<OpinionRecord[]>([...MOCK_OPINION_RECORDS])

// 分頁狀態
const rowsPerPage = ref(10)
const firstRecordOffset = ref(0) // 用於 Paginator 的 v-model:first

// Dialog 狀態
const selectedRecord = ref<OpinionRecord | null>(null)
const detailDialogVisible = ref(false)
const submitDialogVisible = ref(false)

/** 總筆數 */
const totalRecords = computed(() => records.value.length)

/** 前端分頁後的資料 */
const pagedRecords = computed(() => {
    const start = firstRecordOffset.value
    return records.value.slice(start, start + rowsPerPage.value)
})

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

function onPageChange(event: PaginatorPageEvent) {
    firstRecordOffset.value = event.first
    rowsPerPage.value = event.rows
}

function openDetail(item: OpinionRecord) {
    selectedRecord.value = item
    detailDialogVisible.value = true
}

/** 新增一筆意見（狀態為處理中），放在列表最前面 */
function addOpinion(content: string) {
    records.value.unshift({
        id: `op-${Date.now()}`,
        type: 'other',
        status: 'processing',
        content,
        created_at: new Date().toISOString()
    })
    firstRecordOffset.value = 0
    toast.add({
        severity: 'success',
        summary: '意見已送出',
        detail: '感謝您的意見，我們會盡快處理。',
        life: 3000
    })
}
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
            color: var(--c-text);
            margin: 0 0 0.25rem 0;
        }

        .tab-description {
            font-size: 0.875rem;
            color: var(--c-text-2);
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
        word-break: break-word;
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
                color: var(--c-text);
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

    .card-body {
        .card-content-preview {
            display: -webkit-box;
            -webkit-line-clamp: 2;
            line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
            word-break: break-word;
            font-size: 0.9375rem;
            color: var(--c-text-2);
            margin: 0;
            line-height: 1.5;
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
