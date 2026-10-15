import { describe, it, expect } from 'vitest'
import {
  SETTINGS_MENU_TOP_GAP,
  SETTINGS_MENU_MIN_HEIGHT,
  getSettingsMenuMaxHeight,
} from '~/utils/settingsMenu'

/*
 * 設定選單的高度上限 = 選單底邊到視窗頂端的距離 − SETTINGS_MENU_TOP_GAP，
 * 無條件捨去為整數，且不小於 SETTINGS_MENU_MIN_HEIGHT；任一參數不是有限數值時回傳 null（不限制）。
 * 這支測試只依介面契約撰寫：預期值都是照公式手算的數字，不是用被測函式本身算出來的。
 */

describe('常數', () => {
  it('SETTINGS_MENU_TOP_GAP 為 8（選單頂端與視窗頂端至少保留的距離）', () => {
    expect(SETTINGS_MENU_TOP_GAP).toBe(8)
  })

  it('SETTINGS_MENU_MIN_HEIGHT 為 80（高度上限的最小值）', () => {
    expect(SETTINGS_MENU_MIN_HEIGHT).toBe(80)
  })
})

describe('getSettingsMenuMaxHeight', () => {
  describe('一般情況：底邊 − 選單 CSS bottom − 8，無條件捨去', () => {
    it.each([
      ['390×844：播放器底邊 265.4、CSS bottom 80', 265.4, 80, 177],
      ['360×780：播放器底邊 248.5、CSS bottom 80', 248.5, 80, 160],
      ['小數 .8 不進位：295.8、CSS bottom 50 得 237 而不是 238', 295.8, 50, 237],
      ['播放器在畫面下方：底邊 1000、CSS bottom 50', 1000, 50, 942],
    ])('%s：(%f, %f) → %i', (_name, playerBottom, menuBottomOffset, expected) => {
      expect(getSettingsMenuMaxHeight(playerBottom, menuBottomOffset)).toBe(expected)
    })

    it.each([
      [265.4, 0, 257],
      [248.5, 0, 240],
      [295.8, 0, 287],
      [1000, 0, 992],
    ])('CSS bottom 為 0：(%f, %f) → %i', (playerBottom, menuBottomOffset, expected) => {
      expect(getSettingsMenuMaxHeight(playerBottom, menuBottomOffset)).toBe(expected)
    })

    it('CSS bottom 為小數時照扣再捨去：(300, 12.5) → 279', () => {
      expect(getSettingsMenuMaxHeight(300, 12.5)).toBe(279)
    })

    it('CSS bottom 為負數時等於加回去：(100, -20) → 112', () => {
      expect(getSettingsMenuMaxHeight(100, -20)).toBe(112)
    })

    it('回傳整數', () => {
      expect(Number.isInteger(getSettingsMenuMaxHeight(265.4, 80))).toBe(true)
      expect(Number.isInteger(getSettingsMenuMaxHeight(248.5, 80))).toBe(true)
    })
  })

  describe('最小值 80：控制列已接近視窗頂端時', () => {
    it('(100, 80)：算得 12，取 80', () => {
      expect(getSettingsMenuMaxHeight(100, 80)).toBe(80)
    })

    it('(88, 80)：算得 0，取 80', () => {
      expect(getSettingsMenuMaxHeight(88, 80)).toBe(80)
    })

    it.each([
      ['算得負數（播放器底邊在選單底邊之上）', 50, 80],
      ['底邊與 CSS bottom 皆為 0', 0, 0],
      ['播放器已捲到畫面上方（底邊為負數）', -50, 80],
    ])('%s：(%f, %f) → 80', (_name, playerBottom, menuBottomOffset) => {
      expect(getSettingsMenuMaxHeight(playerBottom, menuBottomOffset)).toBe(80)
    })
  })

  describe('80 前後的邊界', () => {
    it('剛好 80（168 − 80 − 8）→ 80', () => {
      expect(getSettingsMenuMaxHeight(168, 80)).toBe(80)
    })

    it('剛好 81（169 − 80 − 8）→ 81，不被拉回 80', () => {
      expect(getSettingsMenuMaxHeight(169, 80)).toBe(81)
    })

    it('80.9 先捨去為 80（168.9, 80）→ 80', () => {
      expect(getSettingsMenuMaxHeight(168.9, 80)).toBe(80)
    })

    it('79.9 先捨去為 79，再取最小值 80（167.9, 80）→ 80', () => {
      expect(getSettingsMenuMaxHeight(167.9, 80)).toBe(80)
    })

    it('常數之間的關係：底邊 = 最小值 + 保留距離 + CSS bottom 時恰為最小值，多 1 則多 1', () => {
      const atMin = SETTINGS_MENU_MIN_HEIGHT + SETTINGS_MENU_TOP_GAP + 80
      expect(getSettingsMenuMaxHeight(atMin, 80)).toBe(SETTINGS_MENU_MIN_HEIGHT)
      expect(getSettingsMenuMaxHeight(atMin + 1, 80)).toBe(SETTINGS_MENU_MIN_HEIGHT + 1)
      expect(getSettingsMenuMaxHeight(atMin - 1, 80)).toBe(SETTINGS_MENU_MIN_HEIGHT)
    })
  })

  describe('任一參數不是有限數值：回傳 null（不限制）', () => {
    it('(NaN, 80) → null', () => {
      expect(getSettingsMenuMaxHeight(NaN, 80)).toBeNull()
    })

    it('(300, NaN) → null', () => {
      expect(getSettingsMenuMaxHeight(300, NaN)).toBeNull()
    })

    it('(Infinity, 0) → null', () => {
      expect(getSettingsMenuMaxHeight(Infinity, 0)).toBeNull()
    })

    it.each([
      ['底邊為 -Infinity', -Infinity, 80],
      ['CSS bottom 為 Infinity', 300, Infinity],
      ['CSS bottom 為 -Infinity', 300, -Infinity],
      ['兩個都是 NaN', NaN, NaN],
    ])('%s：(%f, %f) → null', (_name, playerBottom, menuBottomOffset) => {
      expect(getSettingsMenuMaxHeight(playerBottom, menuBottomOffset)).toBeNull()
    })

    // 型別上不會發生；契約以「不是有限數值」判斷，不做字串或 null 的轉型
    it.each([
      ['undefined', undefined],
      ['null', null],
      ['數字字串 "300"', '300'],
    ])('底邊為%s → null', (_name, value) => {
      expect(getSettingsMenuMaxHeight(value as unknown as number, 80)).toBeNull()
    })

    it.each([
      ['undefined', undefined],
      ['null', null],
      ['數字字串 "80"', '80'],
    ])('CSS bottom 為%s → null', (_name, value) => {
      expect(getSettingsMenuMaxHeight(300, value as unknown as number)).toBeNull()
    })

    it('回傳的是 null，不是 undefined、0 或最小值', () => {
      const result = getSettingsMenuMaxHeight(NaN, 80)
      expect(result).toBeNull()
      expect(result).not.toBeUndefined()
      expect(result).not.toBe(0)
      expect(result).not.toBe(SETTINGS_MENU_MIN_HEIGHT)
    })
  })

  describe('不變量（以固定格點掃描）', () => {
    // 步長 3.75 與這些 offset 在二進位下都能精確表示，不會有浮點誤差影響捨去
    const bottoms = Array.from({ length: 349 }, (_, i) => -50 + i * 3.75)
    const offsets = [0, 12.5, 50, 80, -10]

    it('結果永遠是不小於 80 的整數', () => {
      for (const offset of offsets) {
        for (const bottom of bottoms) {
          const result = getSettingsMenuMaxHeight(bottom, offset)
          expect(Number.isInteger(result), `(${bottom}, ${offset})`).toBe(true)
          expect(result as number, `(${bottom}, ${offset})`).toBeGreaterThanOrEqual(80)
        }
      }
    })

    it('結果等於 max(80, floor(底邊 − offset − 8))', () => {
      for (const offset of offsets) {
        for (const bottom of bottoms) {
          expect(getSettingsMenuMaxHeight(bottom, offset), `(${bottom}, ${offset})`).toBe(
            Math.max(80, Math.floor(bottom - offset - 8)),
          )
        }
      }
    })

    it('底邊越低（數值越大）上限不會變小；offset 越大上限不會變大', () => {
      for (const offset of offsets) {
        let previous = -Infinity
        for (const bottom of bottoms) {
          const result = getSettingsMenuMaxHeight(bottom, offset) as number
          expect(result, `(${bottom}, ${offset})`).toBeGreaterThanOrEqual(previous)
          previous = result
        }
      }
      for (const bottom of bottoms) {
        let previous = Infinity
        for (const offset of [-10, 0, 12.5, 50, 80]) {
          const result = getSettingsMenuMaxHeight(bottom, offset) as number
          expect(result, `(${bottom}, ${offset})`).toBeLessThanOrEqual(previous)
          previous = result
        }
      }
    })
  })
})
