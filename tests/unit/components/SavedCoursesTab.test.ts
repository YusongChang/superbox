import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h } from 'vue'
import { shallowMount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import SavedCoursesTab from '~/components/student-area/SavedCoursesTab.vue'
import DateRangeFilter from '~/components/student-area/DateRangeFilter.vue'
import { useAuthStore } from '~/stores/auth'
import { useCurrentSubjectStore } from '~/stores/currentSubject'
import type { CachedFavoriteItem } from '~/types'

const RAW_MESSAGE = 'SQLSTATE[23000]: raw backend text'
const FAILURE_DETAIL = '取消收藏失敗，請稍後再試'

// Mock useBackendApi：初始載入 (/favorite-list/list) 回傳空清單，/favorite-list/remove 由各測試決定
const mockPost = vi.fn()
vi.mock('~/composables/useBackendApi', () => ({
  useBackendApi: () => ({ post: mockPost })
}))

// Mock PrimeVue useToast / useConfirm
const mockToastAdd = vi.fn()
vi.mock('primevue/usetoast', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useToast: () => ({ add: mockToastAdd }) }
})

const mockConfirmRequire = vi.fn()
vi.mock('primevue/useconfirm', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useConfirm: () => ({ require: mockConfirmRequire }) }
})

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

// forceRefresh 由各測試決定回傳值 (true / false / undefined / reject / 尚未完成的 promise)
const mockForceRefresh = vi.fn()
vi.mock('~/composables/useFavoriteCache', () => ({
  useFavoriteCache: () => ({ forceRefresh: mockForceRefresh })
}))

vi.mock('~/composables/useProgressCache', () => ({
  useProgressCache: () => ({
    getCourseName: () => '',
    getVideoProgress: () => null
  })
}))

beforeEach(() => {
  mockGetNames.mockReset()
  mockGetNames.mockReturnValue(DEFAULT_NAMES)
  mockGetSubjectStrings.mockReset()
  mockGetSubjectStrings.mockReturnValue([])
})

const favoriteItem = {
  id: 1,
  subject_string: 'SUB-001',
  course_seq: 1001,
  video_name: 'VID_FAV_01',
  course_name: '高中英文 第一冊',
  created_at: '2026-01-01T00:00:00Z'
}

describe('SavedCoursesTab - 取消收藏失敗訊息', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    setActivePinia(createPinia())
    mockPost.mockReset()
    mockToastAdd.mockReset()
    mockConfirmRequire.mockReset()
    mockForceRefresh.mockReset()
    mockForceRefresh.mockResolvedValue(undefined)
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    errorSpy.mockRestore()
  })

  /** 掛載元件並走完「點擊取消收藏 -> 確認對話框按下確定」的流程 */
  const unfavoriteWith = async (removeResult: () => Promise<unknown>) => {
    mockPost.mockImplementation((url: string) =>
      url === '/favorite-list/remove'
        ? removeResult()
        : Promise.resolve({ data: { error_code: 0, data: [] } }))

    const wrapper = shallowMount(SavedCoursesTab)
    await flushPromises()

    const vm = wrapper.vm as any
    vm.confirmRemoveFavorite(favoriteItem)
    expect(mockConfirmRequire).toHaveBeenCalledTimes(1)
    await mockConfirmRequire.mock.calls[0]![0].accept()
    await flushPromises()
    return wrapper
  }

  it('API 回應 error_code != 0 並附帶 message 時，toast 只顯示固定文案', async () => {
    await unfavoriteWith(() => Promise.resolve({ data: { error_code: 1, message: RAW_MESSAGE } }))

    expect(mockPost).toHaveBeenCalledWith('/favorite-list/remove', expect.objectContaining({
      video_name: 'VID_FAV_01'
    }))
    expect(mockToastAdd).toHaveBeenCalledTimes(1)
    expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({
      severity: 'error',
      detail: FAILURE_DETAIL
    }))
    expect(JSON.stringify(mockToastAdd.mock.calls)).not.toContain(RAW_MESSAGE)
  })

  it('請求被拒絕且錯誤帶有後端 message 時，toast 只顯示固定文案', async () => {
    await unfavoriteWith(() => Promise.reject({
      response: { status: 422, data: { message: RAW_MESSAGE } },
      message: RAW_MESSAGE
    }))

    expect(mockToastAdd).toHaveBeenCalledTimes(1)
    expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({
      severity: 'error',
      detail: FAILURE_DETAIL
    }))
    expect(JSON.stringify(mockToastAdd.mock.calls)).not.toContain(RAW_MESSAGE)
  })

  it('請求拋出一般例外 (err.message 為原始文字) 時，toast 只顯示固定文案', async () => {
    await unfavoriteWith(() => Promise.reject(new Error(RAW_MESSAGE)))

    expect(mockToastAdd).toHaveBeenCalledTimes(1)
    expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({
      severity: 'error',
      detail: FAILURE_DETAIL
    }))
    expect(JSON.stringify(mockToastAdd.mock.calls)).not.toContain(RAW_MESSAGE)
  })
})

// ---------------------------------------------------------------------------
// 取消收藏流程：以「手動控制每一個請求何時完成」的方式驗證時序
// ---------------------------------------------------------------------------

const SUCCESS_DETAIL = '已取消收藏'

interface PendingRequest {
  url: string
  payload: Record<string, unknown>
  resolve: (v: unknown) => void
  reject: (e: unknown) => void
}

const deferred = <T = unknown>() => {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const makeItem = (id: number, courseSeq: number, videoName: string): CachedFavoriteItem => ({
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

// 兩筆收藏屬於同一支影片 (video_name 相同)，但 id / course_seq 不同
const ITEM_A = makeItem(1, 1001, 'VID_SAME')
const ITEM_B = makeItem(2, 1002, 'VID_SAME')
const ITEM_C = makeItem(3, 1003, 'VID_OTHER')

interface PageInfo {
  current_page: number
  per_page: number
  total: number
  last_page: number
}

/** 伺服器回傳的分頁資訊 */
const pageOf = (currentPage: number, perPage: number, total: number): PageInfo => ({
  current_page: currentPage,
  per_page: perPage,
  total,
  last_page: Math.max(1, Math.ceil(total / perPage))
})

const listOk = (items: CachedFavoriteItem[], pagination?: PageInfo) => ({
  data: { error_code: 0, data: items, ...(pagination ? { pagination } : {}) }
})
const removeOk = () => ({ data: { error_code: 0 } })

interface TabVm {
  rawResponseData: CachedFavoriteItem[] | null
  // 有 id 的項目以數字 id 為 key；沒有 id 的項目以 `${subject_string}|${course_seq}|${video_name}` 為 key
  removingIds: Set<number | string | undefined>
  loading: boolean
  totalRecords: number
  firstRecordOffset: number
  confirmRemoveFavorite: (item: CachedFavoriteItem) => void
}

/** 沒有 id 的收藏項目 (id 為選填欄位，欄位完全不存在)，用來驗證 key 的退而求其次規則 */
const makeItemWithoutId = (subject: string, courseSeq: number, videoName: string): CachedFavoriteItem => ({
  subject_string: subject,
  course_seq: courseSeq,
  video_name: videoName,
  course_name: '高中英文 第一冊',
  total_length: 100,
  now_length: 10,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z'
})

/** 規格中的 key 公式；測試端自行組出預期值，不呼叫元件內的函式 */
const fallbackKeyOf = (item: CachedFavoriteItem) =>
  `${item.subject_string}|${String(item.course_seq)}|${item.video_name}`

// shallowMount 預設不渲染 slot，這裡讓 Card 的 #content 與愛心按鈕能實際渲染出來，才能檢查 loading 屬性
const CardStub = defineComponent({
  name: 'Card',
  setup(_, { slots }) {
    return () => h('div', { class: 'card-stub' }, slots.content?.())
  }
})
const ButtonStub = defineComponent({
  name: 'Button',
  props: { loading: Boolean, label: String, icon: String, disabled: Boolean },
  setup(props) {
    return () => h('button', { 'data-loading': String(props.loading) })
  }
})

describe('SavedCoursesTab - 取消收藏流程', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>
  let listRequests: PendingRequest[]
  let removeRequests: PendingRequest[]
  let wrappers: VueWrapper[]

  beforeEach(() => {
    setActivePinia(createPinia())
    mockPost.mockReset()
    mockToastAdd.mockReset()
    mockConfirmRequire.mockReset()
    mockForceRefresh.mockReset()
    mockForceRefresh.mockResolvedValue(true)
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    listRequests = []
    removeRequests = []
    wrappers = []
    // 所有請求都由測試手動結算
    mockPost.mockImplementation((url: string, payload: Record<string, unknown>) =>
      new Promise((resolve, reject) => {
        const request: PendingRequest = { url, payload, resolve, reject }
        if (url === '/favorite-list/remove') removeRequests.push(request)
        else listRequests.push(request)
      }))
  })

  afterEach(() => {
    wrappers.forEach((w) => w.unmount())
    errorSpy.mockRestore()
  })

  /** 只掛載元件，不結算初始請求 (供測試初始載入失敗的情況) */
  const mountPending = async () => {
    const wrapper = shallowMount(SavedCoursesTab, {
      global: { stubs: { Card: CardStub, Button: ButtonStub } }
    })
    wrappers.push(wrapper)
    await flushPromises()
    expect(listRequests).toHaveLength(1)
    return wrapper
  }

  /** 掛載元件，並讓初始的 /favorite-list/list 回傳指定清單 (可附帶分頁資訊) */
  const mountTab = async (initialItems: CachedFavoriteItem[], pagination?: PageInfo) => {
    const wrapper = await mountPending()
    listRequests[0]!.resolve(listOk(initialItems, pagination))
    await flushPromises()
    expect((wrapper.vm as unknown as TabVm).rawResponseData).toEqual(initialItems)
    return wrapper
  }

  const vmOf = (wrapper: VueWrapper) => wrapper.vm as unknown as TabVm
  const idsOf = (wrapper: VueWrapper) => (vmOf(wrapper).rawResponseData ?? []).map((i) => i.id)
  // 模擬使用者變更篩選條件 (會重新送出清單請求)
  const emitFilter = (wrapper: VueWrapper, start: Date | null, end: Date | null) =>
    wrapper.findComponent(DateRangeFilter).vm.$emit('filter', start, end, '')

  /** 走「點擊愛心 -> 確認對話框按下確定」流程；不 await accept()，由測試自行控制請求時序 */
  const startRemove = (wrapper: VueWrapper, item: CachedFavoriteItem) => {
    mockConfirmRequire.mockClear()
    vmOf(wrapper).confirmRemoveFavorite(item)
    expect(mockConfirmRequire).toHaveBeenCalledTimes(1)
    const accepted: Promise<void> = mockConfirmRequire.mock.calls[0]![0].accept()
    const state = { settled: false }
    accepted.then(
      () => { state.settled = true },
      () => { state.settled = true }
    )
    return { accepted, state }
  }

  const toastCallsOf = (severity: string) =>
    mockToastAdd.mock.calls.filter((c) => c[0]?.severity === severity)

  /** 取消收藏成功且收尾後的共同斷言：只有一則成功提示、沒有錯誤提示 */
  const expectOnlySuccessToast = () => {
    expect(mockToastAdd).toHaveBeenCalledTimes(1)
    expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({
      severity: 'success',
      detail: SUCCESS_DETAIL
    }))
    expect(toastCallsOf('error')).toHaveLength(0)
  }

  // 取消收藏請求本身失敗的兩種形式 (每個回傳值都是「呼叫時才建立」的 promise，避免未處理的 rejection)
  const failures: Array<[string, () => Promise<unknown>]> = [
    ['請求被拒絕', () => Promise.reject(new Error('Network Error'))],
    ['error_code !== 0', () => Promise.resolve({ data: { error_code: 1, message: RAW_MESSAGE } })]
  ]

  describe('取消收藏成功後，快取同步的結果不影響使用者看到的結果', () => {
    it('【重現回報的 bug】快取同步逾時被拒絕 (timeout of 5000ms exceeded) 時，仍只顯示成功提示並移除該筆收藏', async () => {
      mockForceRefresh.mockRejectedValue(new Error('timeout of 5000ms exceeded'))
      const wrapper = await mountTab([ITEM_A, ITEM_B])

      const { accepted } = startRemove(wrapper, ITEM_A)
      removeRequests[0]!.resolve(removeOk())
      await flushPromises()
      // 使用者回報的現象：伺服器已經取消成功，畫面卻跳出「取消收藏失敗」
      expect(toastCallsOf('error')).toHaveLength(0)
      // 清單重新拉取：伺服器已經沒有 A
      expect(listRequests).toHaveLength(2)
      listRequests[1]!.resolve(listOk([ITEM_B]))
      await accepted
      await flushPromises()

      expectOnlySuccessToast()
      expect(idsOf(wrapper)).toEqual([ITEM_B.id])
    })

    const refreshOutcomes: Array<[string, () => void]> = [
      ['resolve true', () => mockForceRefresh.mockResolvedValue(true)],
      ['resolve false', () => mockForceRefresh.mockResolvedValue(false)],
      ['resolve undefined', () => mockForceRefresh.mockResolvedValue(undefined)],
      ['reject Error(timeout)', () => mockForceRefresh.mockRejectedValue(new Error('timeout of 5000ms exceeded'))]
    ]

    it.each(refreshOutcomes)('forceRefresh %s：只有一則成功提示、無錯誤提示，且重新拉取清單', async (_name, arrange) => {
      arrange()
      const wrapper = await mountTab([ITEM_A, ITEM_B])

      const { accepted } = startRemove(wrapper, ITEM_A)
      removeRequests[0]!.resolve(removeOk())
      await flushPromises()
      expect(listRequests).toHaveLength(2)
      // 重新拉取的是此分頁自己的分頁列表 (payload 帶 page / per_page)
      expect(listRequests[1]!.url).toBe('/favorite-list/list')
      expect(listRequests[1]!.payload).toEqual(expect.objectContaining({
        page: expect.any(Number),
        per_page: expect.any(Number)
      }))
      listRequests[1]!.resolve(listOk([ITEM_B]))
      await accepted
      await flushPromises()

      expect(mockForceRefresh).toHaveBeenCalledTimes(1)
      expectOnlySuccessToast()
      expect(idsOf(wrapper)).toEqual([ITEM_B.id])
    })

    it('取消收藏的 POST payload 維持 { subject_string, course_seq: Number(...), video_name }', async () => {
      const wrapper = await mountTab([ITEM_A, ITEM_B])
      // 後端可能把 course_seq 以字串回傳，payload 必須轉成數字
      const stringSeqItem = { ...ITEM_A, course_seq: '1001' as unknown as number }

      const { accepted } = startRemove(wrapper, stringSeqItem)
      expect(removeRequests).toHaveLength(1)
      expect(removeRequests[0]!.url).toBe('/favorite-list/remove')
      expect(removeRequests[0]!.payload).toEqual({
        subject_string: ITEM_A.subject_string,
        course_seq: 1001,
        video_name: 'VID_SAME'
      })

      removeRequests[0]!.resolve(removeOk())
      await flushPromises()
      listRequests[1]!.resolve(listOk([ITEM_B]))
      await accepted
    })
  })

  describe('取消收藏成功後的畫面更新與時序', () => {
    it('清單重新拉取尚未回來時，被取消的項目已經從 rawResponseData 移除', async () => {
      const wrapper = await mountTab([ITEM_A, ITEM_B])

      const { accepted } = startRemove(wrapper, ITEM_A)
      removeRequests[0]!.resolve(removeOk())
      await flushPromises()

      // 重新拉取仍 pending
      expect(listRequests).toHaveLength(2)
      expect(idsOf(wrapper)).toEqual([ITEM_B.id])

      listRequests[1]!.resolve(listOk([ITEM_B]))
      await accepted
    })

    it('快取同步一直沒有完成時，清單重新拉取仍會立刻送出並套用結果', async () => {
      mockForceRefresh.mockReturnValue(new Promise(() => {}))
      const wrapper = await mountTab([ITEM_A, ITEM_B])

      startRemove(wrapper, ITEM_A)
      removeRequests[0]!.resolve(removeOk())
      await flushPromises()

      expect(listRequests).toHaveLength(2)
      expect(listRequests[1]!.url).toBe('/favorite-list/list')

      // 伺服器回傳與本地不同的內容，用來證明結果確實來自這次重新拉取
      listRequests[1]!.resolve(listOk([ITEM_B, ITEM_C]))
      await flushPromises()
      expect(idsOf(wrapper)).toEqual([ITEM_B.id, ITEM_C.id])
      expect(vmOf(wrapper).loading).toBe(false)
    })

    const orders: Array<[string, 'list-first' | 'cache-first', 'resolve' | 'reject']> = [
      ['先完成清單、後完成快取同步', 'list-first', 'resolve'],
      ['先完成快取同步、後完成清單', 'cache-first', 'resolve'],
      ['先完成清單、快取同步之後被拒絕', 'list-first', 'reject'],
      ['快取同步先被拒絕、後完成清單', 'cache-first', 'reject']
    ]

    it.each(orders)('removeFavorite 要等清單與快取同步都結束才完成：%s', async (_name, order, cacheOutcome) => {
      const refresh = deferred<boolean>()
      // 實作可以在清單完成後才呼叫 forceRefresh；先標記為已處理，避免提早 reject 時被視為未處理的 rejection
      refresh.promise.catch(() => {})
      mockForceRefresh.mockReturnValue(refresh.promise)
      const wrapper = await mountTab([ITEM_A, ITEM_B])

      const { accepted, state } = startRemove(wrapper, ITEM_A)
      await flushPromises()
      expect(state.settled).toBe(false)

      removeRequests[0]!.resolve(removeOk())
      await flushPromises()
      expect(listRequests).toHaveLength(2)
      expect(state.settled).toBe(false)

      const finishList = async () => {
        listRequests[1]!.resolve(listOk([ITEM_B]))
        await flushPromises()
      }
      const finishCache = async () => {
        if (cacheOutcome === 'resolve') refresh.resolve(true)
        else refresh.reject(new Error('timeout of 5000ms exceeded'))
        await flushPromises()
      }

      if (order === 'list-first') {
        await finishList()
        expect(state.settled).toBe(false)
        await finishCache()
      } else {
        await finishCache()
        expect(state.settled).toBe(false)
        await finishList()
      }

      expect(state.settled).toBe(true)
      await accepted
      expectOnlySuccessToast()
    })
  })

  describe('取消收藏失敗', () => {
    it.each(failures)('%s：只有一則錯誤提示、項目留在清單、不重新拉取清單', async (_name, outcome) => {
      const wrapper = await mountTab([ITEM_A, ITEM_B])

      const { accepted } = startRemove(wrapper, ITEM_A)
      expect(removeRequests).toHaveLength(1)

      // 以真正的失敗結果結算 remove 請求
      outcome().then(removeRequests[0]!.resolve, removeRequests[0]!.reject)
      await accepted
      await flushPromises()

      expect(mockToastAdd).toHaveBeenCalledTimes(1)
      expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({
        severity: 'error',
        detail: FAILURE_DETAIL
      }))
      expect(toastCallsOf('success')).toHaveLength(0)
      expect(JSON.stringify(mockToastAdd.mock.calls)).not.toContain(RAW_MESSAGE)
      // 沒有重新拉取清單，項目仍在
      expect(listRequests).toHaveLength(1)
      expect(idsOf(wrapper)).toEqual([ITEM_A.id, ITEM_B.id])
    })
  })

  describe('進行中標記 removingIds 以項目 id 為單位', () => {
    it('兩筆 video_name 相同、id 不同的收藏：移除 A 時只有 A 在 removingIds，B 的愛心按鈕不會 loading', async () => {
      const wrapper = await mountTab([ITEM_A, ITEM_B])
      // 渲染兩張卡片，各有一個愛心按鈕
      expect(wrapper.findAll('.favorite-btn')).toHaveLength(2)
      expect(wrapper.findAll('.favorite-btn').map((b) => b.attributes('data-loading'))).toEqual(['false', 'false'])

      const { accepted } = startRemove(wrapper, ITEM_A)
      await flushPromises()

      const removingIds = vmOf(wrapper).removingIds
      expect(removingIds.has(ITEM_A.id)).toBe(true)
      expect(removingIds.has(ITEM_B.id)).toBe(false)
      expect(removingIds.size).toBe(1)
      // 畫面上：只有 A 的按鈕在 loading
      expect(wrapper.findAll('.favorite-btn').map((b) => b.attributes('data-loading'))).toEqual(['true', 'false'])

      removeRequests[0]!.resolve(removeOk())
      await flushPromises()
      listRequests[1]!.resolve(listOk([ITEM_B]))
      await accepted
      await flushPromises()

      expect(vmOf(wrapper).removingIds.size).toBe(0)
    })

    it('同時移除兩筆：兩個 id 各自獨立，先完成的那筆只會移除自己的標記', async () => {
      const wrapper = await mountTab([ITEM_A, ITEM_B])

      const a = startRemove(wrapper, ITEM_A)
      const b = startRemove(wrapper, ITEM_B)
      await flushPromises()
      expect(removeRequests).toHaveLength(2)
      expect([...vmOf(wrapper).removingIds].sort()).toEqual([ITEM_A.id, ITEM_B.id])

      // A 先完整結束
      removeRequests[0]!.resolve(removeOk())
      await flushPromises()
      listRequests[1]!.resolve(listOk([ITEM_B]))
      await a.accepted
      await flushPromises()
      expect(vmOf(wrapper).removingIds.has(ITEM_A.id)).toBe(false)
      expect(vmOf(wrapper).removingIds.has(ITEM_B.id)).toBe(true)

      // B 之後結束
      removeRequests[1]!.resolve(removeOk())
      await flushPromises()
      listRequests[2]!.resolve(listOk([]))
      await b.accepted
      await flushPromises()
      expect(vmOf(wrapper).removingIds.size).toBe(0)
    })

    it('快取同步被拒絕的情況下，標記同樣會清空', async () => {
      mockForceRefresh.mockRejectedValue(new Error('timeout of 5000ms exceeded'))
      const wrapper = await mountTab([ITEM_A, ITEM_B])

      const { accepted } = startRemove(wrapper, ITEM_A)
      removeRequests[0]!.resolve(removeOk())
      await flushPromises()
      listRequests[1]!.resolve(listOk([ITEM_B]))
      await accepted
      await flushPromises()

      expect(vmOf(wrapper).removingIds.size).toBe(0)
    })

    it.each(failures)('取消收藏失敗 (%s) 時，標記在失敗後同樣會清空', async (_name, outcome) => {
      const wrapper = await mountTab([ITEM_A, ITEM_B])

      const { accepted } = startRemove(wrapper, ITEM_A)
      await flushPromises()
      expect(vmOf(wrapper).removingIds.has(ITEM_A.id)).toBe(true)
      expect(vmOf(wrapper).removingIds.has(ITEM_B.id)).toBe(false)

      outcome().then(removeRequests[0]!.resolve, removeRequests[0]!.reject)
      await accepted
      await flushPromises()

      expect(vmOf(wrapper).removingIds.size).toBe(0)
      expect(wrapper.findAll('.favorite-btn').map((b) => b.attributes('data-loading'))).toEqual(['false', 'false'])
    })
  })

  describe('fetchFavorites 過期回應防護', () => {
    it('兩次篩選的請求重疊且舊的回應最後才到：rawResponseData 以較新的請求為準', async () => {
      const wrapper = await mountTab([ITEM_A])

      emitFilter(wrapper, new Date(2026, 0, 1), null)
      emitFilter(wrapper, new Date(2026, 5, 1), null)
      await flushPromises()
      expect(listRequests).toHaveLength(3)
      // 確認第 2、3 個請求確實對應先後兩次篩選
      expect(listRequests[1]!.payload.start_date).toBe('2026-01-01')
      expect(listRequests[2]!.payload.start_date).toBe('2026-06-01')

      // 較新的請求先回來
      listRequests[2]!.resolve(listOk([ITEM_B]))
      await flushPromises()
      expect(idsOf(wrapper)).toEqual([ITEM_B.id])

      // 較舊的請求最後才回來，不可覆蓋較新的結果
      listRequests[1]!.resolve(listOk([ITEM_C]))
      await flushPromises()
      expect(idsOf(wrapper)).toEqual([ITEM_B.id])
      // 兩個請求都結束後，不會卡在載入中
      expect(vmOf(wrapper).loading).toBe(false)
    })

    it('對照組：舊的回應先到、新的回應後到時，結果同樣以較新的請求為準', async () => {
      const wrapper = await mountTab([ITEM_A])

      emitFilter(wrapper, new Date(2026, 0, 1), null)
      emitFilter(wrapper, new Date(2026, 5, 1), null)
      await flushPromises()
      expect(listRequests).toHaveLength(3)

      listRequests[1]!.resolve(listOk([ITEM_C]))
      await flushPromises()
      listRequests[2]!.resolve(listOk([ITEM_B]))
      await flushPromises()

      expect(idsOf(wrapper)).toEqual([ITEM_B.id])
      expect(vmOf(wrapper).loading).toBe(false)
    })

    it('兩次取消收藏的重新拉取重疊且舊的回應最後才到：已取消的項目不會被舊回應復活', async () => {
      const wrapper = await mountTab([ITEM_A, ITEM_B, ITEM_C])

      const a = startRemove(wrapper, ITEM_A)
      removeRequests[0]!.resolve(removeOk())
      await flushPromises()
      expect(listRequests).toHaveLength(2) // A 的重新拉取 (較舊)

      const b = startRemove(wrapper, ITEM_B)
      removeRequests[1]!.resolve(removeOk())
      await flushPromises()
      expect(listRequests).toHaveLength(3) // B 的重新拉取 (較新)

      // 較新的重新拉取先回來：A、B 都已不在
      listRequests[2]!.resolve(listOk([ITEM_C]))
      await flushPromises()
      expect(idsOf(wrapper)).toEqual([ITEM_C.id])

      // 較舊的重新拉取（取得時 B 還在）最後才回來，不可讓 B 復活
      listRequests[1]!.resolve(listOk([ITEM_B, ITEM_C]))
      await a.accepted
      await b.accepted
      await flushPromises()

      expect(idsOf(wrapper)).toEqual([ITEM_C.id])
      expect(vmOf(wrapper).loading).toBe(false)
      expect(toastCallsOf('error')).toHaveLength(0)
    })

    // 較舊的請求「失敗」的兩種形式
    const staleFailures: Array<[string, (r: PendingRequest) => void]> = [
      ['請求被拒絕', (r) => r.reject(new Error('timeout of 5000ms exceeded'))],
      ['error_code !== 0', (r) => r.resolve({ data: { error_code: 1, message: RAW_MESSAGE } })]
    ]

    it.each(staleFailures)('較新的請求已顯示清單後，較舊的請求才失敗 (%s)：不會把清單清成空狀態', async (_name, failStale) => {
      const wrapper = await mountTab([ITEM_A])

      emitFilter(wrapper, new Date(2026, 0, 1), null)
      emitFilter(wrapper, new Date(2026, 5, 1), null)
      await flushPromises()
      expect(listRequests).toHaveLength(3)

      // 較新的請求先成功並顯示資料
      listRequests[2]!.resolve(listOk([ITEM_B, ITEM_C]))
      await flushPromises()
      expect(vmOf(wrapper).rawResponseData).toEqual([ITEM_B, ITEM_C])

      // 較舊的請求最後才失敗：不可把 rawResponseData 設成 null
      failStale(listRequests[1]!)
      await flushPromises()

      expect(vmOf(wrapper).rawResponseData).toEqual([ITEM_B, ITEM_C])
      expect(vmOf(wrapper).rawResponseData).not.toBeNull()
      expect(vmOf(wrapper).loading).toBe(false)
      expect(wrapper.findAll('.favorite-btn')).toHaveLength(2)
    })

    const staleOutcomes: Array<[string, (r: PendingRequest) => void]> = [
      ['較舊的請求成功', (r) => r.resolve(listOk([ITEM_C]))],
      ['較舊的請求被拒絕', (r) => r.reject(new Error('timeout of 5000ms exceeded'))],
      ['較舊的請求 error_code !== 0', (r) => r.resolve({ data: { error_code: 1, message: RAW_MESSAGE } })]
    ]

    it.each(staleOutcomes)('%s 而較新的請求仍在進行中：載入狀態維持 true，直到較新的請求結束才變 false', async (_name, settleStale) => {
      const wrapper = await mountTab([ITEM_A])

      emitFilter(wrapper, new Date(2026, 0, 1), null)
      emitFilter(wrapper, new Date(2026, 5, 1), null)
      await flushPromises()
      expect(listRequests).toHaveLength(3)
      expect(vmOf(wrapper).loading).toBe(true)

      // 較舊的請求先結束，較新的請求仍 pending：不可結束載入狀態，也不可動到畫面上的資料
      settleStale(listRequests[1]!)
      await flushPromises()
      expect(vmOf(wrapper).loading).toBe(true)
      expect(vmOf(wrapper).rawResponseData).toEqual([ITEM_A])

      // 較新的請求結束後才結束載入狀態
      listRequests[2]!.resolve(listOk([ITEM_B]))
      await flushPromises()
      expect(vmOf(wrapper).loading).toBe(false)
      expect(idsOf(wrapper)).toEqual([ITEM_B.id])
    })

    it('較新的請求失敗時載入狀態同樣在它結束後才變 false', async () => {
      const wrapper = await mountTab([ITEM_A])

      emitFilter(wrapper, new Date(2026, 0, 1), null)
      emitFilter(wrapper, new Date(2026, 5, 1), null)
      await flushPromises()

      listRequests[1]!.resolve(listOk([ITEM_C]))
      await flushPromises()
      expect(vmOf(wrapper).loading).toBe(true)

      listRequests[2]!.reject(new Error('timeout of 5000ms exceeded'))
      await flushPromises()
      expect(vmOf(wrapper).loading).toBe(false)
      expect(vmOf(wrapper).rawResponseData).toBeNull()
    })
  })

  describe('取消收藏後的頁碼處理 (上一頁規則)', () => {
    /** 結算取消請求並停在「清單重新拉取尚未回來」的時間點 */
    const removeAndHoldRefetch = async (wrapper: VueWrapper, item: CachedFavoriteItem) => {
      const started = startRemove(wrapper, item)
      removeRequests[0]!.resolve(removeOk())
      await flushPromises()
      expect(listRequests).toHaveLength(2)
      return started
    }

    it('第 2 頁只剩被取消的那一筆：重新拉取改為第 1 頁，firstRecordOffset 歸 0', async () => {
      const wrapper = await mountTab([ITEM_A], pageOf(2, 20, 21))
      expect(vmOf(wrapper).firstRecordOffset).toBe(20)

      const { accepted } = await removeAndHoldRefetch(wrapper, ITEM_A)

      // 必須在重新拉取的回應回來之前檢查：回應中的 pagination 會再覆寫這些值
      expect(listRequests[1]!.url).toBe('/favorite-list/list')
      expect(listRequests[1]!.payload.page).toBe(1)
      expect(listRequests[1]!.payload.per_page).toBe(20)
      expect(vmOf(wrapper).firstRecordOffset).toBe(0)

      listRequests[1]!.resolve(listOk([ITEM_B], pageOf(1, 20, 20)))
      await accepted
      await flushPromises()
      expect(vmOf(wrapper).firstRecordOffset).toBe(0)
      expect(idsOf(wrapper)).toEqual([ITEM_B.id])
    })

    it('第 3 頁只剩被取消的那一筆：只往前翻一頁 (第 2 頁)，不是直接回第 1 頁', async () => {
      const wrapper = await mountTab([ITEM_A], pageOf(3, 20, 41))
      expect(vmOf(wrapper).firstRecordOffset).toBe(40)

      const { accepted } = await removeAndHoldRefetch(wrapper, ITEM_A)

      expect(listRequests[1]!.payload.page).toBe(2)
      expect(vmOf(wrapper).firstRecordOffset).toBe(20)

      listRequests[1]!.resolve(listOk([ITEM_B], pageOf(2, 20, 40)))
      await accepted
    })

    it('第 1 頁只剩被取消的那一筆：頁碼不會小於 1，重新拉取仍是第 1 頁', async () => {
      const wrapper = await mountTab([ITEM_A], pageOf(1, 20, 1))
      expect(vmOf(wrapper).firstRecordOffset).toBe(0)

      const { accepted } = await removeAndHoldRefetch(wrapper, ITEM_A)

      expect(listRequests[1]!.payload.page).toBe(1)
      expect(vmOf(wrapper).firstRecordOffset).toBe(0)

      listRequests[1]!.resolve(listOk([], pageOf(1, 20, 0)))
      await accepted
      await flushPromises()
      expect(vmOf(wrapper).rawResponseData).toEqual([])
    })

    it('第 2 頁有兩筆、取消其中一筆：頁碼不變，重新拉取仍是第 2 頁', async () => {
      const wrapper = await mountTab([ITEM_A, ITEM_B], pageOf(2, 20, 22))
      expect(vmOf(wrapper).firstRecordOffset).toBe(20)

      const { accepted } = await removeAndHoldRefetch(wrapper, ITEM_A)

      expect(listRequests[1]!.payload.page).toBe(2)
      expect(vmOf(wrapper).firstRecordOffset).toBe(20)

      listRequests[1]!.resolve(listOk([ITEM_B], pageOf(2, 20, 21)))
      await accepted
    })

    it('取消請求進行中，畫面換成「第 2 頁只有另一筆」的清單：被取消的不是那一筆，頁碼不可往前翻', async () => {
      const wrapper = await mountTab([ITEM_A, ITEM_B], pageOf(2, 20, 22))

      // 開始取消 A，取消請求先不結算
      const { accepted } = startRemove(wrapper, ITEM_A)
      await flushPromises()
      expect(removeRequests).toHaveLength(1)

      // 此時使用者換了篩選，載入的是第 2 頁、只含另一筆 C 的清單
      emitFilter(wrapper, new Date(2026, 0, 1), null)
      await flushPromises()
      expect(listRequests).toHaveLength(2)
      listRequests[1]!.resolve(listOk([ITEM_C], pageOf(2, 20, 21)))
      await flushPromises()
      expect(idsOf(wrapper)).toEqual([ITEM_C.id])
      expect(vmOf(wrapper).firstRecordOffset).toBe(20)

      // A 的取消現在才成功：畫面上唯一的一筆是 C，不是 A，所以不是「最後一筆被取消」
      removeRequests[0]!.resolve(removeOk())
      await flushPromises()
      expect(listRequests).toHaveLength(3)
      expect(listRequests[2]!.payload.page).toBe(2)
      expect(vmOf(wrapper).firstRecordOffset).toBe(20)
      // C 不受影響
      expect(idsOf(wrapper)).toEqual([ITEM_C.id])

      listRequests[2]!.resolve(listOk([ITEM_C], pageOf(2, 20, 21)))
      await accepted
      await flushPromises()
      expect(idsOf(wrapper)).toEqual([ITEM_C.id])
    })
  })

  describe('取消收藏成功後在本地同步扣除 totalRecords', () => {
    const totals: Array<[string, CachedFavoriteItem[], PageInfo, number]> = [
      ['第 1 頁兩筆、總數 5', [ITEM_A, ITEM_B], pageOf(1, 20, 5), 4],
      ['第 2 頁只剩一筆、總數 21', [ITEM_A], pageOf(2, 20, 21), 20],
      ['只有一筆、總數 1', [ITEM_A], pageOf(1, 20, 1), 0]
    ]

    it.each(totals)('%s：本地移除當下 totalRecords 減 1 (重新拉取尚未回來)', async (_name, items, pagination, expectedTotal) => {
      const wrapper = await mountTab(items, pagination)
      expect(vmOf(wrapper).totalRecords).toBe(pagination.total)

      const { accepted } = startRemove(wrapper, ITEM_A)
      // 取消請求還沒成功時不動 totalRecords
      await flushPromises()
      expect(vmOf(wrapper).totalRecords).toBe(pagination.total)

      removeRequests[0]!.resolve(removeOk())
      await flushPromises()

      // 重新拉取尚未回來：這裡看到的數字完全來自本地扣除
      expect(listRequests).toHaveLength(2)
      expect(vmOf(wrapper).totalRecords).toBe(expectedTotal)

      listRequests[1]!.resolve(listOk(items.filter((i) => i.id !== ITEM_A.id), pageOf(1, 20, expectedTotal)))
      await accepted
    })

    it('取消請求失敗時 totalRecords 不變', async () => {
      const wrapper = await mountTab([ITEM_A, ITEM_B], pageOf(1, 20, 5))

      const { accepted } = startRemove(wrapper, ITEM_A)
      removeRequests[0]!.reject(new Error('Network Error'))
      await accepted
      await flushPromises()

      expect(vmOf(wrapper).totalRecords).toBe(5)
      expect(idsOf(wrapper)).toEqual([ITEM_A.id, ITEM_B.id])
    })
  })

  describe('沒有 id 的收藏項目：以 subject_string|course_seq|video_name 當 key', () => {
    // 兩筆都沒有 id，只有一個欄位不同，逐一驗證 key 公式的每個組成都有作用
    const pairs: Array<[string, CachedFavoriteItem, CachedFavoriteItem]> = [
      ['course_seq 不同 (video_name 相同)', makeItemWithoutId('SUB-NOID', 2001, 'VID_SAME'), makeItemWithoutId('SUB-NOID', 2002, 'VID_SAME')],
      ['subject_string 不同', makeItemWithoutId('SUB-NOID-1', 2001, 'VID_SAME'), makeItemWithoutId('SUB-NOID-2', 2001, 'VID_SAME')],
      ['video_name 不同', makeItemWithoutId('SUB-NOID', 2001, 'VID_X'), makeItemWithoutId('SUB-NOID', 2001, 'VID_Y')]
    ]

    it.each(pairs)('兩筆都沒有 id、%s：移除 A 時只有 A 的愛心 loading，成功後只移除 A', async (_name, rowA, rowB) => {
      const wrapper = await mountTab([rowA, rowB])
      expect(wrapper.findAll('.favorite-btn')).toHaveLength(2)
      expect(wrapper.findAll('.favorite-btn').map((b) => b.attributes('data-loading'))).toEqual(['false', 'false'])

      const { accepted } = startRemove(wrapper, rowA)
      await flushPromises()

      // removingIds 的內容是 key 字串，且 A、B 的 key 不同
      expect(fallbackKeyOf(rowA)).not.toBe(fallbackKeyOf(rowB))
      const removingIds = vmOf(wrapper).removingIds
      expect(removingIds.has(fallbackKeyOf(rowA))).toBe(true)
      expect(removingIds.has(fallbackKeyOf(rowB))).toBe(false)
      expect(removingIds.has(undefined)).toBe(false)
      expect(removingIds.size).toBe(1)
      // 畫面上：只有 A 的按鈕在 loading
      expect(wrapper.findAll('.favorite-btn').map((b) => b.attributes('data-loading'))).toEqual(['true', 'false'])

      removeRequests[0]!.resolve(removeOk())
      await flushPromises()

      // 重新拉取尚未回來：本地只移除 A，B 仍在
      expect(listRequests).toHaveLength(2)
      expect(vmOf(wrapper).rawResponseData).toEqual([rowB])
      expect(vmOf(wrapper).removingIds.has(fallbackKeyOf(rowA))).toBe(true)

      listRequests[1]!.resolve(listOk([rowB]))
      await accepted
      await flushPromises()

      expect(vmOf(wrapper).rawResponseData).toEqual([rowB])
      expect(vmOf(wrapper).removingIds.size).toBe(0)
      expect(wrapper.findAll('.favorite-btn').map((b) => b.attributes('data-loading'))).toEqual(['false'])
    })

    it('沒有 id 的項目取消失敗：兩筆都留在清單，標記清空', async () => {
      const [, rowA, rowB] = pairs[0]!
      const wrapper = await mountTab([rowA, rowB])

      const { accepted } = startRemove(wrapper, rowA)
      removeRequests[0]!.reject(new Error('Network Error'))
      await accepted
      await flushPromises()

      expect(vmOf(wrapper).rawResponseData).toEqual([rowA, rowB])
      expect(vmOf(wrapper).removingIds.size).toBe(0)
      expect(toastCallsOf('error')).toHaveLength(1)
    })

    it('有 id 的項目：removingIds 裡放的仍是數字 id，不是 key 字串', async () => {
      const wrapper = await mountTab([ITEM_A, ITEM_B])

      const { accepted } = startRemove(wrapper, ITEM_A)
      await flushPromises()

      expect([...vmOf(wrapper).removingIds]).toEqual([ITEM_A.id])
      expect(vmOf(wrapper).removingIds.has(fallbackKeyOf(ITEM_A))).toBe(false)

      removeRequests[0]!.resolve(removeOk())
      await flushPromises()
      listRequests[1]!.resolve(listOk([ITEM_B]))
      await accepted
    })
  })

  describe('取消成功後的重新拉取失敗：保留已移除該筆的清單', () => {
    const refetchFailures: Array<[string, (r: PendingRequest) => void]> = [
      ['請求被拒絕', (r) => r.reject(new Error('timeout of 5000ms exceeded'))],
      ['error_code !== 0', (r) => r.resolve({ data: { error_code: 1, message: RAW_MESSAGE } })]
    ]

    it.each(refetchFailures)('%s：只有一則成功提示，清單保留 (不含被取消的項目)，loading 為 false', async (_name, failRefetch) => {
      const wrapper = await mountTab([ITEM_A, ITEM_B], pageOf(1, 20, 2))

      const { accepted } = startRemove(wrapper, ITEM_A)
      removeRequests[0]!.resolve(removeOk())
      await flushPromises()
      expect(listRequests).toHaveLength(2)

      failRefetch(listRequests[1]!)
      await accepted
      await flushPromises()

      expectOnlySuccessToast()
      expect(JSON.stringify(mockToastAdd.mock.calls)).not.toContain(RAW_MESSAGE)
      expect(vmOf(wrapper).rawResponseData).not.toBeNull()
      expect(vmOf(wrapper).rawResponseData).toEqual([ITEM_B])
      expect(vmOf(wrapper).loading).toBe(false)
      expect(vmOf(wrapper).removingIds.size).toBe(0)
      // 畫面仍顯示剩下的那一張卡片，而不是空狀態
      expect(wrapper.findAll('.favorite-btn')).toHaveLength(1)
    })

    it.each(refetchFailures)('只有一筆且取消成功後重新拉取失敗 (%s)：清單是空陣列而不是 null', async (_name, failRefetch) => {
      const wrapper = await mountTab([ITEM_A], pageOf(1, 20, 1))

      const { accepted } = startRemove(wrapper, ITEM_A)
      removeRequests[0]!.resolve(removeOk())
      await flushPromises()
      expect(listRequests).toHaveLength(2)

      failRefetch(listRequests[1]!)
      await accepted
      await flushPromises()

      expectOnlySuccessToast()
      expect(vmOf(wrapper).rawResponseData).toEqual([])
      expect(vmOf(wrapper).loading).toBe(false)
    })

    describe('對照組：一般的清單載入失敗仍會清空畫面 (保留清單只適用於取消收藏後的重新拉取)', () => {
      it('初始載入被拒絕：rawResponseData 為 null，loading 為 false', async () => {
        const wrapper = await mountPending()

        listRequests[0]!.reject(new Error('timeout of 5000ms exceeded'))
        await flushPromises()

        expect(vmOf(wrapper).rawResponseData).toBeNull()
        expect(vmOf(wrapper).loading).toBe(false)
      })

      it.each(refetchFailures)('篩選後的載入失敗 (%s)：原本顯示的清單被清空為 null', async (_name, failFetch) => {
        const wrapper = await mountTab([ITEM_A, ITEM_B], pageOf(1, 20, 2))

        emitFilter(wrapper, new Date(2026, 0, 1), null)
        await flushPromises()
        expect(listRequests).toHaveLength(2)

        failFetch(listRequests[1]!)
        await flushPromises()

        expect(vmOf(wrapper).rawResponseData).toBeNull()
        expect(vmOf(wrapper).loading).toBe(false)
      })

      it('先完成一次取消收藏，之後的篩選載入失敗仍會清空 (保留清單的設定不會殘留)', async () => {
        const wrapper = await mountTab([ITEM_A, ITEM_B], pageOf(1, 20, 2))

        const { accepted } = startRemove(wrapper, ITEM_A)
        removeRequests[0]!.resolve(removeOk())
        await flushPromises()
        listRequests[1]!.resolve(listOk([ITEM_B], pageOf(1, 20, 1)))
        await accepted
        await flushPromises()
        expect(idsOf(wrapper)).toEqual([ITEM_B.id])

        emitFilter(wrapper, new Date(2026, 0, 1), null)
        await flushPromises()
        expect(listRequests).toHaveLength(3)
        listRequests[2]!.reject(new Error('timeout of 5000ms exceeded'))
        await flushPromises()

        expect(vmOf(wrapper).rawResponseData).toBeNull()
        expect(vmOf(wrapper).loading).toBe(false)
      })

      it('取消收藏失敗後的篩選載入失敗，同樣會清空', async () => {
        const wrapper = await mountTab([ITEM_A, ITEM_B], pageOf(1, 20, 2))

        const { accepted } = startRemove(wrapper, ITEM_A)
        removeRequests[0]!.reject(new Error('Network Error'))
        await accepted
        await flushPromises()

        emitFilter(wrapper, new Date(2026, 0, 1), null)
        await flushPromises()
        listRequests[1]!.reject(new Error('timeout of 5000ms exceeded'))
        await flushPromises()

        expect(vmOf(wrapper).rawResponseData).toBeNull()
      })
    })
  })
})

// ---------------------------------------------------------------------------
// 過期科目：「前往課程」按鈕不渲染 (以存在與否斷言，不看 disabled)
// ---------------------------------------------------------------------------

describe('SavedCoursesTab - 過期科目不顯示「前往課程」按鈕', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>
  let wrappers: VueWrapper[]

  beforeEach(() => {
    setActivePinia(createPinia())
    mockPost.mockReset()
    mockToastAdd.mockReset()
    mockConfirmRequire.mockReset()
    mockForceRefresh.mockReset()
    mockForceRefresh.mockResolvedValue(true)
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    wrappers = []
  })

  afterEach(() => {
    wrappers.forEach((w) => w.unmount())
    errorSpy.mockRestore()
  })

  /** 掛載並載入收藏清單；Card / Button 以可渲染 slot、可穿透 class 的 stub 取代 */
  const mountWith = async (items: CachedFavoriteItem[]) => {
    mockPost.mockImplementation(() => Promise.resolve(listOk(items)))
    const wrapper = shallowMount(SavedCoursesTab, {
      global: { stubs: { Card: CardStub, Button: ButtonStub } }
    })
    wrappers.push(wrapper)
    await flushPromises()
    return wrapper
  }

  /** 讓畫面依目前 getNames 的回傳值重新渲染 (mock 不是響應式的) */
  const rerender = async (wrapper: VueWrapper) => {
    wrapper.vm.$forceUpdate()
    await flushPromises()
  }

  it('未過期 (is_expire: 0)：「前往課程」按鈕存在，卡片沒有 is-expired', async () => {
    const wrapper = await mountWith([ITEM_A])

    expect(wrapper.findAll('.favorite-btn')).toHaveLength(1)
    expect(wrapper.find('.goto-btn').exists()).toBe(true)
    expect(wrapper.find('.is-expired').exists()).toBe(false)
  })

  it('已過期 (is_expire: 1)：卡片仍渲染且帶有 is-expired，但沒有「前往課程」按鈕', async () => {
    mockGetNames.mockReturnValue({ ...DEFAULT_NAMES, is_expire: 1 })
    const wrapper = await mountWith([ITEM_A])

    // 確認卡片本身有渲染出來，避免「整張卡片不存在」造成的假通過
    expect(wrapper.findAll('.favorite-btn')).toHaveLength(1)
    expect(wrapper.find('.is-expired').exists()).toBe(true)
    expect(wrapper.find('.goto-btn').exists()).toBe(false)
  })

  it('getNames 回傳 null (快取查不到)：視同過期，卡片帶有 is-expired，沒有「前往課程」按鈕', async () => {
    // 載入時快取仍查得到 (否則該筆會在載入階段就被濾掉)，之後快取查不到
    const wrapper = await mountWith([ITEM_A])
    expect(wrapper.find('.goto-btn').exists()).toBe(true)

    mockGetNames.mockReturnValue(null)
    await rerender(wrapper)

    expect(wrapper.findAll('.favorite-btn')).toHaveLength(1)
    expect(wrapper.find('.is-expired').exists()).toBe(true)
    expect(wrapper.find('.goto-btn').exists()).toBe(false)
  })

  it('同一份清單混合過期與未過期：只有未過期的那張卡片有「前往課程」按鈕', async () => {
    mockGetNames.mockImplementation((courseSeq: number) => ({
      ...DEFAULT_NAMES,
      is_expire: courseSeq === ITEM_A.course_seq ? 1 : 0
    }))
    const wrapper = await mountWith([ITEM_A, ITEM_C])

    const cards = wrapper.findAll('.card-stub')
    expect(cards).toHaveLength(2)
    expect(cards[0]!.classes()).toContain('is-expired')
    expect(cards[0]!.find('.goto-btn').exists()).toBe(false)
    expect(cards[1]!.classes()).not.toContain('is-expired')
    expect(cards[1]!.find('.goto-btn').exists()).toBe(true)
    expect(wrapper.findAll('.goto-btn')).toHaveLength(1)
  })

  it('邊界：is_expire 為 0 以外但不是 1 的值 (undefined) 不算過期', async () => {
    mockGetNames.mockReturnValue({ courseName: '高中英文 第一冊', lesson: '第1堂' })
    const wrapper = await mountWith([ITEM_A])

    expect(wrapper.find('.is-expired').exists()).toBe(false)
    expect(wrapper.find('.goto-btn').exists()).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// 依頂部列的當前班級／科目篩選
// ---------------------------------------------------------------------------

describe('SavedCoursesTab - 依頂部列的當前班級與科目篩選', () => {
  const SUBJECT_X = 'X'
  const itemOf = (id: number, courseSeq: number, videoName: string, subject = SUBJECT_X) => ({
    ...makeItem(id, courseSeq, videoName),
    subject_string: subject
  })

  // Paginator 以可觀察的替身取代：暴露 first / totalRecords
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

  let errorSpy: ReturnType<typeof vi.spyOn>
  let wrappers: VueWrapper[]

  beforeEach(() => {
    setActivePinia(createPinia())
    // store 的班級或科目改變時，元件只在已登入（token 非空）時才重新載入
    useAuthStore().token = 'test-token'
    mockPost.mockReset()
    mockToastAdd.mockReset()
    mockConfirmRequire.mockReset()
    mockForceRefresh.mockReset()
    mockForceRefresh.mockResolvedValue(true)
    mockGetSubjectStrings.mockReset()
    mockGetSubjectStrings.mockReturnValue([])
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    wrappers = []
  })

  afterEach(() => {
    wrappers.forEach((w) => w.unmount())
    errorSpy.mockRestore()
  })

  const mountTab = async () => {
    const wrapper = shallowMount(SavedCoursesTab, {
      global: {
        stubs: {
          Card: CardStub,
          Button: ButtonStub,
          Paginator: PaginatorStub,
          ProgressSpinner: SpinnerStub
        }
      }
    })
    wrappers.push(wrapper)
    await flushPromises()
    return wrapper
  }

  const vmOf = (wrapper: VueWrapper) => wrapper.vm as unknown as TabVm
  const lastPayload = () => mockPost.mock.calls.at(-1)![1] as Record<string, unknown>
  const emitFilter = async (wrapper: VueWrapper, keyword: string) => {
    wrapper.findComponent(DateRangeFilter).vm.$emit('filter', null, null, keyword)
    await flushPromises()
  }

  it('尚未選定科目：payload 沒有 subject_string，所有班級的收藏都顯示', async () => {
    mockPost.mockResolvedValue(listOk([ITEM_A, ITEM_B]))
    const wrapper = await mountTab()

    expect(mockPost).toHaveBeenCalledTimes(1)
    expect(lastPayload()).not.toHaveProperty('subject_string')
    expect(wrapper.findAll('.favorite-btn')).toHaveLength(2)
  })

  it('選定班級 1001／科目 X：payload 的 subject_string 為 [X]，course_seq 為 1002 的收藏不顯示', async () => {
    useCurrentSubjectStore().setCurrent('1001', SUBJECT_X)
    const a = itemOf(1, 1001, 'VID_A')
    const b = itemOf(2, 1002, 'VID_B')
    mockPost.mockResolvedValue(listOk([a, b]))
    const wrapper = await mountTab()

    expect(lastPayload().subject_string).toEqual([SUBJECT_X])
    expect(vmOf(wrapper).rawResponseData).toEqual([a])
    expect(wrapper.findAll('.favorite-btn')).toHaveLength(1)
  })

  it('前端篩掉其他班級的收藏時，總筆數扣掉被濾掉的筆數', async () => {
    useCurrentSubjectStore().setCurrent('1001', SUBJECT_X)
    mockPost.mockResolvedValue(
      listOk([itemOf(1, 1001, 'VID_A'), itemOf(2, 1002, 'VID_B')], pageOf(1, 20, 5))
    )
    const wrapper = await mountTab()

    expect(vmOf(wrapper).totalRecords).toBe(4)
    expect(wrapper.find('.paginator-stub').attributes('data-total')).toBe('4')
  })

  it('關鍵字比對到的科目不含 X：不呼叫 API，清單為空、總筆數 0', async () => {
    useCurrentSubjectStore().setCurrent('1001', SUBJECT_X)
    mockPost.mockResolvedValue(listOk([itemOf(1, 1001, 'VID_A')], pageOf(1, 20, 1)))
    const wrapper = await mountTab()
    expect(wrapper.findAll('.favorite-btn')).toHaveLength(1)
    expect(mockPost).toHaveBeenCalledTimes(1)

    mockGetSubjectStrings.mockReturnValue(['Y', 'Z'])
    await emitFilter(wrapper, 'kw')

    expect(mockPost).toHaveBeenCalledTimes(1)
    expect(wrapper.findAll('.favorite-btn')).toHaveLength(0)
    expect(vmOf(wrapper).totalRecords).toBe(0)
    expect(vmOf(wrapper).firstRecordOffset).toBe(0)
    expect(wrapper.text()).toContain('沒有收藏課程')
    expect(wrapper.find('.spinner-stub').exists()).toBe(false)
  })

  it('關鍵字比對結果含 X：照常以 [X] 請求', async () => {
    useCurrentSubjectStore().setCurrent('1001', SUBJECT_X)
    mockPost.mockResolvedValue(listOk([itemOf(1, 1001, 'VID_A')]))
    const wrapper = await mountTab()

    mockGetSubjectStrings.mockReturnValue(['Y', SUBJECT_X])
    await emitFilter(wrapper, 'kw')

    expect(mockPost).toHaveBeenCalledTimes(2)
    expect(lastPayload().subject_string).toEqual([SUBJECT_X])
  })

  it('關鍵字沒有比對到任何科目：忽略關鍵字，仍以 [X] 請求', async () => {
    useCurrentSubjectStore().setCurrent('1001', SUBJECT_X)
    mockPost.mockResolvedValue(listOk([itemOf(1, 1001, 'VID_A')]))
    const wrapper = await mountTab()

    await emitFilter(wrapper, 'no-match')

    expect(mockPost).toHaveBeenCalledTimes(2)
    expect(lastPayload().subject_string).toEqual([SUBJECT_X])
    expect(wrapper.findAll('.favorite-btn')).toHaveLength(1)
  })

  it('store 的科目改變後重新請求一次，回到第一頁，payload 帶新科目', async () => {
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', SUBJECT_X)
    mockPost.mockResolvedValue(listOk([itemOf(1, 1001, 'VID_A')], pageOf(3, 20, 100)))
    const wrapper = await mountTab()
    expect(vmOf(wrapper).firstRecordOffset).toBe(40)

    mockPost.mockResolvedValue(listOk([itemOf(9, 1001, 'VID_N', 'NEW')], pageOf(1, 20, 1)))
    store.setCurrent('1001', 'NEW')
    await flushPromises()

    expect(mockPost).toHaveBeenCalledTimes(2)
    expect(lastPayload().subject_string).toEqual(['NEW'])
    expect(lastPayload().page).toBe(1)
    expect(vmOf(wrapper).firstRecordOffset).toBe(0)
  })

  it('store 的班級改變（科目代碼相同）也會重新請求一次並篩出新班級的收藏', async () => {
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', SUBJECT_X)
    const a = itemOf(1, 1001, 'VID_A')
    const b = itemOf(2, 1002, 'VID_B')
    mockPost.mockResolvedValue(listOk([a, b]))
    const wrapper = await mountTab()
    expect(vmOf(wrapper).rawResponseData).toEqual([a])

    store.setCurrent('1002', SUBJECT_X)
    await flushPromises()

    expect(mockPost).toHaveBeenCalledTimes(2)
    expect(vmOf(wrapper).rawResponseData).toEqual([b])
  })

  it('以相同的班級與科目再次 setCurrent 時不重新請求', async () => {
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', SUBJECT_X)
    mockPost.mockResolvedValue(listOk([itemOf(1, 1001, 'VID_A')]))
    await mountTab()

    store.setCurrent('1001', SUBJECT_X)
    await flushPromises()

    expect(mockPost).toHaveBeenCalledTimes(1)
  })

  it('兩個請求先後發出、後發的先回來：畫面顯示後發請求的結果，先發的晚到不覆蓋', async () => {
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', SUBJECT_X)
    const first = deferred()
    const second = deferred()
    mockPost.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const wrapper = await mountTab()
    expect(wrapper.find('.spinner-stub').exists()).toBe(true)

    store.setCurrent('1001', 'NEW')
    await flushPromises()
    expect(mockPost).toHaveBeenCalledTimes(2)

    const fresh = itemOf(2, 1001, 'VID_NEW', 'NEW')
    second.resolve(listOk([fresh]))
    await flushPromises()
    expect(vmOf(wrapper).rawResponseData).toEqual([fresh])
    expect(vmOf(wrapper).loading).toBe(false)

    first.resolve(listOk([itemOf(1, 1001, 'VID_OLD'), itemOf(3, 1001, 'VID_OLD2')]))
    await flushPromises()

    expect(vmOf(wrapper).rawResponseData).toEqual([fresh])
    expect(vmOf(wrapper).loading).toBe(false)
  })

  it('先發的請求先回來：不改清單，loading 到後發請求完成才變為 false', async () => {
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', SUBJECT_X)
    const first = deferred()
    const second = deferred()
    mockPost.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const wrapper = await mountTab()

    store.setCurrent('1001', 'NEW')
    await flushPromises()

    first.resolve(listOk([itemOf(1, 1001, 'VID_OLD')]))
    await flushPromises()
    expect(vmOf(wrapper).loading).toBe(true)
    expect(vmOf(wrapper).rawResponseData).toBeNull()

    const fresh = itemOf(2, 1001, 'VID_NEW', 'NEW')
    second.resolve(listOk([fresh]))
    await flushPromises()
    expect(vmOf(wrapper).loading).toBe(false)
    expect(vmOf(wrapper).rawResponseData).toEqual([fresh])
  })

  it('登出順序（先把 token 設為 null、再 clear store）：不再發出請求', async () => {
    const authStore = useAuthStore()
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', SUBJECT_X)
    mockPost.mockResolvedValue(listOk([itemOf(1, 1001, 'VID_A')]))
    const wrapper = await mountTab()
    expect(mockPost).toHaveBeenCalledTimes(1)
    expect(vmOf(wrapper).rawResponseData).toHaveLength(1)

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
    mockPost.mockResolvedValue(listOk([itemOf(1, 1001, 'VID_A')]))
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
    mockPost.mockResolvedValue(listOk([itemOf(1, 1001, 'VID_A')]))
    await mountTab()
    expect(mockPost).toHaveBeenCalledTimes(1)

    store.clear()
    await flushPromises()

    expect(mockPost).toHaveBeenCalledTimes(2)
    expect(lastPayload()).not.toHaveProperty('subject_string')
    expect(lastPayload().page).toBe(1)
  })
})
