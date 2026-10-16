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
      { label: '高中英文', value: '1001', disabled: false },
      { label: '高中數學', value: '1002', disabled: false },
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

  it('選中班級改變後科目選項換成該班級，selectedSubjectId 變空且不導頁', () => {
    useCourseStore().courses = COURSES
    const subjectStore = useCurrentSubjectStore()
    subjectStore.setCurrent('1001', 'SUB-A')
    const switcher = useSubjectSwitcher()

    subjectStore.selectClass('1002')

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
    subjectStore.selectClass('1002')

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
      subjectStore.selectClass('1002')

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
      subjectStore.selectClass('1002')

      switcher.selectSubject('SUB-M')

      expect(mockPush).toHaveBeenCalledTimes(1)
      expect(mockPush).toHaveBeenCalledWith('/courses/1002/SUB-M')
      expect(subjectStore.classId).toBe('1001')
      expect(subjectStore.subjectId).toBe('SUB-A')
    },
  )

  it('在 /watch-history 用 selectedClassId setter 只選班級：不寫 classId/subjectId 也不導頁', () => {
    setRoute('/watch-history')
    useCourseStore().courses = COURSES
    const subjectStore = useCurrentSubjectStore()
    subjectStore.setCurrent('1001', 'SUB-A')
    const switcher = useSubjectSwitcher()

    switcher.selectedClassId.value = '1002'

    expect(mockPush).not.toHaveBeenCalled()
    expect(subjectStore.classId).toBe('1001')
    expect(subjectStore.subjectId).toBe('SUB-A')
    expect(subjectStore.selectedClassId).toBe('1002')
  })

  describe('selectCourse：選班級即切到該班第一個未過期科目', () => {
    const OPEN_AFTER_EXPIRED: ApiCourse = {
      CourseSeq: '2001',
      CourseName: '首科過期班',
      Subject: [
        makeSubject('E-1', '過期一', 1),
        makeSubject('O-2', '開放二'),
        makeSubject('O-3', '開放三'),
      ],
    }
    const ALL_EXPIRED: ApiCourse = {
      CourseSeq: '3001',
      CourseName: '全過期班',
      Subject: [makeSubject('X-1', '過期一', 1), makeSubject('X-2', '過期二', 1)],
    }
    const EMPTY_SUBJECT: ApiCourse = { CourseSeq: '4001', CourseName: '無科目班', Subject: [] }
    const ALL = [...COURSES, OPEN_AFTER_EXPIRED, ALL_EXPIRED, EMPTY_SUBJECT]

    const setup = () => {
      setRoute('/myCourses')
      useCourseStore().courses = ALL
      const subjectStore = useCurrentSubjectStore()
      subjectStore.setCurrent('1001', 'SUB-A')
      return { subjectStore, switcher: useSubjectSwitcher() }
    }

    it('courseOptions 的 disabled：全過期或無科目為真，其餘為假', () => {
      const { switcher } = setup()
      const byValue = Object.fromEntries(switcher.courseOptions.value.map((o) => [o.value, o]))
      expect(byValue['1001']!.disabled).toBe(false)
      expect(byValue['2001']!.disabled).toBe(false)
      expect(byValue['3001']!.disabled).toBe(true)
      expect(byValue['4001']!.disabled).toBe(true)
    })

    it('Subject 為 undefined 的班級 disabled 為真，且選取不動作', () => {
      useCourseStore().courses = [
        { CourseSeq: '5001', CourseName: '缺科目欄', Subject: undefined } as unknown as ApiCourse,
      ]
      const switcher = useSubjectSwitcher()
      expect(switcher.courseOptions.value[0]!.disabled).toBe(true)
      expect(() => switcher.selectCourse('5001')).not.toThrow()
      expect(mockPush).not.toHaveBeenCalled()
    })

    it.each(['3001', '4001'])('班級 %s 沒有可用科目：不動作', (classId) => {
      const { subjectStore, switcher } = setup()
      const setCurrentSpy = vi.spyOn(subjectStore, 'setCurrent')

      switcher.selectCourse(classId)

      expect(mockPush).not.toHaveBeenCalled()
      expect(setCurrentSpy).not.toHaveBeenCalled()
      expect(subjectStore.classId).toBe('1001')
      expect(subjectStore.subjectId).toBe('SUB-A')
    })

    it('班級不存在：不動作', () => {
      const { subjectStore, switcher } = setup()
      switcher.selectCourse('NO-SUCH')
      expect(mockPush).not.toHaveBeenCalled()
      expect(subjectStore.classId).toBe('1001')
    })

    it.each(['/myCourses', '/courses/1001/SUB-A', '/my-notes'])(
      '在 %s：導向該班第一個未過期科目（跳過過期的首科）',
      (path) => {
        const { subjectStore, switcher } = setup()
        setRoute(path)

        switcher.selectCourse('2001')

        expect(mockPush).toHaveBeenCalledTimes(1)
        expect(mockPush).toHaveBeenCalledWith('/courses/2001/O-2')
        expect(subjectStore.classId).toBe('1001')
        expect(subjectStore.subjectId).toBe('SUB-A')
      },
    )

    it('在 /myCourses 選第一科未過期的班級：導向其第一科', () => {
      const { switcher } = setup()
      switcher.selectCourse('1002')
      expect(mockPush).toHaveBeenCalledTimes(1)
      expect(mockPush).toHaveBeenCalledWith('/courses/1002/SUB-M')
    })

    it.each(['/watch-history', '/favorites', '/learning-report'])(
      '在 %s：setCurrent(班級, 第一個未過期科目)，不導頁',
      (path) => {
        const { subjectStore, switcher } = setup()
        setRoute(path)
        const setCurrentSpy = vi.spyOn(subjectStore, 'setCurrent')

        switcher.selectCourse('2001')

        expect(mockPush).not.toHaveBeenCalled()
        expect(setCurrentSpy).toHaveBeenCalledTimes(1)
        expect(setCurrentSpy).toHaveBeenCalledWith('2001', 'O-2')
        expect(subjectStore.classId).toBe('2001')
        expect(subjectStore.subjectId).toBe('O-2')
        expect(switcher.selectedSubjectId.value).toBe('O-2')
      },
    )

    it.each(['/myCourses', '/watch-history'])('在 %s 選目前的班級：不動作，保留目前科目', (path) => {
      const { subjectStore, switcher } = setup()
      setRoute(path)
      const setCurrentSpy = vi.spyOn(subjectStore, 'setCurrent')

      switcher.selectCourse('1001')

      expect(mockPush).not.toHaveBeenCalled()
      expect(setCurrentSpy).not.toHaveBeenCalled()
      expect(subjectStore.classId).toBe('1001')
      expect(subjectStore.subjectId).toBe('SUB-A')
    })

    it('selectCourse 本身不呼叫 selectClass', () => {
      const { subjectStore, switcher } = setup()
      const selectClassSpy = vi.spyOn(subjectStore, 'selectClass')
      switcher.selectCourse('2001')
      expect(selectClassSpy).not.toHaveBeenCalled()
    })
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
    it('selectCourse 不改 selectedClassId（只導頁），classId 與 subjectId 不變', () => {
      useCourseStore().courses = COURSES
      const subjectStore = useCurrentSubjectStore()
      subjectStore.setCurrent('1001', 'SUB-A')
      const switcher = useSubjectSwitcher()

      switcher.selectCourse('1002')

      expect(subjectStore.selectedClassId).toBe('1001')
      expect(subjectStore.classId).toBe('1001')
      expect(subjectStore.subjectId).toBe('SUB-A')
    })

    it('兩個 useSubjectSwitcher 實例共用同一個選中班級', () => {
      useCourseStore().courses = COURSES
      const subjectStore = useCurrentSubjectStore()
      subjectStore.setCurrent('1001', 'SUB-A')
      const first = useSubjectSwitcher()
      const second = useSubjectSwitcher()

      subjectStore.selectClass('1002')

      expect(first.selectedClassId.value).toBe('1002')
      expect(second.selectedClassId.value).toBe('1002')
      expect(second.subjectOptions.value.map((o) => o.value)).toEqual(['SUB-M'])

      second.selectedClassId.value = '1001'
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
      subjectStore.selectClass('1002')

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
      subjectStore.selectClass('1002')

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
