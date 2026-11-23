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
            <Tabs :value="activeTab" class="student-tabs" @update:value="handleTabChange">
                <TabList>
                    <Tab v-for="tab in tabs" :key="tab.value" :value="tab.value">
                        <i :class="['pi', tab.icon, 'mr-2']"/>
                        <span class="tab-label">{{ tab.label }}</span>
                    </Tab>
                </TabList>
                <TabPanels>
                    <TabPanel v-for="tab in tabs" :key="tab.value" :value="tab.value">
                        <!-- 只掛載造訪過的分頁：進入頁面時只發出目前分頁的 API，切換後保留狀態不重複載入 -->
                        <template v-if="visitedTabs.includes(tab.value)">
                            <!-- 需要課程資料的分頁，等資料就緒才掛載；其他分頁不受影響 -->
                            <div v-if="!isTabReady(tab)" class="panel-loading">
                                <ProgressSpinner style="width: 50px; height: 50px" stroke-width="4" />
                                <p class="sync-text">獲取資料中請稍後...</p>
                            </div>
                            <component :is="tab.component" v-else />
                        </template>
                    </TabPanel>
                </TabPanels>
            </Tabs>
        </div>
    </div>
</template>

<script setup lang="ts">
import type { Component } from 'vue'
import type { StudentAreaTab } from '~/types'
import DiagnosisTab from '~/components/student-area/DiagnosisTab.vue'
import WatchHistoryTab from '~/components/student-area/WatchHistoryTab.vue'
import SavedCoursesTab from '~/components/student-area/SavedCoursesTab.vue'
import AiHistoryTab from '~/components/student-area/AiHistoryTab.vue'
import QuizHistoryTab from '~/components/student-area/QuizHistoryTab.vue'
import MyNotesTab from '~/components/student-area/MyNotesTab.vue'
import FeedbackHistoryTab from '~/components/student-area/FeedbackHistoryTab.vue'
import OpinionHistoryTab from '~/components/student-area/OpinionHistoryTab.vue'
import { useCourseCache } from '~/composables/useCourseCache'
import { useFavoriteCache } from '~/composables/useFavoriteCache'
import { useProgressCache } from '~/composables/useProgressCache'
import { useCourseStore } from '~/stores/course'

definePageMeta({
    middleware: 'auth'
})

const route = useRoute()
const router = useRouter()

// 分頁設定：needs 表示該分頁掛載前要等哪種課程資料
// - 'courseList'：只需班級清單，課程列表 API 回來即可（學習診斷）
// - 'courseCache'：需要課堂名稱，要等所有科目的影片清單同步完成
type TabNeeds = 'courseList' | 'courseCache' | null
const tabs: { value: StudentAreaTab; label: string; icon: string; component: Component; needs: TabNeeds }[] = [
    { value: 'diagnosis', label: '學習診斷', icon: 'pi-chart-bar', component: DiagnosisTab, needs: 'courseList' },
    { value: 'watch-history', label: '觀看紀錄', icon: 'pi-history', component: WatchHistoryTab, needs: 'courseCache' },
    { value: 'saved-courses', label: '收藏課程', icon: 'pi-heart', component: SavedCoursesTab, needs: 'courseCache' },
    { value: 'ai-history', label: 'AI 助教', icon: 'pi-comments', component: AiHistoryTab, needs: 'courseCache' },
    { value: 'quiz-history', label: '隨堂測驗', icon: 'pi-check-square', component: QuizHistoryTab, needs: 'courseCache' },
    { value: 'my-notes', label: '我的筆記', icon: 'pi-pencil', component: MyNotesTab, needs: 'courseCache' },
    { value: 'feedback-history', label: '回報查詢', icon: 'pi-exclamation-circle', component: FeedbackHistoryTab, needs: null },
    { value: 'opinions', label: '問題反應', icon: 'pi-envelope', component: OpinionHistoryTab, needs: null }
]

// 從 URL query 取得預設 Tab，預設為 diagnosis
const activeTab = ref<StudentAreaTab>((route.query.tab as StudentAreaTab) || 'diagnosis')

// 已造訪過的分頁（才會掛載其內容）
const visitedTabs = ref<StudentAreaTab[]>([activeTab.value])
const markVisited = (tab: StudentAreaTab) => {
    if (!visitedTabs.value.includes(tab)) visitedTabs.value.push(tab)
}

// 監聽 Tab 變化，同步更新 URL
const handleTabChange = (value: string | number) => {
    activeTab.value = value as StudentAreaTab
    markVisited(activeTab.value)
    router.replace({ query: { tab: value } })
}

// 監聽 route 變化（例如從導覽列直接進入）
watch(() => route.query.tab, (newTab) => {
    if (newTab && newTab !== activeTab.value) {
        activeTab.value = newTab as StudentAreaTab
        markVisited(activeTab.value)
    }
})

// 快取同步
// 只有課程資料會擋住分頁內容，且依分頁需求分成兩段（見 tabs 的 needs）。
// 收藏、播放紀錄快取在背景同步：播放進度是響應式資料，抵達後畫面會自動更新，不需要整頁等待。
const courseStore = useCourseStore()
const courseCache = useCourseCache()
const favoriteCache = useFavoriteCache()
const progressCache = useProgressCache()

const isCourseListReady = ref(false)
const isCourseCacheReady = ref(false)

const isTabReady = (tab: { needs: TabNeeds }): boolean => {
    if (tab.needs === 'courseList') return isCourseListReady.value
    if (tab.needs === 'courseCache') return isCourseCacheReady.value
    return true
}

onMounted(async () => {
    const background = [favoriteCache.checkAndRefreshCache(), progressCache.checkAndRefreshCache()]
    background.forEach((p) => p.catch((e: unknown) => console.error('[student-area] 背景快取同步失敗:', e)))

    // 班級清單已可從快取或 store 取得（例如重新整理且已有快取）時不再請求。
    // courseStore 未持久化 courses，重新整理後為空；若無條件呼叫 fetchCourses 會多打一次 /course/list
    if (courseCache.getCourseList().length > 0) {
        isCourseListReady.value = true
    } else {
        // 首次同步時，課程快取同步也會呼叫 fetchCourses；store 共用同一個 Promise，不會重複送出
        courseStore.fetchCourses()
            .catch((e: unknown) => console.error('[student-area] 取得課程列表失敗:', e))
            .finally(() => { isCourseListReady.value = true })
    }

    try {
        await courseCache.checkAndRefreshCache()
    } finally {
        // 快取同步完成時課程列表必定已處理完（成功或失敗）
        isCourseListReady.value = true
        isCourseCacheReady.value = true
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

// 分頁內容等待課程快取時的載入畫面
.panel-loading {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1rem;
    min-height: 400px;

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

    --p-tabs-tabpanel-background: #ffffff;
    --p-tabs-tabpanel-color: #334155;
    --p-card-background: #ffffff;
    --p-card-color: #334155;
    --p-content-background: #ffffff;
    --p-content-color: #334155;
    --p-datatable-background: #ffffff;
    --p-datatable-header-cell-background: #f8fafc;
    --p-datatable-header-cell-color: #334155;
    --p-datatable-row-background: #ffffff;
    --p-datatable-row-color: #334155;
    --p-datatable-row-striped-background: #f8fafc;
    --p-paginator-background: #ffffff;
    --p-paginator-color: #334155;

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

    :deep(.p-tabpanels) {
        background: white !important;
        background-color: white !important;
        color: #334155;
    }

    :deep(.p-tabpanel) {
        background: white !important;
        background-color: white !important;
        color: #334155;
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

    // 瀏覽器外觀設定深色時，強制維持分頁與內容區塊白色背景
    @media (prefers-color-scheme: dark) {
        background: white !important;
        background-color: white !important;
        --p-tabs-tabpanel-background: #ffffff !important;
        --p-tabs-tabpanel-color: #334155 !important;
        --p-card-background: #ffffff !important;
        --p-card-color: #334155 !important;
        --p-content-background: #ffffff !important;
        --p-content-color: #334155 !important;
        --p-datatable-background: #ffffff !important;
        --p-datatable-header-cell-background: #f8fafc !important;
        --p-datatable-header-cell-color: #334155 !important;
        --p-datatable-row-background: #ffffff !important;
        --p-datatable-row-color: #334155 !important;
        --p-datatable-row-striped-background: #f8fafc !important;
        --p-paginator-background: #ffffff !important;
        --p-paginator-color: #334155 !important;

        :deep(.p-tablist) {
            background-color: #f8fafc !important;
            border-bottom: 1px solid #e2e8f0 !important;
        }

        :deep(.p-tab) {
            color: #64748b !important;
            background: transparent !important;

            &:hover {
                color: #f97316 !important;
                background: rgba(249, 115, 22, 0.05) !important;
            }

            &[data-p-active="true"] {
                color: #f97316 !important;
                background: white !important;
            }
        }

        :deep(.p-tabpanels) {
            background: white !important;
            background-color: white !important;
            color: #334155 !important;
        }

        :deep(.p-tabpanel) {
            background: white !important;
            background-color: white !important;
            color: #334155 !important;
        }

        :deep(.p-card) {
            background: white !important;
            background-color: white !important;
            color: #334155 !important;
        }

        :deep(.p-datatable) {
            background: white !important;
            background-color: white !important;
        }

        :deep(.p-datatable-thead > tr > th) {
            background: #f8fafc !important;
            background-color: #f8fafc !important;
            color: #475569 !important;
        }

        :deep(.p-datatable-tbody > tr) {
            background: white !important;
            background-color: white !important;
            color: #475569 !important;

            &:hover {
                background: #f8fafc !important;
            }
        }

        :deep(.p-datatable-tbody > tr.p-datatable-row-striped) {
            background: #f8fafc !important;
            background-color: #f8fafc !important;
        }

        :deep(.p-paginator) {
            background: transparent !important;
            background-color: transparent !important;
        }
    }
}
</style>
