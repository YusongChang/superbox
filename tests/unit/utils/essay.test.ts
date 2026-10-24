import { describe, it, expect } from 'vitest'
import {
  ESSAY_MAX_CHARS,
  SCORE_BAND_LABELS,
  countChars,
  hasGrading,
  scoreBand,
  scoreTone,
  statusLabel,
} from '~/utils/essay'
import type { EssaySubmissionStatus } from '~/types/essay'

describe('ESSAY_MAX_CHARS', () => {
  it('上限為 3000 字', () => {
    expect(ESSAY_MAX_CHARS).toBe(3000)
  })
})

describe('countChars', () => {
  it('先 trim 再計字數', () => {
    expect(countChars('  一二三  ')).toBe(3)
  })

  it('空字串與只有空白為 0', () => {
    expect(countChars('')).toBe(0)
    expect(countChars('   \n\t  ')).toBe(0)
  })

  it('全形空白也會被 trim', () => {
    expect(countChars('　一　')).toBe(1)
  })

  it('中間的空白與換行照算', () => {
    expect(countChars('一 二')).toBe(3)
    expect(countChars('一\n二')).toBe(3)
  })

  it('以碼位計算：emoji 算 1 字，不是 2', () => {
    expect(countChars('😀')).toBe(1)
    expect(countChars('😀😀a')).toBe(3)
  })

  it('剛好 3000 字不超過上限，3001 字超過', () => {
    expect(countChars('字'.repeat(ESSAY_MAX_CHARS))).toBe(ESSAY_MAX_CHARS)
    expect(countChars('字'.repeat(ESSAY_MAX_CHARS + 1))).toBe(ESSAY_MAX_CHARS + 1)
    // 3000 個 emoji 以碼位計仍是 3000（以 UTF-16 長度計會是 6000）
    expect(countChars('😀'.repeat(ESSAY_MAX_CHARS))).toBe(ESSAY_MAX_CHARS)
  })

  it('前後有空白時，只有內容計入上限', () => {
    expect(countChars(`  ${'字'.repeat(ESSAY_MAX_CHARS)}  `)).toBe(ESSAY_MAX_CHARS)
  })
})

describe('statusLabel', () => {
  it('grading 為「批改中」', () => {
    expect(statusLabel('grading')).toBe('批改中')
  })

  it('done 為「已完成」', () => {
    expect(statusLabel('done')).toBe('已完成')
  })

  it('failed 為「批改失敗」', () => {
    expect(statusLabel('failed')).toBe('批改失敗')
  })
})

describe('hasGrading', () => {
  const rows = (...statuses: EssaySubmissionStatus[]) => statuses.map((status) => ({ status }))

  it('空陣列為 false', () => {
    expect(hasGrading([])).toBe(false)
  })

  it('有任何一筆批改中就是 true', () => {
    expect(hasGrading(rows('grading'))).toBe(true)
    expect(hasGrading(rows('done', 'grading', 'failed'))).toBe(true)
  })

  it('全部已完成或失敗則為 false', () => {
    expect(hasGrading(rows('done'))).toBe(false)
    expect(hasGrading(rows('done', 'failed', 'done'))).toBe(false)
  })

  it('接受含其他欄位的列（EssaySubmissionSummary）', () => {
    const list = [
      {
        id: 1,
        created_at: '2026-10-24 15:00:00',
        subject_name: '行政學',
        exam_title: 't',
        question_no: 'Q1',
        status: 'grading' as const,
        total_score: null,
        max_score: 100,
      },
    ]
    expect(hasGrading(list)).toBe(true)
  })
})

describe('SCORE_BAND_LABELS', () => {
  it('三個等級的文字固定', () => {
    expect(SCORE_BAND_LABELS).toEqual({
      good: '🌟 表現亮眼，持續保持',
      mid: '👍 穩定進步中，繼續加油',
      low: '💪 持續努力中，進步可期',
    })
  })
})

describe('scoreTone', () => {
  it('80/100 剛好是 good，79/100 是 mid', () => {
    expect(scoreTone(80, 100)).toBe('good')
    expect(scoreTone(79, 100)).toBe('mid')
  })

  it('60/100 剛好是 mid，59/100 是 low', () => {
    expect(scoreTone(60, 100)).toBe('mid')
    expect(scoreTone(59, 100)).toBe('low')
  })

  it('比例以 score / max 計算，不是固定滿分 100：48/60 是 good，47/60 是 mid', () => {
    expect(scoreTone(48, 60)).toBe('good')
    expect(scoreTone(47, 60)).toBe('mid')
    expect(scoreTone(12, 15)).toBe('good')
    expect(scoreTone(9, 15)).toBe('mid')
    expect(scoreTone(8, 15)).toBe('low')
  })

  it('滿分與零分', () => {
    expect(scoreTone(100, 100)).toBe('good')
    expect(scoreTone(0, 100)).toBe('low')
  })

  it('max 為 0 或負數一律是 low', () => {
    expect(scoreTone(0, 0)).toBe('low')
    expect(scoreTone(10, 0)).toBe('low')
    expect(scoreTone(10, -5)).toBe('low')
  })
})

describe('scoreBand', () => {
  it('total 為 null 回傳 null', () => {
    expect(scoreBand(null, 100)).toBeNull()
  })

  it('max 為 0 或負數回傳 null', () => {
    expect(scoreBand(50, 0)).toBeNull()
    expect(scoreBand(50, -1)).toBeNull()
  })

  it('依比例回傳對應等級與文字', () => {
    expect(scoreBand(80, 100)).toEqual({ tone: 'good', label: SCORE_BAND_LABELS.good })
    expect(scoreBand(79, 100)).toEqual({ tone: 'mid', label: SCORE_BAND_LABELS.mid })
    expect(scoreBand(60, 100)).toEqual({ tone: 'mid', label: SCORE_BAND_LABELS.mid })
    expect(scoreBand(59, 100)).toEqual({ tone: 'low', label: SCORE_BAND_LABELS.low })
    expect(scoreBand(48, 60)).toEqual({ tone: 'good', label: '🌟 表現亮眼，持續保持' })
  })

  it('total 為 0 仍有等級（low），不是 null', () => {
    expect(scoreBand(0, 100)).toEqual({ tone: 'low', label: SCORE_BAND_LABELS.low })
  })
})
