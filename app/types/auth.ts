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
  siteId?: number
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

/** 分站分配 API 回應 */
export interface AssignSiteResponse {
  error_code: number
  assign_site_id?: number
  message?: string
}

/** 心跳檢測 API 回應 */
export interface HeartbeatResponse {
  error_code: number
  message?: string
}
