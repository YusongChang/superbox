<template>
    <div class="notification-detail-page">
        <!-- 頁面標題區塊 -->
        <div class="page-header mb-6">
            <h1 class="text-2xl font-bold text-gray-800">推播通知</h1>
        </div>

        <div class="back-button mb-4">
            <Button
icon="pi pi-arrow-left" label="返回列表" variant="text" severity="secondary"
                class="px-0" @click="router.push('/notifications')" />
        </div>

        <div v-if="notification" class="notification-content bg-white rounded-lg border border-gray-200 p-6 md:p-8">
            <div class="flex items-center gap-3 mb-6">
                <!-- 狀態 Badge -->
                <span
v-if="notification.status === 'unread'"
                    class="inline-block px-2 py-1 text-xs font-medium text-white bg-gray-300 rounded">
                    未讀
                </span>
                <span v-else class="inline-block px-2 py-1 text-xs font-medium text-white bg-gray-400 rounded">
                    已讀
                </span>
                <span class="text-gray-400 text-sm">{{ notification.createdAt }}</span>
            </div>

            <!-- 完整內容 -->
            <div class="content text-gray-700 leading-relaxed whitespace-pre-wrap">
                {{ notification.content }}
            </div>
        </div>

        <div v-else class="loading-state text-center py-12 text-gray-500">
            載入中...
        </div>
    </div>
</template>

<script setup lang="ts">
import type { NotificationItem } from '~/types'

definePageMeta({
    middleware: 'auth'
})

const route = useRoute()
const router = useRouter()
const notificationId = Number(route.params.id)

// 模擬獲取特定 ID 的通知資料
const notification = ref<NotificationItem | null>(null)

// 模擬資料 (Mock Data) - 在實際應用中應從 API 獲取
const mockNotifications: NotificationItem[] = [
    {
        id: 1,
        title: '推播測試',
        status: 'unread',
        preview: '測試訊息',
        content: '測試中',
        createdAt: '2026-04-07 18:45:50'
    }
]

onMounted(() => {
    // 模擬 API 請求延遲
    setTimeout(() => {
        notification.value = mockNotifications.find(n => n.id === notificationId) || null
    }, 100)
})
</script>

<style scoped lang="scss">
.notification-detail-page {
    max-width: 1400px;
    margin: 0 auto;
    width: 100%;
    padding: 2rem;

    @media (max-width: 768px) {
        padding: 1rem;
    }
}

@media (prefers-color-scheme: dark) {
    .notification-content {
        background-color: white !important;
        border-color: #e5e7eb !important;

        .content {
            color: #374151 !important;
        }
    }
}
</style>