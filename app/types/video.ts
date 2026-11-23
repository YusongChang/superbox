/** 影片列表 API 回傳的單筆影片項目 */
export interface ApiVideoItem {
  /** 課堂編碼 */
  CourID: string
  /** 課程中文(課堂名稱) */
  CourName: string
  /** 影片編碼 */
  VideoFile: string
  /** 影片長度（分，video-list 原始值；長度改由 durationSec 提供，此欄位不再覆寫也不當作長度來源） */
  VideoLength: number
  /** 影片長度（秒）：undefined 表示尚未取得；0 表示長度未知 */
  durationSec?: number
  /** 影片點數（暫不使用） */
  VideoPoints: number
  /** 觀看進度 */
  progress: number
}

/** 影片列表 API 回應 (/backend/api/video-list) */
export interface ApiVideoListResponse {
  error_code: number
  message: string
  VideoS?: {
    Video: ApiVideoItem[]
  }
  errors?: Record<string, string[]>
}

/** 產生播放連結 API 回應 (/backend/api/vod/gen-link) */
export interface ApiGenLinkResponse {
  error_code: number
  message: string
  site_id?: number
  gen_path?: string
}

/** 取得實際播放網址 API 回應 (GET 當前網域 + gen_path) */
export interface ApiPlayUrlResponse {
  error_code: number
  message: string
  play_url?: string
  play_url_sd?: string
}

/** 單一影片播放紀錄資料物件 (/backend/api/play-record/info) */
export interface ApiPlayRecordInfoData {
  id?: number
  student_id?: string
  subject_string?: string
  course_seq?: number
  course_name?: string
  video_name: string
  total_length: number // 影片總長度(秒)
  now_length: number   // 上次觀看長度(秒)
  max_length?: number  // 最大觀看長度(秒)
  created_at?: string
  updated_at?: string
}

/** 取得單一影片播放紀錄 API 回應 (/backend/api/play-record/info) */
export interface ApiPlayRecordInfoResponse {
  error_code: number
  message: string
  data: ApiPlayRecordInfoData | null
}

/**
 * 播放紀錄快取介面
 * 對應 API /play-record/list 回傳的 data 陣列元素
 */
export interface ProgressRecord {
  course_seq: number
  video_name: string
  course_name?: string
  total_length: number // 影片總長度（秒）
  now_length: number   // 已觀看長度（秒）
}
