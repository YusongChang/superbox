<template>
    <div class="myCourses">

        <!-- 載入中狀態 -->
        <div v-if="courseStore.isLoading || !courseStore.hasFetched" class="loading-state">
            <ProgressSpinner style="width: 50px; height: 50px" />
            <p class="loading-text">正在載入課程資料...</p>
        </div>

        <!-- 錯誤狀態 -->
        <div v-else-if="courseStore.error" class="empty-state">
            <div class="empty-card">
                <i class="pi pi-exclamation-triangle empty-icon" style="color: var(--c-warning);" />
                <h3 class="empty-title">載入失敗</h3>
                <p class="empty-desc">{{ courseStore.error }}</p>
                <Button label="重新載入" icon="pi pi-refresh" severity="secondary" class="mt-3"
                    @click="courseStore.fetchCourses()" />
            </div>
        </div>

        <!-- 無資料狀態 -->
        <div v-else-if="classes.length === 0" class="empty-state">
            <div class="empty-card">
                <i class="pi pi-book empty-icon" />
                <h3 class="empty-title">尚無班級</h3>
                <p class="empty-desc">您目前尚未加入任何班級</p>
            </div>
        </div>

        <!-- 班級列表 -->
        <template v-else>
            <ClassList :classes="classes" />
        </template>
    </div>
</template>

<script setup lang="ts">
import type { Class, ApiCourse } from '~/types'
import ClassList from '~/components/myCourses/ClassList.vue'
import { useCourseStore } from '~/stores/course'

definePageMeta({
    middleware: 'auth'
})

const courseStore = useCourseStore()

/**
 * 進入 myCourses 時透過 API 取得課程資料
 */
onMounted(async () => {
    await courseStore.fetchCourses()
})

/**
 * 將 API 回傳的課程資料轉換為 ClassList 元件所需的 Class[] 格式
 */
const classes = computed<Class[]>(() => {
    const list = courseStore.courses || []
    return list.map((c: ApiCourse) => ({
        id: c.CourseSeq, // 班級選課序
        title: c.CourseName, // 課程全名
        expiryDate: '', // 課程結束日期
        subjects: c.Subject, // 科目列表
    }))
})
</script>

<style scoped lang="scss">
.myCourses {
    max-width: 100%;
    margin: 0 auto;
    width: 100%;
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
}

.loading-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 1.5rem 0 3rem 0;

    .loading-text {
        margin-top: 1rem;
        color: var(--c-text-2);
        font-size: 0.95rem;
    }
}

.empty-state {
    display: flex;
    justify-content: center;
    padding: 1.5rem 0 2rem 0;

    .empty-card {
        text-align: center;
        padding: 3rem;
        background: var(--c-surface);
        border-radius: 12px;
        box-shadow: var(--sh-md);
        width: 100%;
        max-width: 400px;
    }

    .empty-icon {
        font-size: 3rem;
        color: var(--c-text-muted);
        margin-bottom: 1rem;
    }

    .empty-title {
        font-size: 1.25rem;
        font-weight: 600;
        margin: 0 0 0.5rem 0;
        color: var(--c-text);
    }

    .empty-desc {
        color: var(--c-text-2);
        margin: 0;
    }
}
</style>