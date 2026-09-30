import LZString from 'lz-string'

/**
 * 壓縮與解壓縮工具函式
 * 提供通用且類型安全的 localStorage 存取介面
 */
export const compressionUtils = {
  /**
   * 壓縮資料並存入 localStorage
   * @param key 快取鍵名
   * @param data 要儲存的資料物件
   * @returns 是否儲存成功
   */
  set<T>(key: string, data: T): boolean {
    if (typeof window === 'undefined') return false

    try {
      const jsonStr = JSON.stringify(data)
      const compressed = LZString.compressToUTF16(jsonStr)
      localStorage.setItem(key, compressed)
      return true
    } catch (e: unknown) {
      const err = e as Error & { code?: number }
      console.error(`[compressionUtils] 寫入快取失敗 (key: ${key}):`, err.message || err)
      // 若因容量不足 (QuotaExceededError) 失敗，可考慮清除舊快取
      if (err.name === 'QuotaExceededError' || err.code === 22) {
        console.warn('[compressionUtils] localStorage 空間不足')
      }
      return false
    }
  },

  /**
   * 從 localStorage 讀取並解壓縮資料
   * @param key 快取鍵名
   * @returns 解壓縮後的物件或 null
   */
  get<T>(key: string): T | null {
    if (typeof window === 'undefined') return null

    try {
      const compressed = localStorage.getItem(key)
      if (!compressed) return null

      const jsonStr = LZString.decompressFromUTF16(compressed)

      // LZString 解壓縮失敗時可能回傳 null
      if (!jsonStr) {
        console.warn(`[compressionUtils] 解壓縮失敗或資料已損毀 (key: ${key})，準備清除...`)
        this.remove(key)
        return null
      }

      return JSON.parse(jsonStr) as T
    } catch (e: unknown) {
      const err = e as Error
      console.error(`[compressionUtils] 讀取/解析快取失敗 (key: ${key}):`, err.message || err)
      // 資料損毀或解析失敗，自動清理該項目
      this.remove(key)
      return null
    }
  },

  /**
   * 移除指定快取
   */
  remove(key: string): void {
    if (typeof window === 'undefined') return
    localStorage.removeItem(key)
  }
}
