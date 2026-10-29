import type { AxiosRequestConfig } from 'axios'
import type {
  EssayPagination,
  EssayQuestion,
  EssaySubjectOption,
  EssaySubmissionDetail,
  EssaySubmissionSummary,
} from '~/types/essay'
import { API_TIMEOUT } from '~/utils/apiPolicy'

/** 呼叫 ERP 的 API 需要較長逾時 */
const AI_REQUEST_CONFIG: AxiosRequestConfig = { timeout: API_TIMEOUT.ai }

const DEFAULT_ERROR_MESSAGE = '系統忙碌中請稍後再試'

/** 申論批改 API 錯誤；message 取後端訊息，沒有時用預設文字 */
export class EssayApiError extends Error {
  status: number
  code: number

  constructor(message: string | undefined, status: number, code: number) {
    super(message || DEFAULT_ERROR_MESSAGE)
    this.name = 'EssayApiError'
    this.status = status
    this.code = code
  }
}

interface EssayEnvelope<T> {
  error_code?: number
  message?: string
  data: T
  pagination?: EssayPagination
}

/** 把 axios 錯誤轉成 EssayApiError；沒有 response（斷線、逾時）時 status 與 code 皆為 0 */
function toEssayError(error: unknown): EssayApiError {
  if (error instanceof EssayApiError) return error
  const err = error as
    | { response?: { status?: number; data?: { error_code?: number; message?: string } } }
    | undefined
  const response = err?.response
  return new EssayApiError(
    response?.data?.message,
    Number(response?.status ?? 0),
    Number(response?.data?.error_code ?? 0),
  )
}

export const useEssayApi = () => {
  const api = useBackendApi()

  /**
   * 送出 POST 並取出 envelope；HTTP 錯誤與非 0 的 error_code 都轉成 EssayApiError。
   * config 有值時才作為第三個參數傳給 axios（呼叫 ERP 的 API 需拉長逾時）
   */
  async function post<T>(
    path: string,
    body: Record<string, unknown> = {},
    config?: AxiosRequestConfig,
  ) {
    let envelope: EssayEnvelope<T>
    try {
      const res = config
        ? await api.post<EssayEnvelope<T>>(path, body, config)
        : await api.post<EssayEnvelope<T>>(path, body)
      envelope = res.data
    } catch (error) {
      throw toEssayError(error)
    }
    const code = envelope?.error_code
    if (typeof code === 'number' && code !== 0) {
      throw new EssayApiError(envelope.message, 200, code)
    }
    return envelope
  }

  /** 可練習的科目與試卷；404 代表後端尚未部署此功能 */
  async function fetchSubjects(): Promise<{ available: boolean; subjects: EssaySubjectOption[] }> {
    try {
      const envelope = await post<EssaySubjectOption[]>('/essay/subjects', {}, AI_REQUEST_CONFIG)
      return { available: true, subjects: envelope.data ?? [] }
    } catch (error) {
      if (error instanceof EssayApiError && error.status === 404) {
        return { available: false, subjects: [] }
      }
      throw error
    }
  }

  /** 試卷的題目（不含擬答與評分規準） */
  async function fetchQuestions(examId: number): Promise<EssayQuestion[]> {
    const envelope = await post<EssayQuestion[]>(
      '/essay/questions',
      { exam_id: examId },
      AI_REQUEST_CONFIG,
    )
    return envelope.data ?? []
  }

  /** 送出作答，回傳 submission_id */
  async function submit(questionId: number, answerText: string): Promise<number> {
    const envelope = await post<{ submission_id: number }>(
      '/essay/submit',
      { question_id: questionId, answer_text: answerText },
      AI_REQUEST_CONFIG,
    )
    return envelope.data.submission_id
  }

  /** 作答紀錄列表（由新到舊） */
  async function listSubmissions(
    page: number,
    perPage = 20,
  ): Promise<{ rows: EssaySubmissionSummary[]; pagination: EssayPagination }> {
    const envelope = await post<EssaySubmissionSummary[]>('/essay/submissions/list', {
      page,
      per_page: perPage,
    })
    return {
      rows: envelope.data ?? [],
      pagination: envelope.pagination ?? {
        current_page: page,
        per_page: perPage,
        total: 0,
        last_page: 1,
      },
    }
  }

  /** 單筆作答與報告 */
  async function getSubmission(id: number): Promise<EssaySubmissionDetail> {
    const envelope = await post<EssaySubmissionDetail>('/essay/submissions/detail', {
      submission_id: id,
    })
    return envelope.data
  }

  /** 重新批改（僅批改失敗且未超過次數上限） */
  async function regrade(id: number): Promise<void> {
    await post('/essay/submissions/regrade', { submission_id: id }, AI_REQUEST_CONFIG)
  }

  return { fetchSubjects, fetchQuestions, submit, listSubmissions, getSubmission, regrade }
}
