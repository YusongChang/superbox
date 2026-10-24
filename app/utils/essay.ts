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
