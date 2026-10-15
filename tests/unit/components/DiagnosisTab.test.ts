import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, getCurrentInstance, h, onMounted, onUnmounted } from 'vue'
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

// ---------- 波 6：學習報告新版面 ----------

/** 可記錄掛載次數的 Chart 替身，用來確認雷達圖在切換分頁時不會被重新建立 */
const chartLog = {
  mounted: 0,
  unmounted: 0,
  instances: new Set<unknown>()
}
const ChartStub = defineComponent({
  name: 'Chart',
  props: {
    type: { type: String, default: '' },
    data: { type: Object, default: () => ({}) },
    options: { type: Object, default: () => ({}) }
  },
  setup() {
    const instance = getCurrentInstance()
    onMounted(() => {
      chartLog.mounted++
      chartLog.instances.add(instance)
    })
    onUnmounted(() => {
      chartLog.unmounted++
    })
    return () => h('canvas', { 'data-testid': 'chart-stub' })
  }
})

// Tag 替身：讓 value 變成文字，標籤內容才查得到
const TagStub = defineComponent({
  name: 'Tag',
  props: { value: { type: String, default: '' } },
  setup(props) {
    return () => h('span', { class: 'tag-stub' }, props.value)
  }
})

// 新版 Card 替身：渲染所有可能放內容的 slot
const FullCardStub = defineComponent({
  name: 'Card',
  setup(_, { slots }) {
    return () =>
      h('div', { class: 'card-stub' }, [
        slots.header?.(),
        slots.title?.(),
        slots.subtitle?.(),
        slots.content?.(),
        slots.footer?.()
      ])
  }
})

type ReportItem = Record<string, unknown>

/** 一筆 /radar/data 的科目資料；overrides 覆寫個別欄位 */
const reportItem = (overrides: ReportItem = {}): ReportItem => ({
  id: 1,
  subject_name: '英文',
  engagement_score: 5,
  mastery_score: 6,
  strength_subject_score: 0,
  improvement_suggestion_score: 0,
  weak_subject_score: 0,
  pr_value: 50,
  feedback: '',
  ...overrides
})

/** /radar/data 的成功回應；統計數字三個互不相同，方便確認沒有串欄位 */
const reportOk = (list: ReportItem[], extra: Record<string, unknown> = {}) => ({
  data: {
    success: true,
    message: '',
    data: {
      avg_pr_value: 50,
      total_courses_sum: 12,
      in_progress_courses_sum: 5,
      completed_courses_sum: 7,
      list,
      ...extra
    }
  }
})

const TAB_KEYS = ['diagnosis', 'learning', 'gap'] as const
const TAB_LABELS = ['診斷分析', '學習診斷', '差距分析']

describe('DiagnosisTab - 學習報告新版面', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>
  let printSpy: ReturnType<typeof vi.spyOn> | undefined
  let printAdded = false
  let wrappers: VueWrapper[]

  beforeEach(() => {
    setActivePinia(createPinia())
    useAuthStore().user = { studentpid: 'S-001', name: '王小明' } as never
    mockGetCourseList.mockReset()
    mockGetCourseList.mockReturnValue(COURSE_LIST)
    mockIsSyncing.value = false
    mockPost.mockReset()
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    printSpy = undefined
    wrappers = []
    chartLog.mounted = 0
    chartLog.unmounted = 0
    chartLog.instances.clear()
  })

  afterEach(() => {
    wrappers.forEach((w) => w.unmount())
    errorSpy.mockRestore()
    printSpy?.mockRestore()
    if (printAdded) {
      delete (window as unknown as Record<string, unknown>).print
      printAdded = false
    }
  })

  // happy-dom 的 window 沒有 print，vi.spyOn 無法直接監看；先補上一個函式，afterEach 還原
  const spyPrint = () => {
    if (typeof window.print !== 'function') {
      Object.defineProperty(window, 'print', { value: () => {}, configurable: true, writable: true })
      printAdded = true
    }
    printSpy = vi.spyOn(window, 'print').mockImplementation(() => {})
    return printSpy
  }
  const mountReport = async () => {
    const wrapper = shallowMount(DiagnosisTab, {
      attachTo: document.body,
      global: { stubs: { Card: FullCardStub, Tag: TagStub, Chart: ChartStub } }
    })
    wrappers.push(wrapper)
    await flushPromises()
    return wrapper
  }
  const radarRequests = () => mockPost.mock.calls.filter((c) => c[0] === '/radar/data')
  const byId = (wrapper: VueWrapper, id: string) => wrapper.find(`[data-testid="${id}"]`)
  const flat = (text: string) => text.replace(/\s+/g, '')
  const tidyText = (text: string) => text.replace(/\s+/g, ' ').trim()
  const isHidden = (el: { attributes: (n: string) => string | undefined }) =>
    /display:\s*none/.test(el.attributes('style') ?? '')
  const tabBtn = (wrapper: VueWrapper, key: string) => byId(wrapper, `report-tab-${key}`)
  const panel = (wrapper: VueWrapper, key: string) => byId(wrapper, `report-panel-${key}`)
  const selectedKeys = (wrapper: VueWrapper) =>
    TAB_KEYS.filter((k) => tabBtn(wrapper, k).attributes('aria-selected') === 'true')
  const visibleKeys = (wrapper: VueWrapper) => TAB_KEYS.filter((k) => !isHidden(panel(wrapper, k)))

  describe('標頭卡', () => {
    it('有學員姓名：標題為「王小明 學員學習報告」，頭像為「王」', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()

      expect(tidyText(byId(wrapper, 'report-title').text())).toBe('王小明 學員學習報告')
      expect(byId(wrapper, 'report-avatar').text().trim()).toBe('王')
    })

    it('user 沒有 name：標題為「學員 學員學習報告」，頭像為「學」', async () => {
      useAuthStore().user = { studentpid: 'S-001' } as never
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()

      expect(tidyText(byId(wrapper, 'report-title').text())).toBe('學員 學員學習報告')
      expect(byId(wrapper, 'report-avatar').text().trim()).toBe('學')
    })

    it('沒有登入資料（user 為 null）：同樣顯示「學員」，且不請求', async () => {
      useAuthStore().user = null
      const wrapper = await mountReport()

      expect(tidyText(byId(wrapper, 'report-title').text())).toBe('學員 學員學習報告')
      expect(byId(wrapper, 'report-avatar').text().trim()).toBe('學')
      expect(radarRequests()).toHaveLength(0)
    })

    it('姓名為英文：頭像取第一個字母，標題用完整姓名', async () => {
      useAuthStore().user = { studentpid: 'S-001', name: 'Amy Chen' } as never
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()

      expect(byId(wrapper, 'report-avatar').text().trim()).toBe('A')
      expect(tidyText(byId(wrapper, 'report-title').text())).toBe('Amy Chen 學員學習報告')
    })

    it('班級標籤為目前班級名稱，跟著頂部列的班級改變', async () => {
      const store = useCurrentSubjectStore()
      store.setCurrent('1002', 'SUB-M')
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()
      expect(byId(wrapper, 'report-course-tag').text().trim()).toBe('高中數學')

      store.setCurrent('1003', 'SUB-C')
      await flushPromises()
      expect(byId(wrapper, 'report-course-tag').text().trim()).toBe('高中國文')
    })

    it('三張統計卡顯示 API 回傳的總課程、進行中、已完成，數字後加「堂」', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()

      const total = flat(byId(wrapper, 'report-stat-total').text())
      const inProgress = flat(byId(wrapper, 'report-stat-in-progress').text())
      const completed = flat(byId(wrapper, 'report-stat-completed').text())
      expect(total).toContain('總課程')
      expect(total).toContain('12堂')
      expect(inProgress).toContain('進行中')
      expect(inProgress).toContain('5堂')
      expect(completed).toContain('已完成')
      expect(completed).toContain('7堂')
      // 三張卡互相獨立，沒有串到別張的數字
      expect(total).not.toContain('5堂')
      expect(inProgress).not.toContain('12堂')
      expect(completed).not.toContain('12堂')
    })

    it('統計數字為 0、undefined 或 null 時顯示 0堂', async () => {
      mockPost.mockResolvedValue(
        reportOk([reportItem()], {
          total_courses_sum: 0,
          in_progress_courses_sum: undefined,
          completed_courses_sum: null
        })
      )
      const wrapper = await mountReport()

      expect(flat(byId(wrapper, 'report-stat-total').text())).toContain('0堂')
      expect(flat(byId(wrapper, 'report-stat-in-progress').text())).toContain('0堂')
      expect(flat(byId(wrapper, 'report-stat-completed').text())).toContain('0堂')
    })

    it('列印卡是 type="button"，文字為「匯出與列印」「列印學習報告」', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()

      const btn = byId(wrapper, 'report-print')
      expect(btn.element.tagName).toBe('BUTTON')
      expect(btn.attributes('type')).toBe('button')
      expect(btn.text()).toContain('匯出與列印')
      expect(btn.text()).toContain('列印學習報告')
    })

    it('載入中：標頭卡仍存在，且在載入中區塊之上', async () => {
      mockPost.mockReturnValue(defer().promise)
      const wrapper = await mountReport()

      expect(wrapper.find('.loading-state').exists()).toBe(true)
      const hero = byId(wrapper, 'report-hero')
      expect(hero.exists()).toBe(true)
      expect(tidyText(byId(wrapper, 'report-title').text())).toBe('王小明 學員學習報告')
      expect(byId(wrapper, 'report-print').exists()).toBe(true)
      const loading = wrapper.find('.loading-state').element
      expect(hero.element.compareDocumentPosition(loading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('空狀態（沒有班級）：標頭卡仍存在，且在空狀態區塊之上', async () => {
      mockGetCourseList.mockReturnValue([])
      const wrapper = await mountReport()

      expect(wrapper.find('.empty-state').exists()).toBe(true)
      const hero = byId(wrapper, 'report-hero')
      expect(hero.exists()).toBe(true)
      expect(byId(wrapper, 'report-course-tag').text().trim()).toBe('未選擇班級')
      const empty = wrapper.find('.empty-state').element
      expect(hero.element.compareDocumentPosition(empty) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('空狀態（API 回空清單）：標頭卡仍存在', async () => {
      mockPost.mockResolvedValue(reportOk([]))
      const wrapper = await mountReport()

      expect(wrapper.find('.empty-state').exists()).toBe(true)
      expect(byId(wrapper, 'report-hero').exists()).toBe(true)
    })
  })

  describe('列印', () => {
    it('點「列印學習報告」呼叫 window.print 恰好一次', async () => {
      const print = spyPrint()
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()
      expect(print).not.toHaveBeenCalled()

      await byId(wrapper, 'report-print').trigger('click')

      expect(print).toHaveBeenCalledTimes(1)
    })

    it('空狀態下也能列印', async () => {
      const print = spyPrint()
      mockGetCourseList.mockReturnValue([])
      const wrapper = await mountReport()

      await byId(wrapper, 'report-print').trigger('click')

      expect(print).toHaveBeenCalledTimes(1)
    })
  })

  describe('分頁', () => {
    it('分頁列 role="tablist"，三個分頁依序為診斷分析、學習診斷、差距分析', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()

      const list = byId(wrapper, 'report-tabs')
      expect(list.attributes('role')).toBe('tablist')
      const buttons = list.findAll('[role="tab"]')
      expect(buttons).toHaveLength(3)
      expect(buttons.map((b) => b.attributes('data-testid'))).toEqual(
        TAB_KEYS.map((k) => `report-tab-${k}`)
      )
      expect(buttons.map((b) => b.text().trim())).toEqual(TAB_LABELS)
      buttons.forEach((b) => {
        expect(b.element.tagName).toBe('BUTTON')
        expect(b.attributes('type')).toBe('button')
      })
      TAB_KEYS.forEach((k) => {
        expect(panel(wrapper, k).attributes('role')).toBe('tabpanel')
      })
    })

    it('預設：診斷分析 aria-selected 為 true、其他為 false，只有診斷分析面板可見', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()

      expect(tabBtn(wrapper, 'diagnosis').attributes('aria-selected')).toBe('true')
      expect(tabBtn(wrapper, 'learning').attributes('aria-selected')).toBe('false')
      expect(tabBtn(wrapper, 'gap').attributes('aria-selected')).toBe('false')
      expect(visibleKeys(wrapper)).toEqual(['diagnosis'])
      // v-show：隱藏的面板仍在 DOM 中
      expect(panel(wrapper, 'learning').exists()).toBe(true)
      expect(panel(wrapper, 'gap').exists()).toBe(true)
      expect(isHidden(panel(wrapper, 'learning'))).toBe(true)
      expect(isHidden(panel(wrapper, 'gap'))).toBe(true)
    })

    it('點學習診斷、差距分析、診斷分析：選中狀態與可見面板跟著切換', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()

      await tabBtn(wrapper, 'learning').trigger('click')
      expect(selectedKeys(wrapper)).toEqual(['learning'])
      expect(visibleKeys(wrapper)).toEqual(['learning'])

      await tabBtn(wrapper, 'gap').trigger('click')
      expect(selectedKeys(wrapper)).toEqual(['gap'])
      expect(visibleKeys(wrapper)).toEqual(['gap'])

      await tabBtn(wrapper, 'diagnosis').trigger('click')
      expect(selectedKeys(wrapper)).toEqual(['diagnosis'])
      expect(visibleKeys(wrapper)).toEqual(['diagnosis'])
    })

    it('aria-controls 對應面板 id，aria-labelledby 對應分頁 id，id 不重複', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()

      const ids: string[] = []
      TAB_KEYS.forEach((key) => {
        const tab = tabBtn(wrapper, key)
        const pnl = panel(wrapper, key)
        const tabId = tab.attributes('id')
        const panelId = pnl.attributes('id')
        expect(tabId).toBeTruthy()
        expect(panelId).toBeTruthy()
        expect(tab.attributes('aria-controls')).toBe(panelId)
        expect(pnl.attributes('aria-labelledby')).toBe(tabId)
        ids.push(tabId!, panelId!)
        // 對應的元素確實是同一個
        expect(document.getElementById(panelId!)).toBe(pnl.element)
        expect(document.getElementById(tabId!)).toBe(tab.element)
      })
      expect(new Set(ids).size).toBe(6)
    })

    it('tabindex：選中的為 0、其他為 -1，切換後跟著變', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()
      const tabindexes = () => TAB_KEYS.map((k) => tabBtn(wrapper, k).attributes('tabindex'))

      expect(tabindexes()).toEqual(['0', '-1', '-1'])
      await tabBtn(wrapper, 'gap').trigger('click')
      expect(tabindexes()).toEqual(['-1', '-1', '0'])
      await tabBtn(wrapper, 'learning').trigger('click')
      expect(tabindexes()).toEqual(['-1', '0', '-1'])
    })

    it('鍵盤 →：切到下一個，到最後一個再按回到第一個，並移動焦點', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()

      await tabBtn(wrapper, 'diagnosis').trigger('keydown', { key: 'ArrowRight' })
      expect(selectedKeys(wrapper)).toEqual(['learning'])
      expect(visibleKeys(wrapper)).toEqual(['learning'])
      expect(document.activeElement).toBe(tabBtn(wrapper, 'learning').element)

      await tabBtn(wrapper, 'learning').trigger('keydown', { key: 'ArrowRight' })
      expect(selectedKeys(wrapper)).toEqual(['gap'])
      expect(document.activeElement).toBe(tabBtn(wrapper, 'gap').element)

      await tabBtn(wrapper, 'gap').trigger('keydown', { key: 'ArrowRight' })
      expect(selectedKeys(wrapper)).toEqual(['diagnosis'])
      expect(visibleKeys(wrapper)).toEqual(['diagnosis'])
      expect(document.activeElement).toBe(tabBtn(wrapper, 'diagnosis').element)
    })

    it('鍵盤 ←：切到上一個，在第一個再按循環到最後一個，並移動焦點', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()

      await tabBtn(wrapper, 'diagnosis').trigger('keydown', { key: 'ArrowLeft' })
      expect(selectedKeys(wrapper)).toEqual(['gap'])
      expect(visibleKeys(wrapper)).toEqual(['gap'])
      expect(document.activeElement).toBe(tabBtn(wrapper, 'gap').element)

      await tabBtn(wrapper, 'gap').trigger('keydown', { key: 'ArrowLeft' })
      expect(selectedKeys(wrapper)).toEqual(['learning'])
      expect(document.activeElement).toBe(tabBtn(wrapper, 'learning').element)

      await tabBtn(wrapper, 'learning').trigger('keydown', { key: 'ArrowLeft' })
      expect(selectedKeys(wrapper)).toEqual(['diagnosis'])
      expect(document.activeElement).toBe(tabBtn(wrapper, 'diagnosis').element)
    })

    it('鍵盤 End／Home：到最後一個與第一個，並移動焦點', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()

      await tabBtn(wrapper, 'diagnosis').trigger('keydown', { key: 'End' })
      expect(selectedKeys(wrapper)).toEqual(['gap'])
      expect(visibleKeys(wrapper)).toEqual(['gap'])
      expect(document.activeElement).toBe(tabBtn(wrapper, 'gap').element)

      // 已在最後一個再按 End：維持不動
      await tabBtn(wrapper, 'gap').trigger('keydown', { key: 'End' })
      expect(selectedKeys(wrapper)).toEqual(['gap'])

      await tabBtn(wrapper, 'gap').trigger('keydown', { key: 'Home' })
      expect(selectedKeys(wrapper)).toEqual(['diagnosis'])
      expect(visibleKeys(wrapper)).toEqual(['diagnosis'])
      expect(document.activeElement).toBe(tabBtn(wrapper, 'diagnosis').element)

      // 從中間的分頁按 Home
      await tabBtn(wrapper, 'learning').trigger('click')
      await tabBtn(wrapper, 'learning').trigger('keydown', { key: 'Home' })
      expect(selectedKeys(wrapper)).toEqual(['diagnosis'])
    })

    it('其他按鍵不改變分頁', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()

      await tabBtn(wrapper, 'diagnosis').trigger('keydown', { key: 'a' })
      await tabBtn(wrapper, 'diagnosis').trigger('keydown', { key: 'ArrowDown' })

      expect(selectedKeys(wrapper)).toEqual(['diagnosis'])
      expect(visibleKeys(wrapper)).toEqual(['diagnosis'])
    })

    it('切換分頁（點擊與鍵盤）後雷達圖是同一個元件實例：只掛載一次、沒有卸載', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()
      expect(chartLog.mounted).toBe(1)
      const first = wrapper.findComponent({ name: 'Chart' }).vm.$

      await tabBtn(wrapper, 'learning').trigger('click')
      await tabBtn(wrapper, 'gap').trigger('click')
      await tabBtn(wrapper, 'gap').trigger('keydown', { key: 'Home' })
      await tabBtn(wrapper, 'diagnosis').trigger('keydown', { key: 'End' })
      await tabBtn(wrapper, 'gap').trigger('keydown', { key: 'ArrowLeft' })
      expect(selectedKeys(wrapper)).toEqual(['learning'])

      expect(chartLog.mounted).toBe(1)
      expect(chartLog.unmounted).toBe(0)
      expect(chartLog.instances.size).toBe(1)
      expect(wrapper.findAllComponents({ name: 'Chart' })).toHaveLength(1)
      expect(wrapper.findComponent({ name: 'Chart' }).vm.$).toBe(first)
    })

    it('雷達圖在學習診斷面板內（report-radar 包住 Chart）', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()

      const radar = byId(wrapper, 'report-radar')
      expect(radar.exists()).toBe(true)
      expect(panel(wrapper, 'learning').element.contains(radar.element)).toBe(true)
      expect(radar.find('[data-testid="chart-stub"]').exists()).toBe(true)
      expect(wrapper.findComponent({ name: 'Chart' }).props('type')).toBe('radar')
    })

    it('沒有資料（API 回空清單）：不顯示分頁列與面板', async () => {
      mockPost.mockResolvedValue(reportOk([]))
      const wrapper = await mountReport()

      expect(byId(wrapper, 'report-tabs').exists()).toBe(false)
      TAB_KEYS.forEach((k) => {
        expect(tabBtn(wrapper, k).exists()).toBe(false)
        expect(panel(wrapper, k).exists()).toBe(false)
      })
      expect(wrapper.find('[role="tablist"]').exists()).toBe(false)
      expect(wrapper.find('[role="tabpanel"]').exists()).toBe(false)
    })

    it('沒有班級（空狀態）：不顯示分頁列與面板', async () => {
      mockGetCourseList.mockReturnValue([])
      const wrapper = await mountReport()

      expect(byId(wrapper, 'report-tabs').exists()).toBe(false)
      expect(wrapper.find('[role="tabpanel"]').exists()).toBe(false)
    })

    it('載入中：不顯示分頁列與面板', async () => {
      mockPost.mockReturnValue(defer().promise)
      const wrapper = await mountReport()

      expect(byId(wrapper, 'report-tabs').exists()).toBe(false)
      expect(wrapper.find('[role="tabpanel"]').exists()).toBe(false)
    })

    it('請求失敗（空狀態）：不顯示分頁列與面板', async () => {
      mockPost.mockRejectedValue(new Error('boom'))
      const wrapper = await mountReport()

      expect(wrapper.find('.empty-state').exists()).toBe(true)
      expect(byId(wrapper, 'report-tabs').exists()).toBe(false)
      expect(wrapper.find('[role="tabpanel"]').exists()).toBe(false)
    })
  })

  describe('診斷分析', () => {
    it('三種洞察各一筆：顯示三張卡、對應類型與標籤、文字為「科目: 回饋」', async () => {
      mockPost.mockResolvedValue(
        reportOk([
          reportItem({ id: 1, subject_name: '英文', strength_subject_score: 1, feedback: '很穩' }),
          reportItem({ id: 2, subject_name: '數學', improvement_suggestion_score: 1, feedback: '多練習' }),
          reportItem({ id: 3, subject_name: '國文', weak_subject_score: 1, feedback: '要加強' })
        ])
      )
      const wrapper = await mountReport()

      const cards = panel(wrapper, 'diagnosis').findAll('.insight-card')
      expect(cards).toHaveLength(3)
      expect(cards[0]!.classes()).toContain('success')
      expect(cards[0]!.text()).toContain('優勢科目')
      expect(cards[0]!.text()).toContain('英文: 很穩')
      expect(cards[1]!.classes()).toContain('warning')
      expect(cards[1]!.text()).toContain('改善建議')
      expect(cards[1]!.text()).toContain('數學: 多練習')
      expect(cards[2]!.classes()).toContain('danger')
      expect(cards[2]!.text()).toContain('待加強科目')
      expect(cards[2]!.text()).toContain('國文: 要加強')
      // 有洞察時不顯示「沒有建議」
      expect(wrapper.text()).not.toContain('目前尚無特定的學習建議，請繼續保持！')
    })

    it('卡片標題「學習洞察與改善建議」與小標籤「依學習數據分析」在診斷分析面板內', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem({ strength_subject_score: 1, feedback: 'ok' })]))
      const wrapper = await mountReport()

      const text = panel(wrapper, 'diagnosis').text()
      expect(text).toContain('學習洞察與改善建議')
      expect(text).toContain('依學習數據分析')
    })

    it('沒有洞察：顯示「目前尚無特定的學習建議，請繼續保持！」且沒有洞察卡', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem(), reportItem({ id: 2, subject_name: '數學' })]))
      const wrapper = await mountReport()

      expect(panel(wrapper, 'diagnosis').findAll('.insight-card')).toHaveLength(0)
      expect(panel(wrapper, 'diagnosis').text()).toContain('目前尚無特定的學習建議，請繼續保持！')
    })

    it('同一科目同時符合兩種旗標：每種各出一張卡，順序為優勢、待加強', async () => {
      mockPost.mockResolvedValue(
        reportOk([reportItem({ strength_subject_score: 1, weak_subject_score: 1, feedback: 'x' })])
      )
      const wrapper = await mountReport()

      const cards = panel(wrapper, 'diagnosis').findAll('.insight-card')
      expect(cards.map((c) => c.classes().filter((k) => k !== 'insight-card'))).toEqual([
        ['success'],
        ['danger']
      ])
    })
  })

  describe('學習診斷', () => {
    it('「全科目能力掌握度」卡標題在學習診斷面板內', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()

      expect(panel(wrapper, 'learning').text()).toContain('全科目能力掌握度')
    })

    it('report-topic-mastery 含「單科要點掌握度」「即將推出」與說明', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()

      const mastery = byId(wrapper, 'report-topic-mastery')
      expect(mastery.exists()).toBe(true)
      expect(panel(wrapper, 'learning').element.contains(mastery.element)).toBe(true)
      expect(mastery.text()).toContain('單科要點掌握度')
      expect(mastery.text()).toContain('即將推出')
      expect(flat(mastery.text())).toContain(
        flat('各科目章節要點的申論題與選擇題掌握度分析，將於後續版本提供。')
      )
    })
  })

  describe('差距分析', () => {
    it('report-pr-total 為 PR 加 avg_pr_value 取一位小數，卡片有標題與合計說明', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()], { avg_pr_value: 65.44 }))
      const wrapper = await mountReport()

      const total = byId(wrapper, 'report-pr-total')
      expect(panel(wrapper, 'gap').element.contains(total.element)).toBe(true)
      expect(tidyText(total.text())).toBe('PR 65.4')
      expect(panel(wrapper, 'gap').text()).toContain('全科目合計 PR 值')
      expect(panel(wrapper, 'gap').text()).toContain('同儕競爭與 PR 值分析')
    })

    it('avg_pr_value 四捨五入到一位小數（72.66 → PR 72.7）', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()], { avg_pr_value: 72.66 }))
      const wrapper = await mountReport()

      expect(tidyText(byId(wrapper, 'report-pr-total').text())).toBe('PR 72.7')
    })

    it('avg_pr_value 缺漏時為 PR 0', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()], { avg_pr_value: undefined }))
      const wrapper = await mountReport()

      expect(tidyText(byId(wrapper, 'report-pr-total').text())).toBe('PR 0')
    })

    it('表頭為「科目」「PR 值」；report-pr-row 數量等於 list 筆數，依序為各科名稱', async () => {
      mockPost.mockResolvedValue(
        reportOk([
          reportItem({ id: 1, subject_name: '英文' }),
          reportItem({ id: 2, subject_name: '數學' }),
          reportItem({ id: 3, subject_name: '國文' }),
          reportItem({ id: 4, subject_name: '自然' })
        ])
      )
      const wrapper = await mountReport()

      const table = byId(wrapper, 'report-pr-table')
      expect(panel(wrapper, 'gap').element.contains(table.element)).toBe(true)
      const head = flat(table.text())
      expect(head).toContain('科目')
      expect(head).toContain('PR值')
      const rows = wrapper.findAll('[data-testid="report-pr-row"]')
      expect(rows).toHaveLength(4)
      expect(rows.map((r) => r.text().split('PR')[0]!.trim())).toEqual(['英文', '數學', '國文', '自然'])
    })

    it('每列內容為科目名稱與 PR 加四捨五入的整數（72.6 → 73、72.4 → 72、100 → 100）', async () => {
      mockPost.mockResolvedValue(
        reportOk([
          reportItem({ id: 1, subject_name: '英文', pr_value: 72.6 }),
          reportItem({ id: 2, subject_name: '數學', pr_value: 72.4 }),
          reportItem({ id: 3, subject_name: '國文', pr_value: 100 })
        ])
      )
      const wrapper = await mountReport()

      const rows = wrapper.findAll('[data-testid="report-pr-row"]')
      expect(rows.map((r) => flat(r.text()))).toEqual(['英文PR73', '數學PR72', '國文PR100'])
    })

    it('pr_value 為 null、字串或無法轉成數字：null → PR 0、"88.4" → PR 88、"abc" → PR 0、缺漏 → PR 0', async () => {
      mockPost.mockResolvedValue(
        reportOk([
          reportItem({ id: 1, subject_name: '英文', pr_value: null }),
          reportItem({ id: 2, subject_name: '數學', pr_value: '88.4' }),
          reportItem({ id: 3, subject_name: '國文', pr_value: 'abc' }),
          reportItem({ id: 4, subject_name: '自然', pr_value: undefined })
        ])
      )
      const wrapper = await mountReport()

      const rows = wrapper.findAll('[data-testid="report-pr-row"]')
      expect(rows.map((r) => flat(r.text()))).toEqual(['英文PR0', '數學PR88', '國文PR0', '自然PR0'])
    })
  })

  describe('切換班級後請求失敗：標頭卡數值歸零', () => {
    it('班級 A 成功後切到班級 B 且請求 reject：三張統計卡為 0堂，PR 合計不再是 A 的值，顯示空狀態', async () => {
      const store = useCurrentSubjectStore()
      store.setCurrent('1001', 'SUB-A')
      mockPost
        .mockResolvedValueOnce(reportOk([reportItem()], { avg_pr_value: 65.4 }))
        .mockRejectedValueOnce(new Error('boom'))
      const wrapper = await mountReport()
      expect(flat(byId(wrapper, 'report-stat-total').text())).toContain('12堂')
      expect(tidyText(byId(wrapper, 'report-pr-total').text())).toBe('PR 65.4')

      store.setCurrent('1002', 'SUB-M')
      await flushPromises()

      expect(radarRequests()).toHaveLength(2)
      expect(flat(byId(wrapper, 'report-stat-total').text())).toContain('0堂')
      expect(flat(byId(wrapper, 'report-stat-in-progress').text())).toContain('0堂')
      expect(flat(byId(wrapper, 'report-stat-completed').text())).toContain('0堂')
      expect(flat(byId(wrapper, 'report-stat-total').text())).not.toContain('12堂')
      expect(flat(byId(wrapper, 'report-stat-in-progress').text())).not.toContain('5堂')
      expect(flat(byId(wrapper, 'report-stat-completed').text())).not.toContain('7堂')
      expect(wrapper.find('.empty-state').exists()).toBe(true)
      expect(byId(wrapper, 'report-pr-total').exists()).toBe(false)
      expect(byId(wrapper, 'report-tabs').exists()).toBe(false)
      expect(wrapper.text()).not.toContain('65.4')
    })

    it('班級 B 的回應 success 為 false：同樣歸零並顯示空狀態', async () => {
      const store = useCurrentSubjectStore()
      store.setCurrent('1001', 'SUB-A')
      mockPost
        .mockResolvedValueOnce(reportOk([reportItem()], { avg_pr_value: 65.4 }))
        .mockResolvedValueOnce({ data: { success: false, message: 'nope', data: null } })
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        const wrapper = await mountReport()
        expect(flat(byId(wrapper, 'report-stat-total').text())).toContain('12堂')

        store.setCurrent('1002', 'SUB-M')
        await flushPromises()

        expect(warnSpy).toHaveBeenCalled()
        expect(radarRequests()).toHaveLength(2)
        expect(flat(byId(wrapper, 'report-stat-total').text())).toContain('0堂')
        expect(flat(byId(wrapper, 'report-stat-in-progress').text())).toContain('0堂')
        expect(flat(byId(wrapper, 'report-stat-completed').text())).toContain('0堂')
        expect(wrapper.find('.empty-state').exists()).toBe(true)
        expect(byId(wrapper, 'report-pr-total').exists()).toBe(false)
        expect(byId(wrapper, 'report-tabs').exists()).toBe(false)
      } finally {
        warnSpy.mockRestore()
      }
    })

    it('(a) 切到 B 且 B 的請求未回來：載入中，三張統計卡為 0堂；B 回來後顯示 B 的數字', async () => {
      const store = useCurrentSubjectStore()
      store.setCurrent('1001', 'SUB-A')
      const pending = defer()
      mockPost
        .mockResolvedValueOnce(reportOk([reportItem()], { avg_pr_value: 65.4 }))
        .mockReturnValueOnce(pending.promise)
      const wrapper = await mountReport()
      expect(flat(byId(wrapper, 'report-stat-total').text())).toContain('12堂')

      store.setCurrent('1002', 'SUB-M')
      await flushPromises()

      expect(wrapper.find('.loading-state').exists()).toBe(true)
      expect(flat(byId(wrapper, 'report-stat-total').text())).toContain('0堂')
      expect(flat(byId(wrapper, 'report-stat-in-progress').text())).toContain('0堂')
      expect(flat(byId(wrapper, 'report-stat-completed').text())).toContain('0堂')

      pending.resolve(
        reportOk([reportItem({ subject_name: '數學' })], {
          avg_pr_value: 80,
          total_courses_sum: 20,
          in_progress_courses_sum: 8,
          completed_courses_sum: 12
        })
      )
      await flushPromises()

      expect(wrapper.find('.loading-state').exists()).toBe(false)
      expect(flat(byId(wrapper, 'report-stat-total').text())).toContain('20堂')
      expect(flat(byId(wrapper, 'report-stat-in-progress').text())).toContain('8堂')
      expect(flat(byId(wrapper, 'report-stat-completed').text())).toContain('12堂')
      expect(tidyText(byId(wrapper, 'report-pr-total').text())).toBe('PR 80')
    })

    it('(b) A 的請求未回來時 studentpid 消失並切到 B，A 之後成功回來：不顯示 A 的資料、沒有載入中', async () => {
      const store = useCurrentSubjectStore()
      store.setCurrent('1001', 'SUB-A')
      const pendingA = defer()
      mockPost.mockReturnValueOnce(pendingA.promise)
      const wrapper = await mountReport()
      expect(wrapper.find('.loading-state').exists()).toBe(true)

      useAuthStore().user = { name: '王小明' } as never
      store.setCurrent('1002', 'SUB-M')
      await flushPromises()
      expect(radarRequests()).toHaveLength(1)
      expect(wrapper.find('.loading-state').exists()).toBe(false)

      pendingA.resolve(reportOk([reportItem()], { avg_pr_value: 65.4 }))
      await flushPromises()

      expect(flat(byId(wrapper, 'report-stat-total').text())).toContain('0堂')
      expect(flat(byId(wrapper, 'report-stat-total').text())).not.toContain('12堂')
      expect(flat(byId(wrapper, 'report-stat-in-progress').text())).not.toContain('5堂')
      expect(flat(byId(wrapper, 'report-stat-completed').text())).not.toContain('7堂')
      expect(byId(wrapper, 'report-pr-total').exists()).toBe(false)
      expect(wrapper.find('.loading-state').exists()).toBe(false)
      expect(wrapper.find('.empty-state').exists()).toBe(true)
    })

    it('(c) A 成功後移除 studentpid 再切到 B：三張統計卡為 0堂、顯示空狀態', async () => {
      const store = useCurrentSubjectStore()
      store.setCurrent('1001', 'SUB-A')
      mockPost.mockResolvedValueOnce(reportOk([reportItem()], { avg_pr_value: 65.4 }))
      const wrapper = await mountReport()
      expect(flat(byId(wrapper, 'report-stat-total').text())).toContain('12堂')

      useAuthStore().user = { name: '王小明' } as never
      store.setCurrent('1002', 'SUB-M')
      await flushPromises()

      expect(radarRequests()).toHaveLength(1)
      expect(flat(byId(wrapper, 'report-stat-total').text())).toContain('0堂')
      expect(flat(byId(wrapper, 'report-stat-in-progress').text())).toContain('0堂')
      expect(flat(byId(wrapper, 'report-stat-completed').text())).toContain('0堂')
      expect(wrapper.find('.empty-state').exists()).toBe(true)
      expect(byId(wrapper, 'report-pr-total').exists()).toBe(false)
    })

    it('B 失敗後再切回 A 成功：數字與 PR 合計恢復', async () => {
      const store = useCurrentSubjectStore()
      store.setCurrent('1001', 'SUB-A')
      mockPost
        .mockResolvedValueOnce(reportOk([reportItem()], { avg_pr_value: 65.4 }))
        .mockRejectedValueOnce(new Error('boom'))
        .mockResolvedValueOnce(reportOk([reportItem()], { avg_pr_value: 65.4 }))
      const wrapper = await mountReport()

      store.setCurrent('1002', 'SUB-M')
      await flushPromises()
      expect(flat(byId(wrapper, 'report-stat-total').text())).toContain('0堂')

      store.setCurrent('1001', 'SUB-A')
      await flushPromises()

      expect(radarRequests()).toHaveLength(3)
      expect(flat(byId(wrapper, 'report-stat-total').text())).toContain('12堂')
      expect(flat(byId(wrapper, 'report-stat-in-progress').text())).toContain('5堂')
      expect(flat(byId(wrapper, 'report-stat-completed').text())).toContain('7堂')
      expect(tidyText(byId(wrapper, 'report-pr-total').text())).toBe('PR 65.4')
      expect(byId(wrapper, 'report-tabs').exists()).toBe(true)
    })
  })

  describe('缺少 studentpid', () => {
    it('有 user 但沒有 studentpid、有班級：不請求、沒有載入中、顯示空狀態、標頭卡仍在', async () => {
      useAuthStore().user = { name: '王小明' } as never
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()

      expect(radarRequests()).toHaveLength(0)
      expect(wrapper.find('.loading-state').exists()).toBe(false)
      expect(wrapper.find('.empty-state').exists()).toBe(true)
      expect(byId(wrapper, 'report-hero').exists()).toBe(true)
      expect(byId(wrapper, 'report-tabs').exists()).toBe(false)
    })

    it('學員編號缺少時，班級切換也不請求且不會卡在載入中', async () => {
      const store = useCurrentSubjectStore()
      useAuthStore().user = { name: '王小明' } as never
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()

      store.setCurrent('1002', 'SUB-M')
      await flushPromises()

      expect(radarRequests()).toHaveLength(0)
      expect(wrapper.find('.loading-state').exists()).toBe(false)
      expect(wrapper.find('.empty-state').exists()).toBe(true)
    })
  })

  describe('依頂部列選中的班級', () => {
    const lastPayload = () => radarRequests().at(-1)![1] as Record<string, unknown>
    const tag = (wrapper: VueWrapper) => byId(wrapper, 'report-course-tag').text().trim()

    it('setCurrent 到班級 A：以 A 的 course_seq 請求，標頭顯示 A 的班級名稱', async () => {
      useCurrentSubjectStore().setCurrent('1002', 'SUB-M')
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()

      expect(radarRequests()).toHaveLength(1)
      expect(lastPayload()).toEqual({ studentpid: 'S-001', course_seq: 1002 })
      expect(tag(wrapper)).toBe('高中數學')
    })

    it('之後只 selectClass(B)、不選科目：以 B 的 course_seq 重新請求，標頭換成 B', async () => {
      const store = useCurrentSubjectStore()
      store.setCurrent('1001', 'SUB-A')
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()
      expect(radarRequests()).toHaveLength(1)
      expect(tag(wrapper)).toBe('高中英文')

      store.selectClass('1003')
      await flushPromises()

      expect(radarRequests()).toHaveLength(2)
      expect(lastPayload()).toEqual({ studentpid: 'S-001', course_seq: 1003 })
      expect(tag(wrapper)).toBe('高中國文')
      // 只選班級不改當前科目
      expect(store.classId).toBe('1001')
      expect(store.subjectId).toBe('SUB-A')
    })

    it('完全沒有當前科目時，selectClass 也會讓報告換班級', async () => {
      const store = useCurrentSubjectStore()
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()
      expect(lastPayload()).toEqual({ studentpid: 'S-001', course_seq: 1001 })

      store.selectClass(1002)
      await flushPromises()

      expect(radarRequests()).toHaveLength(2)
      expect(lastPayload()).toEqual({ studentpid: 'S-001', course_seq: 1002 })
      expect(tag(wrapper)).toBe('高中數學')
    })

    it('selectClass 到不在清單內的值：回到第一個班級', async () => {
      const store = useCurrentSubjectStore()
      store.setCurrent('1002', 'SUB-M')
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()
      expect(tag(wrapper)).toBe('高中數學')

      store.selectClass('9999')
      await flushPromises()

      expect(lastPayload()).toEqual({ studentpid: 'S-001', course_seq: 1001 })
      expect(tag(wrapper)).toBe('高中英文')
    })
  })

  describe('分頁鍵盤：修飾鍵不攔截', () => {
    /** 直接派發可取消的 keydown，才能檢查 defaultPrevented */
    const press = async (
      wrapper: VueWrapper,
      key: string,
      from: string,
      mods: { altKey?: boolean; ctrlKey?: boolean; metaKey?: boolean } = {}
    ) => {
      const event = new KeyboardEvent('keydown', {
        key,
        bubbles: true,
        cancelable: true,
        ...mods
      })
      tabBtn(wrapper, from).element.dispatchEvent(event)
      await flushPromises()
      return event
    }

    it('Alt+←、Ctrl+Home、Meta+→：分頁不變、事件沒有被 preventDefault', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()

      const alt = await press(wrapper, 'ArrowLeft', 'diagnosis', { altKey: true })
      expect(selectedKeys(wrapper)).toEqual(['diagnosis'])
      expect(alt.defaultPrevented).toBe(false)

      // 先切到中間的分頁，Ctrl+Home 若被處理就會回到第一個
      await tabBtn(wrapper, 'learning').trigger('click')
      const ctrl = await press(wrapper, 'Home', 'learning', { ctrlKey: true })
      expect(selectedKeys(wrapper)).toEqual(['learning'])
      expect(ctrl.defaultPrevented).toBe(false)

      const meta = await press(wrapper, 'ArrowRight', 'learning', { metaKey: true })
      expect(selectedKeys(wrapper)).toEqual(['learning'])
      expect(visibleKeys(wrapper)).toEqual(['learning'])
      expect(meta.defaultPrevented).toBe(false)
    })

    it('Ctrl+End 與 Alt+→ 同樣不處理', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()

      const end = await press(wrapper, 'End', 'diagnosis', { ctrlKey: true })
      const right = await press(wrapper, 'ArrowRight', 'diagnosis', { altKey: true })

      expect(selectedKeys(wrapper)).toEqual(['diagnosis'])
      expect(end.defaultPrevented).toBe(false)
      expect(right.defaultPrevented).toBe(false)
    })

    it('Shift+←：仍切換分頁且被 preventDefault', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()
      const event = new KeyboardEvent('keydown', {
        key: 'ArrowLeft',
        shiftKey: true,
        bubbles: true,
        cancelable: true
      })

      tabBtn(wrapper, 'diagnosis').element.dispatchEvent(event)
      await flushPromises()

      expect(selectedKeys(wrapper)).toEqual(['gap'])
      expect(event.defaultPrevented).toBe(true)
    })

    it('不帶修飾鍵的 ←：仍切換分頁且被 preventDefault', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()

      const left = await press(wrapper, 'ArrowLeft', 'diagnosis')

      expect(selectedKeys(wrapper)).toEqual(['gap'])
      expect(left.defaultPrevented).toBe(true)
    })
  })

  describe('resize 監聽', () => {
    it('卸載後以 "resize" 呼叫 removeEventListener，且與 addEventListener 是同一個函式', async () => {
      const addSpy = vi.spyOn(window, 'addEventListener')
      const removeSpy = vi.spyOn(window, 'removeEventListener')
      try {
        mockPost.mockResolvedValue(reportOk([reportItem()]))
        const wrapper = await mountReport()
        const added = addSpy.mock.calls.filter((c) => c[0] === 'resize').map((c) => c[1])
        expect(added.length).toBeGreaterThanOrEqual(1)
        expect(removeSpy.mock.calls.filter((c) => c[0] === 'resize')).toHaveLength(0)

        wrapper.unmount()
        wrappers.splice(wrappers.indexOf(wrapper), 1)

        const removed = removeSpy.mock.calls.filter((c) => c[0] === 'resize').map((c) => c[1])
        expect(removed.length).toBeGreaterThanOrEqual(1)
        expect(removed.every((fn) => added.includes(fn))).toBe(true)
        // 加入的 resize handler 都有被同一個函式移除
        expect(added.every((fn) => removed.includes(fn))).toBe(true)
      } finally {
        addSpy.mockRestore()
        removeSpy.mockRestore()
      }
    })
  })

  describe('列印時的雷達圖尺寸', () => {
    type FakeChart = {
      ctx: unknown
      stop: ReturnType<typeof vi.fn>
      resize: ReturnType<typeof vi.fn>
      reset: ReturnType<typeof vi.fn>
      update: ReturnType<typeof vi.fn>
    }
    const makeChart = (ctx: unknown = {}): FakeChart => ({
      ctx,
      stop: vi.fn(),
      resize: vi.fn(),
      reset: vi.fn(),
      update: vi.fn()
    })
    // 有 getChart 的 Chart 替身：render function 的替身要用 expose 才會暴露給 ref
    const chartStubWith = (chart: FakeChart) =>
      defineComponent({
        name: 'Chart',
        props: {
          type: { type: String, default: '' },
          data: { type: Object, default: () => ({}) },
          options: { type: Object, default: () => ({}) }
        },
        setup(_, { expose }) {
          expose({ getChart: () => chart })
          return () => h('canvas', { 'data-testid': 'chart-stub' })
        }
      })
    // getChart 每次都讀 holder.current，測試中可以換成另一個實例（模擬 PrimeVue 重建）
    const chartStubFrom = (holder: { current: FakeChart }) =>
      defineComponent({
        name: 'Chart',
        props: {
          type: { type: String, default: '' },
          data: { type: Object, default: () => ({}) },
          options: { type: Object, default: () => ({}) }
        },
        setup(_, { expose }) {
          expose({ getChart: () => holder.current })
          return () => h('canvas', { 'data-testid': 'chart-stub' })
        }
      })
    const mountWithChart = async (
      chart: FakeChart,
      stub: ReturnType<typeof chartStubWith> = chartStubWith(chart)
    ) => {
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = shallowMount(DiagnosisTab, {
        attachTo: document.body,
        global: { stubs: { Card: FullCardStub, Tag: TagStub, Chart: stub } }
      })
      wrappers.push(wrapper)
      await flushPromises()
      return wrapper
    }
    const fire = (type: 'beforeprint' | 'afterprint') => window.dispatchEvent(new Event(type))

    it('學習診斷分頁：beforeprint 先 stop() 再 resize(600, 420) 恰好一次；afterprint 以無參數 resize() 一次', async () => {
      const chart = makeChart()
      const wrapper = await mountWithChart(chart)
      await tabBtn(wrapper, 'learning').trigger('click')
      await flushPromises()
      // 第一次顯示時 revealedCharts 的那次 resize 不算
      chart.resize.mockClear()
      chart.stop.mockClear()

      fire('beforeprint')

      expect(chart.stop).toHaveBeenCalledTimes(1)
      expect(chart.resize).toHaveBeenCalledTimes(1)
      expect(chart.resize).toHaveBeenCalledWith(600, 420)
      expect(chart.stop.mock.invocationCallOrder[0]).toBeLessThan(
        chart.resize.mock.invocationCallOrder[0]!
      )

      chart.resize.mockClear()
      fire('afterprint')

      expect(chart.resize).toHaveBeenCalledTimes(1)
      expect(chart.resize.mock.calls[0]).toEqual([])
    })

    it.each(['diagnosis', 'gap'] as const)('%s 分頁：列印前後都不呼叫 resize 與 stop', async (key) => {
      const chart = makeChart()
      const wrapper = await mountWithChart(chart)
      if (key !== 'diagnosis') {
        await tabBtn(wrapper, key).trigger('click')
        await flushPromises()
      }
      chart.resize.mockClear()
      chart.stop.mockClear()

      fire('beforeprint')
      fire('afterprint')

      expect(chart.stop).not.toHaveBeenCalled()
      expect(chart.resize).not.toHaveBeenCalled()
    })

    it('先到學習診斷再離開，已不在學習診斷分頁時列印不調整', async () => {
      const chart = makeChart()
      const wrapper = await mountWithChart(chart)
      await tabBtn(wrapper, 'learning').trigger('click')
      await tabBtn(wrapper, 'gap').trigger('click')
      await flushPromises()
      chart.resize.mockClear()
      chart.stop.mockClear()

      fire('beforeprint')
      fire('afterprint')

      expect(chart.stop).not.toHaveBeenCalled()
      expect(chart.resize).not.toHaveBeenCalled()
    })

    it('實例的 ctx 為 null：兩個事件都不呼叫 resize、不拋錯', async () => {
      const chart = makeChart(null)
      const wrapper = await mountWithChart(chart)
      await tabBtn(wrapper, 'learning').trigger('click')
      await flushPromises()
      chart.resize.mockClear()

      expect(() => {
        fire('beforeprint')
        fire('afterprint')
      }).not.toThrow()

      expect(chart.stop).not.toHaveBeenCalled()
      expect(chart.resize).not.toHaveBeenCalled()
    })

    it('沒有 beforeprint 直接 afterprint：不呼叫 resize', async () => {
      const chart = makeChart()
      const wrapper = await mountWithChart(chart)
      await tabBtn(wrapper, 'learning').trigger('click')
      await flushPromises()
      chart.resize.mockClear()

      fire('afterprint')

      expect(chart.resize).not.toHaveBeenCalled()
    })

    it('afterprint 之後記錄已清掉：再一次 afterprint 不會重複 resize', async () => {
      const chart = makeChart()
      const wrapper = await mountWithChart(chart)
      await tabBtn(wrapper, 'learning').trigger('click')
      await flushPromises()
      chart.resize.mockClear()

      fire('beforeprint')
      fire('afterprint')
      chart.resize.mockClear()
      fire('afterprint')

      expect(chart.resize).not.toHaveBeenCalled()
    })

    it('列印期間實例被銷毀並重建：afterprint 不對已銷毀的 A 或新的 B 呼叫 resize、不拋錯，記錄已清掉', async () => {
      const chartA = makeChart()
      const chartB = makeChart()
      const holder = { current: chartA }
      const wrapper = await mountWithChart(chartA, chartStubFrom(holder))
      await tabBtn(wrapper, 'learning').trigger('click')
      await flushPromises()
      chartA.resize.mockClear()
      chartB.resize.mockClear()

      fire('beforeprint')
      expect(chartA.resize).toHaveBeenCalledTimes(1)
      expect(chartA.resize).toHaveBeenCalledWith(600, 420)

      // 模擬 PrimeVue 重建：A 已 destroy()（ctx 為 null），getChart 改回傳新實例 B
      chartA.ctx = null
      holder.current = chartB
      chartA.resize.mockClear()

      expect(() => fire('afterprint')).not.toThrow()
      expect(chartA.resize).not.toHaveBeenCalled()
      expect(chartB.resize).not.toHaveBeenCalled()

      // 記錄已立即清掉：再一次 afterprint 仍不呼叫
      expect(() => fire('afterprint')).not.toThrow()
      expect(chartA.resize).not.toHaveBeenCalled()
      expect(chartB.resize).not.toHaveBeenCalled()
    })

    it('卸載後以同一個函式移除 beforeprint 與 afterprint，再觸發事件不呼叫 resize', async () => {
      const addSpy = vi.spyOn(window, 'addEventListener')
      const removeSpy = vi.spyOn(window, 'removeEventListener')
      try {
        const chart = makeChart()
        const wrapper = await mountWithChart(chart)
        await tabBtn(wrapper, 'learning').trigger('click')
        await flushPromises()

        for (const type of ['beforeprint', 'afterprint']) {
          const added = addSpy.mock.calls.filter((c) => c[0] === type).map((c) => c[1])
          expect(added.length).toBeGreaterThanOrEqual(1)
          expect(removeSpy.mock.calls.filter((c) => c[0] === type)).toHaveLength(0)
        }

        wrapper.unmount()
        wrappers.splice(wrappers.indexOf(wrapper), 1)

        for (const type of ['beforeprint', 'afterprint']) {
          const added = addSpy.mock.calls.filter((c) => c[0] === type).map((c) => c[1])
          const removed = removeSpy.mock.calls.filter((c) => c[0] === type).map((c) => c[1])
          expect(removed.length).toBeGreaterThanOrEqual(1)
          expect(added.every((fn) => removed.includes(fn))).toBe(true)
          expect(removed.every((fn) => added.includes(fn))).toBe(true)
        }

        chart.resize.mockClear()
        chart.stop.mockClear()
        fire('beforeprint')
        fire('afterprint')
        expect(chart.stop).not.toHaveBeenCalled()
        expect(chart.resize).not.toHaveBeenCalled()
      } finally {
        addSpy.mockRestore()
        removeSpy.mockRestore()
      }
    })

    describe('@media print 樣式', () => {
      const source = readFileSync(
        resolve(process.cwd(), 'app/components/student-area/DiagnosisTab.vue'),
        'utf-8'
      )

      /** 以大括號配對取出 @media print { … } 內部文字 */
      const printBlock = (): string => {
        const start = source.indexOf('@media print')
        expect(start).toBeGreaterThanOrEqual(0)
        const open = source.indexOf('{', start)
        let depth = 0
        for (let i = open; i < source.length; i++) {
          if (source[i] === '{') depth++
          else if (source[i] === '}') {
            depth--
            if (depth === 0) return source.slice(open + 1, i)
          }
        }
        throw new Error('@media print 區塊沒有結尾')
      }

      /** 回傳選擇器完全相符的所有規則內容（選擇器清單以逗號拆開） */
      const bodiesOf = (selector: string): string[] => {
        const bodies: string[] = []
        const css = printBlock()
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .replace(/^\s*\/\/.*$/gm, '')
        for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
          const selectors = m[1]!.split(',').map((s) => s.replace(/\s+/g, ' ').trim())
          if (selectors.includes(selector)) bodies.push(m[2]!.replace(/\s+/g, ' '))
        }
        return bodies
      }
      const avoidsBreak = (bodies: string[]) =>
        bodies.some((b) => /break-inside:\s*avoid\b/.test(b))

      it('.report-card 的規則沒有 break-inside: avoid（卡片可以跨頁）', () => {
        expect(printBlock()).toMatch(/\.report-card\b/)
        expect(avoidsBreak(bodiesOf('.report-card'))).toBe(false)
      })

      it('.report-card 的列印規則有 display: block 且仍沒有 break-inside: avoid', () => {
        const bodies = bodiesOf('.report-card')
        expect(bodies.length).toBeGreaterThan(0)
        // flex 欄的卡片在 Chromium 跨頁切割時內容會消失，列印時改回 block
        expect(bodies.some((b) => /(^|[\s;])display:\s*block\b/.test(b))).toBe(true)
        expect(avoidsBreak(bodies)).toBe(false)
      })

      it.each(['.report-hero', '.insight-card', '.pr-table tr', '.radar-chart'])(
        '%s 有 break-inside: avoid',
        (selector) => {
          const bodies = bodiesOf(selector)
          expect(bodies.length).toBeGreaterThan(0)
          expect(avoidsBreak(bodies)).toBe(true)
        }
      )

      it('雷達圖畫布最寬 100% 且高度 auto，皆為 !important', () => {
        const bodies = [...bodiesOf('.radar-chart canvas'), ...bodiesOf('.radar-chart :deep(canvas)')]
        expect(bodies.length).toBeGreaterThan(0)
        expect(bodies.some((b) => /max-width:\s*100%\s*!important/.test(b))).toBe(true)
        expect(bodies.some((b) => /height:\s*auto\s*!important/.test(b))).toBe(true)
      })
    })
  })

  describe('舊版面已移除', () => {
    it('沒有「個人學習戰力分析」「同儕競爭力分析」「同儕競爭位置圖」等舊文字', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()

      const text = wrapper.text()
      expect(text).not.toContain('個人學習戰力分析')
      expect(text).not.toContain('同儕競爭力分析')
      expect(text).not.toContain('同儕競爭位置圖')
      // 寫死的位置圖標記與已刪除的 isOpen 提示也不存在
      expect(text).not.toContain('平均水準')
      expect(text).not.toContain('頂標')
      expect(text).not.toContain('尚未開放。')
    })

    it('沒有 .tab-header、.tab-title、.position-chart、.cohort-badges', async () => {
      mockPost.mockResolvedValue(reportOk([reportItem()]))
      const wrapper = await mountReport()

      expect(wrapper.find('.tab-header').exists()).toBe(false)
      expect(wrapper.find('.tab-title').exists()).toBe(false)
      expect(wrapper.find('.position-chart').exists()).toBe(false)
      expect(wrapper.find('.cohort-badges').exists()).toBe(false)
    })

    it('空狀態也沒有舊的 .tab-header 與說明（頁面標題由 PageHero 提供）', async () => {
      mockGetCourseList.mockReturnValue([])
      const wrapper = await mountReport()

      expect(wrapper.find('.tab-header').exists()).toBe(false)
      expect(wrapper.text()).not.toContain('您的整體學習進度與數據概覽')
    })
  })

  describe('學習診斷格線', () => {
    const sfc = readFileSync(
      resolve(process.cwd(), 'app/components/student-area/DiagnosisTab.vue'),
      'utf-8'
    )
    const styleStart = sfc.indexOf('<style')
    // 去掉註解，空白壓成單一空格，方便比對
    const css = sfc
      .slice(styleStart)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '')
      .replace(/\s+/g, ' ')

    /** 從 open（'{' 的位置）以大括號配對取出內部文字 */
    const blockAt = (open: number): string => {
      let depth = 0
      for (let i = open; i < css.length; i++) {
        if (css[i] === '{') depth++
        else if (css[i] === '}') {
          depth--
          if (depth === 0) return css.slice(open + 1, i)
        }
      }
      throw new Error('樣式區塊沒有結尾')
    }

    /** 選擇器以 .learning-grid 結尾（含巢狀的 SCSS 區塊）的所有規則內容 */
    const gridBlocks = (): string[] => {
      const blocks: string[] = []
      for (const m of css.matchAll(/\.learning-grid\s*\{/g)) {
        blocks.push(blockAt(m.index! + m[0].length - 1))
      }
      return blocks
    }

    it('樣式裡找得到 .learning-grid 規則', () => {
      expect(styleStart).toBeGreaterThanOrEqual(0)
      expect(gridBlocks().length).toBeGreaterThan(0)
    })

    it('.learning-grid 的欄數依自身寬度自動換欄：repeat(auto-fit, minmax(min(100%, 512px), 1fr))', () => {
      expect(
        gridBlocks().some((b) =>
          /grid-template-columns:\s*repeat\(\s*auto-fit\s*,\s*minmax\(\s*min\(\s*100%\s*,\s*512px\s*\)\s*,\s*1fr\s*\)\s*\)/.test(
            b
          )
        )
      ).toBe(true)
    })

    it('沒有任何 .learning-grid 規則把欄數設為 1fr 1fr', () => {
      const blocks = gridBlocks()
      expect(blocks.length).toBeGreaterThan(0)
      for (const b of blocks) {
        expect(b).not.toMatch(/grid-template-columns:\s*1fr\s+1fr\b/)
      }
    })

    it('列印時 .learning-grid 為單欄：@media print 內設 grid-template-columns: minmax(0, 1fr)', () => {
      const printBlocks = [...css.matchAll(/@media[^{]*print[^{]*\{/g)]
      expect(printBlocks.length).toBeGreaterThan(0)
      // blockAt 以整份 css 的位置計算，所以巢狀搜尋時要加上 print 區塊的起點
      const found = printBlocks.some((pm) => {
        const start = pm.index! + pm[0].length
        const body = blockAt(start - 1)
        return [...body.matchAll(/\.learning-grid\s*\{/g)].some((m) =>
          /grid-template-columns:\s*minmax\(\s*0\s*,\s*1fr\s*\)/.test(
            blockAt(start + m.index! + m[0].length - 1)
          )
        )
      })
      expect(found).toBe(true)
    })

    it('沒有 min-width: 1024px 的媒體查詢改 .learning-grid 的欄數', () => {
      // 巢狀在 .learning-grid 裡面
      for (const b of gridBlocks()) {
        expect(b).not.toMatch(/min-width:\s*1024px/)
      }
      // 或包在 min-width: 1024px 的媒體查詢裡面
      for (const m of css.matchAll(/@media[^{]*min-width:\s*1024px[^{]*\{/g)) {
        const body = blockAt(m.index! + m[0].length - 1)
        expect(body).not.toContain('.learning-grid')
      }
    })
  })
})
