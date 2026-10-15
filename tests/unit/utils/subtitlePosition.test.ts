import { describe, it, expect } from 'vitest'
import { getPictureBottomInset } from '~/utils/subtitlePosition'

// 預期值皆為手算：
// 畫面高 = min(播放器高, 播放器寬 × 影片高 / 影片寬)；黑邊 = (播放器高 − 畫面高) / 2，四捨五入到小數一位
describe('getPictureBottomInset - 影片畫面下方黑邊高度', () => {
  describe('有黑邊的情境', () => {
    it('1308×936 播放器、1920×1080 影片 → 100.1（畫面高 735.75，黑邊 100.125）', () => {
      expect(getPictureBottomInset(1308, 936, 1920, 1080)).toBe(100.1)
    })

    it('754×624 播放器、1920×1080 影片 → 99.9（畫面高 424.125，黑邊 99.9375）', () => {
      expect(getPictureBottomInset(754, 624, 1920, 1080)).toBe(99.9)
    })

    it('412×412 播放器、16:9 影片 → 90.1（畫面高 231.75，黑邊 90.125）', () => {
      expect(getPictureBottomInset(412, 412, 1920, 1080)).toBe(90.1)
    })

    it('直向 390×844、16:9 影片 → 312.3（畫面高 219.375，黑邊 312.3125）', () => {
      expect(getPictureBottomInset(390, 844, 1920, 1080)).toBe(312.3)
    })

    it('1920×1200 播放器、16:9 影片 → 60（畫面高 1080）', () => {
      expect(getPictureBottomInset(1920, 1200, 1920, 1080)).toBe(60)
    })

    it('黑邊取四捨五入到小數一位，而不是無條件捨去或進位', () => {
      // 黑邊 99.9375：捨去為 99.9、進位為 100，四捨五入為 99.9
      expect(getPictureBottomInset(754, 624, 1920, 1080)).not.toBe(100)
      // 黑邊 100.125：四捨五入為 100.1，不是 100.2
      expect(getPictureBottomInset(1308, 936, 1920, 1080)).not.toBe(100.2)
    })
  })

  describe('沒有黑邊的情境', () => {
    it('16:9 播放器 1280×720、16:9 影片 → 0', () => {
      expect(getPictureBottomInset(1280, 720, 1920, 1080)).toBe(0)
    })

    it('4:3 影片 640×480 在 1308×936 播放器 → 0（畫面高 981 超過 936，取 936，只有左右黑邊）', () => {
      expect(getPictureBottomInset(1308, 936, 640, 480)).toBe(0)
    })

    it('直向影片 1080×1920 在 1308×936 播放器 → 0（畫面高取播放器高）', () => {
      expect(getPictureBottomInset(1308, 936, 1080, 1920)).toBe(0)
    })

    it('回傳值不會是負數', () => {
      const samples: Array<[number, number, number, number]> = [
        [100, 1000, 1920, 1080],
        [5000, 10, 1920, 1080],
        [1308, 936, 640, 480],
        [1, 1, 1, 100000],
      ]
      for (const [pw, ph, vw, vh] of samples) {
        expect(getPictureBottomInset(pw, ph, vw, vh)).toBeGreaterThanOrEqual(0)
      }
    })
  })

  describe('影片原始尺寸不可用時以 16:9 計算', () => {
    const expected = 100.1 // 與 1308×936、16:9 影片相同

    it('videoWidth 為 0', () => {
      expect(getPictureBottomInset(1308, 936, 0, 1080)).toBe(expected)
    })

    it('videoHeight 為 0', () => {
      expect(getPictureBottomInset(1308, 936, 1920, 0)).toBe(expected)
    })

    it('兩者都為 0（尚未載入中繼資料）', () => {
      expect(getPictureBottomInset(1308, 936, 0, 0)).toBe(expected)
    })

    it('videoWidth 或 videoHeight 為 NaN', () => {
      expect(getPictureBottomInset(1308, 936, Number.NaN, 1080)).toBe(expected)
      expect(getPictureBottomInset(1308, 936, 1920, Number.NaN)).toBe(expected)
    })

    it('videoWidth 或 videoHeight 為負數或 Infinity', () => {
      expect(getPictureBottomInset(1308, 936, -1920, 1080)).toBe(expected)
      expect(getPictureBottomInset(1308, 936, 1920, -1080)).toBe(expected)
      expect(getPictureBottomInset(1308, 936, Infinity, 1080)).toBe(expected)
      expect(getPictureBottomInset(1308, 936, 1920, Infinity)).toBe(expected)
    })

    it('尺寸不可用時，4:3 播放器內的結果仍是 16:9 的黑邊（不是 0）', () => {
      // 800×600：16:9 畫面高 450，黑邊 75
      expect(getPictureBottomInset(800, 600, 0, 0)).toBe(75)
    })
  })

  describe('播放器尺寸不是正的有限數值 → 0', () => {
    it('寬或高為 0', () => {
      expect(getPictureBottomInset(0, 936, 1920, 1080)).toBe(0)
      expect(getPictureBottomInset(1308, 0, 1920, 1080)).toBe(0)
      expect(getPictureBottomInset(0, 0, 1920, 1080)).toBe(0)
    })

    it('寬或高為負數', () => {
      expect(getPictureBottomInset(-1308, 936, 1920, 1080)).toBe(0)
      expect(getPictureBottomInset(1308, -936, 1920, 1080)).toBe(0)
    })

    it('寬或高為 NaN', () => {
      expect(getPictureBottomInset(Number.NaN, 936, 1920, 1080)).toBe(0)
      expect(getPictureBottomInset(1308, Number.NaN, 1920, 1080)).toBe(0)
    })

    it('寬或高為 Infinity 或 -Infinity', () => {
      expect(getPictureBottomInset(Infinity, 936, 1920, 1080)).toBe(0)
      expect(getPictureBottomInset(1308, Infinity, 1920, 1080)).toBe(0)
      expect(getPictureBottomInset(-Infinity, 936, 1920, 1080)).toBe(0)
      expect(getPictureBottomInset(1308, -Infinity, 1920, 1080)).toBe(0)
    })
  })
})
