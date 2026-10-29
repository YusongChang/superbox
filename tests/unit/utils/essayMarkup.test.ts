import { describe, it, expect } from 'vitest'
import { buildAnswerSegments } from '~/utils/essayMarkup'
import type { EssayAnswerEdit } from '~/types/essay'

// code point 位移：0 😀、1 甲、2 乙、3 丙、4 丁、5 。、6 \n、7 第、8 二、9 行、10 戊、11 己、12 庚、13 。
const ANSWER = '😀甲乙丙丁。\n第二行戊己庚。'

function edit(
  type: EssayAnswerEdit['type'],
  start: number,
  length: number,
  quote: string,
  text = '',
  reason = '理由',
): EssayAnswerEdit {
  return { type, start, length, quote, text, reason }
}

describe('buildAnswerSegments', () => {
  it('三種修改依位置編號並切段', () => {
    // 故意亂序
    const edits = [
      edit('rewrite', 2, 2, '乙丙', '乙和丙', '改寫的理由'),
      edit('add', 10, 2, '戊己', '（補充）', '補充的理由'),
      edit('delete', 0, 1, '😀', '', '刪除的理由'),
    ]
    const result = buildAnswerSegments(ANSWER, edits)
    expect(result).not.toBeNull()
    expect(result!.segments).toEqual([
      { kind: 'delete', n: 1, quote: '😀' },
      { kind: 'text', text: '甲' },
      { kind: 'rewrite', n: 2, quote: '乙丙', text: '乙和丙' },
      { kind: 'text', text: '丁。\n第二行戊己' },
      { kind: 'add', n: 3, text: '（補充）' },
      { kind: 'text', text: '庚。' },
    ])
    expect(result!.items).toEqual([
      { n: 1, type: 'delete', reason: '刪除的理由' },
      { n: 2, type: 'rewrite', reason: '改寫的理由' },
      { n: 3, type: 'add', reason: '補充的理由' },
    ])
  })

  it('emoji 之後的位置正確', () => {
    const result = buildAnswerSegments('😀甲乙丙丁。', [edit('rewrite', 3, 2, '丙丁', '丙和丁')])
    expect(result).not.toBeNull()
    expect(result!.segments).toEqual([
      { kind: 'text', text: '😀甲乙' },
      { kind: 'rewrite', n: 1, quote: '丙丁', text: '丙和丁' },
      { kind: 'text', text: '。' },
    ])
    expect(result!.items).toEqual([{ n: 1, type: 'rewrite', reason: '理由' }])
  })

  it('不修改輸入的 edits 陣列', () => {
    const edits = [edit('rewrite', 2, 2, '乙丙', '乙和丙'), edit('delete', 0, 1, '😀')]
    const copy = JSON.parse(JSON.stringify(edits))
    buildAnswerSegments(ANSWER, edits)
    expect(edits).toEqual(copy)
  })

  describe('開頭、結尾與緊鄰的修改', () => {
    it('start 0、緊接的下一處、結尾 add 都在，沒有空的 text 段', () => {
      const result = buildAnswerSegments('甲乙丙丁戊', [
        edit('delete', 0, 1, '甲'),
        edit('rewrite', 1, 2, '乙丙', '乙和丙'),
        edit('add', 3, 2, '丁戊', '（結尾補充）'),
      ])
      expect(result).not.toBeNull()
      expect(result!.segments).toEqual([
        { kind: 'delete', n: 1, quote: '甲' },
        { kind: 'rewrite', n: 2, quote: '乙丙', text: '乙和丙' },
        { kind: 'text', text: '丁戊' },
        { kind: 'add', n: 3, text: '（結尾補充）' },
      ])
      for (const seg of result!.segments) {
        if (seg.kind === 'text') expect(seg.text).not.toBe('')
      }
    })

    it('兩處緊鄰的刪除之間沒有 text 段', () => {
      const result = buildAnswerSegments('甲乙丙', [edit('delete', 1, 1, '乙'), edit('delete', 0, 1, '甲')])
      expect(result!.segments).toEqual([
        { kind: 'delete', n: 1, quote: '甲' },
        { kind: 'delete', n: 2, quote: '乙' },
        { kind: 'text', text: '丙' },
      ])
    })

    it('修改涵蓋整份作答時只有該段', () => {
      const result = buildAnswerSegments('甲乙', [edit('rewrite', 0, 2, '甲乙', '丙丁')])
      expect(result!.segments).toEqual([{ kind: 'rewrite', n: 1, quote: '甲乙', text: '丙丁' }])
    })

    it('add 在作答最後一個字之後，其後沒有空的 text 段', () => {
      const result = buildAnswerSegments('甲乙', [edit('add', 0, 2, '甲乙', '丙')])
      expect(result!.segments).toEqual([
        { kind: 'text', text: '甲乙' },
        { kind: 'add', n: 1, text: '丙' },
      ])
    })
  })

  describe('位移與 quote 不符、超界、重疊的項目被丟掉', () => {
    const base = '甲乙丙丁戊己庚辛'

    it('丟掉無效項目後，其餘項目照常編號（編號連續）', () => {
      const result = buildAnswerSegments(base, [
        edit('delete', 0, 1, '甲'), // 有效
        edit('delete', 2, 1, '丁'), // quote 與該位置不符
        edit('delete', 7, 2, '辛X'), // 超界
        edit('delete', -1, 1, '甲'), // 負的位移
        edit('rewrite', 4, 1, '戊', '五'), // 有效
        edit('add', 6, 1, '庚', '（補）', '補充'), // 有效
      ])
      expect(result).not.toBeNull()
      expect(result!.items.map((i) => i.n)).toEqual([1, 2, 3])
      expect(result!.items.map((i) => i.type)).toEqual(['delete', 'rewrite', 'add'])
      expect(result!.segments).toEqual([
        { kind: 'delete', n: 1, quote: '甲' },
        { kind: 'text', text: '乙丙丁' },
        { kind: 'rewrite', n: 2, quote: '戊', text: '五' },
        { kind: 'text', text: '己庚' },
        { kind: 'add', n: 3, text: '（補）' },
        { kind: 'text', text: '辛' },
      ])
    })

    it('與前一個接受者重疊的項目被丟掉，編號仍連續', () => {
      const result = buildAnswerSegments(base, [
        edit('rewrite', 1, 3, '乙丙丁', 'X', '第一'),
        edit('delete', 2, 1, '丙', '', '重疊'), // 落在前一處之內
        edit('delete', 3, 2, '丁戊', '', '部分重疊'), // 與前一處尾端重疊
        edit('delete', 4, 1, '戊', '', '第二'), // 緊接前一處，不重疊
      ])
      expect(result!.items).toEqual([
        { n: 1, type: 'rewrite', reason: '第一' },
        { n: 2, type: 'delete', reason: '第二' },
      ])
      expect(result!.segments).toEqual([
        { kind: 'text', text: '甲' },
        { kind: 'rewrite', n: 1, quote: '乙丙丁', text: 'X' },
        { kind: 'delete', n: 2, quote: '戊' },
        { kind: 'text', text: '己庚辛' },
      ])
    })

    it('同一個 start 保留先出現者', () => {
      const result = buildAnswerSegments(base, [
        edit('delete', 1, 1, '乙', '', '先出現'),
        edit('rewrite', 1, 2, '乙丙', 'X', '後出現'),
      ])
      expect(result!.items).toEqual([{ n: 1, type: 'delete', reason: '先出現' }])
      expect(result!.segments).toEqual([
        { kind: 'text', text: '甲' },
        { kind: 'delete', n: 1, quote: '乙' },
        { kind: 'text', text: '丙丁戊己庚辛' },
      ])
    })

    it('超界：start + length 剛好等於字數可接受，多 1 則丟掉', () => {
      const ok = buildAnswerSegments(base, [edit('delete', 6, 2, '庚辛')])
      expect(ok!.segments).toEqual([
        { kind: 'text', text: '甲乙丙丁戊己' },
        { kind: 'delete', n: 1, quote: '庚辛' },
      ])
      const over = buildAnswerSegments(base, [
        edit('delete', 7, 2, '辛X'),
        edit('delete', 8, 1, ''), // length 0 且超界
      ])
      expect(over).toBeNull()
    })

    it('length 小於 1 的項目被丟掉', () => {
      const result = buildAnswerSegments(base, [
        edit('delete', 1, 0, ''),
        edit('delete', 2, 1, '丙'),
      ])
      expect(result!.items).toEqual([{ n: 1, type: 'delete', reason: '理由' }])
    })

    it('type 不合法的項目被丟掉', () => {
      const result = buildAnswerSegments(base, [
        { ...edit('delete', 0, 1, '甲'), type: 'remove' } as unknown,
        edit('delete', 1, 1, '乙'),
      ])
      expect(result!.items).toEqual([{ n: 1, type: 'delete', reason: '理由' }])
    })

    it('text 與 type 不符的項目被丟掉：delete 的 text 要空，add 與 rewrite 的 text 要非空', () => {
      const result = buildAnswerSegments(base, [
        edit('delete', 0, 1, '甲', '不該有字'),
        edit('add', 1, 1, '乙', ''),
        edit('rewrite', 2, 1, '丙', ''),
        edit('delete', 3, 1, '丁'), // 有效
      ])
      expect(result!.items).toEqual([{ n: 1, type: 'delete', reason: '理由' }])
      expect(result!.segments).toEqual([
        { kind: 'text', text: '甲乙丙' },
        { kind: 'delete', n: 1, quote: '丁' },
        { kind: 'text', text: '戊己庚辛' },
      ])
    })

    it('欄位型別不對（非整數、字串位移、非字串 quote）的項目被丟掉', () => {
      const result = buildAnswerSegments(base, [
        { type: 'delete', start: '0', length: 1, quote: '甲', text: '', reason: 'r' },
        { type: 'delete', start: 0.5, length: 1, quote: '甲', text: '', reason: 'r' },
        { type: 'delete', start: 0, length: 1, quote: 1, text: '', reason: 'r' },
        { type: 'delete', start: 0, length: 1, quote: '甲', text: '', reason: 'r' },
      ])
      expect(result!.items).toHaveLength(1)
      expect(result!.segments[0]).toEqual({ kind: 'delete', n: 1, quote: '甲' })
    })

    it('陣列內的 null、數字、字串項目被略過，不影響有效項目', () => {
      const result = buildAnswerSegments(base, [null, 3, 'x', edit('delete', 0, 1, '甲')])
      expect(result!.items).toEqual([{ n: 1, type: 'delete', reason: '理由' }])
    })

    it('quote 以 code point 比對：emoji 的位移與長度不被 UTF-16 索引影響', () => {
      // 用 UTF-16 索引 2 會落在 emoji 中間；用 code point 才是 乙
      const result = buildAnswerSegments('😀甲乙', [edit('delete', 2, 1, '乙')])
      expect(result!.segments).toEqual([
        { kind: 'text', text: '😀甲' },
        { kind: 'delete', n: 1, quote: '乙' },
      ])
    })
  })

  describe('格式不對時回傳 null', () => {
    it.each([
      ['undefined', undefined],
      ['null', null],
      ['字串', 'x'],
      ['數字', 5],
      ['物件', {}],
      ['空陣列', []],
      ['只有 type 的項目', [{ type: 'delete' }]],
    ])('edits 是 %s', (_label, edits) => {
      expect(buildAnswerSegments(ANSWER, edits)).toBeNull()
    })

    it('全部項目都無效', () => {
      expect(
        buildAnswerSegments(ANSWER, [
          edit('delete', 0, 1, '錯'),
          edit('delete', 99, 1, '甲'),
          edit('add', 2, 1, '乙', ''),
        ]),
      ).toBeNull()
    })

    it('作答為空字串時沒有有效項目，回傳 null', () => {
      expect(buildAnswerSegments('', [edit('delete', 0, 1, '甲')])).toBeNull()
    })
  })
})
