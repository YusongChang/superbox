import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockGet = vi.fn()
vi.mock('~/composables/useBackendApi', () => ({
  useBackendApi: () => ({ get: mockGet })
}))

const mockToastAdd = vi.fn()
vi.mock('primevue/usetoast', async (importOriginal) => {
  const actual = await importOriginal<any>()
  return { ...actual, useToast: () => ({ add: mockToastAdd }) }
})

const vtt = (text: string) => `WEBVTT\n\n00:00.000 --> 00:02.000\n${text}`

const deferred = <T = any>() => {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

const load = async () => {
  vi.resetModules()
  const mod = await import('~/composables/useSubtitles')
  return mod.useSubtitles()
}

describe('useSubtitles', () => {
  beforeEach(() => {
    mockGet.mockReset()
    mockToastAdd.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('parses a successful response and passes timeout 5000', async () => {
    mockGet.mockResolvedValue({ data: vtt('你好') })
    const s = await load()
    await s.loadSubtitles('A')
    expect(s.parsedSubtitles.value).toHaveLength(1)
    expect(s.parsedSubtitles.value[0]!.text).toBe('你好')
    expect(mockGet).toHaveBeenCalledTimes(1)
    expect(mockGet.mock.calls[0]![0]).toBe('/caption/A.vtt')
    expect(mockGet.mock.calls[0]![1]).toMatchObject({ responseType: 'text', timeout: 5000 })
  })

  it('404 sets loadError, clears subtitles, and does not toast', async () => {
    mockGet.mockResolvedValueOnce({ data: vtt('舊') })
    const s = await load()
    await s.loadSubtitles('A')
    expect(s.parsedSubtitles.value).toHaveLength(1)

    mockGet.mockRejectedValueOnce({ response: { status: 404 } })
    await s.loadSubtitles('B')
    expect(s.loadError.value).toBe('字幕未上架')
    expect(s.parsedSubtitles.value).toEqual([])
    expect(s.isLoading.value).toBe(false)
    expect(mockToastAdd).not.toHaveBeenCalled()
  })

  it('applies only the latest request when an older one resolves last', async () => {
    const a = deferred()
    mockGet.mockImplementation((url: string) =>
      url.includes('/A.vtt') ? a.promise : Promise.resolve({ data: vtt('B字幕') }))
    const s = await load()
    const pA = s.loadSubtitles('A')
    const pB = s.loadSubtitles('B')
    await pB
    expect(s.parsedSubtitles.value[0]!.text).toBe('B字幕')
    a.resolve({ data: vtt('A字幕') })
    await pA
    expect(s.parsedSubtitles.value).toHaveLength(1)
    expect(s.parsedSubtitles.value[0]!.text).toBe('B字幕')
    expect(s.isLoading.value).toBe(false)
  })

  it('S5 clears parsedSubtitles immediately when a new load starts', async () => {
    const b = deferred()
    mockGet.mockImplementation((url: string) =>
      url.includes('/B.vtt') ? b.promise : Promise.resolve({ data: vtt('A字幕') }))
    const s = await load()
    await s.loadSubtitles('A')
    expect(s.parsedSubtitles.value).toHaveLength(1)
    const pB = s.loadSubtitles('B')
    expect(s.parsedSubtitles.value).toEqual([])
    b.resolve({ data: vtt('B字幕') })
    await pB
    expect(s.parsedSubtitles.value[0]!.text).toBe('B字幕')
  })

  it('a stale rejection does not set loadError or clear the latest subtitles', async () => {
    const a = deferred()
    mockGet.mockImplementation((url: string) =>
      url.includes('/A.vtt') ? a.promise : Promise.resolve({ data: vtt('B字幕') }))
    const s = await load()
    const pA = s.loadSubtitles('A')
    const pB = s.loadSubtitles('B')
    await pB
    a.reject({ response: { status: 404 } })
    await pA
    expect(s.loadError.value).toBeNull()
    expect(s.parsedSubtitles.value[0]!.text).toBe('B字幕')
    expect(mockToastAdd).not.toHaveBeenCalled()
  })
})
