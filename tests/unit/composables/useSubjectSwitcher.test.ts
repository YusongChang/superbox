import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { nextTick } from 'vue'
import { setActivePinia, createPinia } from 'pinia'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { useSubjectSwitcher, SUBJECT_SWITCH_STAY_ROUTES } from '~/composables/useSubjectSwitcher'
import { useCourseStore } from '~/stores/course'
import { useCurrentSubjectStore } from '~/stores/currentSubject'
import type { ApiCourse } from '~/types'

// 不替換 useRouter（Nuxt 啟動時的外掛也會用到），改為攔截真實 router 的 push
const mockPush = vi.fn()

// 只替換 useRoute，由測試直接設定目前路徑（真的導頁會被 auth 中介層轉走）
mockNuxtImport('useRoute', async () => {
  const { reactive } = await import('vue')
  const state = reactive({ path: '/myCourses', fullPath: '/myCourses', params: {} })
  return () => state
})

const setRoute = (path: string) => {
  const route = useRoute()
  route.path = path
  route.fullPath = path
}

const makeSubject = (string: string, name: string, isExpire = 0) => ({
  SubjectID: string,
  SubjectSName: name,
  SubjectString: string,
  SubjectStart: '2026-01-01',
  SubjectEnd: '2026-12-31',
  is_expire: isExpire,
})

const COURSES: ApiCourse[] = [
  {
    CourseSeq: '1001',
    CourseName: '高中英文',
    Subject: [makeSubject('SUB-A', '科目 A'), makeSubject('SUB-EXP', '過期科目', 1)],
  },
  {
    CourseSeq: '1002',
    CourseName: '高中數學',
    Subject: [makeSubject('SUB-M', '科目 M')],
  },
]

describe('useSubjectSwitcher', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    mockPush.mockReset()
    setRoute('/myCourses')
    vi.spyOn(useRouter(), 'push').mockImplementation(mockPush)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    setRoute('/myCourses')
  })

  it('課程為空時，選項皆為空陣列且 selectedSubjectId 為空字串', () => {
    const switcher = useSubjectSwitcher()
    expect(switcher.courseOptions.value).toEqual([])
    expect(switcher.subjectOptions.value).toEqual([])
    expect(switcher.selectedSubjectId.value).toBe('')
  })

  it('courseOptions 的 label 為班級名稱、value 為字串', () => {
    useCourseStore().courses = COURSES
    const switcher = useSubjectSwitcher()
    expect(switcher.courseOptions.value).toEqual([
      { label: '高中英文', value: '1001' },
      { label: '高中數學', value: '1002' },
    ])
    for (const option of switcher.courseOptions.value) {
      expect(typeof option.value).toBe('string')
    }
  })

  it('CourseSeq 為數字時 value 仍轉成字串', () => {
    useCourseStore().courses = [
      { ...COURSES[0]!, CourseSeq: 1001 as unknown as string },
    ]
    const switcher = useSubjectSwitcher()
    expect(switcher.courseOptions.value[0]!.value).toBe('1001')
  })

  it('store 已選定時，selectedClassId 與 selectedSubjectId 與 store 一致', () => {
    useCourseStore().courses = COURSES
    useCurrentSubjectStore().setCurrent('1001', 'SUB-A')
    const switcher = useSubjectSwitcher()
    expect(switcher.selectedClassId.value).toBe('1001')
    expect(switcher.selectedSubjectId.value).toBe('SUB-A')
    expect(switcher.subjectOptions.value.map((o) => o.value)).toEqual(['SUB-A', 'SUB-EXP'])
  })

  it('selectCourse 換班級後科目選項換成該班級，selectedSubjectId 變空且不導頁', () => {
    useCourseStore().courses = COURSES
    useCurrentSubjectStore().setCurrent('1001', 'SUB-A')
    const switcher = useSubjectSwitcher()

    switcher.selectCourse('1002')

    expect(switcher.selectedClassId.value).toBe('1002')
    expect(switcher.subjectOptions.value).toEqual([
      { label: '科目 M', value: 'SUB-M', disabled: false },
    ])
    expect(switcher.selectedSubjectId.value).toBe('')
    expect(mockPush).not.toHaveBeenCalled()
  })

  it('is_expire 為 1 的科目 disabled 為真，其餘為假', () => {
    useCourseStore().courses = COURSES
    useCurrentSubjectStore().setCurrent('1001', 'SUB-A')
    const switcher = useSubjectSwitcher()
    const byValue = Object.fromEntries(switcher.subjectOptions.value.map((o) => [o.value, o]))
    expect(byValue['SUB-EXP']!.disabled).toBe(true)
    expect(byValue['SUB-A']!.disabled).toBeFalsy()
  })

  it('SUBJECT_SWITCH_STAY_ROUTES 等於 /watch-history、/favorites 與 /learning-report', () => {
    expect([...SUBJECT_SWITCH_STAY_ROUTES]).toEqual([
      '/watch-history',
      '/favorites',
      '/learning-report',
    ])
  })

  it('selectSubject 對有效科目呼叫 router.push 一次，且不直接改 store（不在留在原頁清單的路由）', () => {
    setRoute('/myCourses')
    useCourseStore().courses = COURSES
    const subjectStore = useCurrentSubjectStore()
    subjectStore.setCurrent('1001', 'SUB-A')
    const switcher = useSubjectSwitcher()
    switcher.selectCourse('1002')

    switcher.selectSubject('SUB-M')

    expect(mockPush).toHaveBeenCalledTimes(1)
    expect(mockPush).toHaveBeenCalledWith('/courses/1002/SUB-M')
    expect(subjectStore.classId).toBe('1001')
    expect(subjectStore.subjectId).toBe('SUB-A')
  })

  it.each(['/watch-history', '/favorites', '/learning-report'])(
    '在 %s 選有效科目：不呼叫 router，store 變為選單的班級與該科目',
    (path) => {
      setRoute(path)
      useCourseStore().courses = COURSES
      const subjectStore = useCurrentSubjectStore()
      subjectStore.setCurrent('1001', 'SUB-A')
      const switcher = useSubjectSwitcher()
      switcher.selectCourse('1002')

      switcher.selectSubject('SUB-M')

      expect(mockPush).not.toHaveBeenCalled()
      expect(subjectStore.classId).toBe('1002')
      expect(subjectStore.subjectId).toBe('SUB-M')
      expect(switcher.selectedSubjectId.value).toBe('SUB-M')
    },
  )

  it('在 /watch-history 於同一班級換科目：store 的科目更新、班級不變', () => {
    setRoute('/watch-history')
    useCourseStore().courses = [
      { ...COURSES[0]!, Subject: [makeSubject('SUB-A', '科目 A'), makeSubject('SUB-B', '科目 B')] },
    ]
    const subjectStore = useCurrentSubjectStore()
    subjectStore.setCurrent('1001', 'SUB-A')
    const switcher = useSubjectSwitcher()

    switcher.selectSubject('SUB-B')

    expect(mockPush).not.toHaveBeenCalled()
    expect(subjectStore.classId).toBe('1001')
    expect(subjectStore.subjectId).toBe('SUB-B')
  })

  it.each(['SUB-EXP', 'NO-SUCH'])(
    '在 /watch-history 選過期或不存在的科目 %s：store 不變且不呼叫 router',
    (subjectId) => {
      setRoute('/watch-history')
      useCourseStore().courses = COURSES
      const subjectStore = useCurrentSubjectStore()
      subjectStore.setCurrent('1001', 'SUB-A')
      const switcher = useSubjectSwitcher()

      switcher.selectSubject(subjectId)

      expect(mockPush).not.toHaveBeenCalled()
      expect(subjectStore.classId).toBe('1001')
      expect(subjectStore.subjectId).toBe('SUB-A')
    },
  )

  it.each(['/my-notes', '/myCourses', '/ai-history', '/courses/1001/SUB-A', '/watch-history-x'])(
    '在 %s 選有效科目：照舊導向看課頁，store 不變',
    (path) => {
      setRoute(path)
      useCourseStore().courses = COURSES
      const subjectStore = useCurrentSubjectStore()
      subjectStore.setCurrent('1001', 'SUB-A')
      const switcher = useSubjectSwitcher()
      switcher.selectCourse('1002')

      switcher.selectSubject('SUB-M')

      expect(mockPush).toHaveBeenCalledTimes(1)
      expect(mockPush).toHaveBeenCalledWith('/courses/1002/SUB-M')
      expect(subjectStore.classId).toBe('1001')
      expect(subjectStore.subjectId).toBe('SUB-A')
    },
  )

  it('在 /watch-history 只換班級（selectCourse）不寫 store 也不導頁', () => {
    setRoute('/watch-history')
    useCourseStore().courses = COURSES
    const subjectStore = useCurrentSubjectStore()
    subjectStore.setCurrent('1001', 'SUB-A')
    const switcher = useSubjectSwitcher()

    switcher.selectCourse('1002')

    expect(mockPush).not.toHaveBeenCalled()
    expect(subjectStore.classId).toBe('1001')
    expect(subjectStore.subjectId).toBe('SUB-A')
  })

  it('selectSubject 對過期科目不呼叫 router', () => {
    useCourseStore().courses = COURSES
    useCurrentSubjectStore().setCurrent('1001', 'SUB-A')
    const switcher = useSubjectSwitcher()
    switcher.selectSubject('SUB-EXP')
    expect(mockPush).not.toHaveBeenCalled()
  })

  it('selectSubject 對不存在的科目不呼叫 router', () => {
    useCourseStore().courses = COURSES
    useCurrentSubjectStore().setCurrent('1001', 'SUB-A')
    const switcher = useSubjectSwitcher()
    switcher.selectSubject('NO-SUCH')
    expect(mockPush).not.toHaveBeenCalled()
  })

  it('store 的 classId 不在課程清單中時，subjectOptions 為空且不拋錯', () => {
    useCourseStore().courses = COURSES
    useCurrentSubjectStore().setCurrent('9999', 'SUB-A')
    const switcher = useSubjectSwitcher()
    expect(() => switcher.subjectOptions.value).not.toThrow()
    expect(switcher.subjectOptions.value).toEqual([])
    expect(switcher.selectedSubjectId.value).toBe('')
  })

  describe('選中班級存在 store', () => {
    it('selectCourse 後 store 的 selectedClassId 為新班級，classId 與 subjectId 不變', () => {
      useCourseStore().courses = COURSES
      const subjectStore = useCurrentSubjectStore()
      subjectStore.setCurrent('1001', 'SUB-A')
      const switcher = useSubjectSwitcher()

      switcher.selectCourse('1002')

      expect(subjectStore.selectedClassId).toBe('1002')
      expect(subjectStore.classId).toBe('1001')
      expect(subjectStore.subjectId).toBe('SUB-A')
    })

    it('兩個 useSubjectSwitcher 實例共用同一個選中班級', () => {
      useCourseStore().courses = COURSES
      useCurrentSubjectStore().setCurrent('1001', 'SUB-A')
      const first = useSubjectSwitcher()
      const second = useSubjectSwitcher()

      first.selectCourse('1002')

      expect(second.selectedClassId.value).toBe('1002')
      expect(second.subjectOptions.value.map((o) => o.value)).toEqual(['SUB-M'])

      second.selectCourse('1001')
      expect(first.selectedClassId.value).toBe('1001')
    })

    it('寫入 selectedClassId.value 會寫進 store', () => {
      useCourseStore().courses = COURSES
      const subjectStore = useCurrentSubjectStore()
      const switcher = useSubjectSwitcher()

      switcher.selectedClassId.value = '1002'

      expect(subjectStore.selectedClassId).toBe('1002')
      expect(subjectStore.classId).toBe('')
    })

    it('在 store 直接 selectClass 後，已建立的 switcher 讀到新班級', () => {
      useCourseStore().courses = COURSES
      const subjectStore = useCurrentSubjectStore()
      subjectStore.setCurrent('1001', 'SUB-A')
      const switcher = useSubjectSwitcher()

      subjectStore.selectClass('1002')

      expect(switcher.selectedClassId.value).toBe('1002')
      expect(switcher.selectedSubjectId.value).toBe('')
    })

    it('在 stay 頁面選科目：以選中班級呼叫 setCurrent，selectedClassId 與 classId 一致', () => {
      setRoute('/learning-report')
      useCourseStore().courses = COURSES
      const subjectStore = useCurrentSubjectStore()
      subjectStore.setCurrent('1001', 'SUB-A')
      const setCurrentSpy = vi.spyOn(subjectStore, 'setCurrent')
      const switcher = useSubjectSwitcher()
      switcher.selectCourse('1002')

      switcher.selectSubject('SUB-M')

      expect(setCurrentSpy).toHaveBeenCalledTimes(1)
      expect(setCurrentSpy).toHaveBeenCalledWith('1002', 'SUB-M')
      expect(subjectStore.selectedClassId).toBe('1002')
      expect(subjectStore.classId).toBe('1002')
      expect(mockPush).not.toHaveBeenCalled()
    })

    it('在其他頁面選科目：以選中班級導頁，store 的 classId 不變、selectedClassId 保留', () => {
      setRoute('/my-notes')
      useCourseStore().courses = COURSES
      const subjectStore = useCurrentSubjectStore()
      subjectStore.setCurrent('1001', 'SUB-A')
      const switcher = useSubjectSwitcher()
      switcher.selectCourse('1002')

      switcher.selectSubject('SUB-M')

      expect(mockPush).toHaveBeenCalledTimes(1)
      expect(mockPush).toHaveBeenCalledWith('/courses/1002/SUB-M')
      expect(subjectStore.classId).toBe('1001')
      expect(subjectStore.selectedClassId).toBe('1002')
    })
  })

  describe('ensureLoaded', () => {
    it('hasFetched 為假時呼叫 fetchCourses 一次', async () => {
      const courseStore = useCourseStore()
      const spy = vi.spyOn(courseStore, 'fetchCourses').mockResolvedValue(undefined)
      const switcher = useSubjectSwitcher()
      await switcher.ensureLoaded()
      expect(spy).toHaveBeenCalledTimes(1)
    })

    it('hasFetched 為真時不呼叫 fetchCourses', async () => {
      const courseStore = useCourseStore()
      courseStore.hasFetched = true
      const spy = vi.spyOn(courseStore, 'fetchCourses').mockResolvedValue(undefined)
      const switcher = useSubjectSwitcher()
      await switcher.ensureLoaded()
      expect(spy).not.toHaveBeenCalled()
    })

    it('fetchCourses 拒絕時不拋錯', async () => {
      const courseStore = useCourseStore()
      const spy = vi.spyOn(courseStore, 'fetchCourses').mockRejectedValue(new Error('boom'))
      const switcher = useSubjectSwitcher()
      await expect(switcher.ensureLoaded()).resolves.toBeUndefined()
      expect(spy).toHaveBeenCalledTimes(1)
    })
  })

  it('課程清單在建立後才載入時，courseOptions 會跟著更新', async () => {
    const courseStore = useCourseStore()
    const switcher = useSubjectSwitcher()
    expect(switcher.courseOptions.value).toEqual([])

    courseStore.courses = COURSES
    await nextTick()

    expect(switcher.courseOptions.value.map((o) => o.value)).toEqual(['1001', '1002'])
  })

  it('store 的 classId 之後改變時，selectedClassId 跟著同步', async () => {
    useCourseStore().courses = COURSES
    const subjectStore = useCurrentSubjectStore()
    const switcher = useSubjectSwitcher()
    expect(switcher.selectedClassId.value).toBe('')

    subjectStore.setCurrent('1002', 'SUB-M')
    await nextTick()

    expect(switcher.selectedClassId.value).toBe('1002')
    expect(switcher.selectedSubjectId.value).toBe('SUB-M')
  })
})
