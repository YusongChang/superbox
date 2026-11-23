import { describe, it, expect } from 'vitest'
import {
  DURATION_BATCH_SIZE,
  calculateWatchProgress,
  formatDuration,
  formatLessonMinutes,
  formatTotalDuration,
  isDurationMismatch,
  isValidVideoCode,
  minutesToSeconds,
  parseDurationResponse,
  playerDurationToSeconds,
  prepareDurationBatches,
  progressDenominatorSec,
  resolveVideoDurationSec,
  totalLengthForSave
} from '~/utils/videoDuration'

describe('minutesToSeconds', () => {
  it('分鐘換成四捨五入的整數秒', () => {
    expect(minutesToSeconds(45.5)).toBe(2730)
    expect(minutesToSeconds(2.08)).toBe(125)
    expect(minutesToSeconds(0.01)).toBe(1) // 0.6 秒 → 1
  })

  it('字串數字也能換算；0、負數、NaN、非數字一律為未知（0）', () => {
    expect(minutesToSeconds('30')).toBe(1800)
    for (const bad of [0, -1, NaN, Infinity, null, undefined, 'abc']) {
      expect(minutesToSeconds(bad)).toBe(0)
    }
  })
})

describe('playerDurationToSeconds', () => {
  it('無條件捨去成整數秒；NaN、Infinity、0 為未知', () => {
    expect(playerDurationToSeconds(1800.9)).toBe(1800)
    expect(playerDurationToSeconds(NaN)).toBe(0)
    expect(playerDurationToSeconds(Infinity)).toBe(0)
    expect(playerDurationToSeconds(0)).toBe(0)
    expect(playerDurationToSeconds(undefined)).toBe(0)
  })
})

describe('isValidVideoCode / prepareDurationBatches', () => {
  it('只接受 1～64 個英數字', () => {
    expect(isValidVideoCode('B5B001C0D9D602E226B01A03000')).toBe(true)
    expect(isValidVideoCode('a'.repeat(64))).toBe(true)
    expect(isValidVideoCode('a'.repeat(65))).toBe(false)
    for (const bad of ['', 'abc-1', 'a b', 'a.mp4', 'B5B001;SELECT 1', 123, null, undefined]) {
      expect(isValidVideoCode(bad)).toBe(false)
    }
  })

  it('去重並排除格式不符的編碼，保留第一次出現的順序', () => {
    expect(prepareDurationBatches(['B', 'A', 'B', 'bad-code', '', 'C'])).toEqual([['B', 'A', 'C']])
  })

  it('沒有合格編碼時不產生任何批次', () => {
    expect(prepareDurationBatches([])).toEqual([])
    expect(prepareDurationBatches(['x y', 'a.b'])).toEqual([])
  })

  it('每 100 筆切成一批', () => {
    const codes = Array.from({ length: 250 }, (_, i) => `V${i}`)
    const batches = prepareDurationBatches(codes)
    expect(DURATION_BATCH_SIZE).toBe(100)
    expect(batches.map(b => b.length)).toEqual([100, 100, 50])
    expect(batches.flat()).toEqual(codes)
  })

  it('剛好 100 筆只有一批', () => {
    const codes = Array.from({ length: 100 }, (_, i) => `V${i}`)
    expect(prepareDurationBatches(codes).length).toBe(1)
  })
})

describe('parseDurationResponse', () => {
  it('依 video_code 對應，順序不影響結果；0（查無資料）不放進結果', () => {
    const parsed = parseDurationResponse({
      success: true,
      data: [
        { video_code: 'B', duration_min: 30.25 },
        { video_code: 'A', duration_min: 45.5 },
        { video_code: 'NOTEXIST000', duration_min: 0 }
      ]
    })
    expect(parsed).toEqual(new Map([['B', 1815], ['A', 2730]]))
  })

  it('不檢查 success 或 error_code，只看 data', () => {
    expect(parseDurationResponse({ error_code: 0, data: [{ video_code: 'A', duration_min: 1 }] })).toEqual(new Map([['A', 60]]))
    expect(parseDurationResponse({ data: [] })).toEqual(new Map())
  })

  it('格式不符一律回傳 null', () => {
    for (const bad of [null, undefined, 'x', {}, { data: null }, { data: {} }, { data: [{ video_code: 'A' }] }, { data: [{ duration_min: 1 }] }, { data: [null] }]) {
      expect(parseDurationResponse(bad)).toBeNull()
    }
  })
})

describe('resolveVideoDurationSec / isDurationMismatch', () => {
  it('只有 API：用 API；只有播放器：用播放器；都沒有：0', () => {
    expect(resolveVideoDurationSec(2730, undefined)).toBe(2730)
    expect(resolveVideoDurationSec(0, 1800)).toBe(1800)
    expect(resolveVideoDurationSec(undefined, 1800)).toBe(1800)
    expect(resolveVideoDurationSec(undefined, undefined)).toBe(0)
    expect(resolveVideoDurationSec(0, 0)).toBe(0)
  })

  it('兩者相差 5 秒以內用 API；超過 5 秒用播放器', () => {
    expect(resolveVideoDurationSec(1800, 1805)).toBe(1800)
    expect(resolveVideoDurationSec(1800, 1795)).toBe(1800)
    expect(resolveVideoDurationSec(1800, 1806)).toBe(1806)
    expect(resolveVideoDurationSec(2730, 1800)).toBe(1800)
  })

  it('isDurationMismatch 只在兩者都有值且差距超過門檻時成立', () => {
    expect(isDurationMismatch(1800, 1806)).toBe(true)
    expect(isDurationMismatch(1800, 1805)).toBe(false)
    expect(isDurationMismatch(undefined, 1806)).toBe(false)
    expect(isDurationMismatch(1800, 0)).toBe(false)
  })
})

describe('formatLessonMinutes', () => {
  it('尚未取得（undefined）留空', () => {
    expect(formatLessonMinutes(undefined)).toBe('')
  })

  it('長度未知顯示 0分鐘', () => {
    expect(formatLessonMinutes(0)).toBe('0分鐘')
    expect(formatLessonMinutes(NaN)).toBe('0分鐘')
  })

  it('四捨五入到分鐘，但有長度的影片至少顯示 1分鐘', () => {
    expect(formatLessonMinutes(2730)).toBe('46分鐘') // 45.5 → 46
    expect(formatLessonMinutes(1800)).toBe('30分鐘')
    expect(formatLessonMinutes(20)).toBe('1分鐘')
    expect(formatLessonMinutes(1)).toBe('1分鐘')
  })
})

describe('formatTotalDuration', () => {
  it('秒數加總後無條件捨去到分', () => {
    expect(formatTotalDuration(0)).toBe('0分鐘')
    expect(formatTotalDuration(59)).toBe('0分鐘')
    expect(formatTotalDuration(2730 + 1815)).toBe('1小時15分') // 4545 秒 = 75.75 分
    expect(formatTotalDuration(2700)).toBe('45分鐘')
    expect(formatTotalDuration(7500)).toBe('2小時5分')
    expect(formatTotalDuration(3600)).toBe('1小時0分')
  })

  it('非數字視為 0', () => {
    expect(formatTotalDuration(NaN)).toBe('0分鐘')
    expect(formatTotalDuration(-5)).toBe('0分鐘')
  })
})

describe('formatDuration（學員專區）', () => {
  it('秒轉為 小時 分 秒；未知顯示 0秒', () => {
    expect(formatDuration(0)).toBe('0秒')
    expect(formatDuration(45)).toBe('45秒')
    expect(formatDuration(125)).toBe('2分5秒')
    expect(formatDuration(3600)).toBe('1小時')
    expect(formatDuration(3725)).toBe('1小時2分5秒')
    expect(formatDuration(NaN)).toBe('0秒')
  })
})

describe('calculateWatchProgress', () => {
  it('一般進度；>= 95% 視為 100%；不超過 100', () => {
    expect(calculateWatchProgress(50, 100)).toBe(50)
    expect(calculateWatchProgress(95, 100)).toBe(100)
    expect(calculateWatchProgress(500, 100)).toBe(100)
  })

  it('長度未知（0、1 秒以下、NaN）一律 0%，不會因為存了 1 而變成已看完', () => {
    expect(calculateWatchProgress(500, 0)).toBe(0)
    expect(calculateWatchProgress(500, 1)).toBe(0)
    expect(calculateWatchProgress(500, NaN)).toBe(0)
    expect(calculateWatchProgress(500, 2)).toBe(100)
  })
})

describe('progressDenominatorSec / totalLengthForSave', () => {
  it('影片長度優先；沒有才用播放紀錄的 total_length（需大於 1）；都沒有為 0', () => {
    expect(progressDenominatorSec(125, 120)).toBe(125)
    expect(progressDenominatorSec(0, 120)).toBe(120)
    expect(progressDenominatorSec(undefined, 120)).toBe(120)
    expect(progressDenominatorSec(0, 1)).toBe(0)
    expect(progressDenominatorSec(undefined, undefined)).toBe(0)
  })

  it('儲存時長度未知至少傳 1', () => {
    expect(totalLengthForSave(2730)).toBe(2730)
    expect(totalLengthForSave(0)).toBe(1)
    expect(totalLengthForSave(undefined)).toBe(1)
  })
})
