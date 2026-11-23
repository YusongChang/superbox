import type { OpinionCategoryCode, OpinionSelection } from '~/utils/opinionCategories'

export type { OpinionCategoryCode, OpinionSelection, OpinionSubCategoryCode } from '~/utils/opinionCategories'

/** 問題反應紀錄（4.3 列表一列 / 4.4 詳情，type=feedback） */
export interface OpinionRecord {
  id: number
  /** 後端類型代碼，固定為 feedback */
  type: string
  /** 後端類型名稱（直接顯示） */
  type_label: string
  /** 處理狀態代碼 */
  status: number
  /** 處理狀態名稱（直接顯示，並依此決定標籤顏色） */
  status_label: string
  student_id: string
  /** 反映內容 */
  feedback_content: string
  /** 管理員回覆；尚未回覆時為 null */
  admin_reply: string | null
  /** 提交時間，格式 YYYY-MM-DD HH:mm:ss */
  created_at: string
  updated_at: string
  /** 問題編號，例如 RE-20261113-001；分類功能上線前的舊資料為 null 或不存在 */
  report_no?: string | null
  /** 問題大類代碼；舊資料為 null 或不存在 */
  category?: OpinionCategoryCode | null
  /** 問題大類名稱（後端提供，直接顯示） */
  category_label?: string | null
  /** 問題細項代碼，例如 video_black_screen */
  sub_category?: string | null
  /** 問題細項名稱（後端提供，直接顯示） */
  sub_category_label?: string | null
}

/** 4.2 儲存意見反映：請求參數（大類與細項必須相符，見 OpinionSelection） */
export type OpinionCreateRequest = {
  student_id: string
  feedback_content: string
} & OpinionSelection

/** 4.2 儲存意見反映：回應 */
export interface OpinionCreateResponse {
  success: boolean
  message: string
  data?: OpinionCreateResult
}

/** 4.2 儲存意見反映：回應 data */
export interface OpinionCreateResult {
  id: number
  /** 問題編號，格式 RE-YYYYMMDD-NNN */
  report_no?: string
  /** 後端依細項自動分派的負責單位名稱（直接顯示） */
  assigned_unit_label?: string
  /** 預計回覆時間文案，例如「1 個工作天內」（直接顯示） */
  expected_reply_text?: string
}

/** 4.3 回報列表：回應 */
export interface OpinionListResponse {
  success: boolean
  data: {
    items: OpinionRecord[]
    total: number
    page: number
    per_page: number
    last_page: number
  }
}

/** 4.4 回報詳情：回應 */
export interface OpinionDetailResponse {
  success: boolean
  data: OpinionRecord
}
