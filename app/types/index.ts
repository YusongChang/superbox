/** 登入 API 回傳的科目資料 */
export interface ApiSubject {
  SubjectID: string
  SubjectSName: string
  SubjectString: string
  SubjectStart: string
  SubjectEnd: string
  /** 0 表示未過期，1 表示已過期 */
  is_expire: number
}

/** 登入 API 回傳的班級（課程）資料 */
export interface ApiCourse {
  CourseSeq: string
  CourseName: string
  Subject: ApiSubject[]
}

export interface User {
  studentpid: string
  name: string
  depcode: string
  branch: string
  avatarUrl?: string
  website?: string
  check?: string // 學生交換代碼
  course?: ApiCourse[]
}

export interface LoginRequest {
  studentpid: string
  studentpw: string
  uuid: string
}

export interface LoginResponse {
  error_code: number
  message: string
  token?: string
  token_expire?: string
  redis_write_ok?: boolean
  student?: {
    studentpid: string
    depcode: string
    branch: string
    name: string
    check?: string // 學生交換代碼
    course?: ApiCourse[]
  }
  errors?: Record<string, string[]>
}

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

export interface CourseDetail {
  id: string
  classId: string
  classTitle?: string // 新增課程大標
  title: string
  description: string
  videoUrl: string
  subtitles: Subtitle[]
  instructor?: string // 新增講師
  totalDuration?: string // 新增總時長
  globalProgress?: number // 新增整體進度
}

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

/** 測驗選項（API 回傳格式） */
export interface QuizQuestionOption {
  /** 選項 ID，如 "A"、"B" */
  id: string
  /** 選項文字 */
  text: string
  /** 是否為正確答案 */
  is_answer: boolean
  /** 正確原因解析 */
  correct_reason?: string
  /** 錯誤原因解析 */
  wrong_reason?: string
}

/** 測驗題目（API 回傳格式） */
export interface QuizQuestion {
  /** 題目文字 */
  Question: string
  /** 選項陣列 */
  Options: QuizQuestionOption[]
  /** 學生答案（前端選取後存入） */
  Student_answer: string
}

/** 取得測驗題目 API 回應 */
export interface QuizApiResponse {
  success: boolean
  data: QuizQuestion[]
  meta: {
    video_name: string
    total_available: number
    selected_count: number
  }
  /** 失敗時回傳 */
  message?: string
  error_code?: string
}

export interface QuizResult {
  id: string
  quizId: string
  studentId: string
  score: number
  submittedAt: string
  /** 答對題數 */
  correctAnswers: number
  /** 總題數 */
  totalQuestions: number
  /** 每題作答對照 */
  details: QuizResultDetail[]
}

/** 每題作答對照 */
export interface QuizResultDetail {
  questionId: string
  /** 使用者選擇的選項 ID */
  userOptionId: string | null
  /** 正確答案選項 ID */
  correctOptionId: string
  /** 是否答對 */
  isCorrect: boolean
}

/** 提交測驗結果 API 請求格式 (/backend/api/exam/results) */
export interface QuizSubmitRequest {
  subject_string: string
  studentpid: string
  student_name: string
  course_seq: number
  video_name: string
  score: number
  data: QuizQuestion[]
}

/** 提交測驗結果 API 回應格式 (/backend/api/exam/results) */
export interface QuizSubmitResponse {
  success: boolean
  message: string
  data?: {
    id: number
    studentpid: string
    student_name: string
    video_name: string
    score: number
    exam_count: number
    created_at: string
  }
  error_code?: string
  errors?: Record<string, string[]>
}

// ─── 影片列表 API 相關型別 ───

/** 影片列表 API 回傳的單筆影片項目 */
export interface ApiVideoItem {
  /** 課堂編碼 */
  CourID: string
  /** 課堂名稱 */
  CourName: string
  /** 影片編碼 */
  VideoFile: string
  /** 影片長度（分） */
  VideoLength: number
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