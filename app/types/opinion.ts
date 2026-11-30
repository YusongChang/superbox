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
  /** 反應內容 */
  feedback_content: string
  /** 管理員回覆；尚未回覆時為 null */
  admin_reply: string | null
  /** 提交時間，格式 YYYY-MM-DD HH:mm:ss */
  created_at: string
  updated_at: string
  /** 問題大類 ID；舊資料（分類功能上線前）為 null，4.3 / 4.4 的 feedback 資料才有這些欄位 */
  feedback_category_id?: number | null
  /** 問題大類英文代碼，供前端判斷圖示用 */
  feedback_category_code?: string | null
  /** 問題大類名稱（後端提供，直接顯示） */
  feedback_category_name?: string | null
  /** 問題細項 ID */
  feedback_subcategory_id?: number | null
  /** 問題細項英文代碼；代碼可能跨大類重複，識別一律用 ID */
  feedback_subcategory_code?: string | null
  /** 問題細項名稱（後端提供，直接顯示） */
  feedback_subcategory_name?: string | null
  /** 留言總筆數（含學員與客服）；4.3 / 4.4 的 feedback 資料才有 */
  messages_count?: number
  /** 最後一則留言時間；沒有留言時為 null */
  last_message_at?: string | null
}

/** 4.2 儲存意見反應：請求參數（問題大類與問題細項 ID 必須同時提供，且細項屬於該大類） */
export interface OpinionCreateRequest {
  student_id: string
  feedback_content: string
  feedback_category_id: number
  feedback_subcategory_id: number
}

/** 4.2 儲存意見反應：回應 */
export interface OpinionCreateResponse {
  success: boolean
  message: string
  data?: { id: number }
}

/** 4.5 問題細項 */
export interface OpinionSubCategory {
  id: number
  /** 英文代碼；可能跨大類重複，不可用來識別 */
  code: string
  name: string
}

/** 4.5 問題大類（含底下的問題細項） */
export interface OpinionCategory {
  id: number
  /** 英文代碼，供前端判斷圖示用 */
  code: string
  name: string
  subcategories: OpinionSubCategory[]
}

/** 4.5 意見反應問題類別清單：回應 */
export interface OpinionCategoriesResponse {
  success: boolean
  data: {
    items: OpinionCategory[]
    total: number
  }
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

/** 4.6 對話紀錄中的一則留言 */
export interface OpinionMessage {
  /** 留言唯一 ID，數字越大越新 */
  id: number
  /** student：學員本人；admin：客服。畫面左右與名稱依此決定 */
  sender_type: 'student' | 'admin' | string
  /** 後端的身分名稱（學生 / 管理人員）；畫面用自己的「你 / 客服」，不使用 */
  sender_label: string
  /** 純文字，可能含換行 */
  content: string
  /** 留言時間，格式 YYYY-MM-DD HH:mm:ss */
  created_at: string
}

/** 4.6 留言列表：回應；data.report 不使用，故不定義 */
export interface OpinionMessagesResponse {
  success: boolean
  data: {
    /** 本頁留言，由舊到新；超出頁數時為空陣列 */
    items: OpinionMessage[]
    /** 這件問題反應的留言總筆數 */
    total: number
    page: number
    per_page: number
    last_page: number
  }
}

/** 4.7 新增留言：請求 */
export interface OpinionMessageCreateRequest {
  student_id: string
  /** 1~2000 字元，純文字 */
  content: string
}

/** 4.7 新增留言：回應；學員留言後處理狀態一律回到處理中 */
export interface OpinionMessageCreateResponse {
  success: boolean
  message: string
  data?: {
    id: number
    report_id: number
    status: number
    status_label: string
    created_at: string
  }
}
