import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h } from 'vue'
import { shallowMount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import DiagnosisTab from '~/components/student-area/DiagnosisTab.vue'
import { useAuthStore } from '~/stores/auth'
import { useCurrentSubjectStore } from '~/stores/currentSubject'

// Mock useBackendApi：/radar/data 的回應由各測試決定
const mockPost = vi.fn()
vi.mock('~/composables/useBackendApi', () => ({
  useBackendApi: () => ({ post: mockPost })
}))

// useCourseCache 只需要班級清單；清單由各測試覆寫，beforeEach 還原預設
const COURSE_LIST = [
  { seq: 1001, name: '高中英文' },
  { seq: 1002, name: '高中數學' },
  { seq: 1003, name: '高中國文' }
]
// isSyncing 是可變的 ref，讓測試能模擬「快取同步完成」；beforeEach 會還原為 false
const { mockGetCourseList, mockIsSyncing } = await vi.hoisted(async () => {
  const { ref } = await import('vue')
  return { mockGetCourseList: vi.fn(), mockIsSyncing: ref(false) }
})
vi.mock('~/composables/useCourseCache', () => ({
  useCourseCache: () => ({
    getCourseList: mockGetCourseList,
    isSyncing: mockIsSyncing
  })
}))

interface Deferred {
  resolve: (value: unknown) => void
  reject: (reason: unknown) => void
  promise: Promise<unknown>
}
const defer = (): Deferred => {
  let resolve!: (value: unknown) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<unknown>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { resolve, reject, promise }
}

// shallowMount 預設不渲染 slot，這裡讓 Card 的 #content 能實際渲染出來
const CardStub = defineComponent({
  name: 'Card',
  setup(_, { slots }) {
    return () => h('div', { class: 'card-stub' }, slots.content?.())
  }
})

/** /radar/data 的成功回應；avgPr 用來辨識是哪一次請求的結果 */
const radarOk = (avgPr: number, subjectName = '英文') => ({
  data: {
    success: true,
    message: '',
    data: {
      avg_pr_value: avgPr,
      total_courses_sum: 3,
      in_progress_courses_sum: 1,
      completed_courses_sum: 2,
      list: [
        {
          id: 1,
          subject_name: subjectName,
          engagement_score: 5,
          mastery_score: 6,
          strength_subject_score: 0,
          improvement_suggestion_score: 0,
          weak_subject_score: 0,
          feedback: ''
        }
      ]
    }
  }
})

interface TabVm {
  isLoading: boolean
  avgPrValue: number
  radarItems: unknown[]
  selectedCourseSeq: number | null
}

describe('DiagnosisTab - 學習報告依頂部列的當前班級', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>
  let wrappers: VueWrapper[]

  beforeEach(() => {
    setActivePinia(createPinia())
    useAuthStore().user = { studentpid: 'S-001' } as never
    mockGetCourseList.mockReset()
    mockGetCourseList.mockReturnValue(COURSE_LIST)
    mockIsSyncing.value = false
    mockPost.mockReset()
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    wrappers = []
  })

  afterEach(() => {
    wrappers.forEach((w) => w.unmount())
    errorSpy.mockRestore()
  })

  const mountTab = async () => {
    const wrapper = shallowMount(DiagnosisTab)
    wrappers.push(wrapper)
    await flushPromises()
    return wrapper
  }
  const vmOf = (wrapper: VueWrapper) => wrapper.vm as unknown as TabVm
  const radarCalls = () => mockPost.mock.calls.filter((c) => c[0] === '/radar/data')
  const lastRadarPayload = () => radarCalls().at(-1)![1] as Record<string, unknown>

  it('沒有班級按鈕：.course-selector-buttons 不存在，頁面不出現非當前班級的名稱', async () => {
    mockPost.mockResolvedValue(radarOk(50))
    // 讓 Card 的 #content 實際渲染，才檢查得到班級標籤與（已移除的）按鈕組所在的位置
    const wrapper = shallowMount(DiagnosisTab, { global: { stubs: { Card: CardStub } } })
    wrappers.push(wrapper)
    await flushPromises()

    expect(wrapper.find('.course-selector-buttons').exists()).toBe(false)
    // 清單中第二個班級不是目前的報告班級，只會出現在被移除的按鈕組裡
    const otherName = COURSE_LIST[1]!.name
    expect(wrapper.text()).not.toContain(otherName)
    expect(wrapper.html()).not.toContain(otherName)
    // 對照：目前的報告班級（清單第一個）確實有渲染出來，確認內容區塊不是空的
    expect(wrapper.html()).toContain(COURSE_LIST[0]!.name)
  })

  it('store 的 classId 是清單中的班級：以該 course_seq 請求 /radar/data', async () => {
    useCurrentSubjectStore().setCurrent('1002', 'SUB-M')
    mockPost.mockResolvedValue(radarOk(50))
    const wrapper = await mountTab()

    expect(radarCalls()).toHaveLength(1)
    expect(lastRadarPayload()).toEqual({ studentpid: 'S-001', course_seq: 1002 })
    expect(vmOf(wrapper).selectedCourseSeq).toBe(1002)
    expect(vmOf(wrapper).isLoading).toBe(false)
    expect(vmOf(wrapper).avgPrValue).toBe(50)
  })

  it('store 尚未選定：以清單第一個班級請求', async () => {
    mockPost.mockResolvedValue(radarOk(50))
    await mountTab()

    expect(radarCalls()).toHaveLength(1)
    expect(lastRadarPayload()).toEqual({ studentpid: 'S-001', course_seq: 1001 })
  })

  it('store 的班級不在清單內：以清單第一個班級請求', async () => {
    useCurrentSubjectStore().setCurrent('9999', 'SUB-Z')
    mockPost.mockResolvedValue(radarOk(50))
    const wrapper = await mountTab()

    expect(radarCalls()).toHaveLength(1)
    expect(lastRadarPayload()).toEqual({ studentpid: 'S-001', course_seq: 1001 })
    expect(vmOf(wrapper).selectedCourseSeq).toBe(1001)
  })

  it('store 的班級改變：重新請求一次，payload 帶新班級', async () => {
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', 'SUB-A')
    mockPost.mockResolvedValue(radarOk(50))
    const wrapper = await mountTab()
    expect(radarCalls()).toHaveLength(1)

    mockPost.mockResolvedValue(radarOk(80))
    store.setCurrent('1003', 'SUB-C')
    await flushPromises()

    expect(radarCalls()).toHaveLength(2)
    expect(lastRadarPayload()).toEqual({ studentpid: 'S-001', course_seq: 1003 })
    expect(vmOf(wrapper).avgPrValue).toBe(80)
  })

  it('班級不變、只換科目：不重複請求', async () => {
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', 'SUB-A')
    mockPost.mockResolvedValue(radarOk(50))
    await mountTab()
    expect(radarCalls()).toHaveLength(1)

    store.setCurrent('1001', 'SUB-B')
    await flushPromises()

    expect(radarCalls()).toHaveLength(1)
  })

  it('尚未選定時 store 變成清單第一個班級：有效班級沒變，不重複請求', async () => {
    mockPost.mockResolvedValue(radarOk(50))
    await mountTab()
    expect(radarCalls()).toHaveLength(1)

    useCurrentSubjectStore().setCurrent('1001', 'SUB-A')
    await flushPromises()

    expect(radarCalls()).toHaveLength(1)
  })

  it('清單為空：不請求，也不顯示載入中', async () => {
    mockGetCourseList.mockReturnValue([])
    mockPost.mockResolvedValue(radarOk(50))
    const wrapper = await mountTab()

    expect(radarCalls()).toHaveLength(0)
    expect(vmOf(wrapper).isLoading).toBe(false)
    expect(wrapper.find('.loading-state').exists()).toBe(false)
    expect(wrapper.find('.empty-state').exists()).toBe(true)
  })

  it('快取同步中清單為空：掛載時不請求；同步完成取得班級清單後，/radar/data 恰好請求一次且帶當前班級', async () => {
    useCurrentSubjectStore().setCurrent('1002', 'SUB-M')
    mockIsSyncing.value = true
    mockGetCourseList.mockReturnValue([])
    mockPost.mockResolvedValue(radarOk(70, '數學'))
    const wrapper = await mountTab()

    expect(radarCalls()).toHaveLength(0)
    expect(vmOf(wrapper).isLoading).toBe(false)

    // 快取同步完成：清單變成有班級，isSyncing 改回 false
    mockGetCourseList.mockReturnValue(COURSE_LIST)
    mockIsSyncing.value = false
    await flushPromises()

    expect(radarCalls()).toHaveLength(1)
    expect(lastRadarPayload()).toEqual({ studentpid: 'S-001', course_seq: 1002 })
    expect(vmOf(wrapper).selectedCourseSeq).toBe(1002)
    expect(vmOf(wrapper).avgPrValue).toBe(70)
    expect(vmOf(wrapper).isLoading).toBe(false)
  })

  it('先發的請求較晚回來：畫面顯示後發請求的結果，先發的不覆蓋', async () => {
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', 'SUB-A')
    const first = defer()
    const second = defer()
    mockPost.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const wrapper = await mountTab()
    expect(vmOf(wrapper).isLoading).toBe(true)

    store.setCurrent('1002', 'SUB-M')
    await flushPromises()
    expect(radarCalls()).toHaveLength(2)

    second.resolve(radarOk(80, '數學'))
    await flushPromises()
    expect(vmOf(wrapper).avgPrValue).toBe(80)
    expect(vmOf(wrapper).isLoading).toBe(false)

    first.resolve(radarOk(30, '英文'))
    await flushPromises()

    expect(vmOf(wrapper).avgPrValue).toBe(80)
    expect(vmOf(wrapper).radarItems).toHaveLength(1)
    expect((vmOf(wrapper).radarItems[0] as { subject_name: string }).subject_name).toBe('數學')
    expect(vmOf(wrapper).isLoading).toBe(false)
  })

  it('先發的請求先回來：不改資料，載入中維持到後發請求完成', async () => {
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', 'SUB-A')
    const first = defer()
    const second = defer()
    mockPost.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const wrapper = await mountTab()

    store.setCurrent('1002', 'SUB-M')
    await flushPromises()

    first.resolve(radarOk(30, '英文'))
    await flushPromises()
    expect(vmOf(wrapper).isLoading).toBe(true)
    expect(vmOf(wrapper).radarItems).toHaveLength(0)

    second.resolve(radarOk(80, '數學'))
    await flushPromises()
    expect(vmOf(wrapper).isLoading).toBe(false)
    expect(vmOf(wrapper).avgPrValue).toBe(80)
  })

  it('先發的請求較晚失敗：不清空後發請求的結果', async () => {
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', 'SUB-A')
    const first = defer()
    const second = defer()
    mockPost.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const wrapper = await mountTab()

    store.setCurrent('1002', 'SUB-M')
    await flushPromises()
    second.resolve(radarOk(80, '數學'))
    await flushPromises()

    first.reject(new Error('stale boom'))
    await flushPromises()

    expect(vmOf(wrapper).radarItems).toHaveLength(1)
    expect(vmOf(wrapper).avgPrValue).toBe(80)
    expect(vmOf(wrapper).isLoading).toBe(false)
  })

  it('單一請求失敗：清成空狀態並結束載入中（現行行為不變）', async () => {
    mockPost.mockRejectedValue(new Error('boom'))
    const wrapper = await mountTab()

    expect(vmOf(wrapper).radarItems).toHaveLength(0)
    expect(vmOf(wrapper).isLoading).toBe(false)
    expect(wrapper.find('.empty-state').exists()).toBe(true)
  })
})
