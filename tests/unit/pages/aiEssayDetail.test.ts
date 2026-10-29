import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h, nextTick, reactive } from 'vue'
import type { Component } from 'vue'
import type { VueWrapper } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import AiEssayDetailPage from '~/pages/ai-essay/[id].vue'
import type {
  EssayAnswerEdit,
  EssayAnswerEditsStatus,
  EssayReport,
  EssaySubmissionDetail,
} from '~/types/essay'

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
// 報告為 null（既有測試）時用替身；報告有內容（修改標記的測試）時改用真正的 EssayReport，
// 這樣「畫面上出現修改標記／markup-failed」看到的是真實的畫面，而不是替身自己印的字
vi.mock('~/components/essay/EssayReport.vue', async () => {
  const actual = await vi.importActual<{ default: Component }>('~/components/essay/EssayReport.vue')
  return {
    default: defineComponent({
      name: 'EssayReport',
      props: { detail: { type: Object, required: true } },
      emits: ['export'],
      setup(props, { emit }) {
        return () => {
          const d = props.detail as { subject_name: string; report: unknown }
          if (d.report) return h(actual.default, { detail: d, onExport: () => emit('export') })
          return h('div', { 'data-testid': 'report-stub' }, `報告:${d.subject_name}`)
        }
      },
    }),
  }
})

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

// 修改標記的 fixtures：done 且有真正的報告（報告元件會真的渲染）
const MARKED_ANSWER = '新公共管理強調效率。'
const EDIT: EssayAnswerEdit = {
  type: 'rewrite',
  start: 5,
  length: 2,
  quote: '強調',
  text: '著重',
  reason: '用詞更精確',
}
const makeReport = (extra: Partial<EssayReport> = {}): EssayReport => ({
  criteria_scores: [],
  score_reason: '給分原因',
  solution_analysis: '解題分析',
  structure_analysis: '結構分析',
  strengths: [],
  improvements: [],
  high_score_strategies: [],
  concrete_suggestions: [],
  extension_question: '延伸題目',
  extension_answer: '參考解答',
  ...extra,
})
/** status 為 undefined 時報告完全沒有 answer_edits_status（舊報告、功能關閉） */
const reportDone = (
  status: EssayAnswerEditsStatus | undefined,
  over: Partial<EssaySubmissionDetail> = {},
  extra: Partial<EssayReport> = {},
) =>
  detail({
    status: 'done',
    total_score: 18,
    graded_at: '2026-10-24 10:01:00',
    answer_text: MARKED_ANSWER,
    report: makeReport(status === undefined ? extra : { answer_edits_status: status, ...extra }),
    ...over,
  })
const PENDING = reportDone('pending')
const MARKED = reportDone('done', {}, { answer_edits: [EDIT] })
const EDITS_FAILED = reportDone('failed')
/** 連續幾次 done＋pending 的回應後，畫面改為 failed（含第一次讀取） */
const EDITS_PENDING_LIMIT = 72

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

  describe('修改標記輪詢（done＋answer_edits_status）', () => {
    const state = (id: string) => wrapper!.find(`[data-testid="${id}"]`)

    it('done＋pending：顯示報告與「正在標記」，5 秒後再讀一次（未滿 5 秒不讀）', async () => {
      api.getSubmission.mockResolvedValue(PENDING)
      await mountPage()

      expect(calls()).toBe(1)
      expect(has('essay-grading')).toBe(false)
      expect(has('markup-pending')).toBe(true)
      expect(has('markup-mark')).toBe(false)

      await vi.advanceTimersByTimeAsync(4999)
      expect(calls()).toBe(1)
      await vi.advanceTimersByTimeAsync(1)
      expect(calls()).toBe(2)
      await vi.advanceTimersByTimeAsync(5000)
      expect(calls()).toBe(3)
    })

    it('讀到 done＋done 後停止輪詢，畫面出現修改標記、狀態行消失', async () => {
      api.getSubmission.mockResolvedValueOnce(PENDING).mockResolvedValue(MARKED)
      await mountPage()
      expect(has('markup-pending')).toBe(true)

      await vi.advanceTimersByTimeAsync(5000)
      expect(calls()).toBe(2)
      expect(has('markup-pending')).toBe(false)
      expect(has('markup-failed')).toBe(false)
      expect(wrapper!.findAll('[data-testid="markup-mark"]')).toHaveLength(1)
      expect(has('markup-legend')).toBe(true)
      expect(state('markup-tab-marked').attributes('aria-pressed')).toBe('true')

      await vi.advanceTimersByTimeAsync(60000)
      expect(calls()).toBe(2)
    })

    it('讀到 done＋failed 後停止輪詢，畫面是純文字加「這次沒能產生修改標記」', async () => {
      api.getSubmission.mockResolvedValueOnce(PENDING).mockResolvedValue(EDITS_FAILED)
      await mountPage()

      await vi.advanceTimersByTimeAsync(5000)
      expect(calls()).toBe(2)
      expect(has('markup-pending')).toBe(false)
      expect(state('markup-failed').text()).toContain('這次沒能產生修改標記')
      expect(has('markup-mark')).toBe(false)

      await vi.advanceTimersByTimeAsync(60000)
      expect(calls()).toBe(2)
    })

    it.each([
      ['沒有 answer_edits_status（舊報告、功能關閉）', undefined],
      ['answer_edits_status 一開始就是 done', 'done'],
      ['answer_edits_status 一開始就是 failed', 'failed'],
    ] as const)('done 且%s：不輪詢', async (_name, status) => {
      api.getSubmission.mockResolvedValue(reportDone(status))
      await mountPage()

      await vi.advanceTimersByTimeAsync(60000)
      expect(calls()).toBe(1)
      expect(has('markup-pending')).toBe(false)
    })

    it('沒有 answer_edits_status 的 done 與現狀相同：純文字作答、沒有任何狀態行', async () => {
      api.getSubmission.mockResolvedValue(reportDone(undefined))
      await mountPage()
      expect(state('answer-text').text()).toBe(MARKED_ANSWER)
      expect(has('markup-pending')).toBe(false)
      expect(has('markup-failed')).toBe(false)
      expect(has('markup-legend')).toBe(false)
    })

    it('先批改中，再 done＋pending，再 done＋done：一路輪詢到標記出現才停', async () => {
      api.getSubmission
        .mockResolvedValueOnce(GRADING)
        .mockResolvedValueOnce(PENDING)
        .mockResolvedValue(MARKED)
      await mountPage()
      expect(has('essay-grading')).toBe(true)

      await vi.advanceTimersByTimeAsync(5000)
      expect(calls()).toBe(2)
      expect(has('markup-pending')).toBe(true)

      await vi.advanceTimersByTimeAsync(5000)
      expect(calls()).toBe(3)
      expect(has('markup-mark')).toBe(true)

      await vi.advanceTimersByTimeAsync(60000)
      expect(calls()).toBe(3)
    })

    it('輪詢中暫時失敗：保留畫面上的「正在標記」，下一輪繼續讀', async () => {
      api.getSubmission
        .mockResolvedValueOnce(PENDING)
        .mockRejectedValueOnce(new EssayApiError('系統忙碌中請稍後再試', 0, 0))
        .mockResolvedValue(MARKED)
      await mountPage()

      await vi.advanceTimersByTimeAsync(5000)
      expect(calls()).toBe(2)
      expect(has('markup-pending')).toBe(true)
      expect(has('essay-error')).toBe(false)

      await vi.advanceTimersByTimeAsync(5000)
      expect(calls()).toBe(3)
      expect(has('markup-mark')).toBe(true)
    })

    describe(`連續 ${EDITS_PENDING_LIMIT} 次 pending 的上限`, () => {
      it(`第 ${EDITS_PENDING_LIMIT - 1} 次 pending 時仍在輪詢；第 ${EDITS_PENDING_LIMIT} 次 pending 後停止，畫面出現 markup-failed`, async () => {
        api.getSubmission.mockResolvedValue(PENDING)
        await mountPage()
        for (let i = 1; i < EDITS_PENDING_LIMIT - 1; i++) await vi.advanceTimersByTimeAsync(5000)

        expect(calls()).toBe(EDITS_PENDING_LIMIT - 1)
        expect(has('markup-pending')).toBe(true)
        expect(has('markup-failed')).toBe(false)

        await vi.advanceTimersByTimeAsync(5000)
        expect(calls()).toBe(EDITS_PENDING_LIMIT)
        expect(has('markup-pending')).toBe(false)
        expect(state('markup-failed').text()).toContain('這次沒能產生修改標記')
        // 報告仍在，作答是純文字
        expect(state('answer-text').text()).toBe(MARKED_ANSWER)
        expect(has('essay-error')).toBe(false)
        expect(has('essay-failed')).toBe(false)

        await vi.advanceTimersByTimeAsync(120000)
        expect(calls()).toBe(EDITS_PENDING_LIMIT)
      })

      it('放棄等待只改畫面：總分與批改完成的報告維持原樣', async () => {
        api.getSubmission.mockResolvedValue(PENDING)
        await mountPage()
        for (let i = 1; i < EDITS_PENDING_LIMIT; i++) await vi.advanceTimersByTimeAsync(5000)

        expect(has('markup-failed')).toBe(true)
        expect(has('essay-grading')).toBe(false)
        expect(has('essay-failed')).toBe(false)
        expect(wrapper!.text()).toContain('解題分析')
        // 回傳的原物件沒有被改
        expect((PENDING.report as EssayReport).answer_edits_status).toBe('pending')
      })

      it('換筆後計數歸零：新的一筆從頭算，不會沿用舊的次數', async () => {
        api.getSubmission.mockResolvedValue(PENDING)
        await mountPage()
        // 舊的一筆已讀 60 次（第一次加 59 次輪詢）
        for (let i = 1; i < 60; i++) await vi.advanceTimersByTimeAsync(5000)
        expect(calls()).toBe(60)
        expect(has('markup-pending')).toBe(true)

        route.params.id = '6'
        await settle()
        expect(calls()).toBe(61)
        expect(api.getSubmission.mock.calls[60]![0]).toBe(6)
        expect(has('markup-pending')).toBe(true)

        // 若沿用舊的次數，12 次內就會停；新的一筆要撐到自己的第 72 次
        for (let i = 1; i < EDITS_PENDING_LIMIT - 1; i++) await vi.advanceTimersByTimeAsync(5000)
        expect(calls()).toBe(60 + EDITS_PENDING_LIMIT - 1)
        expect(has('markup-pending')).toBe(true)
        expect(has('markup-failed')).toBe(false)

        await vi.advanceTimersByTimeAsync(5000)
        expect(calls()).toBe(60 + EDITS_PENDING_LIMIT)
        expect(has('markup-failed')).toBe(true)

        await vi.advanceTimersByTimeAsync(60000)
        expect(calls()).toBe(60 + EDITS_PENDING_LIMIT)
      })

      it('批改中的輪詢不算進 pending 次數', async () => {
        api.getSubmission
          .mockResolvedValueOnce(GRADING)
          .mockResolvedValueOnce(GRADING)
          .mockResolvedValueOnce(GRADING)
          .mockResolvedValue(PENDING)
        await mountPage()
        // 前 3 次是批改中，之後的 pending 要完整撐到 72 次
        for (let i = 0; i < 3 + EDITS_PENDING_LIMIT - 2; i++) await vi.advanceTimersByTimeAsync(5000)
        expect(calls()).toBe(3 + EDITS_PENDING_LIMIT - 1)
        expect(has('markup-pending')).toBe(true)

        await vi.advanceTimersByTimeAsync(5000)
        expect(has('markup-failed')).toBe(true)
        expect(calls()).toBe(3 + EDITS_PENDING_LIMIT)
      })
    })

    describe('卸載', () => {
      it('done＋pending 時卸載，計時器不再觸發讀取', async () => {
        api.getSubmission.mockResolvedValue(PENDING)
        await mountPage()
        expect(calls()).toBe(1)

        wrapper!.unmount()
        wrapper = undefined
        await vi.advanceTimersByTimeAsync(60000)
        expect(calls()).toBe(1)
      })

      it('done＋pending 的輪詢還在途中就卸載：回應之後到達也不會再排下一輪', async () => {
        const second = deferred<EssaySubmissionDetail>()
        api.getSubmission.mockResolvedValueOnce(PENDING).mockReturnValueOnce(second.promise)
        await mountPage()
        await vi.advanceTimersByTimeAsync(5000)
        expect(calls()).toBe(2)

        wrapper!.unmount()
        wrapper = undefined
        second.resolve(PENDING)
        await settle()
        await vi.advanceTimersByTimeAsync(60000)
        expect(calls()).toBe(2)
      })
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
