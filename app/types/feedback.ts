import type { QuizQuestion } from './quiz'

/** 問題回饋的類型：字幕問題回報 / 測驗答案疑義回報 */
export type FeedbackType = 'caption' | 'quiz'

/** 問題回饋的處理狀態：處理中 / 已處理 */
export type FeedbackStatus = 'processing' | 'resolved'

/** 字幕問題類型：字幕內容有誤 / 此段沒有字幕 */
export type CaptionIssueType = 'content_error' | 'missing'

/** 字幕問題回報的詳情內容 */
export interface CaptionFeedbackDetail {
  /** 問題時間軸開始，格式 HH:MM:SS */
  startTime: string
  /** 問題時間軸結束，格式 HH:MM:SS */
  endTime: string
  /** 原字幕內容；此時間區間無字幕時為空字串 */
  originalText: string
  /** 問題類型 */
  issueType: CaptionIssueType
  /** 學員認為正確的字幕 */
  correctText: string
  /** 補充說明（選填） */
  description?: string
}

/** 測驗答案疑義回報的詳情內容 */
export interface QuizFeedbackDetail {
  /** 題號（從 0 起算） */
  questionIndex: number
  /** 題目、選項與學員當時的作答 */
  question: QuizQuestion
  /** 學員認為正確的選項 ID，如 "A"、"B" */
  suggestedAnswerId: string
  /** 疑義原因 */
  reason: string
}

/** 問題回饋紀錄（列表一列） */
export interface FeedbackRecord {
  id: string
  type: FeedbackType
  /** 處理狀態 */
  status: FeedbackStatus
  course_seq: number
  /** 課程名稱 */
  course_name: string
  /** 單元（課堂）名稱 */
  lesson_title: string
  /** 回報時間（ISO 格式） */
  created_at: string
  /** type 為 caption 時才有 */
  caption_detail?: CaptionFeedbackDetail
  /** type 為 quiz 時才有 */
  quiz_detail?: QuizFeedbackDetail
}
