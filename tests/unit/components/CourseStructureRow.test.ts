import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import CourseStructure from '~/components/player/CourseStructure.vue'
import type { ApiVideoItem } from '~/types'

const SOURCE = 'app/components/player/CourseStructure.vue'

const videos: ApiVideoItem[] = [
  {
    CourID: 'C1',
    CourName: '第一堂 開始學習',
    VideoFile: 'v1',
    VideoLength: 151,
    VideoPoints: 0,
    progress: 1,
  },
  {
    CourID: 'C2',
    CourName: '第二堂 一段很長很長的課堂名稱用來確認標題不會被任意斷行',
    VideoFile: 'v2',
    VideoLength: 30,
    VideoPoints: 0,
    progress: 100,
  },
]

function mountList() {
  return mount(CourseStructure, {
    props: {
      videos,
      activeVideoFile: 'v1',
      courseTitle: '測試課程',
      globalProgress: 50,
      favoriteIds: [],
    },
  })
}

/** 取出 SFC <style> 中指定選擇器的規則本體（以大括號配對，含巢狀內容） */
function ruleBody(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`)
  if (start < 0) return ''
  let depth = 0
  for (let i = css.indexOf('{', start); i < css.length; i++) {
    if (css[i] === '{') depth++
    if (css[i] === '}' && --depth === 0) return css.slice(css.indexOf('{', start) + 1, i)
  }
  return ''
}

/** 只取規則本體自己的宣告（去掉巢狀區塊） */
function ownDeclarations(body: string): string {
  let out = ''
  let depth = 0
  for (const ch of body) {
    if (ch === '{') depth++
    else if (ch === '}') depth--
    else if (depth === 0) out += ch
  }
  return out
}

describe('CourseStructure 課堂列版面', () => {
  it('每個課堂各有一個 unit-item，標題顯示 CourName', () => {
    const items = mountList().findAll('li.unit-item')
    expect(items).toHaveLength(2)
    videos.forEach((v, i) => {
      expect(items[i]!.find('[data-testid="unit-title"]').text()).toBe(v.CourName)
    })
  })

  it('進度文字格式為「進度 {progress}%」（進度 1 與 100）', () => {
    const items = mountList().findAll('li.unit-item')
    expect(items[0]!.find('[data-testid="unit-progress"]').text()).toBe('進度 1%')
    expect(items[1]!.find('[data-testid="unit-progress"]').text()).toBe('進度 100%')
  })

  it('進度位於 .unit-meta 內，與分鐘數同一行', () => {
    const items = mountList().findAll('li.unit-item')
    for (const item of items) {
      const meta = item.find('.unit-meta')
      expect(meta.exists()).toBe(true)
      expect(meta.find('[data-testid="unit-progress"]').exists()).toBe(true)
    }
  })

  it('.unit-meta 仍保留分鐘數文字', () => {
    const items = mountList().findAll('li.unit-item')
    expect(items[0]!.find('.unit-meta').text()).toContain('151分鐘')
    expect(items[1]!.find('.unit-meta').text()).toContain('30分鐘')
  })

  it('進度不再是 .unit-item 的直接子元素，也沒有直接子層 .unit-progress', () => {
    const items = mountList().findAll('li.unit-item')
    for (const item of items) {
      expect(item.element.querySelector(':scope > .unit-progress')).toBeNull()
      expect(item.element.querySelector(':scope > [data-testid="unit-progress"]')).toBeNull()
    }
  })

  it('每個課堂只有一個進度元素與一個標題元素', () => {
    const items = mountList().findAll('li.unit-item')
    for (const item of items) {
      expect(item.findAll('[data-testid="unit-progress"]')).toHaveLength(1)
      expect(item.findAll('[data-testid="unit-title"]')).toHaveLength(1)
    }
  })
})

describe('CourseStructure 課堂列樣式（靜態檢查原始碼）', () => {
  const sfc = readFileSync(resolve(process.cwd(), SOURCE), 'utf8')
  const css = sfc.slice(sfc.indexOf('<style'))

  it('.unit-title 使用 word-break: keep-all', () => {
    const body = ruleBody(css, '.unit-title')
    expect(body).not.toBe('')
    expect(ownDeclarations(body)).toMatch(/word-break:\s*keep-all\s*;/)
  })

  it('.info 設定 min-width: 0，讓長標題可在 flex 內收縮', () => {
    const body = ruleBody(css, '.info')
    expect(body).not.toBe('')
    expect(ownDeclarations(body)).toMatch(/min-width:\s*0\s*;/)
  })
})
