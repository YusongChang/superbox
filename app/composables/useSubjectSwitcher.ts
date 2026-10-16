import { useCourseStore } from '~/stores/course'
import { playerPathOf, useCurrentSubjectStore } from '~/stores/currentSubject'
import type { ApiCourse } from '~/types'

export interface SwitcherOption {
  label: string
  value: string
  disabled?: boolean
}

/** 在這些頁面切換科目時留在原頁，只更新當前科目（不導向看課頁） */
export const SUBJECT_SWITCH_STAY_ROUTES: readonly string[] = ['/watch-history', '/favorites', '/learning-report']

/** 班級底下第一個未過期的科目（規則與 landingPath.ts 相同）；沒有時為 undefined */
function firstOpenSubject(course: ApiCourse) {
  return course.Subject?.find((s) => s.is_expire !== 1)
}

/**
 * 頂部列「當前課程 / 當前科目」選單的選項與導頁邏輯
 * 選項一律由 courseStore.courses 即時計算；選班級時立即切到該班第一個未過期的科目，
 * 切換科目時導向看課頁，由看課頁的路由同步外掛（current-subject.client.ts）寫入 store。
 * 沒有未過期科目的班級會被停用，不能選。選到已是當前的班級時不動作，保留目前科目。
 * 例外：目前在 SUBJECT_SWITCH_STAY_ROUTES 的頁面（觀看紀錄、我的收藏、學習報告）時留在原頁，
 * 直接呼叫 setCurrent 更新 store，由該頁依 store 重新載入。
 */
export function useSubjectSwitcher() {
  const router = useRouter()
  const route = useRoute()
  const courseStore = useCourseStore()
  const currentSubjectStore = useCurrentSubjectStore()

  /** 選單目前選中的班級；存在 store 裡，換頁後仍保留，只選班級不會改變當前科目 */
  const selectedClassId = computed<string>({
    get: () => currentSubjectStore.selectedClassId,
    set: (value) => currentSubjectStore.selectClass(value),
  })

  const courseOptions = computed<SwitcherOption[]>(() =>
    courseStore.courses.map((course) => ({
      label: course.CourseName,
      value: String(course.CourseSeq),
      disabled: !firstOpenSubject(course),
    })),
  )

  /** 選中班級底下的科目；班級失效或不存在時為空陣列 */
  const subjectOptions = computed<SwitcherOption[]>(() => {
    const course = courseStore.courses.find((c) => String(c.CourseSeq) === selectedClassId.value)
    if (!course) return []
    return (course.Subject ?? []).map((subject) => ({
      label: subject.SubjectSName,
      value: subject.SubjectString,
      disabled: subject.is_expire === 1,
    }))
  })

  /** 選中的班級就是 store 的班級時才有選中科目 */
  const selectedSubjectId = computed<string>(() => {
    if (!courseOptions.value.some((o) => o.value === selectedClassId.value)) return ''
    return selectedClassId.value === currentSubjectStore.classId ? currentSubjectStore.subjectId : ''
  })

  /** 切到該班第一個未過期的科目；停用的班級不動作，已是當前班級時保留目前科目 */
  function selectCourse(classId: string) {
    const course = courseStore.courses.find((c) => String(c.CourseSeq) === classId)
    const subject = course ? firstOpenSubject(course) : undefined
    if (!subject) return
    if (classId === currentSubjectStore.classId) return
    if (SUBJECT_SWITCH_STAY_ROUTES.includes(route.path)) {
      currentSubjectStore.setCurrent(classId, subject.SubjectString)
      return
    }
    router.push(playerPathOf(classId, subject.SubjectString))
  }

  /** 導向該科目的看課頁（在留在原頁的頁面則只更新當前科目）；科目不存在或已過期時不動作 */
  function selectSubject(subjectId: string) {
    const option = subjectOptions.value.find((o) => o.value === subjectId)
    if (!option || option.disabled) return
    if (SUBJECT_SWITCH_STAY_ROUTES.includes(route.path)) {
      currentSubjectStore.setCurrent(selectedClassId.value, subjectId)
      return
    }
    router.push(playerPathOf(selectedClassId.value, subjectId))
  }

  /** 課程清單尚未載入時才請求；失敗時不拋錯 */
  async function ensureLoaded() {
    if (courseStore.hasFetched) return
    try {
      await courseStore.fetchCourses()
    } catch {
      // 載入失敗時維持目前狀態，由 courseStore.error 反映
    }
  }

  return {
    courseOptions,
    selectedClassId,
    subjectOptions,
    selectedSubjectId,
    selectCourse,
    selectSubject,
    ensureLoaded,
  }
}
