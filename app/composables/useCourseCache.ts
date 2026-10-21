import { ref, type Ref } from 'vue'
import { compressionUtils } from '~/utils/compression'
import { useAuthStore } from '~/stores/auth'
import { useCourseStore } from '~/stores/course'
import { useBackendApi } from '~/composables/useBackendApi'
import { API_TIMEOUT, MAX_BULK_CONCURRENCY } from '~/utils/apiPolicy'
import { allSettledWithLimit } from '~/utils/concurrency'
import type {
  CachedVideoItem,
  CachedCourseItem,
  CourseCacheData,
  ApiCourse,
  ApiSubject,
  ApiVideoItem,
  ApiVideoListResponse
} from '~/types'

const isSyncing: Ref<boolean> = ref(false)

const CACHE_KEY_PREFIX = 'course_cache'

// 獨立的清除函式，不依賴 Vue/Nuxt context
// 遍歷 localStorage 清除所有匹配前綴的項目（處理登出時無法取得帳號的情況）
export const clearCourseCache = () => {
  if (import.meta.client) {
    const keysToRemove: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key && key.includes(CACHE_KEY_PREFIX)) {
        keysToRemove.push(key)
      }
    }
    keysToRemove.forEach(key => localStorage.removeItem(key))
  }
}

let courseSyncPromise: Promise<void> | null = null

export interface UseCourseCacheReturn {
  isSyncing: Ref<boolean>
  checkAndRefreshCache: () => Promise<void>
  getNames: (courseSeq: number | string, videoName: string) => { courseName: string; lesson: string; is_expire: number } | null
  getCourseList: () => CachedCourseItem[]
  getSubjectStringsByKeyword: (keyword: string) => string[]
  getSubjectName: (subjectString: string) => string | null
  getSubjectNameMap: () => Map<string, string>
  getCourseSearchConditionsByKeyword: (keyword: string) => { video_name: string[]; course_seq: number }[]
  clearCache: () => void
}

interface FlatCourseVideoRequest {
  courseSeqStr: string
  courseName: string
  is_expire: number
  payload: {
    studentpid: string
    courseseq: string
    subjectstring: string
  }
}

export const useCourseCache = (): UseCourseCacheReturn => {
  const authStore = useAuthStore()
  const courseStore = useCourseStore()
  const api = useBackendApi() // 若要在這初始化必須將讓 pinia store 調用的功能 export 避免 PrimeVue 元件找不到

  // 動態產生帶帳號前綴的快取鍵名
  const getCacheKey = () => {
    const brand = authStore.website || 'superbox'
    const studentCheck = authStore.user?.check || authStore.user?.studentpid
    return `${brand}_${CACHE_KEY_PREFIX}_${studentCheck}`
  }

  // 1. 檢查與更新快取
  const checkAndRefreshCache = async (): Promise<void> => {
    if (!import.meta.client) return

    const token = authStore.token
    const studentpid = authStore.user?.studentpid
    if (!token || !studentpid) return

    const existingStr = localStorage.getItem(getCacheKey())
    if (existingStr) {
      // 已經有快取，直接返回
      return
    }

    // 若已有同步中的 Promise，共用該 Promise
    if (courseSyncPromise) {
      return courseSyncPromise
    }

    courseSyncPromise = (async () => {
      isSyncing.value = true
      try {
        await fetchAllVideoData(studentpid)
      } finally {
        isSyncing.value = false
        courseSyncPromise = null
      }
    })()

    return courseSyncPromise
  }

  const fetchAllVideoData = async (studentpid: string) => {
    // 記錄同步開始時的 token；排隊中的請求可能在登出後才送出，需據此中止
    const syncToken = authStore.token

    // 確保課程科目列表已載入
    if (!courseStore.courses || courseStore.courses.length === 0) {
      await courseStore.fetchCourses()
    }

    const courses = courseStore.courses || []
    if (courses.length === 0) return

    const courseList: CachedCourseItem[] = courses.map((c: ApiCourse) => ({
      seq: Number(c.CourseSeq),
      name: c.CourseName,
      subjects: (c.Subject || []).map((s: ApiSubject) => ({
        subject_string: s.SubjectString,
        subject_sname: s.SubjectSName
      }))
    }))

    const flatRequests: FlatCourseVideoRequest[] = []

    courses.forEach((c: ApiCourse) => {
      const courseSeqStr = c.CourseSeq
      const courseName = c.CourseName
      const subjects = c.Subject || []

      subjects.forEach((s: ApiSubject) => {
        flatRequests.push({
          courseSeqStr,
          courseName,
          is_expire: s.is_expire ?? 0, // 從科目資料提取過期狀態
          payload: {
            studentpid,
            courseseq: courseSeqStr, // API 規格接受 string
            subjectstring: s.SubjectString // 科目編碼
          }
        })
      })
    })

    if (flatRequests.length === 0) return

    // 並行發送，但同時最多 MAX_BULK_CONCURRENCY 個請求在途，避免首次登入時一次灌爆後端
    const results = await allSettledWithLimit(flatRequests, MAX_BULK_CONCURRENCY, (req) => {
      // 排隊中的請求可能在登出（token 被清空）後才輪到發送，此時不應再呼叫後端
      if (authStore.token !== syncToken) {
        return Promise.reject(new Error('登入狀態已變更，停止同步課程影片清單'))
      }
      return api
        .post<ApiVideoListResponse>('/video-list', req.payload, {
          timeout: API_TIMEOUT.background,
        })
        .then((res) => ({
          req,
          data: res.data,
        }))
    })

    // 同步期間登入狀態已變更（如登出），不寫入快取，避免產生無效的快取 key
    if (authStore.token !== syncToken) return

    const cachedData: CachedVideoItem[] = []

    results.forEach(res => {
      if (res.status === 'fulfilled' && res.value) {
        const item = res.value
        if (item.data?.error_code === 0 && item.data?.VideoS?.Video) {
          const videos = item.data.VideoS.Video
          videos.forEach((v: ApiVideoItem) => {
            cachedData.push({
              course_seq: Number(item.req.courseSeqStr),
              video_name: v.VideoFile,
              course_id: v.CourID || '', // 課堂編碼
              courseName: item.req.courseName, // 課程全名(班級名稱)
              lesson: v.CourName, // 課程中文(課堂名稱)
              total_length: Number(v.VideoLength || 0) * 60, // 分鐘轉秒
              is_expire: item.req.is_expire ?? 0, // 科目過期狀態
            })
          })
        }
      } else if (res.status === 'rejected') {
        console.error('[useCourseCache] 取得科目影片清單失敗:', res.reason)
      }
    })

    // 壓縮並存入 localStorage
    const cacheData: CourseCacheData = {
      videos: cachedData,
      courseList
    }
    compressionUtils.set(getCacheKey(), cacheData)
  }

  // 從快取獲取名稱
  const getNames = (courseSeq: number, videoName: string): { courseName: string, lesson: string, is_expire: number } | null => {
    const data = compressionUtils.get<CourseCacheData | CachedVideoItem[]>(getCacheKey())
    if (!data) return null

    // 處理舊版陣列結構的相容性
    let videos: CachedVideoItem[] = []
    if (Array.isArray(data)) {
      videos = data
    } else {
      videos = data.videos || []
    }

    const found = videos.find(item => item.course_seq === courseSeq && item.video_name === videoName)

    if (found) {
      return {
        courseName: found.courseName,
        lesson: found.lesson,
        is_expire: found.is_expire ?? 0,
      }
    }
    return null
  }

  // 從快取獲取班級列表
  const getCourseList = (): CachedCourseItem[] => {
    const data = compressionUtils.get<CourseCacheData | CachedVideoItem[]>(getCacheKey())
    if (!data || Array.isArray(data)) return []

    return data.courseList || []
  }

  /**
   * 根據中文關鍵字模糊匹配課程名稱，回傳匹配的科目編碼陣列
   * 改為從持久化的快取取得，若暫存缺乏，則回退使用 store 確保功能正常
   */
  const getSubjectStringsByKeyword = (keyword: string): string[] => {
    if (!keyword || !keyword.trim()) return []

    const normalizedKeyword = keyword.trim().toLowerCase()
    const result: string[] = []

    const data = compressionUtils.get<CourseCacheData | CachedVideoItem[]>(getCacheKey())

    // 如果快取存在且為新結構（包含 courseList）
    if (data && !Array.isArray(data) && data.courseList) {
      // 檢查是否有我們補上的 subjects 結構
      const hasSubjects = data.courseList.some(c => c.subjects !== undefined)
      if (hasSubjects) {
        data.courseList.forEach(c => {
          const subjects = c.subjects || []
          subjects.forEach(s => {
            if (s.subject_sname && s.subject_sname.toLowerCase().includes(normalizedKeyword)) {
              if (!result.includes(s.subject_string)) {
                result.push(s.subject_string)
              }
            }
          })
        })
        return result
      }
    }

    // 若快取中缺乏此參數，回退遍歷 courseStore.courses
    const courses = courseStore.courses || []
    courses.forEach((c: ApiCourse) => {
      const subjects = c.Subject || []
      subjects.forEach((s: ApiSubject) => {
        // 模糊比對科目名稱（SubjectSName 格式如 "公民;韓菲"）
        if (s.SubjectSName && s.SubjectSName.toLowerCase().includes(normalizedKeyword)) {
          if (!result.includes(s.SubjectString)) {
            result.push(s.SubjectString)
          }
        }
      })
    })

    return result
  }

  // 以科目編碼查科目名稱（科目問答列表用）；找不到回傳 null
  // 一次讀取快取，建立 科目編碼 → 科目名稱 的對照表
  // 1. 班級列表的 subjects（同一編碼出現在多個班級時取第一筆）
  // 2. 影片檔名前 21 碼 → 課堂名稱前兩個詞（與播放頁組科目標題的方式相同），補上班級列表沒有的編碼
  const getSubjectNameMap = (): Map<string, string> => {
    const map = new Map<string, string>()
    const data = compressionUtils.get<CourseCacheData | CachedVideoItem[]>(getCacheKey())
    if (!data) return map

    const courseList = Array.isArray(data) ? [] : data.courseList || []
    const videos = Array.isArray(data) ? data : data.videos || []

    for (const c of courseList) {
      if (!c) continue
      for (const s of c.subjects || []) {
        if (!s || typeof s.subject_string !== 'string' || typeof s.subject_sname !== 'string') continue
        if (!s.subject_string || map.has(s.subject_string)) continue
        // 與影片推得的名稱同樣把 ; 換成空白並壓縮空白，但不截斷
        const name = s.subject_sname.replace(/;/g, ' ').replace(/\s+/g, ' ').trim()
        if (name) map.set(s.subject_string, name)
      }
    }

    for (const v of videos) {
      if (!v || typeof v.video_name !== 'string' || v.video_name.length < 21) continue
      const key = v.video_name.slice(0, 21)
      if (map.has(key)) continue
      const name = String(v.lesson || '')
        .replace(/;/g, ' ')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .join(' ')
      if (name) map.set(key, name)
    }
    return map
  }

  const getSubjectName = (subjectString: string): string | null =>
    getSubjectNameMap().get(subjectString) ?? null

  /**
   * 根據中文關鍵字模糊匹配快取影片資訊，回傳 AI 問答搜尋條件陣列
   * 比對快取 videos 中的課程中文(課堂名稱)（lesson）或課程全名(班級名稱)（courseName）
   * 回傳 { video_name: string[], course_seq: number } 的陣列
   */
  const getCourseSearchConditionsByKeyword = (keyword: string): { video_name: string[], course_seq: number }[] => {
    if (!keyword || !keyword.trim()) return []

    const normalizedKeyword = keyword.trim().toLowerCase()
    const data = compressionUtils.get<CourseCacheData | CachedVideoItem[]>(getCacheKey())
    if (!data) return []

    let videos: CachedVideoItem[] = []
    if (Array.isArray(data)) {
      videos = data
    } else {
      videos = data.videos || []
    }

    const map = new Map<number, Set<string>>()

    videos.forEach(item => {
      const lessonMatch = item.lesson && item.lesson.toLowerCase().includes(normalizedKeyword)
      const courseNameMatch = item.courseName && item.courseName.toLowerCase().includes(normalizedKeyword)

      if (lessonMatch || courseNameMatch) {
        if (item.video_name) {
          if (!map.has(item.course_seq)) {
            map.set(item.course_seq, new Set<string>())
          }
          map.get(item.course_seq)!.add(item.video_name)
        }
      }
    })

    const result: { video_name: string[], course_seq: number }[] = []
    map.forEach((videoSet, courseSeq) => {
      result.push({
        video_name: Array.from(videoSet),
        course_seq: courseSeq
      })
    })

    return result
  }

  return {
    isSyncing,
    checkAndRefreshCache,
    getNames,
    getCourseList,
    getSubjectStringsByKeyword,
    getSubjectName,
    getSubjectNameMap,
    getCourseSearchConditionsByKeyword,
    clearCache: clearCourseCache
  }
}