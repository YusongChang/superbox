/**
 * 公告分類介面
 */
export interface AnnouncementCategory {
    /** 分類 ID */
    id: number
    /** 分類名稱 */
    name: string
    /** 排序值，數字越小越前面 */
    sort: number
}

/**
 * 公告項目介面（對應 API 回傳的 data.list[] 欄位）
 */
export interface AnnouncementItem {
    /** 公告唯一識別碼 */
    id: number
    /** 分類 ID */
    category: number
    /** 分類名稱 */
    category_name: string
    /** 公告標題 */
    title: string
    /** 公告完整內容（支援 HTML） */
    content: string
    /** 是否置頂，1=是，0=否 */
    is_top: number
    /** 發佈時間，格式 Y-m-d H:i:s */
    published_at: string
}

/**
 * 分頁資訊介面
 */
export interface AnnouncementPagination {
    /** 目前頁碼 */
    current_page: number
    /** 每頁筆數 */
    per_page: number
    /** 總筆數 */
    total: number
    /** 最後頁碼 */
    last_page: number
}

/**
 * 公告列表 API 回應介面
 */
export interface AnnouncementListResponse {
    success: boolean
    message: string
    data: {
        list: AnnouncementItem[]
        pagination: AnnouncementPagination
    }
}

/**
 * 公告分類 API 回應介面
 */
export interface AnnouncementCategoryResponse {
    success: boolean
    message: string
    data: AnnouncementCategory[]
}