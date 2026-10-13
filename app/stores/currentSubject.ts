import { defineStore } from 'pinia'
import type { ApiCourse, ApiSubject } from '~/types'
import { useCourseStore } from '~/stores/course'

/**
 * 當前課程 / 科目 Store（凍結契約）
 *
 * 記錄學員目前選定的班級（CourseSeq）與科目（SubjectString），
 * 供頂部列的「當前課程 / 當前科目」選單與側邊欄「觀看課程」使用。
 *
 * - 唯一的寫入時機：進入看課頁（/courses/:classId/:id）時呼叫 setCurrent。
 * - 頂部列選單切換科目時一律以 router.push(playerPathOf(...)) 導頁，
 *   不直接改這裡的狀態，讓網址保持為唯一事實來源。
 * - 班級與科目資料一律來自 courseStore.courses（/course/list），此處不存副本。
 */
export const useCurrentSubjectStore = defineStore('currentSubject', () => {
    /** 班級選課序（ApiCourse.CourseSeq） */
    const classId = ref('')

    /** 科目代碼（ApiSubject.SubjectString） */
    const subjectId = ref('')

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
    }

    function clear() {
        classId.value = ''
        subjectId.value = ''
    }

    return {
        classId,
        subjectId,
        currentCourse,
        currentSubject,
        hasCurrent,
        playerPath,
        setCurrent,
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
