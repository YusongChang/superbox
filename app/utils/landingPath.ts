import { useCourseStore } from '~/stores/course'
import { useCurrentSubjectStore, playerPathOf } from '~/stores/currentSubject'

/** 沒有可看的科目（或課程清單取不到）時的落點：課程列表 */
export const LANDING_FALLBACK = '/myCourses'

/**
 * 決定登入後（或已登入開根路徑時）要進入的頁面
 *
 * 順序：
 * 1. 課程清單尚未載入就先載入；載入失敗、發生例外或清單為空，回到課程列表。
 * 2. 這台電腦記得的當前科目仍在清單內且未過期，進該科目的看課頁。
 * 3. 否則依課程清單與各班級科目的順序，進第一個未過期的科目。
 * 4. 全部過期則回到課程列表。
 *
 * 這裡只決定路徑，不寫入 currentSubjectStore；進入看課頁後由 current-subject 外掛記錄。
 */
export async function resolveLandingPath(): Promise<string> {
  try {
    const courseStore = useCourseStore()
    const currentSubjectStore = useCurrentSubjectStore()

    if (!courseStore.hasFetched) {
      await courseStore.fetchCourses()
    }

    if (courseStore.error || courseStore.courses.length === 0) return LANDING_FALLBACK

    const remembered = currentSubjectStore.currentSubject
    if (currentSubjectStore.hasCurrent && remembered !== null && remembered.is_expire !== 1) {
      return playerPathOf(currentSubjectStore.classId, currentSubjectStore.subjectId)
    }

    for (const course of courseStore.courses) {
      const subject = course.Subject?.find((s) => s.is_expire !== 1)
      if (subject) return playerPathOf(course.CourseSeq, subject.SubjectString)
    }

    return LANDING_FALLBACK
  } catch {
    return LANDING_FALLBACK
  }
}
