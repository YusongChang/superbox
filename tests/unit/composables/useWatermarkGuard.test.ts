import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  expectedWatermarkState,
  inspectWatermark,
  randomHideMs,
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

describe('inspectWatermark 契約修訂 R1', () => {
  const fillOf = (v: string) => ({
    getPropertyValue: (n: string) => (n === '-webkit-text-fill-color' ? v : ''),
  })
  const NARROW = { left: 0, top: 0, right: 360, bottom: 203, width: 360, height: 203 }
  const run = (opts: Opts) => {
    const { node, container } = setup(opts)
    return inspectWatermark(node, container, expected)
  }

  it('R1-1 node opacity 0.3 回傳 hidden', () => {
    expect(run({ node: { opacity: '0.3' } })).toBe('hidden')
  })
  it('R1-2 node opacity 0.5 回傳 null', () => {
    expect(run({ node: { opacity: '0.5' } })).toBeNull()
  })
  it('R1-3 祖先 wrapper opacity 0.4 回傳 hidden', () => {
    expect(run({ wrapper: { opacity: '0.4' } })).toBe('hidden')
  })
  it('R1-4 Dark Reader 類調色 rgba(232, 230, 227, 0.38) 回傳 null', () => {
    expect(run({ node: { color: 'rgba(232, 230, 227, 0.38)' } })).toBeNull()
  })
  it('R1-5 rgb(255, 255, 255)（alpha 1）回傳 null', () => {
    expect(run({ node: { color: 'rgb(255, 255, 255)' } })).toBeNull()
  })
  it('R1-6 alpha 0.1 回傳 color', () => {
    expect(run({ node: { color: 'rgba(255, 255, 255, 0.1)' } })).toBe('color')
  })
  it('R1-7 偏離允許色 rgba(0, 0, 255, 0.38) 回傳 color', () => {
    expect(run({ node: { color: 'rgba(0, 0, 255, 0.38)' } })).toBe('color')
  })
  it('R1-8 空白/斜線語法 rgb(255 255 255 / 0.38) 回傳 null', () => {
    expect(run({ node: { color: 'rgb(255 255 255 / 0.38)' } })).toBeNull()
  })
  it('R1-9 無法解析的顏色回傳 color', () => {
    expect(run({ node: { color: 'not-a-color' } })).toBe('color')
  })
  it('R1-10 fill rgba(240, 240, 240, 0.4) 回傳 null', () => {
    expect(run({ node: fillOf('rgba(240, 240, 240, 0.4)') })).toBeNull()
  })
  it('R1-11 fill currentcolor 回傳 null', () => {
    expect(run({ node: fillOf('currentcolor') })).toBeNull()
  })
  it('R1-12 fill alpha 0.05 回傳 fill', () => {
    expect(run({ node: fillOf('rgba(255, 255, 255, 0.05)') })).toBe('fill')
  })
  it('R1-13 overflow hidden 回傳 clipped', () => {
    expect(run({ node: { overflow: 'hidden' } })).toBe('clipped')
  })
  it('R1-14 overflowX clip 回傳 clipped', () => {
    expect(run({ node: { overflowX: 'clip' } })).toBe('clipped')
  })
  it('R1-15 overflow 三者皆 visible 回傳 null', () => {
    expect(run({ node: { overflow: 'visible', overflowX: 'visible', overflowY: 'visible' } })).toBeNull()
  })
  it('R1-16 textIndent -9999px 回傳 clipped', () => {
    expect(run({ node: { textIndent: '-9999px' } })).toBe('clipped')
  })
  it('R1-17 textIndent 0px 回傳 null', () => {
    expect(run({ node: { textIndent: '0px' } })).toBeNull()
  })
  it('R1-18 窄容器內可見比例 0.4 回傳 out-of-bounds', () => {
    expect(run({
      containerRect: NARROW,
      nodeRect: { left: 300, top: 20, right: 450, bottom: 52, width: 150, height: 32 },
    })).toBe('out-of-bounds')
  })
  it('R1-19 窄容器內可見比例約 0.93 回傳 null', () => {
    expect(run({
      containerRect: NARROW,
      nodeRect: { left: 220, top: 20, right: 370, bottom: 52, width: 150, height: 32 },
    })).toBeNull()
  })
  it('R1-20 窄容器內可見比例約 0.72 回傳 out-of-bounds', () => {
    expect(run({
      containerRect: NARROW,
      nodeRect: { left: 250, top: 180, right: 400, bottom: 212, width: 150, height: 32 },
    })).toBe('out-of-bounds')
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

describe('randomHideMs', () => {
  const MIN = 6 * 60 * 1000
  const MAX = 10 * 60 * 1000

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('多次呼叫皆回傳落在 [min, max] 內的整數', () => {
    for (let i = 0; i < 1000; i++) {
      const v = randomHideMs(MIN, MAX)
      expect(Number.isInteger(v)).toBe(true)
      expect(v).toBeGreaterThanOrEqual(MIN)
      expect(v).toBeLessThanOrEqual(MAX)
    }
  })

  it('Math.random 為 0 時回傳下界', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    expect(randomHideMs(MIN, MAX)).toBe(MIN)
  })

  it('Math.random 趨近 1 時回傳上界（含上端點）', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.999999)
    expect(randomHideMs(MIN, MAX)).toBe(MAX)
  })

  it('min === max 時恆回傳該值', () => {
    for (const r of [0, 0.5, 0.999999]) {
      vi.spyOn(Math, 'random').mockReturnValue(r)
      expect(randomHideMs(5000, 5000)).toBe(5000)
      vi.restoreAllMocks()
    }
  })
})
