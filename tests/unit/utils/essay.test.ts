import { describe, it, expect } from 'vitest'
import { ESSAY_MAX_CHARS, countChars, statusLabel, hasGrading } from '~/utils/essay'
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
