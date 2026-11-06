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
}

/** 4.2 儲存意見反映：請求參數 */
export interface OpinionCreateRequest {
  student_id: string
  feedback_content: string
}

/** 4.2 儲存意見反映：回應 */
export interface OpinionCreateResponse {
  success: boolean
  message: string
  data?: { id: number }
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

