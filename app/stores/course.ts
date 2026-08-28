import { defineStore } from 'pinia'
import type { ApiCourse } from '~/types'

/**
 * 課程科目列表 API 回應介面
 */
interface CourseListResponse {
    error_code: number
    message: string
    course_data?: {
        Replycode: string
        Depcode: string
        Branch: string
        Name: string
        Course: ApiCourse[]
    }
    errors?: Record<string, string[]>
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
                error.value = data.message || '取得課程資料失敗'
                courses.value = []
                console.warn('[CourseStore] API 回應錯誤:', data.message)
            }
        } catch (e: any) {
            error.value = e.response?.data?.message || '取得課程資料時發生錯誤'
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