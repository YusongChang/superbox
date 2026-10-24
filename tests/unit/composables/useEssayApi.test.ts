import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useEssayApi, EssayApiError } from '~/composables/useEssayApi'
import { API_TIMEOUT } from '~/utils/apiPolicy'
import type {
  EssayPagination,
  EssayQuestion,
  EssaySubjectOption,
  EssaySubmissionDetail,
  EssaySubmissionSummary,
} from '~/types/essay'

// 只換掉 axios 實例：驗證路徑、body 與錯誤對應，不打真正的網路
const { api } = vi.hoisted(() => ({ api: { post: vi.fn(), get: vi.fn() } }))
vi.mock('~/composables/useBackendApi', () => ({ useBackendApi: () => api }))

const FALLBACK_MESSAGE = '系統忙碌中請稍後再試'

// AI 生成與 ERP 轉送的呼叫要拉長逾時；列表與詳情走預設逾時
const LONG_TIMEOUT = { timeout: API_TIMEOUT.ai }

/** 後端成功回應：axios 回應的 data 是 { error_code, message, data, ... } */
const ok = (data: unknown, extra: Record<string, unknown> = {}) => ({
  data: { error_code: 0, message: 'success', data, ...extra },
})

/** axios 的 HTTP 錯誤：error.response.status / error.response.data */
const httpError = (status: number, body?: { error_code?: number; message?: string }) =>
  Object.assign(new Error(`Request failed with status code ${status}`), {
    isAxiosError: true,
    response: { status, data: body },
  })

const SUBJECTS: EssaySubjectOption[] = [
  {
    subject_code: 'D068',
    subject_name: '行政學',
    exams: [
      {
        exam_id: 1,
        title: '115年 高考(三級) 行政學｜模擬試題｜2026-10-23',
        mode: '模擬試題',
        question_count: 6,
        total_points: 600,
        reference_date: '2026-10-23',
      },
    ],
  },
]

const QUESTIONS: EssayQuestion[] = [
  { question_id: 1, question_no: 'Q1', sort_order: 1, question_text: '題目', max_score: 100 },
]

const SUMMARY: EssaySubmissionSummary = {
  id: 12,
  created_at: '2026-10-24 15:00:00',
  subject_name: '行政學',
  exam_title: '考卷',
  question_no: 'Q1',
  status: 'done',
  total_score: 62,
  max_score: 100,
}

const PAGINATION: EssayPagination = { current_page: 2, per_page: 10, total: 25, last_page: 3 }

describe('useEssayApi', () => {
  beforeEach(() => {
    api.post.mockReset()
    api.get.mockReset()
  })

  describe('fetchSubjects', () => {
    it('POST /essay/subjects 並回傳 available: true 與科目', async () => {
      api.post.mockResolvedValue(ok(SUBJECTS))
      const result = await useEssayApi().fetchSubjects()
      expect(api.post).toHaveBeenCalledTimes(1)
      expect(api.post.mock.calls[0]![0]).toBe('/essay/subjects')
      expect(api.post.mock.calls[0]![2]).toEqual(LONG_TIMEOUT)
      expect(result).toEqual({ available: true, subjects: SUBJECTS })
    })

    it('沒有可練習的科目時回空陣列，仍然 available', async () => {
      api.post.mockResolvedValue(ok([]))
      expect(await useEssayApi().fetchSubjects()).toEqual({ available: true, subjects: [] })
    })

    it('subjects 404 時 available 為 false（尚未部署的舊後端）', async () => {
      api.post.mockRejectedValue(httpError(404))
      expect(await useEssayApi().fetchSubjects()).toEqual({ available: false, subjects: [] })
    })

    it('其他錯誤拋 EssayApiError，保留 status、code 與後端訊息', async () => {
      api.post.mockRejectedValue(
        httpError(502, { error_code: 82, message: '暫時無法取得課程資料，請稍後再試' }),
      )
      const err = await useEssayApi()
        .fetchSubjects()
        .catch((e: unknown) => e)
      expect(err).toBeInstanceOf(EssayApiError)
      expect(err).toMatchObject({
        status: 502,
        code: 82,
        message: '暫時無法取得課程資料，請稍後再試',
      })
    })

    it('500 也是拋錯，不當成舊後端', async () => {
      api.post.mockRejectedValue(httpError(500, { error_code: 83, message: '系統忙碌中請稍後再試' }))
      await expect(useEssayApi().fetchSubjects()).rejects.toMatchObject({ status: 500, code: 83 })
    })
  })

  describe('fetchQuestions', () => {
    it('POST /essay/questions，body 為 { exam_id }，回傳題目陣列', async () => {
      api.post.mockResolvedValue(ok(QUESTIONS))
      const result = await useEssayApi().fetchQuestions(7)
      expect(api.post).toHaveBeenCalledWith('/essay/questions', { exam_id: 7 }, LONG_TIMEOUT)
      expect(result).toEqual(QUESTIONS)
    })

    it('404 拋 EssayApiError（只有 subjects 把 404 當成功能未開放）', async () => {
      api.post.mockRejectedValue(httpError(404, { error_code: 80, message: '找不到資料' }))
      const err = await useEssayApi()
        .fetchQuestions(7)
        .catch((e: unknown) => e)
      expect(err).toBeInstanceOf(EssayApiError)
      expect(err).toMatchObject({ status: 404, code: 80, message: '找不到資料' })
    })
  })

  describe('submit', () => {
    it('POST /essay/submit，body 為 { question_id, answer_text }，回傳 submission_id', async () => {
      api.post.mockResolvedValue(ok({ submission_id: 12, status: 'grading' }))
      const id = await useEssayApi().submit(3, '我的作答')
      expect(api.post).toHaveBeenCalledWith(
        '/essay/submit',
        { question_id: 3, answer_text: '我的作答' },
        LONG_TIMEOUT,
      )
      expect(id).toBe(12)
    })

    it('作答原樣送出，不在前端改寫（trim 與字數由後端處理）', async () => {
      api.post.mockResolvedValue(ok({ submission_id: 1, status: 'grading' }))
      await useEssayApi().submit(3, '  前後有空白\n第二行  ')
      expect(api.post.mock.calls[0]![1]).toEqual({
        question_id: 3,
        answer_text: '  前後有空白\n第二行  ',
      })
    })

    it('429 拋 EssayApiError，status 為 429，message 為後端訊息', async () => {
      api.post.mockRejectedValue(
        httpError(429, { error_code: 81, message: '已有作答正在批改中，請稍候' }),
      )
      const err = await useEssayApi()
        .submit(3, '作答')
        .catch((e: unknown) => e)
      expect(err).toBeInstanceOf(EssayApiError)
      expect(err).toBeInstanceOf(Error)
      expect(err).toMatchObject({
        status: 429,
        code: 81,
        message: '已有作答正在批改中，請稍候',
      })
    })

    it('422 參數錯誤帶出後端訊息與 error_code 17', async () => {
      api.post.mockRejectedValue(httpError(422, { error_code: 17, message: '參數錯誤!' }))
      await expect(useEssayApi().submit(3, '')).rejects.toMatchObject({
        status: 422,
        code: 17,
        message: '參數錯誤!',
      })
    })

    it('502 ERP 失敗不被當成登入逾時，照實拋 EssayApiError', async () => {
      api.post.mockRejectedValue(
        httpError(502, { error_code: 82, message: '暫時無法取得課程資料，請稍後再試' }),
      )
      await expect(useEssayApi().submit(3, '作答')).rejects.toMatchObject({ status: 502, code: 82 })
    })
  })

  describe('listSubmissions', () => {
    it('POST /essay/submissions/list，body 為 { page, per_page }，回傳 rows 與 pagination', async () => {
      api.post.mockResolvedValue(ok([SUMMARY], { pagination: PAGINATION }))
      const result = await useEssayApi().listSubmissions(2, 10)
      expect(api.post).toHaveBeenCalledWith('/essay/submissions/list', { page: 2, per_page: 10 })
      expect(api.post.mock.calls[0]![2]).toBeUndefined()
      expect(result).toEqual({ rows: [SUMMARY], pagination: PAGINATION })
    })

    it('不給 perPage 時仍送 page，per_page 要嘛省略、要嘛是合法值（1–50）', async () => {
      api.post.mockResolvedValue(ok([], { pagination: PAGINATION }))
      await useEssayApi().listSubmissions(1)
      const [path, body] = api.post.mock.calls[0]! as [string, { page: number; per_page?: number }]
      expect(path).toBe('/essay/submissions/list')
      expect(body.page).toBe(1)
      if (body.per_page !== undefined) {
        expect(body.per_page).toBeGreaterThanOrEqual(1)
        expect(body.per_page).toBeLessThanOrEqual(50)
      }
    })

    it('沒有紀錄時 rows 為空陣列', async () => {
      const empty: EssayPagination = { current_page: 1, per_page: 20, total: 0, last_page: 1 }
      api.post.mockResolvedValue(ok([], { pagination: empty }))
      expect(await useEssayApi().listSubmissions(1, 20)).toEqual({ rows: [], pagination: empty })
    })

    it('錯誤拋 EssayApiError', async () => {
      api.post.mockRejectedValue(httpError(500, { error_code: 83, message: '系統忙碌中請稍後再試' }))
      await expect(useEssayApi().listSubmissions(1)).rejects.toBeInstanceOf(EssayApiError)
    })
  })

  describe('getSubmission', () => {
    it('POST /essay/submissions/detail，body 為 { submission_id }，回傳詳情', async () => {
      const detail: EssaySubmissionDetail = {
        ...SUMMARY,
        subject_code: 'D068',
        question_text: '題目',
        answer_text: '作答',
        report: null,
        graded_at: null,
        can_regrade: false,
      }
      api.post.mockResolvedValue(ok(detail))
      const result = await useEssayApi().getSubmission(12)
      expect(api.post).toHaveBeenCalledWith('/essay/submissions/detail', { submission_id: 12 })
      expect(api.post.mock.calls[0]![2]).toBeUndefined()
      expect(result).toEqual(detail)
    })

    it('不是自己的紀錄（404）拋 EssayApiError，status 404', async () => {
      api.post.mockRejectedValue(httpError(404, { error_code: 80, message: '找不到資料' }))
      await expect(useEssayApi().getSubmission(99)).rejects.toMatchObject({
        status: 404,
        code: 80,
        message: '找不到資料',
      })
    })
  })

  describe('regrade', () => {
    it('POST /essay/submissions/regrade，body 為 { submission_id }，成功時不回傳值', async () => {
      api.post.mockResolvedValue(ok({ submission_id: 12, status: 'grading' }))
      const result = await useEssayApi().regrade(12)
      expect(api.post).toHaveBeenCalledWith(
        '/essay/submissions/regrade',
        { submission_id: 12 },
        LONG_TIMEOUT,
      )
      expect(result).toBeUndefined()
    })

    it('404（不可重新批改）拋 EssayApiError', async () => {
      api.post.mockRejectedValue(httpError(404, { error_code: 80, message: '找不到資料' }))
      await expect(useEssayApi().regrade(12)).rejects.toMatchObject({ status: 404, code: 80 })
    })
  })

  describe('逾時設定', () => {
    it('API_TIMEOUT.ai 為 30000 毫秒', () => {
      expect(API_TIMEOUT.ai).toBe(30000)
    })

    it('fetchSubjects、fetchQuestions、submit、regrade 的第三個參數是 { timeout: API_TIMEOUT.ai }', async () => {
      api.post.mockResolvedValue(ok({ submission_id: 1, status: 'grading' }))
      const essay = useEssayApi()
      await essay.fetchSubjects()
      await essay.fetchQuestions(1)
      await essay.submit(1, '作答')
      await essay.regrade(1)
      expect(api.post).toHaveBeenCalledTimes(4)
      for (const call of api.post.mock.calls) {
        expect(call[2]).toEqual({ timeout: 30000 })
        expect(call).toHaveLength(3)
      }
    })

    it('listSubmissions 與 getSubmission 不帶設定物件，沿用預設逾時', async () => {
      api.post.mockResolvedValue(ok([], { pagination: PAGINATION }))
      const essay = useEssayApi()
      await essay.listSubmissions(1, 20)
      await essay.getSubmission(1)
      expect(api.post).toHaveBeenCalledTimes(2)
      for (const call of api.post.mock.calls) {
        expect(call).toHaveLength(2)
        expect(call[2]).toBeUndefined()
      }
    })

    it('axios 逾時（有 code、沒有 response）拋 EssayApiError，status 與 code 為 0，用預設訊息', async () => {
      api.post.mockRejectedValue(
        Object.assign(new Error('timeout of 30000ms exceeded'), {
          isAxiosError: true,
          code: 'ECONNABORTED',
        }),
      )
      const err = await useEssayApi()
        .submit(1, '作答')
        .catch((e: unknown) => e)
      expect(err).toBeInstanceOf(EssayApiError)
      expect(err).toMatchObject({ status: 0, code: 0, message: FALLBACK_MESSAGE })
    })
  })

  describe('EssayApiError 訊息對應', () => {
    it('後端沒有 message 時用「系統忙碌中請稍後再試」', async () => {
      api.post.mockRejectedValue(httpError(500, { error_code: 83 }))
      const err = await useEssayApi()
        .submit(1, 'a')
        .catch((e: unknown) => e)
      expect(err).toBeInstanceOf(EssayApiError)
      expect((err as EssayApiError).message).toBe(FALLBACK_MESSAGE)
    })

    it('回應沒有 body（例如閘道錯誤頁）時也用預設訊息，status 保留', async () => {
      api.post.mockRejectedValue(httpError(504))
      const err = await useEssayApi()
        .fetchQuestions(1)
        .catch((e: unknown) => e)
      expect(err).toBeInstanceOf(EssayApiError)
      expect(err).toMatchObject({ status: 504, message: FALLBACK_MESSAGE })
    })

    it('網路斷線（沒有 response）拋 EssayApiError，使用預設訊息', async () => {
      api.post.mockRejectedValue(new Error('Network Error'))
      const err = await useEssayApi()
        .regrade(1)
        .catch((e: unknown) => e)
      expect(err).toBeInstanceOf(EssayApiError)
      expect((err as EssayApiError).message).toBe(FALLBACK_MESSAGE)
    })

    it('後端 message 為空字串時用預設訊息', async () => {
      api.post.mockRejectedValue(httpError(500, { error_code: 83, message: '' }))
      await expect(useEssayApi().getSubmission(1)).rejects.toMatchObject({
        message: FALLBACK_MESSAGE,
      })
    })
  })
})
