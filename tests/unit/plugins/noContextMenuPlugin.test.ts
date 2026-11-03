import { describe, it, expect, vi, afterEach } from 'vitest'

/*
 * 全站封鎖右鍵（plugins/no-context-menu.client.ts）：
 * 頁面上任何元素的 contextmenu 都被攔下（preventDefault），輸入欄位除外，以免影響貼上；
 * 只攔預設動作、不停止冒泡。外掛在 Nuxt 測試環境啟動時就註冊在 document 上。
 */
const added: Element[] = []

const attach = <T extends Element>(el: T): T => {
  document.body.appendChild(el)
  added.push(el)
  return el
}

const fireContextMenu = (target: Element) => {
  const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
  target.dispatchEvent(event)
  return event
}

describe('全站封鎖右鍵', () => {
  afterEach(() => {
    added.splice(0).forEach(el => el.remove())
  })

  it('頁面上一般元素被攔截', () => {
    const span = document.createElement('span')
    attach(document.createElement('div')).appendChild(span)
    expect(fireContextMenu(span).defaultPrevented).toBe(true)
  })

  it.each([
    ['img', () => document.createElement('img')],
    ['a', () => {
      const a = document.createElement('a')
      a.href = '/courses/1/1'
      return a
    }],
    ['video', () => document.createElement('video')],
  ])('%s 被攔截', (_name, create) => {
    expect(fireContextMenu(attach(create())).defaultPrevented).toBe(true)
  })

  it.each([
    ['input', () => document.createElement('input')],
    ['textarea', () => document.createElement('textarea')],
    ['select', () => document.createElement('select')],
    ['[contenteditable]', () => {
      const el = document.createElement('div')
      el.setAttribute('contenteditable', 'true')
      return el
    }],
  ])('%s 不攔截', (_name, create) => {
    expect(fireContextMenu(attach(create())).defaultPrevented).toBe(false)
  })

  it('contenteditable 內的子元素不攔截', () => {
    const editable = attach(document.createElement('div'))
    editable.setAttribute('contenteditable', 'true')
    const inner = document.createElement('b')
    editable.appendChild(inner)
    expect(fireContextMenu(inner).defaultPrevented).toBe(false)
  })

  it('contenteditable="false" 的元素被攔截', () => {
    const el = attach(document.createElement('div'))
    el.setAttribute('contenteditable', 'false')
    expect(fireContextMenu(el).defaultPrevented).toBe(true)
  })

  it('不停止冒泡：window 上的監聽仍收到事件', () => {
    const onWindow = vi.fn()
    window.addEventListener('contextmenu', onWindow)
    try {
      expect(fireContextMenu(attach(document.createElement('div'))).defaultPrevented).toBe(true)
      expect(onWindow).toHaveBeenCalledTimes(1)
    } finally {
      window.removeEventListener('contextmenu', onWindow)
    }
  })
})
