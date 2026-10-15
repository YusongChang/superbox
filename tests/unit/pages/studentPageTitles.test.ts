import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// 測驗紀錄、我的筆記已不在導覽中，頁面標題改為固定文字；
// 讀原始碼檢查，不匯入頁面（匯入會觸發 middleware）
const read = (file: string) => readFileSync(join(process.cwd(), 'app', 'pages', file), 'utf-8')

/** 靜態 title 屬性（不含 :title 動態綁定） */
const hasStaticTitle = (src: string, title: string) =>
  src.includes(` title="${title}"`) // 前面的空白排除 :title

const PAGES = [
  { file: 'quiz-history.vue', title: '測驗紀錄' },
  { file: 'my-notes.vue', title: '我的筆記' },
]

describe('學員頁面的固定標題', () => {
  describe.each(PAGES)('$file', ({ file, title }) => {
    const src = read(file)

    it(`標題為固定文字 title="${title}"`, () => {
      expect(hasStaticTitle(src, title)).toBe(true)
    })

    it('不再使用 navLabel(', () => {
      expect(src).not.toContain('navLabel(')
    })

    it('不用 :title 動態綁定，且保留 middleware: auth', () => {
      expect(src).not.toMatch(/:title=/)
      expect(src.replace(/\s+/g, '')).toContain("middleware:'auth'")
    })
  })

  describe('偵測器本身（反例）', () => {
    it('動態綁定 :title="navLabel(...)" 不算固定標題', () => {
      const bad = `<StudentAreaPage :title="navLabel('quiz-history')">`
      expect(hasStaticTitle(bad, '測驗紀錄')).toBe(false)
      expect(bad).toContain('navLabel(')
    })

    it('標題文字不符時判定為否', () => {
      expect(hasStaticTitle('<StudentAreaPage title="我的筆記">', '測驗紀錄')).toBe(false)
    })

    it('固定標題的正例', () => {
      expect(hasStaticTitle('<StudentAreaPage title="測驗紀錄">', '測驗紀錄')).toBe(true)
    })
  })
})
