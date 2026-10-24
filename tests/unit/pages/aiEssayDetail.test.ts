import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h, nextTick, reactive } from 'vue'
import type { VueWrapper } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import AiEssayDetailPage from '~/pages/ai-essay/[id].vue'
import type { EssaySubmissionDetail } from '~/types/essay'

// 以 useEssayApi 為縫隙：輪詢次數就是 getSubmission 的呼叫次數
const { api, useRouteMock } = vi.hoisted(() => ({
  api: {
    fetchSubjects: vi.fn(),
    fetchQuestions: vi.fn(),
    submit: vi.fn(),
    listSubmissions: vi.fn(),
    getSubmission: vi.fn(),
    regrade: vi.fn(),
  },
  useRouteMock: vi.fn(),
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
mockNuxtImport('useRoute', () => useRouteMock)

// 外框與報告元件以替身取代：外框的同步遮罩不是本頁要測的，報告只需看得出是哪一筆，
// 並會發出 export 事件（匯出 PDF 按鈕在報告元件內，頁面只接事件）
vi.mock('~/components/ui/StudentAreaPage.vue', () => ({
  default: defineComponent({
    name: 'StudentAreaPage',
    props: { title: String },
    setup(_, { slots }) {
      return () => h('div', { 'data-testid': 'area-stub' }, slots.default?.())
    },
  }),
}))
vi.mock('~/components/essay/EssayReport.vue', () => ({
  default: defineComponent({
    name: 'EssayReport',
    props: { detail: { type: Object, required: true } },
    emits: ['export'],
    setup(props) {
      return () =>
        h(
          'div',
          { 'data-testid': 'report-stub' },
          `報告:${(props.detail as { subject_name: string }).subject_name}`,
        )
    },
  }),
}))

const { EssayApiError } = await import('~/composables/useEssayApi')

const detail = (over: Partial<EssaySubmissionDetail> = {}): EssaySubmissionDetail => ({
  id: 5,
  created_at: '2026-10-24 10:00:00',
  subject_name: '行政學',
  exam_title: '行政學試卷',
  question_no: '一',
  status: 'grading',
  total_score: null,
  max_score: 25,
  subject_code: 'D068',
  question_text: '題目',
  answer_text: '作答',
  report: null,
  graded_at: null,
  can_regrade: false,
  ...over,
})

const GRADING = detail({ status: 'grading' })
const DONE = detail({ status: 'done', total_score: 18, graded_at: '2026-10-24 10:01:00' })
const FAILED = detail({ status: 'failed', can_regrade: true })

/** 手動決定何時回應的 Promise */
const deferred = <T>() => {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('AI 申論批改單筆頁 pages/ai-essay/[id].vue', () => {
  let wrapper: VueWrapper | undefined
  let route: { params: { id: string } }

  // 假計時器只取代計時相關函式，不碰 setImmediate，避免卡住 Vue 的非同步排程
  const useFake = () =>
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })

  const settle = async () => {
    await vi.advanceTimersByTimeAsync(0)
    await nextTick()
  }

  const mountPage = async () => {
    wrapper = await mountSuspended(AiEssayDetailPage)
    await settle()
    return wrapper
  }

  const calls = () => api.getSubmission.mock.calls.length
  const has = (id: string) => wrapper!.find(`[data-testid="${id}"]`).exists()

  beforeEach(() => {
    api.getSubmission.mockReset()
    api.regrade.mockReset()
    route = reactive({ params: { id: '5' } })
    useRouteMock.mockReset()
    useRouteMock.mockImplementation(() => route)
    useFake()
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  describe('輪詢', () => {
    it('掛載時以數字 id 讀取一次，讀取前顯示讀取中', async () => {
      const d = deferred<EssaySubmissionDetail>()
      api.getSubmission.mockReturnValue(d.promise)
      await mountPage()

      expect(has('essay-loading')).toBe(true)
      expect(calls()).toBe(1)
      expect(api.getSubmission.mock.calls[0]![0]).toBe(5)

      d.resolve(DONE)
      await settle()
      expect(has('essay-loading')).toBe(false)
    })

    it('批改中：顯示批改中，每 5 秒讀一次，未滿 5 秒不會提早讀', async () => {
      api.getSubmission.mockResolvedValue(GRADING)
      await mountPage()

      expect(has('essay-grading')).toBe(true)
      expect(wrapper!.text()).toContain('批改中')
      expect(calls()).toBe(1)

      await vi.advanceTimersByTimeAsync(4999)
      expect(calls()).toBe(1)
      await vi.advanceTimersByTimeAsync(1)
      expect(calls()).toBe(2)

      await vi.advanceTimersByTimeAsync(5000)
      expect(calls()).toBe(3)
      await vi.advanceTimersByTimeAsync(5000)
      expect(calls()).toBe(4)
    })

    it('輪詢到 done：顯示報告並停止輪詢', async () => {
      api.getSubmission.mockResolvedValueOnce(GRADING).mockResolvedValue(DONE)
      await mountPage()
      expect(has('essay-grading')).toBe(true)

      await vi.advanceTimersByTimeAsync(5000)
      expect(calls()).toBe(2)
      expect(has('essay-grading')).toBe(false)
      expect(has('report-stub')).toBe(true)
      await vi.advanceTimersByTimeAsync(60000)
      expect(calls()).toBe(2)
    })

    it('輪詢到 failed：顯示批改失敗並停止輪詢', async () => {
      api.getSubmission.mockResolvedValueOnce(GRADING).mockResolvedValue(FAILED)
      await mountPage()

      await vi.advanceTimersByTimeAsync(5000)
      expect(calls()).toBe(2)
      expect(has('essay-failed')).toBe(true)
      expect(wrapper!.text()).toContain('批改失敗')

      await vi.advanceTimersByTimeAsync(60000)
      expect(calls()).toBe(2)
    })

    it('一開始就是 done 或 failed，不會輪詢', async () => {
      api.getSubmission.mockResolvedValue(DONE)
      await mountPage()
      await vi.advanceTimersByTimeAsync(30000)
      expect(calls()).toBe(1)
      expect(has('report-stub')).toBe(true)
    })

    it('輪詢中暫時失敗時保留畫面上的批改中，下一輪繼續讀', async () => {
      api.getSubmission
        .mockResolvedValueOnce(GRADING)
        .mockRejectedValueOnce(new EssayApiError('系統忙碌中請稍後再試', 0, 0))
        .mockResolvedValue(DONE)
      await mountPage()

      await vi.advanceTimersByTimeAsync(5000)
      expect(calls()).toBe(2)
      expect(has('essay-grading')).toBe(true)
      expect(has('essay-error')).toBe(false)

      await vi.advanceTimersByTimeAsync(5000)
      expect(calls()).toBe(3)
      expect(has('report-stub')).toBe(true)
    })
  })

  describe('404', () => {
    it('顯示「找不到這筆作答」與返回 /ai-essay 的連結，且不輪詢', async () => {
      api.getSubmission.mockRejectedValue(new EssayApiError('not found', 404, 0))
      await mountPage()

      expect(has('essay-not-found')).toBe(true)
      expect(wrapper!.text()).toContain('找不到這筆作答')
      const link = wrapper!.find('[data-testid="essay-not-found"] a')
      expect(link.exists()).toBe(true)
      expect(link.attributes('href')).toBe('/ai-essay')

      await vi.advanceTimersByTimeAsync(30000)
      expect(calls()).toBe(1)
    })
  })

  describe('換筆', () => {
    it('route id 改變後重新讀取新的 id，舊 id 較晚回來的回應被丟棄', async () => {
      const old = deferred<EssaySubmissionDetail>()
      api.getSubmission.mockImplementation((id: number) =>
        id === 5 ? old.promise : Promise.resolve(detail({ id: 6, subject_name: '民法', status: 'done' })),
      )
      await mountPage()
      expect(calls()).toBe(1)

      route.params.id = '6'
      await settle()
      expect(api.getSubmission.mock.calls[1]![0]).toBe(6)
      expect(wrapper!.text()).toContain('報告:民法')

      // 舊 id 的回應（批改中）這時才回來：不能蓋掉新的內容，也不能開始輪詢
      old.resolve(detail({ id: 5, subject_name: '行政學', status: 'grading' }))
      await settle()
      expect(wrapper!.text()).toContain('報告:民法')
      expect(wrapper!.text()).not.toContain('報告:行政學')
      expect(has('essay-grading')).toBe(false)

      await vi.advanceTimersByTimeAsync(30000)
      expect(calls()).toBe(2)
    })

    it('舊 id 的 404 較晚回來，不會把新 id 的頁面變成找不到', async () => {
      const old = deferred<EssaySubmissionDetail>()
      api.getSubmission.mockImplementation((id: number) =>
        id === 5 ? old.promise : Promise.resolve(detail({ id: 6, subject_name: '民法', status: 'done' })),
      )
      await mountPage()

      route.params.id = '6'
      await settle()
      old.reject(new EssayApiError('not found', 404, 0))
      await settle()

      expect(has('essay-not-found')).toBe(false)
      expect(wrapper!.text()).toContain('報告:民法')
    })
  })

  describe('卸載', () => {
    it('卸載後計時器不再觸發讀取', async () => {
      api.getSubmission.mockResolvedValue(GRADING)
      await mountPage()
      expect(calls()).toBe(1)

      wrapper!.unmount()
      wrapper = undefined
      await vi.advanceTimersByTimeAsync(60000)
      expect(calls()).toBe(1)
    })

    it('讀取尚未回來就卸載：回應之後到達也不會開始輪詢', async () => {
      const d = deferred<EssaySubmissionDetail>()
      api.getSubmission.mockReturnValue(d.promise)
      await mountPage()

      wrapper!.unmount()
      wrapper = undefined
      d.resolve(GRADING)
      await settle()
      await vi.advanceTimersByTimeAsync(60000)
      expect(calls()).toBe(1)
    })

    it('輪詢那一次還在途中就卸載：回應之後到達也不會再排下一輪', async () => {
      const second = deferred<EssaySubmissionDetail>()
      api.getSubmission.mockResolvedValueOnce(GRADING).mockReturnValueOnce(second.promise)
      await mountPage()
      await vi.advanceTimersByTimeAsync(5000)
      expect(calls()).toBe(2)

      wrapper!.unmount()
      wrapper = undefined
      second.resolve(GRADING)
      await settle()
      await vi.advanceTimersByTimeAsync(60000)
      expect(calls()).toBe(2)
    })
  })

  describe('批改失敗', () => {
    it('只顯示「批改失敗，請重新送出作答」與回 /ai-essay 的連結，沒有任何按鈕', async () => {
      api.getSubmission.mockResolvedValue(FAILED)
      await mountPage()

      expect(has('essay-failed')).toBe(true)
      const box = wrapper!.find('[data-testid="essay-failed"]')
      expect(box.text()).toContain('批改失敗，請重新送出作答')
      expect(box.find('button').exists()).toBe(false)

      const back = wrapper!.find('[data-testid="essay-failed-back"]')
      expect(back.exists()).toBe(true)
      expect(back.element.tagName).toBe('A')
      expect(back.attributes('href')).toBe('/ai-essay')
      expect(back.text()).toBe('回 AI申論批改作答')
    })

    it('不論 can_regrade 為何，整頁都沒有重新批改按鈕，也不會呼叫 regrade', async () => {
      for (const canRegrade of [true, false]) {
        api.getSubmission.mockResolvedValue(detail({ status: 'failed', can_regrade: canRegrade }))
        await mountPage()

        expect(has('essay-failed')).toBe(true)
        expect(has('essay-regrade')).toBe(false)
        const buttons = wrapper!.findAll('button')
        expect(buttons.some((b) => b.text().includes('重新批改'))).toBe(false)
        expect(buttons).toHaveLength(0)
        expect(wrapper!.text()).not.toContain('重新批改')
        expect(api.regrade).not.toHaveBeenCalled()

        wrapper!.unmount()
        wrapper = undefined
        api.getSubmission.mockReset()
      }
    })

    it('最上方仍有「返回 AI申論批改」連結', async () => {
      api.getSubmission.mockResolvedValue(FAILED)
      await mountPage()

      const top = wrapper!.find('.essay-report-actions a')
      expect(top.exists()).toBe(true)
      expect(top.attributes('href')).toBe('/ai-essay')
      expect(top.text()).toContain('返回 AI申論批改')
    })
  })

  describe('完成：報告與匯出 PDF', () => {
    let originalPrint: typeof window.print
    let print: ReturnType<typeof vi.fn>

    beforeEach(() => {
      originalPrint = window.print
      print = vi.fn()
      window.print = print as unknown as typeof window.print
    })

    afterEach(() => {
      window.print = originalPrint
    })

    it('顯示 EssayReport，並把 detail 傳進去；頁面本身沒有匯出或重新批改按鈕', async () => {
      api.getSubmission.mockResolvedValue(DONE)
      await mountPage()

      expect(has('report-stub')).toBe(true)
      expect(wrapper!.text()).toContain('報告:行政學')
      const report = wrapper!.findComponent({ name: 'EssayReport' })
      expect(report.exists()).toBe(true)
      expect((report.props('detail') as EssaySubmissionDetail).id).toBe(5)

      expect(wrapper!.findAll('button')).toHaveLength(0)
      expect(has('essay-regrade')).toBe(false)
      expect(wrapper!.text()).not.toContain('重新批改')
      expect(has('essay-failed')).toBe(false)
    })

    it('報告發出 export 事件才呼叫 window.print，一次事件一次呼叫', async () => {
      api.getSubmission.mockResolvedValue(DONE)
      await mountPage()
      expect(print).not.toHaveBeenCalled()

      wrapper!.findComponent({ name: 'EssayReport' }).vm.$emit('export')
      await nextTick()
      expect(print).toHaveBeenCalledTimes(1)

      wrapper!.findComponent({ name: 'EssayReport' }).vm.$emit('export')
      await nextTick()
      expect(print).toHaveBeenCalledTimes(2)
    })

    it('批改中與批改失敗時不會有報告可匯出', async () => {
      api.getSubmission.mockResolvedValue(GRADING)
      await mountPage()
      expect(wrapper!.findComponent({ name: 'EssayReport' }).exists()).toBe(false)
      expect(print).not.toHaveBeenCalled()
    })
  })
})
