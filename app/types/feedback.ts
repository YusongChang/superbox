/** 回報查詢的類型：字幕問題回報 / 題庫答案疑義回報（4.3 另有 feedback 意見反映，不在此頁顯示） */
export type FeedbackType = 'caption' | 'exam'

/** 回報查詢紀錄（4.3 列表一列 / 4.4 詳情共通欄位） */
export interface FeedbackRecord {
  id: number
  /** 後端類型代碼；列表不傳 type 時可能包含 feedback */
  type: FeedbackType | 'feedback'
  /** 後端類型名稱（直接顯示） */
  type_label: string
  /** 處理狀態：0 處理中 / 1 未修正結案 / 2 修正結案 */
  status: number
  /** 處理狀態名稱（直接顯示，並依此決定標籤顏色） */
  status_label: string
  student_id: string
  course_seq: number
  video_code: string | null
  course_name: string | null
  /** 回報時間，格式 YYYY-MM-DD HH:mm:ss */
  created_at: string
  updated_at: string
}

/** 4.3 回報列表：回應 */
export interface FeedbackListResponse {
  success: boolean
  data: {
    items: FeedbackRecord[]
    total: number
    page: number
    per_page: number
    last_page: number
  }
}

/** 4.4 字幕回報詳情（type=caption） */
export interface CaptionFeedbackDetail extends FeedbackRecord {
  type: 'caption'
  /** 起訖毫秒 */
  caption_start_ms: number
  caption_end_ms: number
  /** 人類可讀時間，格式 HH:MM:SS.mmm */
  caption_start_hms: string
  caption_end_hms: string
  /** 問題類型文字：字幕內容有誤 / 此段沒有字幕 */
  caption_issue_type: string
  /** 學員認為正確的字幕 */
  caption_text: string
  /** 補充說明；未填為 null */
  caption_note: string | null
  /** 該時間段的原始字幕；無法取得為 null */
  caption_original_text: string | null
  /** 伺服器是否無法取得字幕檔 */
  caption_fetch_failed: boolean
}

/** 4.4 題庫回報：題目 */
export interface ExamFeedbackQuestion {
  id: number
  content: string
  difficulty: string
  explanation: string | null
}

/** 4.4 題庫回報：完整選項 */
export interface ExamFeedbackOption {
  id: number
  option_key: string
  option_text: string
  is_correct: boolean
  wrong_reason: string | null
}

/** 4.4 題庫回報：選項摘要（正確答案、學員所選、學員建議） */
export interface ExamFeedbackOptionSummary {
  id: number
  option_key: string
  option_text: string
  wrong_reason?: string | null
}

/** 4.4 題庫回報詳情（type=exam） */
export interface ExamFeedbackDetail extends FeedbackRecord {
  type: 'exam'
  question_id: number
  /** 學員當時選擇的選項 ID */
  option_id: number
  /** 學員認為正確的選項代號，如 A */
  suggested_answer: string
  /** 疑義原因 */
  reason: string
  /** 題目已被刪除時為 null */
  question: ExamFeedbackQuestion | null
  options: ExamFeedbackOption[]
  correct_option: ExamFeedbackOptionSummary | null
  student_selected_option: ExamFeedbackOptionSummary | null
  student_suggested_option: ExamFeedbackOptionSummary | null
}

/** 4.4 回報詳情：回應 */
export interface FeedbackDetailResponse<T = CaptionFeedbackDetail | ExamFeedbackDetail> {
  success: boolean
  data: T
}

