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
