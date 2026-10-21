import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { API_TIMEOUT, MAX_BULK_CONCURRENCY } from '~/utils/apiPolicy'
import type { ApiCourse } from '~/types'
import { compressionUtils } from '~/utils/compression'

const mockPost = vi.fn()

vi.mock('~/composables/useBackendApi', () => ({
  useBackendApi: () => ({ post: mockPost })
}))

interface PendingCall {
  path: string
  payload: { studentpid: string; courseseq: string; subjectstring: string }
  config: { timeout?: number }
  resolve: (v: unknown) => void
  reject: (e: unknown) => void
  settled: boolean
}

const STUDENT_PID = 'S123456789'
const CACHE_KEY = `superbox_course_cache_${STUDENT_PID}`

const makeCourses = (): ApiCourse[] =>
  [1001, 1002].map(
    (seq) =>
      ({
        CourseSeq: String(seq),
        CourseName: `${seq}班 國文與數學衝刺`,
        Subject: Array.from({ length: 5 }, (_, i) => ({
          SubjectString: `SUB-${seq}-${i}`,
          SubjectSName: `科目${i};老師${i}`,
          is_expire: i === 4 ? 1 : 0
        }))
      }) as unknown as ApiCourse
  )

// 每個測試都重新載入模組，避免模組層級狀態（isSyncing、courseSyncPromise）外洩到其他測試
const load = async () => {
  vi.resetModules()
  const mod = await import('~/composables/useCourseCache')
  const { useAuthStore } = await import('~/stores/auth')
  const { useCourseStore } = await import('~/stores/course')
  return {
    cache: mod.useCourseCache(),
    clearCourseCache: mod.clearCourseCache,
    auth: useAuthStore(),
    course: useCourseStore()
  }
}

// 掃描 localStorage 中所有課程快取的 key（含帳號為 undefined 的情況）
const courseCacheKeys = () => {
  const keys: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k && k.includes('course_cache')) keys.push(k)
  }
  return keys
}

const okVideos = (subject: string) => ({
  data: {
    error_code: 0,
    VideoS: {
      Video: [
        { VideoFile: `${subject}-v1.mp4`, CourID: `${subject}-c1`, CourName: `第一講 ${subject}`, VideoLength: '30' },
        { VideoFile: `${subject}-v2.mp4`, CourID: `${subject}-c2`, CourName: `第二講 ${subject}`, VideoLength: '45' }
      ]
    }
  }
})

describe('useCourseCache 首次同步並發限制', () => {
  let calls: PendingCall[]
  let inFlight: number
  let maxInFlight: number

  const unsettled = () => calls.filter((c) => !c.settled)

  /** 結算一個請求並讓 microtask 跑完 */
  const settle = async (call: PendingCall, outcome: 'ok' | 'reject' | 'errorCode') => {
    call.settled = true
    inFlight--
    if (outcome === 'ok') call.resolve(okVideos(call.payload.subjectstring))
    else if (outcome === 'errorCode') call.resolve({ data: { error_code: 1, VideoS: { Video: [{ VideoFile: 'should-not-appear.mp4', CourID: 'x', CourName: 'x', VideoLength: '1' }] } } })
    else call.reject(new Error('network down'))
    await flushPromises()
  }

  let auth: Awaited<ReturnType<typeof load>>['auth']
  let course: Awaited<ReturnType<typeof load>>['course']
  let cache: Awaited<ReturnType<typeof load>>['cache']
  let clearCourseCache: Awaited<ReturnType<typeof load>>['clearCourseCache']

  beforeEach(async () => {
    localStorage.clear()
    mockPost.mockReset()
    calls = []
    inFlight = 0
    maxInFlight = 0
    mockPost.mockImplementation((path: string, payload: PendingCall['payload'], config: PendingCall['config']) => {
      inFlight++
      maxInFlight = Math.max(maxInFlight, inFlight)
      return new Promise((resolve, reject) => {
        calls.push({ path, payload, config, resolve, reject, settled: false })
      })
    })

    const loaded = await load()
    auth = loaded.auth
    course = loaded.course
    cache = loaded.cache
    clearCourseCache = loaded.clearCourseCache
    auth.token = 'test-token'
    auth.user = { studentpid: STUDENT_PID, check: STUDENT_PID } as never
    auth.website = 'superbox'
    course.courses = makeCourses()

    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    clearCourseCache()
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('MAX_BULK_CONCURRENCY 為 4', () => {
    expect(MAX_BULK_CONCURRENCY).toBe(4)
  })

  it('沒有快取時，任何請求完成前最多只送出 4 個 /video-list', async () => {
    const p = cache.checkAndRefreshCache()
    await flushPromises()

    expect(calls).toHaveLength(4)
    expect(calls.every((c) => c.path === '/video-list')).toBe(true)
    expect(maxInFlight).toBe(4)

    // 收尾，避免遺留 pending promise
    while (unsettled().length > 0 || calls.length < 10) {
      await settle(unsettled()[0]!, 'ok')
    }
    await p
  })

  it('逐一完成時，同時進行數不超過 4，且每完成一個就補上下一個', async () => {
    const p = cache.checkAndRefreshCache()
    await flushPromises()
    expect(calls).toHaveLength(4)

    // 完成第一個 -> 應補到 5 個已送出，仍只有 4 個 in flight
    await settle(calls[0]!, 'ok')
    expect(calls).toHaveLength(5)
    expect(unsettled()).toHaveLength(4)

    // 完成第二、第三個（不是最早的那個也可以）
    await settle(calls[2]!, 'ok')
    expect(calls).toHaveLength(6)
    await settle(calls[1]!, 'ok')
    expect(calls).toHaveLength(7)
    expect(unsettled()).toHaveLength(4)

    while (unsettled().length > 0) {
      expect(unsettled().length).toBeLessThanOrEqual(4)
      await settle(unsettled()[0]!, 'ok')
    }
    await p

    expect(calls).toHaveLength(10)
    expect(maxInFlight).toBeLessThanOrEqual(MAX_BULK_CONCURRENCY)
    expect(maxInFlight).toBe(4)
  })

  it('10 個科目全部都會被請求，payload 與 timeout 正確', async () => {
    const p = cache.checkAndRefreshCache()
    await flushPromises()
    while (unsettled().length > 0) await settle(unsettled()[0]!, 'ok')
    await p

    expect(mockPost).toHaveBeenCalledTimes(10)
    // 對照組：token 未變動時快取會被寫入
    expect(localStorage.getItem(CACHE_KEY)).toBeTruthy()
    const expected = makeCourses().flatMap((c) =>
      c.Subject.map((s) => ({
        studentpid: STUDENT_PID,
        courseseq: c.CourseSeq,
        subjectstring: s.SubjectString
      }))
    )
    // 依輸入順序啟動
    expect(calls.map((c) => c.payload)).toEqual(expected)
    for (const c of calls) {
      expect(c.config).toEqual(expect.objectContaining({ timeout: API_TIMEOUT.background }))
    }
  })

  it('部分失敗：rejected 與 error_code != 0 的科目被略過，其餘仍寫入快取', async () => {
    const p = cache.checkAndRefreshCache()
    await flushPromises()

    const failSubject = 'SUB-1001-2' // rejected
    const badCodeSubject = 'SUB-1002-0' // error_code != 0
    while (unsettled().length > 0) {
      const c = unsettled()[0]!
      const s = c.payload.subjectstring
      await settle(c, s === failSubject ? 'reject' : s === badCodeSubject ? 'errorCode' : 'ok')
    }
    await p

    expect(calls).toHaveLength(10)
    expect(maxInFlight).toBeLessThanOrEqual(MAX_BULK_CONCURRENCY)
    expect(localStorage.getItem(CACHE_KEY)).toBeTruthy()

    // 成功科目 8 個，每個 2 部影片
    const ok = (seq: number, sub: string, vid: string) => cache.getNames(seq, `${sub}-${vid}.mp4`)
    expect(ok(1001, 'SUB-1001-0', 'v1')).toEqual({
      courseName: '1001班 國文與數學衝刺',
      lesson: '第一講 SUB-1001-0',
      is_expire: 0
    })
    expect(ok(1001, 'SUB-1001-4', 'v2')).toEqual({
      courseName: '1001班 國文與數學衝刺',
      lesson: '第二講 SUB-1001-4',
      is_expire: 1 // 取自科目 is_expire
    })
    expect(ok(1002, 'SUB-1002-4', 'v1')).not.toBeNull()

    // 失敗的科目不在快取內
    expect(ok(1001, failSubject, 'v1')).toBeNull()
    expect(ok(1002, badCodeSubject, 'v1')).toBeNull()
    expect(cache.getNames(1002, 'should-not-appear.mp4')).toBeNull()

    // 全部影片數：8 科 x 2 部 = 16
    const all = cache.getCourseSearchConditionsByKeyword('第')
    const total = all.reduce((n, x) => n + x.video_name.length, 0)
    expect(total).toBe(16)
    expect(all.find((x) => x.course_seq === 1001)!.video_name).toHaveLength(8) // 5 科 - 1 失敗 = 4 科 x 2
    expect(all.find((x) => x.course_seq === 1002)!.video_name).toHaveLength(8)

    // courseList 仍包含所有科目（不受請求失敗影響）
    const list = cache.getCourseList()
    expect(list).toHaveLength(2)
    expect(list[0]!.subjects).toHaveLength(5)
  })

  it('全部請求失敗仍會寫入（空影片）快取且不拋出例外', async () => {
    const p = cache.checkAndRefreshCache()
    await flushPromises()
    while (unsettled().length > 0) await settle(unsettled()[0]!, 'reject')
    await expect(p).resolves.toBeUndefined()

    expect(cache.getCourseSearchConditionsByKeyword('第')).toEqual([])
    expect(cache.getCourseList()).toHaveLength(2)
    expect(cache.isSyncing.value).toBe(false)
  })

  it('同步期間 isSyncing 為 true，完成後為 false；並發呼叫共用同一次同步', async () => {
    const p1 = cache.checkAndRefreshCache()
    const p2 = cache.checkAndRefreshCache()
    await flushPromises()
    expect(cache.isSyncing.value).toBe(true)
    expect(calls).toHaveLength(4) // 沒有因為兩次呼叫而變成 8

    while (unsettled().length > 0) await settle(unsettled()[0]!, 'ok')
    await Promise.all([p1, p2])
    expect(cache.isSyncing.value).toBe(false)
    expect(mockPost).toHaveBeenCalledTimes(10)
  })

  it('已有 localStorage 快取時不發送任何請求', async () => {
    const p = cache.checkAndRefreshCache()
    await flushPromises()
    while (unsettled().length > 0) await settle(unsettled()[0]!, 'ok')
    await p
    mockPost.mockClear()

    await cache.checkAndRefreshCache()
    expect(mockPost).not.toHaveBeenCalled()
  })

  it('沒有 token 時不發送請求', async () => {
    auth.token = null
    await cache.checkAndRefreshCache()
    expect(mockPost).not.toHaveBeenCalled()
  })

  it('科目少於上限（3 個）時全部立即送出', async () => {
    const one = makeCourses()[0]!
    one.Subject = one.Subject.slice(0, 3)
    course.courses = [one]

    const p = cache.checkAndRefreshCache()
    await flushPromises()
    expect(calls).toHaveLength(3)
    while (unsettled().length > 0) await settle(unsettled()[0]!, 'ok')
    await p
    expect(maxInFlight).toBe(3)
  })

  describe('token 守衛：同步期間 token 變動', () => {
    const startSync = async () => {
      const p = cache.checkAndRefreshCache()
      await flushPromises()
      expect(calls).toHaveLength(4)
      expect(cache.isSyncing.value).toBe(true)
      return { p }
    }

    const settleInFlightAndAssertAborted = async (p: Promise<void>) => {
      const inFlightCalls = unsettled()
      expect(inFlightCalls).toHaveLength(4)
      for (const c of inFlightCalls) await settle(c, 'ok')

      // 排隊中的 6 個科目不應再送出請求
      expect(mockPost).toHaveBeenCalledTimes(4)
      expect(calls).toHaveLength(4)
      await expect(p).resolves.toBeUndefined()
      expect(cache.isSyncing.value).toBe(false)
      expect(courseCacheKeys()).toEqual([])
      expect(localStorage.getItem(CACHE_KEY)).toBeNull()
    }

    it('同步中登出（token 變 null）：不再送出排隊請求，也不寫入快取', async () => {
      const { p } = await startSync()
      auth.token = null // 模擬 logout()
      await settleInFlightAndAssertAborted(p)
    })

    it('同步中 token 被換成另一個非空值（重新登入）：不再送出請求，也不寫入快取', async () => {
      const { p } = await startSync()
      auth.token = 'another-login-token'
      await settleInFlightAndAssertAborted(p)
    })

    it('同步中登出且 user 也被清空：不會寫入 undefined 帳號的快取', async () => {
      const { p } = await startSync()
      auth.token = null
      auth.user = null as never
      await settleInFlightAndAssertAborted(p)
      expect(courseCacheKeys().some((k) => k.endsWith('undefined'))).toBe(false)
    })
  })
})

describe('useCourseCache.getSubjectName', () => {
  const CODE_A = 'A6B0A6C012D083E905B01'
  const CODE_B = 'A6B0A6C012D083E905B02'
  const CODE_DUP = 'A6B0A6C012D083E905B03'

  let cache: Awaited<ReturnType<typeof load>>['cache']

  const seed = (courseList: unknown) =>
    compressionUtils.set(CACHE_KEY, { videos: [], courseList } as never)

  beforeEach(async () => {
    localStorage.clear()
    const loaded = await load()
    cache = loaded.cache
    loaded.auth.token = 'test-token'
    loaded.auth.user = { studentpid: STUDENT_PID, check: STUDENT_PID } as never
    loaded.auth.website = 'superbox'
  })

  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('找到：回傳 subject_string 相符之科目的 subject_sname（跨班級也能找）', () => {
    seed([
      { seq: 1001, name: '甲班', subjects: [{ subject_string: CODE_A, subject_sname: '會計學;王老師' }] },
      { seq: 1002, name: '乙班', subjects: [{ subject_string: CODE_B, subject_sname: '民法;李老師' }] },
    ])

    expect(cache.getSubjectName(CODE_A)).toBe('會計學;王老師')
    expect(cache.getSubjectName(CODE_B)).toBe('民法;李老師')
  })

  it('找不到：代碼不在任何班級的科目中時回傳 null', () => {
    seed([{ seq: 1001, name: '甲班', subjects: [{ subject_string: CODE_A, subject_sname: '會計學' }] }])

    expect(cache.getSubjectName(CODE_B)).toBeNull()
  })

  it('比對為完全相等：前綴或大小寫不同都不算找到', () => {
    seed([{ seq: 1001, name: '甲班', subjects: [{ subject_string: CODE_A, subject_sname: '會計學' }] }])

    expect(cache.getSubjectName(CODE_A.slice(0, 10))).toBeNull()
    expect(cache.getSubjectName(CODE_A.toLowerCase())).toBeNull()
    expect(cache.getSubjectName(CODE_A + 'X')).toBeNull()
  })

  it('沒有任何快取、班級沒有科目、或 subjects 缺漏時回傳 null 且不拋出例外', () => {
    expect(cache.getSubjectName(CODE_A)).toBeNull()

    seed([])
    expect(cache.getSubjectName(CODE_A)).toBeNull()

    seed([{ seq: 1001, name: '甲班', subjects: [] }, { seq: 1002, name: '乙班' }])
    expect(cache.getSubjectName(CODE_A)).toBeNull()
  })

  it('舊版陣列結構的快取回傳 null', () => {
    compressionUtils.set(CACHE_KEY, [] as never)

    expect(cache.getSubjectName(CODE_A)).toBeNull()
  })

  it('同一科目出現在多個班級時回傳其名稱', () => {
    seed([
      { seq: 1001, name: '甲班', subjects: [{ subject_string: CODE_DUP, subject_sname: '刑法;張老師' }] },
      { seq: 1002, name: '乙班', subjects: [{ subject_string: CODE_DUP, subject_sname: '刑法;張老師' }] },
    ])

    expect(cache.getSubjectName(CODE_DUP)).toBe('刑法;張老師')
  })
})
