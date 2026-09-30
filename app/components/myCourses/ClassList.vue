<template>
    <div class="class-dashboard flex flex-col w-full">
        <!-- Tab Buttons 切換班級 -->
        <div class="mb-6 flex flex-wrap gap-3 max-md:justify-center md:justify-start">
            <button
                v-for="classItem in classes"
                :key="classItem.id"
                :class="[
                    'rounded-full px-6 py-2.5 text-sm font-semibold transition-all',
                    selectedClassId === classItem.id
                        ? 'bg-gradient-to-r from-orange-500 to-orange-600 text-white shadow-lg shadow-orange-200 hover:shadow-xl'
                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                ]"
                @click="selectClass(classItem.id)"
            >
                {{ classItem.title }}
            </button>
        </div>

        <!-- 置頂公告 -->
        <template v-if="pinnedAnnouncements.length > 0">
            <div class="announcement-section mb-6 rounded-xl bg-gradient-to-br from-orange-50/50 to-amber-50/30 p-4 shadow-sm ring-1 ring-orange-100/30">
                <div
                    v-for="ann in pinnedAnnouncements"
                    :key="ann.id"
                    class="announcement-bulletin-board flex items-start gap-3 py-3"
                    :class="getSeverity(ann)"
                >
                    <div class="announcement-icon-box flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg shadow-md text-white">
                        <i class="pi pi-exclamation-circle text-sm" />
                    </div>
                    <div>
                        <h3 class="text-xs font-bold announcement-header">{{ ann.category_name }}</h3>
                        <p class="mt-1 text-xs leading-relaxed announcement-content" v-html="ann.content" />
                    </div>
                </div>
            </div>
        </template>

        <!-- 選中班級的科目內容 -->
        <div v-if="selectedClass" class="class-content">
            <!-- 空狀態 -->
            <div v-if="subjectCourses.length === 0" class="empty-state">
                <i class="pi pi-inbox empty-icon" />
                <p>此班級尚無科目</p>
            </div>

            <!-- 科目卡片列表 -->
            <div v-else class="course-grid mb-8">
                <CourseCard
                    v-for="course in subjectCourses"
                    :key="course.id"
                    :course="course"
                    @click="handleCourseClick(course)"
                />
            </div>
        </div>

        <!-- 廣告輪播 -->
        <AdCarousel />
    </div>
</template>

<script setup lang="ts">
import type { Class, Course, ApiSubject, AnnouncementItem, AnnouncementListResponse } from '~/types'
import CourseCard from './CourseCard.vue'
import AdCarousel from './AdCarousel.vue'
import { useBackendApi } from '~/composables/useBackendApi'
import { API_TIMEOUT } from '~/utils/apiPolicy'

const props = defineProps<{
    classes: Class[]
}>()

const api = useBackendApi()

// === 置頂公告狀態 ===
const pinnedAnnouncements = ref<AnnouncementItem[]>([])
const loadingPinned = ref(false)

/** 置頂公告快取：跨頁面保留 5 分鐘，避免每次進入課程列表都重抓 */
const PINNED_CACHE_MS = 5 * 60 * 1000
const pinnedCache = useState<{ list: AnnouncementItem[]; fetchedAt: number } | null>(
    'pinned-announcements-cache',
    () => null,
)

/**
 * 取得置頂公告（5 分鐘內重用快取）
 */
const fetchPinnedAnnouncements = async () => {
    if (pinnedCache.value && Date.now() - pinnedCache.value.fetchedAt < PINNED_CACHE_MS) {
        pinnedAnnouncements.value = pinnedCache.value.list
        return
    }

    loadingPinned.value = true
    try {
        const payload: Record<string, unknown> = {
            isTop: 1,
            per_page: 1
        }
        const response = await api.post<AnnouncementListResponse>('/announcements/list', payload, {
            timeout: API_TIMEOUT.background,
        })
        if (response.data.success) {
            pinnedAnnouncements.value = response.data.data.list
            pinnedCache.value = { list: response.data.data.list, fetchedAt: Date.now() }
        }
    } catch (error: unknown) {
        console.error('取得置頂公告失敗:', error)
        pinnedAnnouncements.value = []
    } finally {
        loadingPinned.value = false
    }
}

/**
 * 根據公告分類取得嚴重程度
 */
const getSeverity = (ann: AnnouncementItem): string => {
    if (ann.category === 4) return 'danger'
    if (ann.is_top === 1) {
        const severityMap: Record<number, string> = {
            1: 'info',
            2: 'warn',
            3: 'success'
        }
        return severityMap[ann.category] || 'info'
    }
    return 'info'
}

/**
 * 根據嚴重程度取得對應圖示
 */
const getIcon = (severity: string): string => {
    switch (severity) {
        case 'danger': return 'pi-exclamation-triangle'
        case 'warn': return 'pi-exclamation-circle'
        case 'success': return 'pi-check-circle'
        default: return 'pi-info-circle'
    }
}

// 初始化：自動選擇第一個班級
const selectedClassId = ref<string | null>(null)

/**
 * 取得選中的班級
 */
const selectedClass = computed(() =>
    props.classes.find((c: Class) => c.id === selectedClassId.value)
)

/**
 * 從選中班級的 subjects 陣列轉換為 Course[] 格式
 * 資料來源為 cookie 中的班級資料，無需呼叫 API
 */
const subjectCourses = computed<Course[]>(() => {
    if (!selectedClass.value?.subjects) return []
    return selectedClass.value.subjects.map((s: ApiSubject) => ({
        id: s.SubjectString, // 科目代碼
        classId: selectedClass.value!.id, // courseSeq 班級選課序
        title: s.SubjectSName.split(';')[0] || s.SubjectSName,
        instructor: s.SubjectSName.split(';')[1] || '',
        progress: 0,
        durationMinutes: 0,
        is_expire: s.is_expire ?? 0,
    }))
})

/**
 * 選擇班級
 */
const selectClass = (classId: string) => {
    if (selectedClassId.value === classId) return
    selectedClassId.value = classId
}

/**
 * 點擊課程進入課程頁面
 * 路由格式：/courses/{courseseq}/{subjectstring}
 */
const handleCourseClick = async (course: Course) => {
    if (!course?.id || !course?.classId) return
    // 過期科目不允許進入課程
    if (course.is_expire === 1) return

    // 使用 navigateTo 並處理潛在錯誤
    try {
        await navigateTo(`/courses/${course.classId}/${course.id}`)
    } catch (err) {
        console.error('導覽失敗:', err)
    }
}

// 初始化
onMounted(async () => {
    await fetchPinnedAnnouncements()
})

// 班級選擇監聽
watch(() => props.classes, (newClasses: any) => {
    if (newClasses.length > 0 && !selectedClassId.value) {
        selectClass(newClasses[0]!.id)
    }
}, { immediate: true })
</script>

<style scoped lang="scss">
.class-dashboard {
    display: flex;
    flex-direction: column;
}

.announcement-bulletin-board {
    width: 100%;
    transition: all 0.3s ease;

    .announcement-header {
        color: #2D2D2D;
    }

    .announcement-content {
        color: #6B6B6B;
    }

    &.info {
        border-color: #bae6fd;
        --tw-ring-color: #bae6fd;

        .announcement-icon-box {
            background: linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%);
        }
    }

    &.warn {
        border-color: #fde68a;
        --tw-ring-color: #fde68a;

        .announcement-icon-box {
            background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%);
        }
    }

    &.success {
        border-color: #bbf7d0;
        --tw-ring-color: #bbf7d0;

        .announcement-icon-box {
            background: linear-gradient(135deg, #22c55e 0%, #16a34a 100%);
        }
    }

    &.danger {
        border-color: #fecaca;
        --tw-ring-color: #fecaca;

        .announcement-icon-box {
            background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%);
        }
    }
}

/* 課程卡片網格恢復為之前的 auto-fill 彈性排列 */
.course-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    gap: 1.5rem;
}

.class-content {
    animation: fadeIn 0.3s ease-out;
}

.loading-state {
    display: flex;
    justify-content: center;
    padding: 3rem;
}

.empty-state {
    text-align: center;
    padding: 3rem;
    color: #9ca3af;
    background: #f9fafb;
    border-radius: 8px;
    border: 1px dashed #e5e7eb;

    .empty-icon {
        font-size: 2rem;
        margin-bottom: 1rem;
    }

    p {
        margin: 0;
    }
}

@keyframes fadeIn {
    from {
        opacity: 0;
        transform: translateY(5px);
    }

    to {
        opacity: 1;
        transform: translateY(0);
    }
}
</style>