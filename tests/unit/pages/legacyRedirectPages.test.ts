import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// 舊網址頁面只做轉址，定義在 definePageMeta 的 middleware 內；
// 這裡讀原始碼檢查，不匯入頁面（匯入會觸發 middleware 與導頁）
const pagePath = (rel: string) => join(process.cwd(), 'app', 'pages', ...rel.split('/'))
const read = (rel: string) => readFileSync(pagePath(rel), 'utf-8')

/** 去掉空白，讓斷言不受排版（換行、縮排、尾逗號）影響 */
const compact = (src: string) => src.replace(/\s+/g, '')

const LEGACY_PAGES: Array<{ file: string; call: string }> = [
  { file: 'student-area.vue', call: 'studentAreaRedirect(to.query.tab)' },
  { file: 'announcements/index.vue', call: "dialogRedirect('announcements')" },
  { file: 'notifications/index.vue', call: "dialogRedirect('notifications')" },
  { file: 'notifications/[id].vue', call: "dialogRedirect('notifications',to.params.id)" },
]

const NEW_PAGES = [
  'watch-history.vue',
  'favorites.vue',
  'ai-history.vue',
  'quiz-history.vue',
  'my-notes.vue',
  'learning-report.vue',
]

describe('舊網址轉址頁', () => {
  describe.each(LEGACY_PAGES)('$file', ({ file, call }) => {
    const src = read(file)
    const flat = compact(src)

    it('定義 middleware，且陣列的第一項為 auth', () => {
      expect(flat).toMatch(/middleware:\['auth'/)
    })

    it(`第二個 middleware 呼叫 ${call}`, () => {
      expect(flat).toContain(compact(call))
    })

    it('以 navigateTo 轉址並使用 replace: true', () => {
      expect(flat).toContain('navigateTo(')
      expect(flat).toContain('replace:true')
    })

    it('不使用 useBackendApi（不再載入資料）', () => {
      expect(src).not.toContain('useBackendApi')
    })
  })

  it('讀檔本身可用：四個舊頁面的原始碼都非空（避免路徑錯誤使斷言落空）', () => {
    for (const { file } of LEGACY_PAGES) {
      expect(read(file).length).toBeGreaterThan(50)
    }
  })
})

describe('拆分後的學員專區頁面', () => {
  it.each(NEW_PAGES)('%s 含 middleware: \'auth\'', (file) => {
    const src = read(file)
    expect(src.length).toBeGreaterThan(50)
    expect(compact(src)).toContain("middleware:'auth'")
  })
})
