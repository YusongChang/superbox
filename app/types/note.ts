/** 筆記項目（後端 API 回傳格式） */
export interface Note {
  /** 筆記 ID */
  id: number
  /** 學生帳號 */
  student_id: string
  /** 科目編碼 */
  subject_string: string
  /** 班級選課序號 */
  course_seq: number
  /** 影片編碼 */
  video_name: string
  /** 筆記內容 */
  content: string
  /** 影片時間秒數（播放進度） */
  seconds: number
  /** 建立時間 */
  created_at: string
  /** 更新時間 */
  updated_at: string
}

/** 筆記列表 API 回應 (/backend/api/note/list) */
export interface NoteListResponse {
  error_code: number
  message: string
  data?: {
    subject_string: string
    course_seq: number
    video_name: string
    sort: string
    list: Note[]
    pagination: {
      current_page: number
      last_page: number
      per_page: number
      total: number
    }
  }
}

/** 新增/更新筆記 API 回應 */
export interface NoteCreateUpdateResponse {
  error_code: number
  message: string
  data?: Note
}

/** 刪除筆記 API 回應 */
export interface NoteDeleteResponse {
  error_code: number
  message: string
}

/** 筆記分組項目（note/group-list 回傳格式） */
export interface NoteGroupItem {
  /** 科目編碼 */
  subject_string: string
  /** 班級選課序號 */
  course_seq: number
  /** 影片編碼 */
  video_name: string
  /** 該分組的筆記數量 */
  note_count: number
  /** 該分組的最新筆記時間 */
  latest_note_at: string
}

/** 筆記分組列表 API 回應 (/backend/api/note/group-list) */
export interface NoteGroupListResponse {
  error_code: number
  message: string
  data?: {
    keyword: string
    total_groups: number
    list: NoteGroupItem[]
    pagination: {
      current_page: number
      last_page: number
      per_page: number
      total: number
    }
  }
}
