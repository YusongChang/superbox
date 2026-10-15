import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h } from 'vue'
import { shallowMount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import WatchHistoryTab from '~/components/student-area/WatchHistoryTab.vue'
import { useAuthStore } from '~/stores/auth'
import { useCurrentSubjectStore } from '~/stores/currentSubject'

// Mock useBackendApi：/play-record/list 回傳由各測試決定
const mockPost = vi.fn()
vi.mock('~/composables/useBackendApi', () => ({
  useBackendApi: () => ({ post: mockPost })
}))

// getNames 可由各測試覆寫 (預設為「未過期」)；beforeEach 會還原預設值
const DEFAULT_NAMES = { courseName: '高中英文 第一冊', lesson: '第1堂', is_expire: 0 }
// getSubjectStringsByKeyword 預設回傳 []，可由各測試覆寫；beforeEach 會還原
const { mockGetNames, mockGetSubjectStrings } = vi.hoisted(() => ({
  mockGetNames: vi.fn(),
  mockGetSubjectStrings: vi.fn()
}))
vi.mock('~/composables/useCourseCache', () => ({
  useCourseCache: () => ({
    getNames: mockGetNames,
    isSyncing: { value: false },
    getSubjectStringsByKeyword: mockGetSubjectStrings
  })
}))

const makeRecord = (id: number, courseSeq: number, videoName: string) => ({
  id,
  subject_string: `SUB-${String(courseSeq)}`,
  course_seq: courseSeq,
  video_name: videoName,
  course_name: '高中英文 第一冊',
  total_length: 100,
  now_length: 10,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z'
})

const RECORD_A = makeRecord(1, 1001, 'VID_A')
const RECORD_B = makeRecord(2, 1002, 'VID_B')

// shallowMount 預設不渲染 slot，這裡讓 Card 的 #content 能實際渲染出來 (class 由 Vue 自動穿透到根節點)
const CardStub = defineComponent({
  name: 'Card',
  setup(_, { slots }) {
    return () => h('div', { class: 'card-stub' }, slots.content?.())
  }
})
// Button stub 保留 label 文字，class 由 Vue 自動穿透，讓 .continue-btn 選擇器可用
const ButtonStub = defineComponent({
  name: 'Button',
  props: { label: String, icon: String },
  setup(props) {
    return () => h('button', props.label)
  }
})

describe('WatchHistoryTab - 過期科目不顯示「繼續觀看」按鈕', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>
  let wrappers: VueWrapper[]

  beforeEach(() => {
    setActivePinia(createPinia())
    // store 的班級或科目改變時，元件只在已登入（token 非空）時才重新載入
    useAuthStore().token = 'test-token'
    mockGetNames.mockReset()
    mockGetNames.mockReturnValue(DEFAULT_NAMES)
    mockGetSubjectStrings.mockReset()
    mockGetSubjectStrings.mockReturnValue([])
    mockPost.mockReset()
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    wrappers = []
  })

  afterEach(() => {
    wrappers.forEach((w) => w.unmount())
    errorSpy.mockRestore()
  })

  /** 掛載並載入觀看紀錄 */
  const mountWith = async (records: Array<ReturnType<typeof makeRecord>>) => {
    mockPost.mockImplementation(() =>
      Promise.resolve({ data: { error_code: 0, data: records } }))
    const wrapper = shallowMount(WatchHistoryTab, {
      global: { stubs: { Card: CardStub, Button: ButtonStub } }
    })
    wrappers.push(wrapper)
    await flushPromises()
    expect(mockPost).toHaveBeenCalledWith('/play-record/list', expect.anything())
    return wrapper
  }

  /** 讓畫面依目前 getNames 的回傳值重新渲染 (mock 不是響應式的) */
  const rerender = async (wrapper: VueWrapper) => {
    wrapper.vm.$forceUpdate()
    await flushPromises()
  }

  it('未過期 (is_expire: 0)：「繼續觀看」按鈕存在，卡片沒有 is-expired', async () => {
    const wrapper = await mountWith([RECORD_A])

    expect(wrapper.findAll('.card-stub')).toHaveLength(1)
    expect(wrapper.find('.continue-btn').exists()).toBe(true)
    expect(wrapper.find('.is-expired').exists()).toBe(false)
  })

  it('已過期 (is_expire: 1)：卡片仍渲染且帶有 is-expired，但沒有「繼續觀看」按鈕', async () => {
    mockGetNames.mockReturnValue({ ...DEFAULT_NAMES, is_expire: 1 })
    const wrapper = await mountWith([RECORD_A])

    // 確認卡片本身有渲染出來，避免「整張卡片不存在」造成的假通過
    expect(wrapper.findAll('.card-stub')).toHaveLength(1)
    expect(wrapper.find('.is-expired').exists()).toBe(true)
    expect(wrapper.find('.continue-btn').exists()).toBe(false)
  })

  it('getNames 回傳 null (快取查不到)：視同過期，卡片帶有 is-expired，沒有「繼續觀看」按鈕', async () => {
    // 載入時快取仍查得到 (否則該筆會在載入階段就被濾掉)，之後快取查不到
    const wrapper = await mountWith([RECORD_A])
    expect(wrapper.find('.continue-btn').exists()).toBe(true)

    mockGetNames.mockReturnValue(null)
    await rerender(wrapper)

    expect(wrapper.findAll('.card-stub')).toHaveLength(1)
    expect(wrapper.find('.is-expired').exists()).toBe(true)
    expect(wrapper.find('.continue-btn').exists()).toBe(false)
  })

  it('同一份清單混合過期與未過期：只有未過期的那張卡片有「繼續觀看」按鈕', async () => {
    mockGetNames.mockImplementation((courseSeq: number) => ({
      ...DEFAULT_NAMES,
      is_expire: courseSeq === RECORD_A.course_seq ? 1 : 0
    }))
    const wrapper = await mountWith([RECORD_A, RECORD_B])

    const cards = wrapper.findAll('.card-stub')
    expect(cards).toHaveLength(2)
    expect(cards[0]!.classes()).toContain('is-expired')
    expect(cards[0]!.find('.continue-btn').exists()).toBe(false)
    expect(cards[1]!.classes()).not.toContain('is-expired')
    expect(cards[1]!.find('.continue-btn').exists()).toBe(true)
    expect(wrapper.findAll('.continue-btn')).toHaveLength(1)
  })

  it('邊界：名稱資料沒有 is_expire 欄位 (undefined) 不算過期', async () => {
    mockGetNames.mockReturnValue({ courseName: '高中英文 第一冊', lesson: '第1堂' })
    const wrapper = await mountWith([RECORD_A])

    expect(wrapper.find('.is-expired').exists()).toBe(false)
    expect(wrapper.find('.continue-btn').exists()).toBe(true)
  })
})

// ===== 依頂部列的當前班級／科目篩選 =====

const SUBJECT_X = 'X'

const makeXRecord = (id: number, courseSeq: number, videoName: string) => ({
  ...makeRecord(id, courseSeq, videoName),
  subject_string: SUBJECT_X
})

// DateRangeFilter 與 Paginator 以可觀察的替身取代：前者由測試觸發 filter，後者暴露 first / totalRecords
const DateRangeFilterStub = defineComponent({
  name: 'DateRangeFilter',
  props: { filteredCount: Number },
  emits: ['filter'],
  setup() {
    return () => h('div', { class: 'filter-stub' })
  }
})
const PaginatorStub = defineComponent({
  name: 'Paginator',
  props: { first: Number, rows: Number, totalRecords: Number },
  emits: ['page', 'update:first'],
  setup(props) {
    return () =>
      h('div', {
        class: 'paginator-stub',
        'data-first': String(props.first),
        'data-total': String(props.totalRecords)
      })
  }
})
const SpinnerStub = defineComponent({
  name: 'ProgressSpinner',
  setup() {
    return () => h('div', { class: 'spinner-stub' })
  }
})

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

const okResponse = (
  records: Array<ReturnType<typeof makeRecord>>,
  pagination?: { total: number; current_page: number; per_page: number }
) => ({ data: { error_code: 0, data: records, ...(pagination ? { pagination } : {}) } })

describe('WatchHistoryTab - 依頂部列的當前班級與科目篩選', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>
  let wrappers: VueWrapper[]

  beforeEach(() => {
    setActivePinia(createPinia())
    // store 的班級或科目改變時，元件只在已登入（token 非空）時才重新載入
    useAuthStore().token = 'test-token'
    mockGetNames.mockReset()
    mockGetNames.mockReturnValue(DEFAULT_NAMES)
    mockGetSubjectStrings.mockReset()
    mockGetSubjectStrings.mockReturnValue([])
    mockPost.mockReset()
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    wrappers = []
  })

  afterEach(() => {
    wrappers.forEach((w) => w.unmount())
    errorSpy.mockRestore()
  })

  /** 掛載（呼叫前須先設定好 mockPost 與 store） */
  const mountTab = async () => {
    const wrapper = shallowMount(WatchHistoryTab, {
      global: {
        stubs: {
          Card: CardStub,
          Button: ButtonStub,
          DateRangeFilter: DateRangeFilterStub,
          Paginator: PaginatorStub,
          ProgressSpinner: SpinnerStub
        }
      }
    })
    wrappers.push(wrapper)
    await flushPromises()
    return wrapper
  }

  const lastPayload = () => mockPost.mock.calls.at(-1)![1] as Record<string, unknown>

  const emitFilter = async (
    wrapper: VueWrapper,
    start: Date | null,
    end: Date | null,
    keyword: string
  ) => {
    wrapper.findComponent(DateRangeFilterStub).vm.$emit('filter', start, end, keyword)
    await flushPromises()
  }

  it('尚未選定科目：payload 沒有 subject_string，所有班級的紀錄都顯示', async () => {
    mockPost.mockResolvedValue(okResponse([RECORD_A, RECORD_B]))
    const wrapper = await mountTab()

    expect(mockPost).toHaveBeenCalledTimes(1)
    expect(lastPayload()).not.toHaveProperty('subject_string')
    expect(wrapper.findAll('.card-stub')).toHaveLength(2)
  })

  it('尚未選定科目：關鍵字比對到科目時，仍以比對結果作為 subject_string（現行行為）', async () => {
    mockPost.mockResolvedValue(okResponse([RECORD_A]))
    const wrapper = await mountTab()
    mockGetSubjectStrings.mockReturnValue(['Y', 'Z'])

    await emitFilter(wrapper, null, null, 'kw')

    expect(mockPost).toHaveBeenCalledTimes(2)
    expect(lastPayload().subject_string).toEqual(['Y', 'Z'])
  })

  it('只有班級沒有科目時視為尚未選定：不篩選', async () => {
    useCurrentSubjectStore().classId = '1001'
    mockPost.mockResolvedValue(okResponse([RECORD_A, RECORD_B]))
    const wrapper = await mountTab()

    expect(lastPayload()).not.toHaveProperty('subject_string')
    expect(wrapper.findAll('.card-stub')).toHaveLength(2)
  })

  it('選定班級 1001／科目 X：payload 的 subject_string 為 [X]，course_seq 為 1002 的紀錄不顯示', async () => {
    useCurrentSubjectStore().setCurrent('1001', SUBJECT_X)
    mockPost.mockResolvedValue(
      okResponse([makeXRecord(1, 1001, 'VID_A'), makeXRecord(2, 1002, 'VID_B')])
    )
    const wrapper = await mountTab()

    expect(lastPayload().subject_string).toEqual([SUBJECT_X])
    expect(wrapper.findAll('.card-stub')).toHaveLength(1)
    expect(mockGetNames).toHaveBeenLastCalledWith(1001, 'VID_A')
  })

  it('前端篩掉其他班級的紀錄時，總筆數扣掉被濾掉的筆數', async () => {
    useCurrentSubjectStore().setCurrent('1001', SUBJECT_X)
    mockPost.mockResolvedValue(
      okResponse([makeXRecord(1, 1001, 'VID_A'), makeXRecord(2, 1002, 'VID_B')], {
        total: 5,
        current_page: 1,
        per_page: 20
      })
    )
    const wrapper = await mountTab()

    expect(wrapper.findAll('.card-stub')).toHaveLength(1)
    expect(wrapper.find('.paginator-stub').attributes('data-total')).toBe('4')
  })

  it('只顯示 course_seq 等於當前班級的紀錄（班級 1002）', async () => {
    useCurrentSubjectStore().setCurrent('1002', SUBJECT_X)
    mockPost.mockResolvedValue(
      okResponse([makeXRecord(1, 1001, 'VID_A'), makeXRecord(2, 1002, 'VID_B')])
    )
    const wrapper = await mountTab()

    expect(wrapper.findAll('.card-stub')).toHaveLength(1)
    expect(mockGetNames).toHaveBeenLastCalledWith(1002, 'VID_B')
  })

  it('關鍵字比對到的科目不含 X：不呼叫 API，清單為空、總筆數 0', async () => {
    useCurrentSubjectStore().setCurrent('1001', SUBJECT_X)
    mockPost.mockResolvedValue(
      okResponse([makeXRecord(1, 1001, 'VID_A')], { total: 1, current_page: 1, per_page: 20 })
    )
    const wrapper = await mountTab()
    expect(wrapper.findAll('.card-stub')).toHaveLength(1)
    expect(mockPost).toHaveBeenCalledTimes(1)

    mockGetSubjectStrings.mockReturnValue(['Y', 'Z'])
    await emitFilter(wrapper, null, null, 'kw')

    expect(mockPost).toHaveBeenCalledTimes(1)
    expect(wrapper.find('.history-container').exists()).toBe(false)
    expect(wrapper.text()).toContain('沒有觀看紀錄')
    expect(wrapper.find('.paginator-stub').exists()).toBe(false)
    expect(wrapper.find('.spinner-stub').exists()).toBe(false)
  })

  it('關鍵字比對結果含 X：照常以 [X] 請求', async () => {
    useCurrentSubjectStore().setCurrent('1001', SUBJECT_X)
    mockPost.mockResolvedValue(okResponse([makeXRecord(1, 1001, 'VID_A')]))
    const wrapper = await mountTab()

    mockGetSubjectStrings.mockReturnValue(['Y', SUBJECT_X])
    await emitFilter(wrapper, null, null, 'kw')

    expect(mockPost).toHaveBeenCalledTimes(2)
    expect(lastPayload().subject_string).toEqual([SUBJECT_X])
  })

  it('關鍵字沒有比對到任何科目：忽略關鍵字，仍以 [X] 請求', async () => {
    useCurrentSubjectStore().setCurrent('1001', SUBJECT_X)
    mockPost.mockResolvedValue(okResponse([makeXRecord(1, 1001, 'VID_A')]))
    const wrapper = await mountTab()

    mockGetSubjectStrings.mockReturnValue([])
    await emitFilter(wrapper, null, null, 'no-match')

    expect(mockPost).toHaveBeenCalledTimes(2)
    expect(lastPayload().subject_string).toEqual([SUBJECT_X])
    expect(wrapper.findAll('.card-stub')).toHaveLength(1)
  })

  it('store 的科目改變後重新請求一次，回到第一頁，payload 帶新科目', async () => {
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', SUBJECT_X)
    mockPost.mockResolvedValue(
      okResponse([makeXRecord(1, 1001, 'VID_A')], { total: 100, current_page: 3, per_page: 20 })
    )
    const wrapper = await mountTab()
    // 載入後停在第 3 頁
    expect(wrapper.find('.paginator-stub').attributes('data-first')).toBe('40')

    mockPost.mockResolvedValue(
      okResponse([{ ...makeRecord(9, 1001, 'VID_N'), subject_string: 'NEW' }], {
        total: 1,
        current_page: 1,
        per_page: 20
      })
    )
    store.setCurrent('1001', 'NEW')
    await flushPromises()

    expect(mockPost).toHaveBeenCalledTimes(2)
    const payload = lastPayload()
    expect(payload.subject_string).toEqual(['NEW'])
    expect(payload.page).toBe(1)
    expect(wrapper.find('.paginator-stub').attributes('data-first')).toBe('0')
  })

  it('store 的班級改變（科目代碼相同）也會重新請求一次並篩出新班級的紀錄', async () => {
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', SUBJECT_X)
    mockPost.mockResolvedValue(
      okResponse([makeXRecord(1, 1001, 'VID_A'), makeXRecord(2, 1002, 'VID_B')])
    )
    const wrapper = await mountTab()
    expect(mockGetNames).toHaveBeenLastCalledWith(1001, 'VID_A')

    store.setCurrent('1002', SUBJECT_X)
    await flushPromises()

    expect(mockPost).toHaveBeenCalledTimes(2)
    expect(wrapper.findAll('.card-stub')).toHaveLength(1)
    expect(mockGetNames).toHaveBeenLastCalledWith(1002, 'VID_B')
  })

  it('以相同的班級與科目再次 setCurrent 時不重新請求', async () => {
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', SUBJECT_X)
    mockPost.mockResolvedValue(okResponse([makeXRecord(1, 1001, 'VID_A')]))
    await mountTab()

    store.setCurrent('1001', SUBJECT_X)
    await flushPromises()

    expect(mockPost).toHaveBeenCalledTimes(1)
  })

  it('換科目重新載入時沿用目前的日期與關鍵字', async () => {
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', SUBJECT_X)
    mockPost.mockResolvedValue(okResponse([makeXRecord(1, 1001, 'VID_A')]))
    const wrapper = await mountTab()

    mockGetSubjectStrings.mockReturnValue([SUBJECT_X, 'NEW'])
    await emitFilter(wrapper, new Date(2026, 0, 5), new Date(2026, 0, 20), 'kw')
    expect(mockPost).toHaveBeenCalledTimes(2)

    store.setCurrent('1001', 'NEW')
    await flushPromises()

    expect(mockPost).toHaveBeenCalledTimes(3)
    const payload = lastPayload()
    expect(payload.start_date).toBe('2026-01-05')
    expect(payload.end_date).toBe('2026-01-20')
    expect(payload.subject_string).toEqual(['NEW'])
  })

  it('兩個請求先後發出、後發的先回來：畫面顯示後發請求的結果，先發的晚到不覆蓋', async () => {
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', SUBJECT_X)
    const first = defer()
    const second = defer()
    mockPost.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const wrapper = await mountTab()
    expect(wrapper.find('.spinner-stub').exists()).toBe(true)

    store.setCurrent('1001', 'NEW')
    await flushPromises()
    expect(mockPost).toHaveBeenCalledTimes(2)

    second.resolve(okResponse([{ ...makeRecord(2, 1001, 'VID_NEW'), subject_string: 'NEW' }]))
    await flushPromises()
    expect(wrapper.findAll('.card-stub')).toHaveLength(1)
    expect(wrapper.find('.spinner-stub').exists()).toBe(false)
    expect(mockGetNames).toHaveBeenLastCalledWith(1001, 'VID_NEW')

    mockGetNames.mockClear()
    first.resolve(okResponse([makeXRecord(1, 1001, 'VID_OLD'), makeXRecord(3, 1001, 'VID_OLD2')]))
    await flushPromises()

    // 先發的晚到：清單仍是後發請求的 1 筆，loading 仍為 false，也沒有處理先發的紀錄
    expect(wrapper.findAll('.card-stub')).toHaveLength(1)
    expect(wrapper.find('.spinner-stub').exists()).toBe(false)
    expect(mockGetNames).not.toHaveBeenCalledWith(1001, 'VID_OLD')
  })

  it('先發的請求先回來：不改清單，loading 到後發請求完成才變為 false', async () => {
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', SUBJECT_X)
    const first = defer()
    const second = defer()
    mockPost.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const wrapper = await mountTab()

    store.setCurrent('1001', 'NEW')
    await flushPromises()

    first.resolve(okResponse([makeXRecord(1, 1001, 'VID_OLD')]))
    await flushPromises()
    // 後發請求尚未完成：仍在載入，沒有顯示先發的結果
    expect(wrapper.find('.spinner-stub').exists()).toBe(true)
    expect(wrapper.findAll('.history-card')).toHaveLength(0)

    second.resolve(okResponse([{ ...makeRecord(2, 1001, 'VID_NEW'), subject_string: 'NEW' }]))
    await flushPromises()
    expect(wrapper.find('.spinner-stub').exists()).toBe(false)
    expect(wrapper.findAll('.card-stub')).toHaveLength(1)
    expect(mockGetNames).toHaveBeenLastCalledWith(1001, 'VID_NEW')
  })

  it('先發的請求較晚失敗：不清空後發請求的結果，也不動 loading', async () => {
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', SUBJECT_X)
    const first = defer()
    const second = defer()
    mockPost.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const wrapper = await mountTab()

    store.setCurrent('1001', 'NEW')
    await flushPromises()

    second.resolve(okResponse([{ ...makeRecord(2, 1001, 'VID_NEW'), subject_string: 'NEW' }]))
    await flushPromises()
    expect(wrapper.findAll('.card-stub')).toHaveLength(1)

    first.reject(new Error('stale boom'))
    await flushPromises()

    expect(wrapper.findAll('.card-stub')).toHaveLength(1)
    expect(wrapper.find('.spinner-stub').exists()).toBe(false)
  })

  it('後發的請求失敗而先發的較晚成功：維持空狀態，不被先發的結果覆蓋', async () => {
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', SUBJECT_X)
    const first = defer()
    const second = defer()
    mockPost.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const wrapper = await mountTab()

    store.setCurrent('1001', 'NEW')
    await flushPromises()

    second.reject(new Error('boom'))
    await flushPromises()
    expect(wrapper.text()).toContain('沒有觀看紀錄')

    first.resolve(okResponse([makeXRecord(1, 1001, 'VID_OLD')]))
    await flushPromises()

    expect(wrapper.findAll('.history-card')).toHaveLength(0)
    expect(wrapper.text()).toContain('沒有觀看紀錄')
    expect(wrapper.find('.spinner-stub').exists()).toBe(false)
  })

  it('登出順序（先把 token 設為 null、再 clear store）：不再發出請求', async () => {
    const authStore = useAuthStore()
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', SUBJECT_X)
    mockPost.mockResolvedValue(okResponse([makeXRecord(1, 1001, 'VID_A')]))
    const wrapper = await mountTab()
    expect(mockPost).toHaveBeenCalledTimes(1)
    expect(wrapper.findAll('.card-stub')).toHaveLength(1)

    // 與 auth store 的 logout() 相同的順序：先清 token，再清當前班級與科目
    authStore.token = null
    store.clear()
    await flushPromises()

    // 確認 store 真的被清掉（watch 確實被觸發過），但沒有多出請求
    expect(store.hasCurrent).toBe(false)
    expect(mockPost).toHaveBeenCalledTimes(1)
  })

  it('token 為空時 store 改變也不請求，token 恢復後的下一次改變才照常請求', async () => {
    const authStore = useAuthStore()
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', SUBJECT_X)
    mockPost.mockResolvedValue(okResponse([makeXRecord(1, 1001, 'VID_A')]))
    await mountTab()
    expect(mockPost).toHaveBeenCalledTimes(1)

    authStore.token = null
    store.setCurrent('1002', SUBJECT_X)
    await flushPromises()
    expect(mockPost).toHaveBeenCalledTimes(1)

    authStore.token = 'test-token'
    store.setCurrent('1001', SUBJECT_X)
    await flushPromises()
    expect(mockPost).toHaveBeenCalledTimes(2)
  })

  it('token 存在時 clear store 照常重新請求一次，payload 不再帶 subject_string', async () => {
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', SUBJECT_X)
    mockPost.mockResolvedValue(okResponse([makeXRecord(1, 1001, 'VID_A')]))
    await mountTab()
    expect(mockPost).toHaveBeenCalledTimes(1)

    store.clear()
    await flushPromises()

    expect(mockPost).toHaveBeenCalledTimes(2)
    expect(lastPayload()).not.toHaveProperty('subject_string')
    expect(lastPayload().page).toBe(1)
  })
})
