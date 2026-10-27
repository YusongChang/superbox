import type { FeedbackStatus } from './feedback'

/** 意見反映的類型（目前只有「其它」） */
export type OpinionType = 'other'

/** 意見反映紀錄（列表一列） */
export interface OpinionRecord {
  id: string
  type: OpinionType
  /** 處理狀態，沿用問題回饋的狀態 */
  status: FeedbackStatus
  /** 反映內容 */
  content: string
  /** 回覆內容 */
  reply?: string
  /** 提交時間（ISO 格式） */
  created_at: string
}
