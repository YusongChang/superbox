import { describe, it, expect, vi } from 'vitest'
import { initGlobalZoomPrevention } from '~/utils/zoomPrevention'

// 每個測試用全新的 document，避免監聽器互相污染
const freshDoc = () => document.implementation.createHTMLDocument('zoom')

const fire = (doc: Document, type: string, touches?: number) => {
  const event = new Event(type, { bubbles: true, cancelable: true })
  if (touches !== undefined) {
    Object.defineProperty(event, 'touches', { value: new Array(touches).fill({}) })
  }
  doc.body.dispatchEvent(event)
  return event
}

describe('initGlobalZoomPrevention', () => {
  it('body 的 touch-action 設為 manipulation', () => {
    const doc = freshDoc()
    initGlobalZoomPrevention(doc)
    expect(doc.body.style.touchAction).toBe('manipulation')
  })

  it('兩指以上的 touchstart 會被 preventDefault', () => {
    const doc = freshDoc()
    initGlobalZoomPrevention(doc)
    expect(fire(doc, 'touchstart', 2).defaultPrevented).toBe(true)
    expect(fire(doc, 'touchstart', 3).defaultPrevented).toBe(true)
  })

  it('單指 touchstart 不會被擋下', () => {
    const doc = freshDoc()
    initGlobalZoomPrevention(doc)
    expect(fire(doc, 'touchstart', 1).defaultPrevented).toBe(false)
  })

  it('gesturestart 會被 preventDefault', () => {
    const doc = freshDoc()
    initGlobalZoomPrevention(doc)
    expect(fire(doc, 'gesturestart').defaultPrevented).toBe(true)
  })

  it('dblclick 會被 preventDefault', () => {
    const doc = freshDoc()
    initGlobalZoomPrevention(doc)
    expect(fire(doc, 'dblclick').defaultPrevented).toBe(true)
  })

  it('不攔截 touchend：相隔 150ms 的兩次 touchend 都不會被 preventDefault', () => {
    vi.useFakeTimers()
    try {
      const doc = freshDoc()
      initGlobalZoomPrevention(doc)
      const first = fire(doc, 'touchend', 0)
      vi.advanceTimersByTime(150)
      const second = fire(doc, 'touchend', 0)
      expect(first.defaultPrevented).toBe(false)
      expect(second.defaultPrevented).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('不註冊任何 touchend 監聽器', () => {
    const doc = freshDoc()
    const spy = vi.spyOn(doc, 'addEventListener')
    initGlobalZoomPrevention(doc)
    const types = spy.mock.calls.map((c) => c[0])
    expect(types).not.toContain('touchend')
    expect(types).toEqual(expect.arrayContaining(['touchstart', 'gesturestart', 'dblclick']))
  })

  it('touchstart 與 gesturestart 以非 passive 註冊，才能 preventDefault', () => {
    const doc = freshDoc()
    const spy = vi.spyOn(doc, 'addEventListener')
    initGlobalZoomPrevention(doc)
    for (const type of ['touchstart', 'gesturestart']) {
      const call = spy.mock.calls.find((c) => c[0] === type)
      expect(call, type).toBeTruthy()
      expect((call![2] as AddEventListenerOptions).passive).toBe(false)
    }
  })

  it('省略參數時使用全域 document', () => {
    const spy = vi.spyOn(document, 'addEventListener')
    try {
      initGlobalZoomPrevention()
      expect(spy.mock.calls.map((c) => c[0])).not.toContain('touchend')
      expect(document.body.style.touchAction).toBe('manipulation')
    } finally {
      spy.mockRestore()
    }
  })
})
