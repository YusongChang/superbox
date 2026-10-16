import { defineStore } from 'pinia'
import type { ApiCourse, ApiSubject } from '~/types'
import { useCourseStore } from '~/stores/course'

/**
 * 當前課程 / 科目 Store（凍結契約）
 *
 * 記錄學員目前選定的班級（CourseSeq）與科目（SubjectString），
 * 供頂部列的「當前課程 / 當前科目」選單與側邊欄「觀看課程」使用。
 *
 * - 寫入時機有兩處：進入看課頁（/courses/:classId/:id）時由路由同步外掛呼叫 setCurrent；
 *   在 SUBJECT_SWITCH_STAY_ROUTES 的頁面（觀看紀錄、我的收藏、學習報告）由頂部列選單呼叫 setCurrent。
 * - 其他頁面的頂部列選單切換科目時以 router.push(playerPathOf(...)) 導頁，
 *   不直接改這裡的狀態，讓網址保持為唯一事實來源。
 * - 頂部列選單選班級時，直接切到該班第一個未過期的科目（導頁，或在上述頁面呼叫 setCurrent）；
 *   科目全部過期或沒有科目的班級不可選。
 * - selectedClassId 是頂部列選單目前選中的班級；selectClass 只改它、不改 classId / subjectId，
 *   學習報告用它決定要看哪個班級。不持久化，初始值與 classId 同步。
 * - 班級與科目資料一律來自 courseStore.courses（/course/list），此處不存副本。
 */
export const useCurrentSubjectStore = defineStore('currentSubject', () => {
    /** 班級選課序（ApiCourse.CourseSeq） */
    const classId = ref('')

    /** 科目代碼（ApiSubject.SubjectString） */
    const subjectId = ref('')

    /** 頂部列選單目前選中的班級（CourseSeq）；不持久化 */
    const selectedClassId = ref(classId.value)

    // 還原持久化狀態（外掛直接寫入 state）或直接改 classId 時也同步
    watch(classId, (value) => {
        selectedClassId.value = value
    }, { flush: 'sync' })

    const courseStore = useCourseStore()

    /** 當前班級；課程清單尚未載入或找不到時為 null */
    const currentCourse = computed<ApiCourse | null>(() =>
        courseStore.courses.find((c) => String(c.CourseSeq) === classId.value) ?? null,
    )

    /** 當前科目；找不到時為 null */
    const currentSubject = computed<ApiSubject | null>(() =>
        currentCourse.value?.Subject?.find((s) => s.SubjectString === subjectId.value) ?? null,
    )

    /** 是否已選定科目 */
    const hasCurrent = computed(() => classId.value !== '' && subjectId.value !== '')

    /**
     * 當前科目的看課頁路徑；尚未選定時回到我的課程
     * 課程清單成功載入後，若找不到這個科目（已下架，或同一台電腦換了帳號）
     * 或科目已過期，同樣回到我的課程，不導向進不去的看課頁。
     * 清單載入失敗時無從判斷，維持原本記住的路徑。
     */
    const playerPath = computed(() => {
        if (!hasCurrent.value) return '/myCourses'
        if (courseStore.hasFetched && !courseStore.error) {
            if (currentSubject.value === null || currentSubject.value.is_expire === 1) return '/myCourses'
        }
        return playerPathOf(classId.value, subjectId.value)
    })

    function setCurrent(newClassId: string | number, newSubjectId: string) {
        classId.value = String(newClassId)
        subjectId.value = newSubjectId
        selectedClassId.value = classId.value
    }

    /** 只更新選單選中的班級，不改變當前班級與科目 */
    function selectClass(newClassId: string | number) {
        selectedClassId.value = String(newClassId)
    }

    function clear() {
        classId.value = ''
        subjectId.value = ''
        selectedClassId.value = ''
    }

    return {
        classId,
        subjectId,
        selectedClassId,
        currentCourse,
        currentSubject,
        hasCurrent,
        playerPath,
        setCurrent,
        selectClass,
        clear,
    }
}, {
    persist: {
        pick: ['classId', 'subjectId'],
        storage: piniaPluginPersistedstate.localStorage(),
    },
})

/**
 * 組出看課頁路徑
 * 路由格式：/courses/{CourseSeq}/{SubjectString}
 */
export function playerPathOf(classId: string | number, subjectId: string): string {
    return `/courses/${classId}/${subjectId}`
}
