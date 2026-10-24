import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h, nextTick, reactive } from 'vue'
import type { VueWrapper } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import AiEssayDetailPage from '~/pages/ai-essay/[id].vue'
import type { EssaySubmissionDetail } from '~/types/essay'

// 以 useEssayApi 為縫隙：輪詢次數就是 getSubmission 的呼叫次數
const { api, useRouteMock, toastAdd } = vi.hoisted(() => ({
  api: {
    fetchSubjects: vi.fn(),
    fetchQuestions: vi.fn(),
    submit: vi.fn(),
    listSubmissions: vi.fn(),
    getSubmission: vi.fn(),
    regrade: vi.fn(),
  },
  useRouteMock: vi.fn(),
  toastAdd: vi.fn(),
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
vi.mock('primevue/usetoast', () => ({ useToast: () => ({ add: toastAdd }) }))
mockNuxtImport('useRoute', () => useRouteMock)

// 外框與報告元件以替身取代：外框的同步遮罩不是本頁要測的，報告只需看得出是哪一筆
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
    toastAdd.mockReset()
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
      expect(has('essay-export')).toBe(true)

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

  describe('重新批改', () => {
    const clickRegrade = async () => {
      await wrapper!.find('[data-testid="essay-regrade"]').trigger('click')
    }

    it('failed 且 can_regrade 才顯示重新批改按鈕', async () => {
      api.getSubmission.mockResolvedValue({ ...FAILED, can_regrade: false })
      await mountPage()
      expect(has('essay-failed')).toBe(true)
      expect(has('essay-regrade')).toBe(false)
    })

    it('成功後立刻顯示批改中（不等任何重新讀取），按鈕消失，並以送出的 id 呼叫 regrade', async () => {
      // 重新讀取永遠不回來：畫面只能靠本地狀態變成批改中
      api.getSubmission.mockResolvedValueOnce(FAILED).mockReturnValue(new Promise(() => {}))
      api.regrade.mockResolvedValue(undefined)
      await mountPage()
      expect(has('essay-failed')).toBe(true)

      await clickRegrade()
      await settle()

      expect(api.regrade).toHaveBeenCalledTimes(1)
      expect(api.regrade.mock.calls[0]![0]).toBe(5)
      expect(has('essay-grading')).toBe(true)
      expect(wrapper!.text()).toContain('批改中')
      expect(has('essay-failed')).toBe(false)
      expect(has('essay-regrade')).toBe(false)
      expect(toastAdd).not.toHaveBeenCalled()
    })

    it('成功後即使立即重新讀取失敗，仍維持批改中並繼續每 5 秒輪詢', async () => {
      api.getSubmission.mockResolvedValueOnce(FAILED).mockRejectedValue(
        new EssayApiError('系統忙碌中請稍後再試', 0, 0),
      )
      api.regrade.mockResolvedValue(undefined)
      await mountPage()

      await clickRegrade()
      await settle()
      expect(has('essay-grading')).toBe(true)
      expect(has('essay-error')).toBe(false)
      expect(has('essay-failed')).toBe(false)

      // 不論有沒有立即重新讀取，接下來的 5 秒內恰好多一次輪詢
      const base = calls()
      await vi.advanceTimersByTimeAsync(4999)
      expect(calls()).toBe(base)
      await vi.advanceTimersByTimeAsync(1)
      expect(calls()).toBe(base + 1)
      expect(has('essay-grading')).toBe(true)

      await vi.advanceTimersByTimeAsync(5000)
      expect(calls()).toBe(base + 2)
    })

    it('成功後每 5 秒輪詢，直到 done 就顯示報告並停止', async () => {
      let regraded = false
      api.regrade.mockImplementation(async () => {
        regraded = true
      })
      let pollsAfterRegrade = 0
      api.getSubmission.mockImplementation(async () => {
        if (!regraded) return FAILED
        pollsAfterRegrade++
        return pollsAfterRegrade >= 2 ? DONE : GRADING
      })
      await mountPage()

      await clickRegrade()
      await settle()
      expect(has('essay-grading')).toBe(true)

      // 最多再兩個 5 秒就會讀到 done（可能含一次立即重新讀取）
      await vi.advanceTimersByTimeAsync(5000)
      await vi.advanceTimersByTimeAsync(5000)
      expect(has('report-stub')).toBe(true)
      expect(has('essay-grading')).toBe(false)

      const done = calls()
      await vi.advanceTimersByTimeAsync(60000)
      expect(calls()).toBe(done)
    })

    it('輪詢到 failed 也停止（再次失敗時顯示批改失敗）', async () => {
      let regraded = false
      api.regrade.mockImplementation(async () => {
        regraded = true
      })
      api.getSubmission.mockImplementation(async () => (regraded ? { ...FAILED } : FAILED))
      await mountPage()

      await clickRegrade()
      await settle()
      await vi.advanceTimersByTimeAsync(5000)
      expect(has('essay-failed')).toBe(true)

      const settled = calls()
      await vi.advanceTimersByTimeAsync(60000)
      expect(calls()).toBe(settled)
    })

    it('regrade 失敗：跳出錯誤提示，維持批改失敗，按鈕可再按，且不輪詢', async () => {
      api.getSubmission.mockResolvedValue(FAILED)
      api.regrade.mockRejectedValue(new EssayApiError('今日批改次數已達上限', 429, 84))
      await mountPage()

      await clickRegrade()
      await settle()

      expect(toastAdd).toHaveBeenCalledTimes(1)
      expect(toastAdd.mock.calls[0]![0]).toMatchObject({
        severity: 'error',
        detail: '今日批改次數已達上限',
      })
      expect(has('essay-failed')).toBe(true)
      expect(has('essay-grading')).toBe(false)
      const btn = wrapper!.find('[data-testid="essay-regrade"]')
      expect(btn.exists()).toBe(true)
      expect(btn.attributes('disabled')).toBeUndefined()

      await vi.advanceTimersByTimeAsync(30000)
      expect(calls()).toBe(1)
    })

    describe('逾時或網路錯誤（status 0）視為結果不確定', () => {
      const UNCERTAIN = '重新批改結果未確定，正在重新整理狀態'
      const toastText = () => JSON.stringify(toastAdd.mock.calls.map((c) => c[0]))

      it('跳出「結果未確定」提示並再讀一次；讀到批改中就繼續每 5 秒輪詢', async () => {
        api.getSubmission.mockResolvedValueOnce(FAILED).mockResolvedValue(GRADING)
        api.regrade.mockRejectedValue(new EssayApiError('timeout', 0, 0))
        await mountPage()
        expect(calls()).toBe(1)

        await clickRegrade()
        await settle()

        expect(toastAdd).toHaveBeenCalledTimes(1)
        expect(toastText()).toContain(UNCERTAIN)
        expect(calls()).toBe(2)
        expect(api.getSubmission.mock.calls[1]![0]).toBe(5)
        expect(has('essay-grading')).toBe(true)
        expect(has('essay-failed')).toBe(false)

        await vi.advanceTimersByTimeAsync(4999)
        expect(calls()).toBe(2)
        await vi.advanceTimersByTimeAsync(1)
        expect(calls()).toBe(3)
        await vi.advanceTimersByTimeAsync(5000)
        expect(calls()).toBe(4)
        expect(has('essay-grading')).toBe(true)
      })

      it('重新讀取到 done：顯示報告並停止輪詢', async () => {
        api.getSubmission.mockResolvedValueOnce(FAILED).mockResolvedValue(DONE)
        api.regrade.mockRejectedValue(new EssayApiError('network', 0, 0))
        await mountPage()

        await clickRegrade()
        await settle()

        expect(toastText()).toContain(UNCERTAIN)
        expect(calls()).toBe(2)
        expect(has('report-stub')).toBe(true)
        await vi.advanceTimersByTimeAsync(60000)
        expect(calls()).toBe(2)
      })

      it('重新讀取到仍是 failed：維持批改失敗並停止輪詢', async () => {
        api.getSubmission.mockResolvedValue(FAILED)
        api.regrade.mockRejectedValue(new EssayApiError('timeout', 0, 0))
        await mountPage()

        await clickRegrade()
        await settle()

        expect(toastText()).toContain(UNCERTAIN)
        expect(calls()).toBe(2)
        expect(has('essay-failed')).toBe(true)
        await vi.advanceTimersByTimeAsync(60000)
        expect(calls()).toBe(2)
      })

      it('regrade 以 404 失敗：沿用既有錯誤提示，不額外重新讀取', async () => {
        api.getSubmission.mockResolvedValue(FAILED)
        api.regrade.mockRejectedValue(new EssayApiError('找不到這筆作答', 404, 0))
        await mountPage()

        await clickRegrade()
        await settle()

        expect(toastAdd).toHaveBeenCalledTimes(1)
        expect(toastAdd.mock.calls[0]![0]).toMatchObject({
          severity: 'error',
          detail: '找不到這筆作答',
        })
        expect(toastText()).not.toContain(UNCERTAIN)
        expect(calls()).toBe(1)
        expect(has('essay-failed')).toBe(true)
        await vi.advanceTimersByTimeAsync(30000)
        expect(calls()).toBe(1)
      })

      it('regrade 以 500 或非 EssayApiError 失敗：同樣不額外重新讀取', async () => {
        api.getSubmission.mockResolvedValue(FAILED)
        api.regrade
          .mockRejectedValueOnce(new EssayApiError('伺服器錯誤', 500, 83))
          .mockRejectedValueOnce(new Error('boom'))
        await mountPage()

        await clickRegrade()
        await settle()
        expect(toastAdd).toHaveBeenCalledTimes(1)
        expect(toastAdd.mock.calls[0]![0]).toMatchObject({ severity: 'error', detail: '伺服器錯誤' })

        await clickRegrade()
        await settle()
        expect(toastAdd).toHaveBeenCalledTimes(2)
        expect(toastAdd.mock.calls[1]![0]).toMatchObject({
          severity: 'error',
          detail: '系統忙碌中請稍後再試',
        })
        expect(toastText()).not.toContain(UNCERTAIN)
        expect(calls()).toBe(1)
      })

      it('卸載後才收到 status 0：不提示、不再讀取', async () => {
        const pending = deferred<undefined>()
        api.getSubmission.mockResolvedValue(FAILED)
        api.regrade.mockReturnValue(pending.promise)
        await mountPage()

        await clickRegrade()
        await settle()
        expect(api.regrade).toHaveBeenCalledTimes(1)

        wrapper!.unmount()
        wrapper = undefined
        pending.reject(new EssayApiError('timeout', 0, 0))
        await settle()
        await vi.advanceTimersByTimeAsync(60000)

        expect(toastAdd).not.toHaveBeenCalled()
        expect(calls()).toBe(1)
      })

      it('已換到別筆作答後才收到 status 0：不提示、不讀取舊的 id', async () => {
        const pending = deferred<undefined>()
        api.getSubmission.mockImplementation(async (id: number) =>
          id === 5 ? FAILED : detail({ id: 6, subject_name: '民法', status: 'done' }),
        )
        api.regrade.mockReturnValue(pending.promise)
        await mountPage()

        await clickRegrade()
        await settle()

        route.params.id = '6'
        await settle()
        const before = calls()
        expect(api.getSubmission.mock.calls[before - 1]![0]).toBe(6)

        pending.reject(new EssayApiError('timeout', 0, 0))
        await settle()
        await vi.advanceTimersByTimeAsync(30000)

        expect(toastAdd).not.toHaveBeenCalled()
        expect(calls()).toBe(before)
        expect(wrapper!.text()).toContain('報告:民法')
      })
    })

    it('regrade 還在途中就卸載、之後才成功：不再有任何 getSubmission 呼叫', async () => {
      const pending = deferred<undefined>()
      api.getSubmission.mockResolvedValue(FAILED)
      api.regrade.mockReturnValue(pending.promise)
      await mountPage()
      expect(calls()).toBe(1)

      await clickRegrade()
      await settle()
      expect(api.regrade).toHaveBeenCalledTimes(1)

      wrapper!.unmount()
      wrapper = undefined
      pending.resolve(undefined)
      await settle()
      await vi.advanceTimersByTimeAsync(60000)

      expect(calls()).toBe(1)
    })
  })
})
