import type { EssaySubmissionStatus } from '~/types/essay'

/** 作答字數上限（trim 後以 Unicode 字元計） */
export const ESSAY_MAX_CHARS = 3000

/** 作答字數：trim 後以 code point 計算，與後端 mb_strlen 一致（emoji 算 1 字） */
export function countChars(text: string): number {
  return [...text.trim()].length
}

/** 作答紀錄狀態的顯示文字 */
export function statusLabel(status: EssaySubmissionStatus): string {
  switch (status) {
    case 'grading':
      return '批改中'
    case 'done':
      return '已完成'
    case 'failed':
      return '批改失敗'
    default:
      return ''
  }
}

/** 列表中是否還有批改中的紀錄（決定要不要輪詢） */
export function hasGrading(rows: { status: EssaySubmissionStatus }[]): boolean {
  return rows.some((row) => row.status === 'grading')
}

/** 分數所在的等級：高分、中等、仍需努力 */
export type EssayScoreTone = 'good' | 'mid' | 'low'

/** 分數等級與對學生顯示的鼓勵說明 */
export interface EssayScoreBand {
  tone: EssayScoreTone
  label: string
}

/** 各等級的說明文字：用鼓勵的口吻，不使用「不及格」之類的字眼 */
export const SCORE_BAND_LABELS: Record<EssayScoreTone, string> = {
  good: '🌟 表現亮眼，持續保持',
  mid: '👍 穩定進步中，繼續加油',
  low: '💪 持續努力中，進步可期',
}

/** 依得分比例分級：>= 80% 為 good，>= 60% 為 mid，其餘為 low；滿分 <= 0 視為 low */
export function scoreTone(score: number, max: number): EssayScoreTone {
  if (!(max > 0)) return 'low'
  const ratio = score / max
  if (ratio >= 0.8) return 'good'
  if (ratio >= 0.6) return 'mid'
  return 'low'
}

/** 總分的等級與說明；沒有總分或滿分 <= 0 時回傳 null（不顯示等級） */
export function scoreBand(total: number | null, max: number): EssayScoreBand | null {
  if (total === null || !(max > 0)) return null
  const tone = scoreTone(total, max)
  return { tone, label: SCORE_BAND_LABELS[tone] }
}
