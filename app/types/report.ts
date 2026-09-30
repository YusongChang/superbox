/** 學習回報共通請求參數 */
export interface BaseReportRequest {
  type: 'caption' | 'exam'
  video_code: string
  course_name: string
  student_id: string
  course_seq: number
}

/** 字幕問題回報請求參數 (type=caption) */
export interface CaptionReportRequest extends BaseReportRequest {
  type: 'caption'
  caption_start_ms: string
  caption_end_ms: string
  caption_issue_type: string
  caption_text: string
  caption_note?: string
}

/** 題庫答案疑義回報請求參數 (type=exam) */
export interface ExamReportRequest extends BaseReportRequest {
  type: 'exam'
  question_id: number
  option_id: number
  suggested_answer: string
  reason: string
}

export type ReportRequest = CaptionReportRequest | ExamReportRequest

/** 學習回報 API 回應 */
export interface ReportApiResponse {
  success: boolean
  message: string
  data?: {
    id: number
  }
  error_code?: string
  errors?: Record<string, string[]>
}
