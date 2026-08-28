<template>
    <div class="student-area-page">
        <!-- 頁面標題區塊 -->
        <div class="page-header">
            <Button
                icon="pi pi-arrow-left" label="返回上一頁" variant="text" severity="info" class="px-0"
                @click="router.back()" />
        </div>

        <!-- Tab 導覽 -->
        <div class="tabs-wrapper">
            <!-- 區域同步遮罩 -->
            <div v-if="!isCacheReady || isProgressSyncing || isCourseSyncing || isFavoriteSyncing" class="local-sync-mask">
                <ProgressSpinner style="width: 50px; height: 50px" stroke-width="4" />
                <p class="sync-text">獲取資料中請稍後...</p>
            </div>

            <Tabs v-if="isCacheReady" :value="activeTab" class="student-tabs" @update:value="handleTabChange">
                <TabList>
                    <Tab value="diagnosis">
                        <i class="pi pi-chart-bar mr-2"/>
                        <span class="tab-label">學習診斷</span>
                    </Tab>
                    <Tab value="watch-history">
                        <i class="pi pi-history mr-2"/>
                        <span class="tab-label">觀看紀錄</span>
                    </Tab>
                    <Tab value="saved-courses">
                        <i class="pi pi-heart mr-2"/>
                        <span class="tab-label">收藏課程</span>
                    </Tab>
                    <Tab value="ai-history">
                        <i class="pi pi-comments mr-2"/>
                        <span class="tab-label">AI 助教</span>
                    </Tab>
                    <Tab value="quiz-history">
                        <i class="pi pi-check-square mr-2"/>
                        <span class="tab-label">隨堂測驗</span>
                    </Tab>
                    <Tab value="my-notes">
                        <i class="pi pi-pencil mr-2"/>
                        <span class="tab-label">我的筆記</span>
                    </Tab>
                </TabList>
                <TabPanels>
                    <TabPanel value="diagnosis">
                        <DiagnosisTab />
                    </TabPanel>
                    <TabPanel value="watch-history">
                        <WatchHistoryTab />
                    </TabPanel>
                    <TabPanel value="saved-courses">
                        <SavedCoursesTab />
                    </TabPanel>
                    <TabPanel value="ai-history">
                        <AiHistoryTab />
                    </TabPanel>
                    <TabPanel value="quiz-history">
                        <QuizHistoryTab />
                    </TabPanel>
                    <TabPanel value="my-notes">
                        <MyNotesTab />
                    </TabPanel>
                </TabPanels>
            </Tabs>
        </div>
    </div>
</template>

<script setup lang="ts">
import type { StudentAreaTab } from '~/types/student-area'
import DiagnosisTab from '~/components/student-area/DiagnosisTab.vue'
import WatchHistoryTab from '~/components/student-area/WatchHistoryTab.vue'
import SavedCoursesTab from '~/components/student-area/SavedCoursesTab.vue'
import AiHistoryTab from '~/components/student-area/AiHistoryTab.vue'
import QuizHistoryTab from '~/components/student-area/QuizHistoryTab.vue'
import MyNotesTab from '~/components/student-area/MyNotesTab.vue'
import { useCourseCache } from '~/composables/useCourseCache'
import { useFavoriteCache } from '~/composables/useFavoriteCache'
import { useProgressCache } from '~/composables/useProgressCache'

definePageMeta({
    middleware: 'auth'
})

const route = useRoute()
const router = useRouter()

// 從 URL query 取得預設 Tab，預設為 diagnosis
const activeTab = ref<StudentAreaTab>((route.query.tab as StudentAreaTab) || 'diagnosis')

// 監聽 Tab 變化，同步更新 URL
const handleTabChange = (value: string | number) => {
    activeTab.value = value as StudentAreaTab
    router.replace({ query: { tab: value } })
}

// 監聽 route 變化（例如從導覽列直接進入）
watch(() => route.query.tab, (newTab) => {
    if (newTab && newTab !== activeTab.value) {
        activeTab.value = newTab as StudentAreaTab
    }
})

// 快取狀態與同步
const courseCache = useCourseCache()
const favoriteCache = useFavoriteCache()
const progressCache = useProgressCache()
const { isProgressSyncing } = progressCache
const { isSyncing: isCourseSyncing } = courseCache
const { isSyncing: isFavoriteSyncing } = favoriteCache

const isCacheReady = ref(false)

onMounted(async () => {
    try {
        await Promise.all([
            courseCache.checkAndRefreshCache(),
            favoriteCache.checkAndRefreshCache(),
            progressCache.checkAndRefreshCache()
        ])
    } finally {
        isCacheReady.value = true
    }
})

</script>

<style scoped lang="scss">
.student-area-page {
    max-width: 1400px;
    margin: 0 auto;
    width: 100%;
    overflow-x: hidden;
}

.page-header {
    margin-bottom: 1.5rem;
}

.tabs-wrapper {
    position: relative;
    min-height: 400px;
}

// 區域同步遮罩
.local-sync-mask {
    position: absolute;
    inset: 0;
    z-index: 100;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1rem;
    background-color: rgba(255, 255, 255, 0.85);
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
    border-radius: 0.5rem;

    .sync-text {
        color: #64748b;
        font-size: 0.95rem;
        font-weight: 500;
        margin: 0;
    }
}

.student-tabs {
    background: white;
    border-radius: 0.5rem;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
    overflow: hidden;
    max-width: 100%;

    :deep(.p-tablist) {
        background-color: #f8fafc;
        border-bottom: 1px solid #e2e8f0;
        overflow-x: auto;
        overflow-y: hidden;
        max-width: 100%;

        // 隱藏滾動條但保留滾動功能
        scrollbar-width: none;
        -ms-overflow-style: none;

        &::-webkit-scrollbar {
            display: none;
        }
    }

    :deep(.p-tab) {
        padding: 1rem 1.25rem;
        font-weight: 500;
        color: #64748b;
        border: none;
        background: transparent;
        transition: all 0.2s;

        &:hover {
            color: #f97316;
            background: rgba(249, 115, 22, 0.05);
        }

        &[data-p-active="true"] {
            color: #f97316;
            background: white;
        }

        .tab-label {
            @media (max-width: 768px) {
                display: none;
            }
        }

        i {
            font-size: 1rem;

            @media (max-width: 768px) {
                margin-right: 0 !important;
            }
        }
    }

    :deep(.p-tabpanel) {
        padding: 1.5rem;

        @media (max-width: 640px) {
            padding: 1rem;
        }

        @media (max-width: 480px) {
            padding: 0.75rem;
        }

        @media (max-width: 400px) {
            padding: 0.5rem;
        }
    }

    :deep(.p-tablist-active-bar) {
        background-color: #f97316;
    }
}
</style>