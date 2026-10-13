import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useCurrentSubjectStore } from '~/stores/currentSubject'
import plugin from '~/plugins/current-subject.client'

type AfterEachCb = (to: unknown, from: unknown, failure?: unknown) => void

const toRoute = (classId: string, id: string) => ({
  path: `/courses/${classId}/${id}`,
  params: { classId, id },
})

// 不替換 useRouter（Nuxt 啟動時的外掛也會用到，替換會讓啟動出錯），
// 改為攔截真實 router 的 afterEach 以取得外掛註冊的回呼
describe('current-subject.client 外掛', () => {
  let callbacks: AfterEachCb[]

  beforeEach(() => {
    setActivePinia(createPinia())
    callbacks = []
    vi.spyOn(useRouter(), 'afterEach').mockImplementation(((cb: AfterEachCb) => {
      callbacks.push(cb)
      return () => {}
    }) as never)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const run = () => {
    const fn = plugin as unknown as () => void
    expect(typeof fn).toBe('function')
    fn()
    expect(callbacks).toHaveLength(1)
    return callbacks[0]!
  }

  it('導頁成功（沒有 failure）時記錄當前科目', () => {
    const afterEach = run()
    afterEach(toRoute('1001', 'SUB-A'), {}, undefined)
    const store = useCurrentSubjectStore()
    expect(store.classId).toBe('1001')
    expect(store.subjectId).toBe('SUB-A')
  })

  it('導頁被中止（有 failure）時不記錄', () => {
    const afterEach = run()
    afterEach(toRoute('1001', 'SUB-A'), {}, new Error('aborted'))
    const store = useCurrentSubjectStore()
    expect(store.classId).toBe('')
    expect(store.subjectId).toBe('')
  })

  it('導向非看課頁時不改動已記住的科目', () => {
    const afterEach = run()
    afterEach(toRoute('1001', 'SUB-A'), {}, undefined)
    afterEach({ path: '/myCourses', params: {} }, {}, undefined)
    expect(useCurrentSubjectStore().subjectId).toBe('SUB-A')
  })
})
