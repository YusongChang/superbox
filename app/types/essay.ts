/**
 * AI 申論批改（凍結契約）
 *
 * 對應後端 /essay/* 各 API 的 data 欄位，欄位說明見 backend/API說明.md「AI 申論批改」。
 */

/** 作答紀錄狀態：批改中、已完成、批改失敗 */
export type EssaySubmissionStatus = 'grading' | 'done' | 'failed'

/** 可練習的試卷 */
export interface EssayExamOption {
  exam_id: number
  /** 「科目名稱｜模式｜基準日」，例：115年 高考(三級) 行政學｜模擬試題｜2026-10-23 */
  title: string
  mode: string
  question_count: number
  total_points: number
  /** YYYY-MM-DD */
  reference_date: string
}

/** 學生有買、且有已核准試卷的科目 */
export interface EssaySubjectOption {
  /** 科目編碼，如 D068 */
  subject_code: string
  /** subjects.name（去除前後空白） */
  subject_name: string
  exams: EssayExamOption[]
}

/** 題目（不含擬答與評分規準） */
export interface EssayQuestion {
  question_id: number
  question_no: string
  sort_order: number
  /** Markdown，可能含表格 */
  question_text: string
  max_score: number
}

/** 單項規準的得分 */
export interface EssayCriterionScore {
  criterion_no: string
  description: string
  max_points: number
  score: number
  comment: string
}

/** AI 批改報告 */
export interface EssayReport {
  criteria_scores: EssayCriterionScore[]
  score_reason: string
  /** Markdown，分（一）（二）（三） */
  solution_analysis: string
  structure_analysis: string
  strengths: string[]
  improvements: string[]
  high_score_strategies: string[]
  concrete_suggestions: string[]
  extension_question: string
  /** Markdown */
  extension_answer: string
  /** 作答修改標記的進度；舊報告、後端關閉修改功能時沒有這個欄位 */
  answer_edits_status?: EssayAnswerEditsStatus
  /** 學生作答上的 AI 修改，依 start 排序，最多 5 處；只在 answer_edits_status 為 done 時出現 */
  answer_edits?: EssayAnswerEdit[]
}

/** 修改標記在報告完成後另外產生：pending 產生中、done 已寫入、failed 沒產生 */
export type EssayAnswerEditsStatus = 'pending' | 'done' | 'failed'

/** AI 修改種類：刪除、補充（接在 quote 之後）、改寫 */
export type EssayAnswerEditType = 'delete' | 'add' | 'rewrite'

/** 學生作答上的一處 AI 修改（後端已驗證並定位） */
export interface EssayAnswerEdit {
  type: EssayAnswerEditType
  /** Unicode code point 位移，相對於 answer_text */
  start: number
  /** quote 的長度（code point） */
  length: number
  /** 作答中被刪除、被改寫的原文；add 時是補充位置前面緊接的原文 */
  quote: string
  /** delete 為空字串；add 為補充文字；rewrite 為改寫後的文字 */
  text: string
  /** 給學生看的白話理由 */
  reason: string
}

/** 作答切段（buildAnswerSegments 的輸出）；add 的錨點原文在前一個 text 段，不標記 */
export type AnswerSegment =
  | { kind: 'text'; text: string }
  | { kind: 'delete'; n: number; quote: string }
  | { kind: 'add'; n: number; text: string }
  | { kind: 'rewrite'; n: number; quote: string; text: string }

/** 「為什麼這樣改」的一列，n 依修改在作答中的位置從 1 起算 */
export interface AnswerMarkupItem {
  n: number
  type: EssayAnswerEditType
  reason: string
}

/** 有效修改切段後的結果 */
export interface AnswerMarkup {
  segments: AnswerSegment[]
  items: AnswerMarkupItem[]
}

/** 作答紀錄列表的一筆 */
export interface EssaySubmissionSummary {
  id: number
  /** Y-m-d H:i:s */
  created_at: string
  subject_name: string
  exam_title: string
  question_no: string
  status: EssaySubmissionStatus
  /** 未完成時為 null */
  total_score: number | null
  max_score: number
}

/** 單筆作答與報告 */
export interface EssaySubmissionDetail extends EssaySubmissionSummary {
  subject_code: string
  /** 送出當下的題目（Markdown） */
  question_text: string
  /** 學生作答（純文字） */
  answer_text: string
  /** 未完成時為 null */
  report: EssayReport | null
  /** Y-m-d H:i:s；未完成時為 null */
  graded_at: string | null
  /** 批改失敗且 AI 呼叫次數未達 3 次 */
  can_regrade: boolean
}

export interface EssayPagination {
  current_page: number
  per_page: number
  total: number
  last_page: number
}
