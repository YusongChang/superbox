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

    expect(cache.getSubjectName(CODE_A)).toBe('會計學 王老師')
    expect(cache.getSubjectName(CODE_B)).toBe('民法 李老師')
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

    expect(cache.getSubjectName(CODE_DUP)).toBe('刑法 張老師')
  })
})

describe('useCourseCache.getSubjectNameMap', () => {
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

  it('回傳 Map：每個科目的 subject_string 對應 subject_sname（跨班級合併）', () => {
    seed([
      { seq: 1001, name: '甲班', subjects: [{ subject_string: CODE_A, subject_sname: '會計學;王老師' }] },
      { seq: 1002, name: '乙班', subjects: [{ subject_string: CODE_B, subject_sname: '民法;李老師' }] },
    ])

    const map = cache.getSubjectNameMap()
    expect(map).toBeInstanceOf(Map)
    expect(map.size).toBe(2)
    expect(map.get(CODE_A)).toBe('會計學 王老師')
    expect(map.get(CODE_B)).toBe('民法 李老師')
    expect(map.get('不存在')).toBeUndefined()
  })

  it('同一代碼出現在多個班級：以第一次出現的名稱為準', () => {
    seed([
      { seq: 1001, name: '甲班', subjects: [{ subject_string: CODE_DUP, subject_sname: '刑法;第一位' }] },
      { seq: 1002, name: '乙班', subjects: [{ subject_string: CODE_DUP, subject_sname: '刑法;第二位' }] },
    ])

    const map = cache.getSubjectNameMap()
    expect(map.size).toBe(1)
    expect(map.get(CODE_DUP)).toBe('刑法 第一位')
    expect(cache.getSubjectName(CODE_DUP)).toBe('刑法 第一位')
  })

  it('缺代碼或缺名稱的科目被略過，其餘照常收入', () => {
    seed([
      {
        seq: 1001,
        name: '甲班',
        subjects: [
          { subject_sname: '沒有代碼' },
          { subject_string: '', subject_sname: '空代碼' },
          { subject_string: CODE_B },
          { subject_string: CODE_DUP, subject_sname: '' },
          { subject_string: CODE_A, subject_sname: '會計學' },
        ],
      },
      { seq: 1002, name: '乙班' },
    ])

    const map = cache.getSubjectNameMap()
    expect([...map.entries()]).toEqual([[CODE_A, '會計學']])
  })

  it('沒有快取、空清單或舊版陣列結構：回傳空的 Map 且不拋出例外', () => {
    expect(cache.getSubjectNameMap()).toBeInstanceOf(Map)
    expect(cache.getSubjectNameMap().size).toBe(0)

    seed([])
    expect(cache.getSubjectNameMap().size).toBe(0)

    compressionUtils.set(CACHE_KEY, [] as never)
    expect(cache.getSubjectNameMap().size).toBe(0)
  })

  it('getSubjectName 與 map.get(code) ?? null 的結果一致', () => {
    seed([{ seq: 1001, name: '甲班', subjects: [{ subject_string: CODE_A, subject_sname: '會計學' }] }])

    const map = cache.getSubjectNameMap()
    for (const code of [CODE_A, CODE_B, '']) {
      expect(cache.getSubjectName(code)).toBe(map.get(code) ?? null)
    }
  })

  describe('由影片推得的科目名稱', () => {
    const VID_CODE = 'A6B0A6C012D083E905B09' // 21 字元
    const video = (video_name: string, lesson: string) => ({
      course_seq: 1001,
      video_name,
      course_id: 'c',
      courseName: '甲班',
      lesson,
      total_length: 60,
      is_expire: 0,
    })
    const seedVideos = (videos: unknown[], courseList: unknown[] = []) =>
      compressionUtils.set(CACHE_KEY, { videos, courseList } as never)

    it('27 字元的 video_name 取前 21 字元為 key，lesson 的前兩段（; 視為空白）為名稱', () => {
      seedVideos([video(VID_CODE + 'A12000', '行政法;子雲;第01堂')])

      const map = cache.getSubjectNameMap()
      expect(map.get(VID_CODE)).toBe('行政法 子雲')
      expect(map.size).toBe(1)
    })

    it('剛好 21 字元的 video_name 也算', () => {
      seedVideos([video(VID_CODE, '民法;李老師;第02堂')])

      expect(cache.getSubjectNameMap().get(VID_CODE)).toBe('民法 李老師')
    })

    it('lesson 以空白分隔時同樣取前兩個詞；只有一個詞就用一個詞', () => {
      seedVideos([
        video(VID_CODE + 'x1', '行政法 子雲 第01堂'),
        video(CODE_A + 'x1', '刑法'),
      ])

      const map = cache.getSubjectNameMap()
      expect(map.get(VID_CODE)).toBe('行政法 子雲')
      expect(map.get(CODE_A)).toBe('刑法')
    })

    it('科目清單的名稱優先於影片推得的名稱（相同 key）', () => {
      seedVideos(
        [video(CODE_A + 'A12000', '行政法;子雲;第01堂')],
        [{ seq: 1001, name: '甲班', subjects: [{ subject_string: CODE_A, subject_sname: '會計學;王老師' }] }],
      )

      expect(cache.getSubjectNameMap().get(CODE_A)).toBe('會計學 王老師')
    })

    it('同一個 key 的多支影片：第一支優先', () => {
      seedVideos([
        video(VID_CODE + 'A1', '行政法;子雲;第01堂'),
        video(VID_CODE + 'A2', '民法;李老師;第02堂'),
      ])

      expect(cache.getSubjectNameMap().get(VID_CODE)).toBe('行政法 子雲')
    })

    it('video_name 少於 21 字元的影片被略過', () => {
      seedVideos([video(VID_CODE.slice(0, 20), '行政法;子雲;第01堂'), video('short.mp4', '民法;李老師')])

      expect(cache.getSubjectNameMap().size).toBe(0)
    })

    it('lesson 為空（或只有分號與空白）的影片被略過', () => {
      seedVideos([video(VID_CODE + 'A1', ''), video(CODE_A + 'A1', ' ; ')])

      expect(cache.getSubjectNameMap().size).toBe(0)
    })

    it('舊版陣列結構的快取：也由影片推得名稱', () => {
      compressionUtils.set(CACHE_KEY, [video(VID_CODE + 'A12000', '行政法;子雲;第01堂')] as never)

      const map = cache.getSubjectNameMap()
      expect(map.get(VID_CODE)).toBe('行政法 子雲')
      expect(cache.getSubjectName(VID_CODE)).toBe('行政法 子雲')
    })
  })

  describe('科目名稱正規化', () => {
    const one = (sname: string) =>
      seed([{ seq: 1001, name: '甲班', subjects: [{ subject_string: CODE_A, subject_sname: sname }] }])

    it("';' 換成空白，不截斷：'會計學;王老師' -> '會計學 王老師'", () => {
      one('會計學;王老師')

      expect(cache.getSubjectNameMap().get(CODE_A)).toBe('會計學 王老師')
      expect(cache.getSubjectName(CODE_A)).toBe('會計學 王老師')
    })

    it('超過兩個詞也不截斷', () => {
      one('行政法;子雲;第01堂')

      expect(cache.getSubjectNameMap().get(CODE_A)).toBe('行政法 子雲 第01堂')
    })

    it('連續空白、分號、全形空白與前後空白收斂為單一空白並去頭尾', () => {
      one('  會計學 ;;  王老師   ')

      expect(cache.getSubjectNameMap().get(CODE_A)).toBe('會計學 王老師')
      expect(cache.getSubjectName(CODE_A)).toBe('會計學 王老師')
    })

    it('Tab 與換行也視為空白', () => {
      one('會計學\t王老師\n助教')

      expect(cache.getSubjectNameMap().get(CODE_A)).toBe('會計學 王老師 助教')
    })

    it('正規化後為空（只有分號與空白）的名稱被略過，getSubjectName 回傳 null', () => {
      one(' ; ;  ')

      expect(cache.getSubjectNameMap().size).toBe(0)
      expect(cache.getSubjectName(CODE_A)).toBeNull()
    })

    it('正規化後為空的名稱不佔位：後面班級的同代碼名稱仍會收入', () => {
      seed([
        { seq: 1001, name: '甲班', subjects: [{ subject_string: CODE_A, subject_sname: ' ; ' }] },
        { seq: 1002, name: '乙班', subjects: [{ subject_string: CODE_A, subject_sname: '民法;李老師' }] },
      ])

      expect(cache.getSubjectNameMap().get(CODE_A)).toBe('民法 李老師')
    })
  })

  describe('資料異常時不拋出例外', () => {
    it('courseList 內有 null / undefined 元素：略過，其餘照常收入', () => {
      seed([
        null,
        undefined,
        { seq: 1001, name: '甲班', subjects: [{ subject_string: CODE_A, subject_sname: '會計學' }] },
      ])

      expect(() => cache.getSubjectNameMap()).not.toThrow()
      expect([...cache.getSubjectNameMap().entries()]).toEqual([[CODE_A, '會計學']])
      expect(cache.getSubjectName(CODE_A)).toBe('會計學')
    })

    it('subjects 內有 null / undefined 元素，或 subjects 本身為 null：略過', () => {
      seed([
        { seq: 1001, name: '甲班', subjects: [null, undefined, { subject_string: CODE_A, subject_sname: '會計學' }] },
        { seq: 1002, name: '乙班', subjects: null },
        { seq: 1003, name: '丙班', subjects: [{ subject_string: CODE_B, subject_sname: '民法' }] },
      ])

      expect(() => cache.getSubjectNameMap()).not.toThrow()
      expect([...cache.getSubjectNameMap().entries()]).toEqual([
        [CODE_A, '會計學'],
        [CODE_B, '民法'],
      ])
    })

    it('subject_string 或 subject_sname 不是字串（數字、物件、陣列、null）：略過', () => {
      seed([
        {
          seq: 1001,
          name: '甲班',
          subjects: [
            { subject_string: 123, subject_sname: '數字代碼' },
            { subject_string: { a: 1 }, subject_sname: '物件代碼' },
            { subject_string: ['x'], subject_sname: '陣列代碼' },
            { subject_string: null, subject_sname: '空代碼' },
            { subject_string: CODE_B, subject_sname: 456 },
            { subject_string: CODE_DUP, subject_sname: { n: 1 } },
            { subject_string: 'CODE-N', subject_sname: null },
            { subject_string: CODE_A, subject_sname: '會計學' },
          ],
        },
      ])

      expect(() => cache.getSubjectNameMap()).not.toThrow()
      expect([...cache.getSubjectNameMap().entries()]).toEqual([[CODE_A, '會計學']])
    })

    it('異常資料不影響由影片推得的名稱', () => {
      const VID_CODE = 'A6B0A6C012D083E905B09'
      compressionUtils.set(CACHE_KEY, {
        videos: [
          {
            course_seq: 1001,
            video_name: VID_CODE + 'A12000',
            course_id: 'c',
            courseName: '甲班',
            lesson: '行政法;子雲;第01堂',
            total_length: 60,
            is_expire: 0,
          },
        ],
        courseList: [null, { seq: 1, name: 'x', subjects: [null, { subject_string: 1, subject_sname: 2 }] }],
      } as never)

      expect(cache.getSubjectNameMap().get(VID_CODE)).toBe('行政法 子雲')
    })
  })

  it('每次呼叫只讀取一次壓縮快取，不論科目數量', () => {
    const subjects = Array.from({ length: 30 }, (_, i) => ({
      subject_string: `CODE-${i}`,
      subject_sname: `科目${i}`,
    }))
    seed([
      { seq: 1001, name: '甲班', subjects: subjects.slice(0, 15) },
      { seq: 1002, name: '乙班', subjects: subjects.slice(15) },
    ])
    // load() 會 resetModules，composable 用的是另一份 compressionUtils，故改在儲存層計數
    const getItemSpy = vi.spyOn(localStorage, 'getItem')

    const map = cache.getSubjectNameMap()

    expect(map.size).toBe(30)
    expect(getItemSpy.mock.calls.filter(([key]) => key === CACHE_KEY)).toHaveLength(1)
  })
})
