import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  expectedWatermarkState,
  inspectWatermark,
  type WatermarkExpectation,
} from '~/composables/useWatermarkGuard'

type Rect = { top: number, left: number, right: number, bottom: number, width: number, height: number }
type StyleObj = Record<string, unknown> & { getPropertyValue: (name: string) => string }

const CONTAINER_RECT: Rect = { top: 0, left: 0, right: 800, bottom: 450, width: 800, height: 450 }
const NODE_RECT: Rect = { top: 20, left: 20, right: 220, bottom: 52, width: 200, height: 32 }

const expected: WatermarkExpectation = {
  text: '王小明',
  allowedColors: ['rgba(255,255,255,0.38)', 'rgba(255,163,3,0.61)'],
}

function nodeStyle(over: Record<string, unknown> = {}): StyleObj {
  return {
    display: 'block',
    visibility: 'visible',
    opacity: '1',
    position: 'absolute',
    zIndex: '999',
    color: 'rgba(255, 255, 255, 0.38)',
    clipPath: 'none',
    filter: 'none',
    fontSize: '24px',
    getPropertyValue: () => '',
    ...over,
  }
}

function ancestorStyle(over: Record<string, unknown> = {}): StyleObj {
  return {
    display: 'block',
    visibility: 'visible',
    opacity: '1',
    getPropertyValue: () => '',
    ...over,
  }
}

interface Opts {
  nodeRect?: Partial<Rect>
  containerRect?: Partial<Rect>
  node?: Record<string, unknown>
  wrapper?: Record<string, unknown>
  container?: Record<string, unknown>
  text?: string
}

function setup(opts: Opts = {}) {
  const container = document.createElement('div')
  const wrapper = document.createElement('div')
  const node = document.createElement('div')
  node.textContent = opts.text ?? '王小明'
  wrapper.appendChild(node)
  container.appendChild(wrapper)
  document.body.appendChild(container)

  vi.spyOn(container, 'getBoundingClientRect')
    .mockReturnValue({ ...CONTAINER_RECT, ...opts.containerRect } as DOMRect)
  vi.spyOn(node, 'getBoundingClientRect')
    .mockReturnValue({ ...NODE_RECT, ...opts.nodeRect } as DOMRect)

  const styles = new Map<Element, StyleObj>()
  styles.set(node, nodeStyle(opts.node))
  styles.set(wrapper, ancestorStyle(opts.wrapper))
  styles.set(container, ancestorStyle(opts.container))
  const fallback = ancestorStyle()
  vi.spyOn(window, 'getComputedStyle').mockImplementation(
    ((el: Element) => styles.get(el) ?? fallback) as unknown as typeof window.getComputedStyle,
  )
  return { container, wrapper, node }
}

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('inspectWatermark', () => {
  it('全部預設時回傳 null', () => {
    const { node, container } = setup()
    expect(inspectWatermark(node, container, expected)).toBeNull()
  })

  it('高亮顏色 rgba(255, 163, 3, 0.61) 回傳 null', () => {
    const { node, container } = setup({ node: { color: 'rgba(255, 163, 3, 0.61)' } })
    expect(inspectWatermark(node, container, expected)).toBeNull()
  })

  it('node 為 null 時回傳 missing', () => {
    const { container } = setup()
    expect(inspectWatermark(null, container, expected)).toBe('missing')
  })

  it('node 未掛入 DOM（isConnected 為 false）時回傳 missing', () => {
    const { container } = setup()
    const detached = document.createElement('div')
    detached.textContent = '王小明'
    expect(detached.isConnected).toBe(false)
    expect(inspectWatermark(detached, container, expected)).toBe('missing')
  })

  it('容器寬高皆為 0（尚未排版）時回傳 null', () => {
    const { node, container } = setup({
      containerRect: { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 },
    })
    expect(inspectWatermark(node, container, expected)).toBeNull()
  })

  it('node display:none 回傳 hidden', () => {
    const { node, container } = setup({ node: { display: 'none' } })
    expect(inspectWatermark(node, container, expected)).toBe('hidden')
  })

  it('祖先 wrapper opacity 0.05 回傳 hidden', () => {
    const { node, container } = setup({ wrapper: { opacity: '0.05' } })
    expect(inspectWatermark(node, container, expected)).toBe('hidden')
  })

  it('祖先 wrapper visibility:hidden 回傳 hidden', () => {
    const { node, container } = setup({ wrapper: { visibility: 'hidden' } })
    expect(inspectWatermark(node, container, expected)).toBe('hidden')
  })

  it('position:fixed 回傳 position', () => {
    const { node, container } = setup({ node: { position: 'fixed' } })
    expect(inspectWatermark(node, container, expected)).toBe('position')
  })

  it('zIndex -1 回傳 position', () => {
    const { node, container } = setup({ node: { zIndex: '-1' } })
    expect(inspectWatermark(node, container, expected)).toBe('position')
  })

  it('zIndex auto 回傳 null', () => {
    const { node, container } = setup({ node: { zIndex: 'auto' } })
    expect(inspectWatermark(node, container, expected)).toBeNull()
  })

  it('文字為空回傳 text', () => {
    const { node, container } = setup({ text: '' })
    expect(inspectWatermark(node, container, expected)).toBe('text')
  })

  it('文字前後有空白仍視為相符，回傳 null', () => {
    const { node, container } = setup({ text: '  王小明  ' })
    expect(inspectWatermark(node, container, expected)).toBeNull()
  })

  it('顏色 rgba(0, 0, 0, 0) 回傳 color', () => {
    const { node, container } = setup({ node: { color: 'rgba(0, 0, 0, 0)' } })
    expect(inspectWatermark(node, container, expected)).toBe('color')
  })

  it('-webkit-text-fill-color 為 transparent 回傳 fill', () => {
    const { node, container } = setup({
      node: {
        getPropertyValue: (n: string) => (n === '-webkit-text-fill-color' ? 'transparent' : ''),
      },
    })
    expect(inspectWatermark(node, container, expected)).toBe('fill')
  })

  it('-webkit-text-fill-color 與 color 相同回傳 null', () => {
    const { node, container } = setup({
      node: {
        getPropertyValue: (n: string) =>
          n === '-webkit-text-fill-color' ? 'rgba(255, 255, 255, 0.38)' : '',
      },
    })
    expect(inspectWatermark(node, container, expected)).toBeNull()
  })

  it('clipPath inset(100%) 回傳 clipped', () => {
    const { node, container } = setup({ node: { clipPath: 'inset(100%)' } })
    expect(inspectWatermark(node, container, expected)).toBe('clipped')
  })

  it('filter opacity(0) 回傳 filtered', () => {
    const { node, container } = setup({ node: { filter: 'opacity(0)' } })
    expect(inspectWatermark(node, container, expected)).toBe('filtered')
  })

  it('fontSize 4px 回傳 too-small', () => {
    const { node, container } = setup({ node: { fontSize: '4px' } })
    expect(inspectWatermark(node, container, expected)).toBe('too-small')
  })

  it('node rect 寬 5 高 2（模擬 scale(0.02)）回傳 too-small', () => {
    const { node, container } = setup({
      nodeRect: { left: 20, top: 20, right: 25, bottom: 22, width: 5, height: 2 },
    })
    expect(inspectWatermark(node, container, expected)).toBe('too-small')
  })

  it('node rect left -100 / right 100 回傳 out-of-bounds', () => {
    const { node, container } = setup({ nodeRect: { left: -100, right: 100 } })
    expect(inspectWatermark(node, container, expected)).toBe('out-of-bounds')
  })

  it('超出右邊界 15px 在 20px 容許內，回傳 null', () => {
    const { node, container } = setup({ nodeRect: { right: 815 } })
    expect(inspectWatermark(node, container, expected)).toBeNull()
  })

  it('display:none 且文字為空時，hidden 優先於 text', () => {
    const { node, container } = setup({ node: { display: 'none' }, text: '' })
    expect(inspectWatermark(node, container, expected)).toBe('hidden')
  })

  it('容器本身 visibility:hidden 回傳 hidden（祖先含容器）', () => {
    const { node, container } = setup({ container: { visibility: 'hidden' } })
    expect(inspectWatermark(node, container, expected)).toBe('hidden')
  })

  describe('檢查優先順序（同時有兩種異常時取高優先者）', () => {
    it('position 優先於 text', () => {
      const { node, container } = setup({ node: { position: 'fixed' }, text: '' })
      expect(inspectWatermark(node, container, expected)).toBe('position')
    })

    it('text 優先於 color', () => {
      const { node, container } = setup({ text: '', node: { color: 'rgba(0, 0, 0, 0)' } })
      expect(inspectWatermark(node, container, expected)).toBe('text')
    })

    it('color 優先於 fill', () => {
      const { node, container } = setup({
        node: {
          color: 'rgba(0, 0, 0, 0)',
          getPropertyValue: (n: string) => (n === '-webkit-text-fill-color' ? 'transparent' : ''),
        },
      })
      expect(inspectWatermark(node, container, expected)).toBe('color')
    })

    it('fill 優先於 clipped', () => {
      const { node, container } = setup({
        node: {
          clipPath: 'inset(100%)',
          getPropertyValue: (n: string) => (n === '-webkit-text-fill-color' ? 'transparent' : ''),
        },
      })
      expect(inspectWatermark(node, container, expected)).toBe('fill')
    })

    it('clipped 優先於 filtered', () => {
      const { node, container } = setup({ node: { clipPath: 'inset(100%)', filter: 'opacity(0)' } })
      expect(inspectWatermark(node, container, expected)).toBe('clipped')
    })

    it('filtered 優先於 too-small', () => {
      const { node, container } = setup({ node: { filter: 'opacity(0)', fontSize: '4px' } })
      expect(inspectWatermark(node, container, expected)).toBe('filtered')
    })

    it('too-small 優先於 out-of-bounds', () => {
      const { node, container } = setup({
        node: { fontSize: '4px' },
        nodeRect: { left: -100, right: -95, width: 5, height: 2 },
      })
      expect(inspectWatermark(node, container, expected)).toBe('too-small')
    })
  })
})

describe('expectedWatermarkState', () => {
  const show = 180000
  const hide = 600000
  const grace = 2000
  const start = 1_000_000
  const at = (delta: number) => expectedWatermarkState(start, start + delta, show, hide, grace)

  it.each([
    [0, 'uncertain'],
    [1999, 'uncertain'],
    [2000, 'visible'],
    [90000, 'visible'],
    [178001, 'uncertain'],
    [182000, 'hidden'],
    [500000, 'hidden'],
    [778001, 'uncertain'],
    [780000 + 90000, 'visible'],
    [-5000, 'uncertain'],
  ])('now - start = %i 回傳 %s', (delta, phase) => {
    expect(at(delta)).toBe(phase)
  })
})
