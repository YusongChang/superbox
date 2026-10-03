import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useSpeedTest } from '~/composables/useSpeedTest'
import { useSpeedStore } from '~/stores/speed'

const RAW_MESSAGE = 'SQLSTATE[23000]: raw backend text'

describe('useSpeedTest 測速失敗訊息', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    setActivePinia(createPinia())
    // 測速失敗時會把例外輸出至 console，測試中靜音
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    errorSpy.mockRestore()
  })

  // measure() 於第一次脈衝建立 AbortController；讓它拋出例外以模擬量測過程失敗
  const stubMeasurementFailure = (reason: unknown) => {
    vi.stubGlobal('AbortController', function ThrowingAbortController() {
      throw reason
    })
  }

  it('量測拋出例外時，errorMessage 為固定文案而非例外的 message', async () => {
    stubMeasurementFailure(new Error(RAW_MESSAGE))
    const { runTest, errorMessage } = useSpeedTest()

    await runTest()

    expect(errorMessage.value).toBe('請檢查網路連線後再試')
    expect(errorMessage.value).not.toContain(RAW_MESSAGE)
  })

  it('量測拋出非 Error 物件 (含 message 欄位) 時，同樣只顯示固定文案', async () => {
    stubMeasurementFailure({ message: RAW_MESSAGE, response: { status: 500 } })
    const { runTest, errorMessage } = useSpeedTest()

    await runTest()

    expect(errorMessage.value).toBe('請檢查網路連線後再試')
  })

  it('失敗後會結束測試狀態，且不會寫入測速結果', async () => {
    stubMeasurementFailure(new Error(RAW_MESSAGE))
    const speedStore = useSpeedStore()
    const { runTest, isTesting, speedMbps } = useSpeedTest()

    await runTest()

    expect(isTesting.value).toBe(false)
    expect(speedStore.isTesting).toBe(false)
    expect(speedMbps.value).toBeNull()
  })

  it('重新開始測試時會先清除先前的錯誤訊息', async () => {
    stubMeasurementFailure(new Error(RAW_MESSAGE))
    const { runTest, errorMessage } = useSpeedTest()
    await runTest()
    expect(errorMessage.value).toBe('請檢查網路連線後再試')

    // 第二次改為 fetch 全數失敗 (不拋例外)：量測結果為 0，不應殘留上次的錯誤文案
    vi.unstubAllGlobals()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error(RAW_MESSAGE)))
    await runTest()

    expect(errorMessage.value).toBeNull()
  })
})
