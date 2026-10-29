import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import type { VueWrapper } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import EssaySubmissionList from '~/components/essay/EssaySubmissionList.vue'
import type { EssaySubmissionSummary } from '~/types/essay'

// 以 useEssayApi 為縫隙：列表元件只呼叫 listSubmissions，輪詢次數就是它的呼叫次數
const { api, navigateToMock } = vi.hoisted(() => ({
  api: {
    fetchSubjects: vi.fn(),
    fetchQuestions: vi.fn(),
    submit: vi.fn(),
    listSubmissions: vi.fn(),
    getSubmission: vi.fn(),
    regrade: vi.fn(),
  },
  navigateToMock: vi.fn(),
}))
vi.mock('~/composables/useEssayApi', () => ({
  useEssayApi: () => api,
  EssayApiError: class EssayApiError extends Error {
    status: number
    code: number
    constructor(message: string, status = 500, code = 83) {
      super(message)
      this.name = 'EssayApiError'
      this.status = status
      this.code = code
    }
  },
}))
mockNuxtImport('navigateTo', () => navigateToMock)

const PAGINATION = { current_page: 1, per_page: 20, total: 3, last_page: 1 }

const row = (over: Partial<EssaySubmissionSummary>): EssaySubmissionSummary => ({
  id: 1,
  created_at: '2026-10-23 14:05:09',
  subject_name: '科目甲',
  exam_title: '試卷甲｜模擬試題｜2026-10-23',
  question_no: '一',
  status: 'done',
  total_score: 18,
  max_score: 25,
  ...over,
})

const DONE = row({ id: 5, subject_name: '行政學五', exam_title: '行政學試卷五', status: 'done' })
const GRADING = row({
  id: 6,
  subject_name: '民法六',
  exam_title: '民法試卷六',
  question_no: '二',
  status: 'grading',
  total_score: null,
})
const FAILED = row({
  id: 7,
  subject_name: '經濟學七',
  exam_title: '經濟學試卷七',
  question_no: '三',
  status: 'failed',
  total_score: null,
})

const result = (rows: EssaySubmissionSummary[], total = rows.length) => ({
  rows,
  pagination: { ...PAGINATION, total, last_page: Math.max(1, Math.ceil(total / 20)) },
})

// Paginator 以替身取代，測試直接觸發換頁事件
const PaginatorStub = defineComponent({
  name: 'Paginator',
  props: { first: Number, rows: Number, totalRecords: Number },
  emits: ['page', 'update:first'],
  setup(props) {
    return () =>
      h('div', {
        'data-testid': 'paginator-stub',
        'data-rows': String(props.rows),
        'data-total': String(props.totalRecords),
      })
  },
})

describe('EssaySubmissionList（作答紀錄列表）', () => {
  let wrapper: VueWrapper | undefined

  // 假計時器只取代計時相關函式，不碰 setImmediate，避免卡住 Vue 的非同步排程
  const useFake = () =>
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })

  const settle = async () => {
    await vi.advanceTimersByTimeAsync(0)
    await nextTick()
  }

  const mountList = async () => {
    wrapper = await mountSuspended(EssaySubmissionList, {
      global: { stubs: { Paginator: PaginatorStub } },
    })
    await settle()
    return wrapper
  }

  const callsCount = () => api.listSubmissions.mock.calls.length

  /** 找出文字內含 text 的最深一層元素（文件順序中最後一個符合者） */
  const leafWith = (w: VueWrapper, text: string) => {
    const hits = w.findAll('*').filter((el) => el.text().includes(text))
    return hits[hits.length - 1]!
  }

  beforeEach(() => {
    api.listSubmissions.mockReset()
    navigateToMock.mockReset()
    useFake()
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  describe('列表內容', () => {
    it('掛載時載入第 1 頁，每頁 20 筆', async () => {
      api.listSubmissions.mockResolvedValue(result([DONE]))
      await mountList()

      expect(callsCount()).toBe(1)
      expect(api.listSubmissions.mock.calls[0]![0]).toBe(1)
      // perPage 可省略（預設 20）或明確傳 20
      expect(api.listSubmissions.mock.calls[0]![1] ?? 20).toBe(20)
    })

    it('每列顯示時間、科目、試卷、題號與狀態文字', async () => {
      api.listSubmissions.mockResolvedValue(result([DONE, GRADING, FAILED]))
      const w = await mountList()
      const text = w.text()

      expect(text).toContain('14:05')
      for (const s of ['行政學五', '民法六', '經濟學七']) expect(text).toContain(s)
      for (const t of ['行政學試卷五', '民法試卷六', '經濟學試卷七']) expect(text).toContain(t)
      expect(text).toContain('已完成')
      expect(text).toContain('批改中')
      expect(text).toContain('批改失敗')
    })

    it('已完成顯示「total / max」；批改中與失敗的分數顯示「—」，不顯示 null 或 0', async () => {
      api.listSubmissions.mockResolvedValue(result([DONE, GRADING, FAILED]))
      const w = await mountList()
      const text = w.text()

      expect(text).toMatch(/18\s*\/\s*25/)
      expect(text.split('—').length - 1).toBe(2)
      expect(text).not.toContain('null')
      expect(text).not.toMatch(/(^|\D)0\s*\/\s*25/)
    })

    it('狀態 Tag 的 severity：批改中 info、已完成 success、失敗 danger', async () => {
      api.listSubmissions.mockResolvedValue(result([DONE, GRADING, FAILED]))
      const w = await mountList()

      const bySeverity = new Map<string, string>()
      for (const tag of w.findAllComponents({ name: 'Tag' })) {
        bySeverity.set(tag.text(), String(tag.props('severity')))
      }
      expect(bySeverity.get('批改中')).toBe('info')
      expect(bySeverity.get('已完成')).toBe('success')
      expect(bySeverity.get('批改失敗')).toBe('danger')
    })

    it('點選一列導向 /ai-essay/{id}', async () => {
      api.listSubmissions.mockResolvedValue(result([GRADING, DONE, FAILED]))
      const w = await mountList()

      await leafWith(w, '行政學試卷五').trigger('click')
      await settle()
      expect(navigateToMock).toHaveBeenCalledTimes(1)
      expect(navigateToMock.mock.calls[0]![0]).toBe('/ai-essay/5')

      await leafWith(w, '經濟學試卷七').trigger('click')
      await settle()
      expect(navigateToMock.mock.calls[1]![0]).toBe('/ai-essay/7')
    })
  })

  describe('輪詢', () => {
    it('有 grading 時每 10 秒重新載入一次；未滿 10 秒不會提早載入', async () => {
      api.listSubmissions.mockResolvedValue(result([GRADING]))
      await mountList()
      expect(callsCount()).toBe(1)

      await vi.advanceTimersByTimeAsync(9999)
      expect(callsCount()).toBe(1)

      await vi.advanceTimersByTimeAsync(1)
      expect(callsCount()).toBe(2)

      await vi.advanceTimersByTimeAsync(10000)
      expect(callsCount()).toBe(3)
    })

    it('全部完成之後不再呼叫', async () => {
      api.listSubmissions
        .mockResolvedValueOnce(result([GRADING, DONE]))
        .mockResolvedValue(result([row({ id: 6, status: 'done' }), DONE]))
      await mountList()
      expect(callsCount()).toBe(1)

      await vi.advanceTimersByTimeAsync(10000)
      expect(callsCount()).toBe(2)

      // 第二次回來已無 grading，之後無論過多久都不再載入
      await vi.advanceTimersByTimeAsync(60000)
      expect(callsCount()).toBe(2)
    })

    it('一開始就沒有 grading（含失敗）時不輪詢', async () => {
      api.listSubmissions.mockResolvedValue(result([DONE, FAILED]))
      await mountList()

      await vi.advanceTimersByTimeAsync(60000)
      expect(callsCount()).toBe(1)
    })

    it('空列表不輪詢', async () => {
      api.listSubmissions.mockResolvedValue(result([], 0))
      await mountList()

      await vi.advanceTimersByTimeAsync(60000)
      expect(callsCount()).toBe(1)
    })

    it('unmount 後不再呼叫', async () => {
      api.listSubmissions.mockResolvedValue(result([GRADING]))
      const w = await mountList()
      expect(callsCount()).toBe(1)

      w.unmount()
      wrapper = undefined
      await vi.advanceTimersByTimeAsync(60000)
      expect(callsCount()).toBe(1)
    })
  })

  describe('reload 與分頁', () => {
    it('defineExpose 的 reload() 會重新載入；載入後若出現 grading 就恢復輪詢', async () => {
      api.listSubmissions.mockResolvedValueOnce(result([DONE]))
      const w = await mountList()
      expect(callsCount()).toBe(1)

      // 沒有 grading，不輪詢
      await vi.advanceTimersByTimeAsync(30000)
      expect(callsCount()).toBe(1)

      // 學生剛送出一筆：reload 之後列表出現 grading
      api.listSubmissions.mockResolvedValue(result([GRADING, DONE]))
      await (w.vm as unknown as { reload: () => Promise<void> | void }).reload()
      await settle()
      expect(callsCount()).toBe(2)
      expect(w.text()).toContain('批改中')

      await vi.advanceTimersByTimeAsync(10000)
      expect(callsCount()).toBe(3)
    })

    it('reload() 從第 2 頁呼叫：請求第 1 頁並把 Paginator 的 first 歸零', async () => {
      api.listSubmissions.mockResolvedValue(result([DONE], 45))
      const w = await mountList()

      const paginator = () => w.findComponent({ name: 'Paginator' })
      paginator().vm.$emit('update:first', 20)
      paginator().vm.$emit('page', { page: 1, first: 20, rows: 20, pageCount: 3 })
      await settle()
      const lastPageArg = () => api.listSubmissions.mock.calls.at(-1)![0]
      expect(lastPageArg()).toBe(2)
      expect(paginator().props('first')).toBe(20)

      // 學生在第 2 頁送出新作答：重新載入要回第 1 頁，新紀錄才看得到
      api.listSubmissions.mockResolvedValue(result([GRADING, DONE], 46))
      const before = callsCount()
      await (w.vm as unknown as { reload: () => Promise<void> | void }).reload()
      await settle()

      expect(callsCount()).toBe(before + 1)
      expect(lastPageArg()).toBe(1)
      expect(paginator().props('first')).toBe(0)
      expect(w.text()).toContain('批改中')
    })

    it('從第 2 頁 reload() 後，輪詢載入的是第 1 頁', async () => {
      api.listSubmissions.mockResolvedValue(result([DONE], 45))
      const w = await mountList()

      const paginator = w.findComponent({ name: 'Paginator' })
      paginator.vm.$emit('update:first', 20)
      paginator.vm.$emit('page', { page: 1, first: 20, rows: 20, pageCount: 3 })
      await settle()
      expect(api.listSubmissions.mock.calls.at(-1)![0]).toBe(2)

      api.listSubmissions.mockResolvedValue(result([GRADING, DONE], 46))
      await (w.vm as unknown as { reload: () => Promise<void> | void }).reload()
      await settle()
      const before = callsCount()

      await vi.advanceTimersByTimeAsync(10000)
      expect(callsCount()).toBeGreaterThan(before)
      expect(api.listSubmissions.mock.calls.at(-1)![0]).toBe(1)
    })

    it('已在第 1 頁時 reload() 仍請求第 1 頁', async () => {
      api.listSubmissions.mockResolvedValue(result([DONE], 45))
      const w = await mountList()
      expect(callsCount()).toBe(1)

      await (w.vm as unknown as { reload: () => Promise<void> | void }).reload()
      await settle()

      expect(callsCount()).toBe(2)
      expect(api.listSubmissions.mock.calls.at(-1)![0]).toBe(1)
      expect(w.findComponent({ name: 'Paginator' }).props('first')).toBe(0)
    })

    it('換頁時載入該頁，之後輪詢重新載入的仍是當頁', async () => {
      api.listSubmissions.mockResolvedValue(result([GRADING], 45))
      const w = await mountList()
      expect(api.listSubmissions.mock.calls[0]![0]).toBe(1)

      const paginator = w.findComponent({ name: 'Paginator' })
      expect(paginator.exists()).toBe(true)
      paginator.vm.$emit('update:first', 20)
      paginator.vm.$emit('page', { page: 1, first: 20, rows: 20, pageCount: 3 })
      await settle()

      const lastPageArg = () => api.listSubmissions.mock.calls.at(-1)![0]
      expect(lastPageArg()).toBe(2)
      const before = callsCount()

      await vi.advanceTimersByTimeAsync(10000)
      expect(callsCount()).toBeGreaterThan(before)
      expect(lastPageArg()).toBe(2)
    })
  })
})
