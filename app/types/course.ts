import type { ApiCourse, ApiSubject } from './auth'

export interface Class {
  id: string
  title: string
  description?: string
  expiryDate: string
  subjects?: ApiSubject[]
}

export interface Course {
  id: string // 科目代碼
  classId: string // 選課序
  title: string
  instructor: string
  progress: number // 0-100
  durationMinutes: number // 新增時長 (分)
  /** 0 表示未過期，1 表示已過期 */
  is_expire?: number
}

export interface Subtitle {
  id: string
  src: string
  lang: string
  label: string
}

/** 解析後的字幕項目 */
export interface ParsedSubtitle {
  startTime: number // 開始時間（秒）
  endTime: number   // 結束時間（秒）
  text: string      // 字幕文字
}

export interface CourseDetail {
  id: string
  classId: string
  classTitle?: string // 課程大標
  title: string
  description: string
  videoUrl: string
  subtitles: Subtitle[]
  instructor?: string // 新增講師
  totalDuration?: string // 新增總時長
  globalProgress?: number // 新增整體進度
}

/** 教材附件項目 */
export interface ApiAttachment {
  /** 附件名稱 */
  name: string
  /** 附件下載連結 */
  url: string
}

/** 取得教材與課程說明 API 回應 (/backend/api/course/content) */
export interface ApiCourseContentResponse {
  success: boolean
  message: string
  data?: {
    /** 課程說明 */
    description: string
    /** 講義附件陣列 */
    attachments: ApiAttachment[]
  }
  error_code?: string
}

/** 課程科目列表本地暫存介面 */
export interface CachedVideoItem {
  course_seq: number // 選課序
  courseName: string // 課程全名(班級名稱)
  lesson: string // 課堂中文(課堂名稱)
  video_name: string // 影片編碼
  course_id: string // 課堂編碼（API 回傳的 CourID）
  total_length: number // 影片總長度（秒）
  is_expire: number // 0 表示未過期，1 表示已過期 
}

export interface CachedCourseItem {
  seq: number
  name: string
  subjects?: {
    subject_string: string
    subject_sname: string
  }[]
}

export interface CourseCacheData {
  videos: CachedVideoItem[]
  courseList: CachedCourseItem[]
}

/** 收藏快取的單筆資料項目 */
export interface CachedFavoriteItem {
  id?: number
  subject_string: string
  course_seq: number
  course_name?: string
  video_name: string
  total_length: number
  now_length: number
  created_at: string
  updated_at: string
}

/** 收藏列表 API 回應 */
export interface FavoriteListResponse {
  error_code: number
  message: string
  data: CachedFavoriteItem[]
  pagination: {
    current_page: number
    per_page: number
    total: number
    last_page: number
  }
}

/** 課程科目列表 API 回應介面 */
export interface CourseListResponse {
  error_code: number
  message: string
  course_data?: {
    Replycode: string
    Depcode: string
    Branch: string
    Name: string
    Course: ApiCourse[]
  }
  errors?: Record<string, string[]>
}
