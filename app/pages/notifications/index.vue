<template>
    <div class="notifications-page">
        <!-- 頁面標題區塊 -->
        <div class="page-header mb-6 flex items-center justify-between">
            <h1 class="text-2xl font-bold text-gray-800">推播通知</h1>
            <button
                type="button" data-testid="notif-mark-all" class="mark-all-btn"
                :disabled="!isLoaded || unreadCount === 0" @click="markAllAsRead">
                全部標為已讀
            </button>
        </div>

        <!-- 載入中狀態 -->
        <div v-if="!isLoaded || isSyncing" class="loading-state">
            <ProgressSpinner stroke-width="4" />
            <p>載入中...</p>
        </div>

        <!-- 通知列表 (Accordion) -->
        <div v-else-if="notifications.length > 0">
            <Accordion v-model:value="expandedPanels" multiple class="notification-accordion">
                <AccordionPanel
                    v-for="notification in notifications" :key="notification.id"
                    :value="String(notification.id)">
                    <AccordionHeader>
                        <div class="flex items-center gap-3 text-left w-full">
                            <!-- 狀態 Badge -->
                            <Tag
                                v-if="!isRead(notification)" value="未讀"
                                :severity="isPrivateNotification(notification) ? 'warn' : 'info'"
                                class="flex-shrink-0" />
                            <Tag v-else value="已讀" severity="secondary" class="flex-shrink-0" />
                            <!-- 標題 -->
                            <span class="notification-title">{{ notification.title }}</span>
                        </div>
                    </AccordionHeader>
                    <AccordionContent>
                        <div class="notification-detail">
                            <div class="text-gray-400 text-sm mb-3">{{ notification.created_at }}</div>
                            <div class="text-gray-700 leading-relaxed whitespace-pre-wrap">{{ notification.body }}</div>
                        </div>
                    </AccordionContent>
                </AccordionPanel>
            </Accordion>

            <!-- 分頁器 -->
            <Paginator
                v-if="totalRecords > 0" v-model:first="firstRecordOffset" :rows="rowsPerPage"
                :total-records="totalRecords" :rows-per-page-options="[10, 20, 50]" class="notification-paginator"
                @page="onPageChange" />
        </div>

        <!-- 空狀態 (API 回傳空值才顯示) -->
        <div v-else-if="isLoaded" class="empty-state">
            暫無推播通知
        </div>
    </div>
</template>

<script setup lang="ts">
import { useNotificationCache, isPrivateNotification } from '~/composables/useNotificationCache'

definePageMeta({
    middleware: 'auth'
})

const {
    notifications,
    isSyncing,
    totalRecords,
    isRead,
    markAsRead,
    markMultipleAsRead,
    fetchNotifications,
    loadReadStatus,
    syncCloudReads
} = useNotificationCache()

// === 載入狀態 ===
const isLoaded = ref(false)

// === 分頁狀態 ===
const rowsPerPage = ref(20)
const firstRecordOffset = ref(0)

// === Accordion 展開狀態 ===
const expandedPanels = ref<string[]>([])

/** 未讀通知數 */
const unreadCount = computed(() => {
    return notifications.value.filter(n => !isRead(n)).length
})

/** 全部標為已讀（限流批次送出，各筆獨立回滾；一般推播與私訊推播各用正確的 type 與 ID） */
const markAllAsRead = () => {
    markMultipleAsRead(notifications.value)
}

/**
 * 監聽 Accordion 展開狀態變化，將展開中的通知標記為已讀
 * - deep: true 確保陣列就地修改也能觸發
 * - 面板值是列表項目的 id，需找回對應項目才能依其種類（一般推播／私訊推播）標記
 * - markAsRead 內部已有防重複標記的判斷，直接遍歷即可
 */
watch(expandedPanels, (newValues) => {
    newValues.forEach(panelValue => {
        const item = notifications.value.find(n => String(n.id) === panelValue)
        if (item) {
            markAsRead(item)
        }
    })
}, { deep: true })

/**
 * 分頁切換事件
 */
const onPageChange = (event: { first: number; rows: number; page: number }) => {
    firstRecordOffset.value = event.first
    rowsPerPage.value = event.rows
    const page = event.page + 1 // Paginator 的 page 是從 0 開始的，API 需要從 1 開始
    expandedPanels.value = [] // 切換頁碼時收合所有面板
    fetchNotifications(page, rowsPerPage.value)
}

// === 初始化 ===
onMounted(async () => {
    loadReadStatus()
    syncCloudReads?.()
    await fetchNotifications(1, rowsPerPage.value)
    isLoaded.value = true
})
</script>

<style scoped lang="scss">
.notifications-page {
    max-width: 1400px;
    margin: 0 auto;
    width: 100%;
    padding: 2rem;

    @media (max-width: 768px) {
        padding: 1rem;
    }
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

.notification-accordion {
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

    :deep(.p-tag) {
        border: 1px solid currentColor;
    }
}

.notification-title {
    color: #334155;
    font-weight: 500;
}

.notification-detail {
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

.notification-paginator {
    margin-top: 0.5rem;
    padding: 0;

    :deep(.p-paginator) {
        background-color: transparent;
    }
}

// 瀏覽器外觀設定深色時，強制維持頁面內容、滑入滑出與展開摺疊時原背景色
@media (prefers-color-scheme: dark) {
    .notifications-page {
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

    .notification-accordion {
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

    .notification-title {
        color: #334155 !important;
    }

    .notification-detail {
        color: #475569 !important;
    }

    .notification-paginator :deep(.p-paginator) {
        background-color: transparent !important;
    }
}
</style>
