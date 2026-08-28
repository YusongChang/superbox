<template>
    <div class="notifications-page">
        <!-- 頁面標題區塊 -->
        <div class="page-header mb-6">
            <h1 class="text-2xl font-bold text-gray-800">推播通知</h1>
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
                            <Tag v-if="!isRead(notification.id)" value="未讀" severity="info" class="flex-shrink-0" />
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
import { useNotificationCache } from '~/composables/useNotificationCache'

definePageMeta({
    middleware: 'auth'
})

const {
    notifications,
    isSyncing,
    totalRecords,
    isRead,
    markAsRead,
    fetchNotifications,
    loadReadStatus
} = useNotificationCache()

// === 載入狀態 ===
const isLoaded = ref(false)

// === 分頁狀態 ===
const rowsPerPage = ref(20)
const firstRecordOffset = ref(0)

// === Accordion 展開狀態 ===
const expandedPanels = ref<string[]>([])

/**
 * 監聽 Accordion 展開狀態變化，將展開中的通知標記為已讀
 * - deep: true 確保陣列就地修改也能觸發
 * - markAsRead 內部已有防重複標記的判斷，直接遍歷即可
 */
watch(expandedPanels, (newValues) => {
    newValues.forEach(panelValue => {
        const id = Number(panelValue)
        if (!isNaN(id)) {
            markAsRead(id)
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

.notification-accordion {
    border: none !important;

    :deep(.p-accordionpanel) {
        border-bottom: 1px solid #e2e8f0;
        border-top: none;
        border-left: none;
        border-right: none;

        &:last-child {
            border-bottom: none;
        }
    }

    :deep(.p-accordionheader) {
        background: transparent;
        padding: 1rem 1rem;
        border: none;

        &:hover {
            background: rgba(0, 0, 0, 0.02);
        }
    }

    :deep(.p-accordioncontent) {
        background: transparent;
        border: none;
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
</style>