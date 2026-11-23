import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { API_TIMEOUT } from '~/utils/apiPolicy'
import { useVideoDuration } from '~/composables/useVideoDuration'

const mockPost = vi.hoisted(() => vi.fn())
vi.mock('~/composables/useBackendApi', () => ({
  useBackendApi: () => ({ post: mockPost })
}))

const reply = (items: Array<[string, number]>) => ({
  data: { success: true, data: items.map(([video_code, duration_min]) => ({ video_code, duration_min })) }
})

describe('useVideoDuration.fetchVideoDurations', () => {
  let warnSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    mockPost.mockReset()
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => warnSpy.mockRestore())

  it('POST /videos/duration/batch，body 為 video_codes，逾時用背景等級', async () => {
    mockPost.mockResolvedValue(reply([['A', 45.5], ['B', 30]]))
    const result = await useVideoDuration().fetchVideoDurations(['A', 'B'])

    expect(mockPost).toHaveBeenCalledTimes(1)
    expect(mockPost).toHaveBeenCalledWith(
      '/videos/duration/batch',
      { video_codes: ['A', 'B'] },
      { timeout: API_TIMEOUT.background }
    )
    expect(result).toEqual(new Map([['A', 2730], ['B', 1800]]))
  })

  it('沒有合格編碼時完全不呼叫 API', async () => {
    const result = await useVideoDuration().fetchVideoDurations(['bad-code', '', 'a b'])
    expect(mockPost).not.toHaveBeenCalled()
    expect(result.size).toBe(0)
  })

  it('去重、排除壞編碼，超過 100 筆分批送出，結果合併', async () => {
    const codes = Array.from({ length: 150 }, (_, i) => `V${i}`)
    mockPost.mockImplementation(async (_url: string, body: { video_codes: string[] }) =>
      reply(body.video_codes.map((c) => [c, 1] as [string, number])))

    const result = await useVideoDuration().fetchVideoDurations([...codes, 'V0', 'bad-code'])

    expect(mockPost).toHaveBeenCalledTimes(2)
    expect(mockPost.mock.calls.map((c) => c[1].video_codes.length).sort((a, b) => a - b)).toEqual([50, 100])
    expect(result.size).toBe(150)
    expect(result.get('V149')).toBe(60)
  })

  it('查無資料（duration_min 為 0）的影片不放進結果', async () => {
    mockPost.mockResolvedValue(reply([['A', 10], ['NOTEXIST000', 0]]))
    const result = await useVideoDuration().fetchVideoDurations(['A', 'NOTEXIST000'])
    expect(result).toEqual(new Map([['A', 600]]))
  })

  it('單一批次失敗不影響其他批次，也不丟例外', async () => {
    const codes = Array.from({ length: 150 }, (_, i) => `V${i}`)
    mockPost.mockImplementation(async (_url: string, body: { video_codes: string[] }) => {
      if (body.video_codes.includes('V0')) throw new Error('422')
      return reply(body.video_codes.map((c) => [c, 1] as [string, number]))
    })

    const result = await useVideoDuration().fetchVideoDurations(codes)

    expect(result.size).toBe(50) // 第一批（V0～V99）失敗，只剩第二批 V100～V149
    expect(result.has('V0')).toBe(false)
    expect(result.has('V120')).toBe(true)
    expect(warnSpy).toHaveBeenCalled()
  })

  it('整個請求失敗（404、逾時）：回傳空結果，不丟例外', async () => {
    mockPost.mockRejectedValue(Object.assign(new Error('Request failed with status code 404'), { response: { status: 404 } }))
    const result = await useVideoDuration().fetchVideoDurations(['A'])
    expect(result.size).toBe(0)
    expect(mockPost).toHaveBeenCalledTimes(1) // 不重試
  })

  it('回應格式不符：視為失敗，不丟例外', async () => {
    mockPost.mockResolvedValue({ data: { error_code: 0 } })
    const result = await useVideoDuration().fetchVideoDurations(['A'])
    expect(result.size).toBe(0)
    expect(warnSpy).toHaveBeenCalled()
  })
})
