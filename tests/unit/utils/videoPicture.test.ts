import { describe, it, expect } from 'vitest'
import { getPictureBox, pictureBoxToPercent } from '~/utils/videoPicture'

/*
 * 影片畫面（object-fit: contain）在播放器內的位置與大小。
 * 公式：ratio = 影片高 / 影片寬（影片尺寸無效時 9/16）
 *   pictureWidth  = min(播放器寬, 播放器高 / ratio)
 *   pictureHeight = min(播放器高, 播放器寬 * ratio)
 *   left = (播放器寬 − pictureWidth) / 2、top = (播放器高 − pictureHeight) / 2
 *   四個值各自四捨五入到小數一位
 */
describe('getPictureBox', () => {
  describe('手算預期值', () => {
    it('1308×936 播放器、1920×1080 影片：上下各有黑邊', () => {
      // ratio = 0.5625；pictureWidth = min(1308, 936 / 0.5625 = 1664) = 1308
      // pictureHeight = min(936, 1308 × 0.5625 = 735.75) = 735.75 → 735.8
      // top = (936 − 735.75) / 2 = 100.125 → 100.1；left = 0
      expect(getPictureBox(1308, 936, 1920, 1080)).toEqual({
        left: 0,
        top: 100.1,
        width: 1308,
        height: 735.8
      })
    })

    it('1308×936 播放器、640×480（4:3）影片：左右各有黑邊', () => {
      // ratio = 0.75；pictureWidth = min(1308, 936 / 0.75 = 1248) = 1248
      // pictureHeight = min(936, 1308 × 0.75 = 981) = 936
      // left = (1308 − 1248) / 2 = 30；top = 0
      expect(getPictureBox(1308, 936, 640, 480)).toEqual({
        left: 30,
        top: 0,
        width: 1248,
        height: 936
      })
    })

    it('1280×720 播放器、16:9 影片：沒有黑邊，畫面等於播放器', () => {
      // ratio = 0.5625；pictureWidth = min(1280, 720 / 0.5625 = 1280) = 1280
      // pictureHeight = min(720, 1280 × 0.5625 = 720) = 720
      expect(getPictureBox(1280, 720, 1920, 1080)).toEqual({
        left: 0,
        top: 0,
        width: 1280,
        height: 720
      })
    })

    it('390×844 直向播放器、16:9 影片：上下黑邊很大', () => {
      // pictureWidth = min(390, 844 / 0.5625 ≈ 1500.4) = 390
      // pictureHeight = min(844, 390 × 0.5625 = 219.375) = 219.375 → 219.4
      // top = (844 − 219.375) / 2 = 312.3125 → 312.3
      expect(getPictureBox(390, 844, 1920, 1080)).toEqual({
        left: 0,
        top: 312.3,
        width: 390,
        height: 219.4
      })
    })

    it('1000×500 播放器、4:3 影片：寬度除不盡時各值四捨五入到小數一位', () => {
      // pictureWidth = min(1000, 500 / 0.75 = 666.666…) = 666.666… → 666.7
      // pictureHeight = min(500, 1000 × 0.75 = 750) = 500
      // left = (1000 − 666.666…) / 2 = 166.666… → 166.7；top = 0
      expect(getPictureBox(1000, 500, 640, 480)).toEqual({
        left: 166.7,
        top: 0,
        width: 666.7,
        height: 500
      })
    })

    it('直向影片（1080×1920）放進 1000×500 播放器：只佔中間一條', () => {
      // ratio = 1920 / 1080 = 1.7777…；pictureWidth = min(1000, 500 / 1.7777… = 281.25) = 281.25
      // pictureHeight = min(500, 1000 × 1.7777… = 1777.7…) = 500；top = 0
      // 281.25 與 359.375 恰在四捨五入邊界附近，所以只用 toBeCloseTo 檢查到小數一位
      const box = getPictureBox(1000, 500, 1080, 1920)!
      expect(box.top).toBe(0)
      expect(box.height).toBe(500)
      expect(box.width).toBeCloseTo(281.3, 1)
      expect(box.left).toBeCloseTo(359.4, 1)
    })
  })

  describe('影片原始尺寸不可用時以 16:9 計算', () => {
    const sixteenByNine = { left: 0, top: 100.1, width: 1308, height: 735.8 }

    it.each([
      ['寬高皆為 0', 0, 0],
      ['寬為 0', 0, 1080],
      ['高為 0', 1920, 0],
      ['寬高皆為 NaN', NaN, NaN],
      ['寬為 NaN', NaN, 1080],
      ['高為 NaN', 1920, NaN],
      ['寬高皆為負數', -1920, -1080],
      ['寬為負數', -1920, 1080],
      ['高為負數', 1920, -1080],
      ['寬為 Infinity', Infinity, 1080],
      ['高為 Infinity', 1920, Infinity]
    ])('影片尺寸%s', (_name, videoWidth, videoHeight) => {
      expect(getPictureBox(1308, 936, videoWidth, videoHeight)).toEqual(sixteenByNine)
    })

    it('無效的影片尺寸與有效的 16:9 影片結果相同', () => {
      expect(getPictureBox(390, 844, 0, 0)).toEqual(getPictureBox(390, 844, 1920, 1080))
    })
  })

  describe('播放器寬或高不是正的有限數值：回傳 null', () => {
    it.each([
      ['寬為 0', 0, 936],
      ['高為 0', 1308, 0],
      ['寬高皆為 0', 0, 0],
      ['寬為負數', -1308, 936],
      ['高為負數', 1308, -936],
      ['寬為 NaN', NaN, 936],
      ['高為 NaN', 1308, NaN],
      ['寬為 Infinity', Infinity, 936],
      ['高為 Infinity', 1308, Infinity],
      ['寬為 -Infinity', -Infinity, 936]
    ])('播放器%s', (_name, playerWidth, playerHeight) => {
      expect(getPictureBox(playerWidth, playerHeight, 1920, 1080)).toBeNull()
    })

    it('播放器尺寸無效時，即使影片尺寸也無效仍回傳 null', () => {
      expect(getPictureBox(0, 0, 0, 0)).toBeNull()
    })
  })

  describe('不變式', () => {
    const players: Array<[number, number]> = [
      [1920, 1080], [1366, 768], [1308, 936], [1024, 768], [754, 624], [390, 844], [844, 390], [320, 240]
    ]
    const videos: Array<[number, number]> = [
      [1920, 1080], [640, 480], [1080, 1920], [1000, 1000], [0, 0]
    ]

    it('畫面矩形永遠在播放器內（容許四捨五入的 0.1px）', () => {
      for (const [pw, ph] of players) {
        for (const [vw, vh] of videos) {
          const box = getPictureBox(pw, ph, vw, vh)!
          expect(box).not.toBeNull()
          expect(box.left).toBeGreaterThanOrEqual(0)
          expect(box.top).toBeGreaterThanOrEqual(0)
          expect(box.left + box.width).toBeLessThanOrEqual(pw + 0.1)
          expect(box.top + box.height).toBeLessThanOrEqual(ph + 0.1)
        }
      }
    })

    it('畫面至少有一個方向填滿播放器', () => {
      for (const [pw, ph] of players) {
        for (const [vw, vh] of videos) {
          const box = getPictureBox(pw, ph, vw, vh)!
          expect(box.width === pw || box.height === ph).toBe(true)
        }
      }
    })

    it('畫面置中：左右、上下的黑邊相等（容許四捨五入的 0.2px）', () => {
      for (const [pw, ph] of players) {
        for (const [vw, vh] of videos) {
          const box = getPictureBox(pw, ph, vw, vh)!
          expect(Math.abs(box.left - (pw - box.left - box.width))).toBeLessThanOrEqual(0.2)
          expect(Math.abs(box.top - (ph - box.top - box.height))).toBeLessThanOrEqual(0.2)
        }
      }
    })

    it('數值皆四捨五入到小數一位', () => {
      for (const [pw, ph] of players) {
        for (const [vw, vh] of videos) {
          const box = getPictureBox(pw, ph, vw, vh)!
          for (const value of [box.left, box.top, box.width, box.height]) {
            expect(Math.round(value * 10) / 10).toBe(value)
          }
        }
      }
    })
  })
})

describe('pictureBoxToPercent', () => {
  const whole = { left: 0, top: 0, width: 100, height: 100 }

  describe('手算預期值', () => {
    it('1308×936 播放器、16:9 影片的畫面：上下黑邊', () => {
      // top = 100.1 / 936 × 100 = 10.694… → 10.7
      // height = 735.8 / 936 × 100 = 78.632… → 78.6；left 0、width 100
      expect(pictureBoxToPercent({ left: 0, top: 100.1, width: 1308, height: 735.8 }, 1308, 936)).toEqual({
        left: 0,
        top: 10.7,
        width: 100,
        height: 78.6
      })
    })

    it('1308×936 播放器、4:3 影片的畫面：左右黑邊', () => {
      // left = 30 / 1308 × 100 = 2.293… → 2.3
      // width = 1248 / 1308 × 100 = 95.412… → 95.4；top 0、height 100
      expect(pictureBoxToPercent({ left: 30, top: 0, width: 1248, height: 936 }, 1308, 936)).toEqual({
        left: 2.3,
        top: 0,
        width: 95.4,
        height: 100
      })
    })

    it('沒有黑邊的畫面 → 整個播放器', () => {
      expect(pictureBoxToPercent({ left: 0, top: 0, width: 1280, height: 720 }, 1280, 720)).toEqual(whole)
    })

    it('390×844 直向：top 37、height 26', () => {
      // top = 312.3 / 844 × 100 = 37.0 (36.9998…)；height = 219.4 / 844 × 100 = 25.995… → 26
      expect(pictureBoxToPercent({ left: 0, top: 312.3, width: 390, height: 219.4 }, 390, 844)).toEqual({
        left: 0,
        top: 37,
        width: 100,
        height: 26
      })
    })
  })

  describe('與 getPictureBox 串接', () => {
    it('1308×936、1920×1080 → 上下黑邊的百分比', () => {
      const box = getPictureBox(1308, 936, 1920, 1080)
      expect(pictureBoxToPercent(box, 1308, 936)).toEqual({ left: 0, top: 10.7, width: 100, height: 78.6 })
    })

    it('1308×936、640×480 → 左右黑邊的百分比', () => {
      const box = getPictureBox(1308, 936, 640, 480)
      expect(pictureBoxToPercent(box, 1308, 936)).toEqual({ left: 2.3, top: 0, width: 95.4, height: 100 })
    })
  })

  describe('無效輸入 → 整個播放器 { 0, 0, 100, 100 }', () => {
    const box = { left: 0, top: 100.1, width: 1308, height: 735.8 }

    it('box 為 null', () => {
      expect(pictureBoxToPercent(null, 1308, 936)).toEqual(whole)
    })

    it.each([
      ['寬為 0', 0, 936],
      ['高為 0', 1308, 0],
      ['寬為負數', -1308, 936],
      ['高為負數', 1308, -936],
      ['寬為 NaN', NaN, 936],
      ['高為 NaN', 1308, NaN],
      ['寬為 Infinity', Infinity, 936],
      ['高為 Infinity', 1308, Infinity]
    ])('播放器%s', (_name, playerWidth, playerHeight) => {
      expect(pictureBoxToPercent(box, playerWidth, playerHeight)).toEqual(whole)
    })

    it('box 為 null 且播放器尺寸無效', () => {
      expect(pictureBoxToPercent(null, 0, 0)).toEqual(whole)
    })

    it('回傳的是新物件，修改它不影響下一次的結果', () => {
      const first = pictureBoxToPercent(null, 0, 0)
      first.left = 50
      expect(pictureBoxToPercent(null, 0, 0)).toEqual(whole)
    })
  })

  describe('不變式', () => {
    it('任何有效的播放器與影片尺寸，百分比矩形都在 0–100 之內（容許四捨五入的 0.1）', () => {
      const players: Array<[number, number]> = [[1920, 1080], [1308, 936], [754, 624], [390, 844], [320, 240]]
      const videos: Array<[number, number]> = [[1920, 1080], [640, 480], [1080, 1920], [0, 0]]
      for (const [pw, ph] of players) {
        for (const [vw, vh] of videos) {
          const pct = pictureBoxToPercent(getPictureBox(pw, ph, vw, vh), pw, ph)
          expect(pct.left).toBeGreaterThanOrEqual(0)
          expect(pct.top).toBeGreaterThanOrEqual(0)
          expect(pct.left + pct.width).toBeLessThanOrEqual(100.1)
          expect(pct.top + pct.height).toBeLessThanOrEqual(100.1)
        }
      }
    })
  })
})
