import { defineStore } from 'pinia'
import type { ApiCourse, CourseListResponse } from '~/types'

/**
 * 判斷指定科目是否已過期
 *
 * 在課程清單中以 CourseSeq 找出班級，再以 SubjectString 找出科目，
 * 僅當科目存在且 is_expire === 1 時回傳 true。
 * 班級或科目找不到、課程清單為空等無法判定的情況一律回傳 false（放行）。
 *
 * @param courses 課程清單
 * @param courseSeq 班級選課序
 * @param subjectString 科目代碼
 * @returns 科目已過期時為 true，其餘為 false
 */
export function isSubjectExpired(
    courses: ApiCourse[],
    courseSeq: string | number,
    subjectString: string,
): boolean {
    const course = courses.find((c) => String(c.CourseSeq) === String(courseSeq))
    const subject = course?.Subject?.find((s) => s.SubjectString === subjectString)
    return subject?.is_expire === 1
}

/**
 * 課程資料 Store (API 版本)
 *
 * 負責管理課程資料的取得與狀態。
 * 透過串接後端 API 取得課程列表，取代原有的 window.name 傳輸方式。
 */
export const useCourseStore = defineStore('course', () => {
    /** 課程清單 */
    const courses = ref<ApiCourse[]>([])

    /** 載入狀態 */
    const isLoading = ref(false)

    /** 是否已執行過初始載入 */
    const hasFetched = ref(false)

    /** 錯誤訊息 */
    const error = ref<string | null>(null)

    /** 當前選擇的影片編碼 (不放在 URL 傳遞，改用 store) */
    const activeVideoFile = ref<string>('')

    /** 進行中的請求 Promise，用於併發呼叫共享 */
    let _fetchPromise: Promise<void> | null = null

    /**
     * 從 API 取得課程科目列表
     * URL: https://[品牌].aivod.com.tw/backend/api/course/list
     * Method: POST
     *
     * 使用共享 Promise 模式：多個併發呼叫者會等待同一個請求完成，
     * 確保 await fetchCourses() 返回時資料一定已就緒，且不會發出重複 API 請求。
     */
    async function fetchCourses(): Promise<void> {
        if (!import.meta.client) return

        // 如果已經有資料，不重複抓取
        if (courses.value.length > 0) return

        // 如果已有進行中的請求，共享同一個 Promise
        if (_fetchPromise) return _fetchPromise

        _fetchPromise = _doFetchCourses()
        try {
            await _fetchPromise
        } finally {
            _fetchPromise = null
        }
    }

    /** 實際執行 API 請求的內部函式 */
    async function _doFetchCourses(): Promise<void> {
        isLoading.value = true
        error.value = null

        try {
            const api = useBackendApi() // 內部 lazy load 避免 PrimeVue 未被載入而出錯
            const response = await api.post<CourseListResponse>('/course/list')
            const data = response.data

            if (data.error_code === 0 && data.course_data?.Course) {
                courses.value = data.course_data.Course
            } else {
                error.value = '取得課程資料失敗'
                courses.value = []
                console.warn('[CourseStore] API 回應錯誤:', data.message)
            }
        } catch (e: unknown) {
            error.value = '取得課程資料時發生錯誤'
            courses.value = []
            console.error('[CourseStore] 取得課程資料失敗:', e)
        } finally {
            isLoading.value = false
            hasFetched.value = true
        }
    }

    /**
     * 清除課程資料
     */
    function clearCourseData() {
        courses.value = []
        error.value = null
        hasFetched.value = false
        activeVideoFile.value = ''
    }

    function setActiveVideoFile(videoFile: string) {
        activeVideoFile.value = videoFile
    }

    return {
        courses,
        isLoading,
        hasFetched,
        error,
        activeVideoFile,
        fetchCourses,
        clearCourseData,
        setActiveVideoFile
    }
}, {
    persist: {
        pick: ['activeVideoFile'],
        storage: import.meta.client ? localStorage : undefined
    }
})