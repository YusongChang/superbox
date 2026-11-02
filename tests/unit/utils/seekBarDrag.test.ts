import { describe, it, expect, vi, afterEach } from 'vitest'
import videojs from 'video.js'
import { deferSeekWhileDragging } from '~/utils/seekBarDrag'

/*
 * 拖曳進度條：拖曳中進度條跟著滑鼠走，不送出跳轉；放開時只跳轉一次，到放開的位置。
 * 用真的 Video.js 播放器與進度條，只把影片長度與滑鼠位置換成固定值。
 * happy-dom 派送的事件到不了 Video.js 的事件包裝，所以直接呼叫 Video.js 綁在這些事件上的處理函式（handleMouseDown_ 等）。
 */
type Player = ReturnType<typeof videojs>
const players: Player[] = []

const setup = () => {
  const el = document.createElement('video')
  document.body.appendChild(el)
  const player = videojs(el, { enableSmoothSeeking: true })
  players.push(player)
  const progressControl = player.getDescendant('ControlBar', 'ProgressControl') as any
  const seekBar = progressControl.getChild('SeekBar') as any
  vi.spyOn(player, 'duration').mockReturnValue(1000)
  const seeks: number[] = []
  vi.spyOn(player, 'currentTime').mockImplementation(((t?: number) => {
    if (t !== undefined) seeks.push(t)
    return 0
  }) as any)
  let at = 0
  seekBar.calculateDistance = () => at
  const mouse = (type: 'down' | 'move' | 'up', fraction?: number) => {
    if (fraction !== undefined) at = fraction
    const event = new MouseEvent(`mouse${type}`, { button: 0, buttons: type === 'up' ? 0 : 1 })
    if (type === 'down') seekBar.handleMouseDown_(event)
    else if (type === 'move') seekBar.handleMouseMove_(event)
    else seekBar.handleMouseUp_(event)
  }
  return { player, progressControl, seekBar, seeks, mouse }
}

afterEach(() => {
  players.splice(0).forEach(p => p.dispose())
})

describe('seekBarDrag', () => {
  it('拖曳中不跳轉，放開時只跳轉一次到放開的位置', () => {
    const { progressControl, seeks, mouse } = setup()
    deferSeekWhileDragging(progressControl)
    mouse('down', 0.1)
    for (const f of [0.2, 0.3, 0.45, 0.6]) mouse('move', f)
    expect(seeks).toEqual([])
    mouse('up')
    expect(seeks).toEqual([600])
  })

  it('拖曳中進度條跟著滑鼠', () => {
    const { progressControl, seekBar, mouse } = setup()
    deferSeekWhileDragging(progressControl)
    mouse('down', 0.1)
    mouse('move', 0.45)
    expect(seekBar.getPercent()).toBeCloseTo(0.45)
    mouse('up')
  })

  it('單擊進度條：放開時跳轉到點的位置', () => {
    const { progressControl, seeks, mouse } = setup()
    deferSeekWhileDragging(progressControl)
    mouse('down', 0.25)
    mouse('up')
    expect(seeks).toEqual([250])
  })

  it('拖曳中照 Video.js 原本的做法暫停，放開後跳到放開的位置再繼續播放', () => {
    const { progressControl, player, seeks, mouse } = setup()
    deferSeekWhileDragging(progressControl)
    vi.spyOn(player, 'paused').mockReturnValue(false)
    const pause = vi.spyOn(player, 'pause')
    const play = vi.spyOn(player, 'play').mockReturnValue(undefined)
    mouse('down', 0.1)
    mouse('move', 0.5)
    expect(pause).toHaveBeenCalled()
    expect(play).not.toHaveBeenCalled()
    mouse('up')
    expect(seeks).toEqual([500])
    expect(play).toHaveBeenCalledTimes(1)
  })

  it('播放器本來就設成拖曳中不跳轉（Video.js 的手機模式）時，拖曳中照它的做法不暫停', () => {
    const { progressControl, player, seekBar, mouse } = setup()
    seekBar.shouldDisableSeekWhileScrubbing_ = true
    deferSeekWhileDragging(progressControl)
    vi.spyOn(player, 'paused').mockReturnValue(false)
    const pause = vi.spyOn(player, 'pause')
    mouse('down', 0.1)
    mouse('move', 0.5)
    expect(pause).not.toHaveBeenCalled()
    mouse('up')
  })

  it('觸控拖曳被瀏覽器取消（touchcancel）時放棄這次拖曳：不跳轉，照原狀態繼續播放，方向鍵照舊立刻跳轉', () => {
    const { progressControl, player, seekBar, seeks } = setup()
    deferSeekWhileDragging(progressControl)
    vi.spyOn(player, 'paused').mockReturnValue(false)
    const play = vi.spyOn(player, 'play').mockReturnValue(undefined)
    seekBar.calculateDistance = () => 0.2
    seekBar.handleMouseDown_(new Event('touchstart'))
    seekBar.calculateDistance = () => 0.5
    seekBar.handleMouseMove_(new Event('touchmove'))
    document.dispatchEvent(new Event('touchcancel'))
    expect(seeks).toEqual([])
    expect(play).toHaveBeenCalledTimes(1)
    expect(seekBar.hasClass('vjs-sliding')).toBe(false)
    seekBar.handleKeyDown_(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(seeks).toHaveLength(1)
  })

  it('拖曳正常放開後，之後的 touchcancel 不再動到播放', () => {
    const { progressControl, player, seeks, mouse } = setup()
    deferSeekWhileDragging(progressControl)
    vi.spyOn(player, 'paused').mockReturnValue(false)
    const play = vi.spyOn(player, 'play').mockReturnValue(undefined)
    mouse('down', 0.1)
    mouse('move', 0.3)
    mouse('up')
    document.dispatchEvent(new Event('touchcancel'))
    expect(seeks).toEqual([300])
    expect(play).toHaveBeenCalledTimes(1)
  })

  it('從進度條外圍（進度列）開始的觸控拖曳被取消後，在頁面上滑動不會跳轉', async () => {
    const { progressControl, player, seekBar, seeks } = setup()
    deferSeekWhileDragging(progressControl)
    vi.spyOn(player, 'paused').mockReturnValue(false)
    vi.spyOn(player, 'play').mockReturnValue(undefined)
    // 進度列的滑動處理每 30 ms 最多跑一次
    const pastThrottle = () => new Promise((resolve) => setTimeout(resolve, 40))
    seekBar.calculateDistance = () => 0.2
    progressControl.handleMouseDown(new Event('touchstart'))
    document.dispatchEvent(new Event('touchcancel'))
    await pastThrottle()
    seekBar.calculateDistance = () => 0.8
    videojs.trigger(document, 'touchmove')
    expect(seeks).toEqual([])
  })

  it('滑鼠拖曳中，頁面別處的 touchcancel 不會中斷拖曳', () => {
    const { progressControl, seeks, mouse } = setup()
    deferSeekWhileDragging(progressControl)
    mouse('down', 0.1)
    document.dispatchEvent(new Event('touchcancel'))
    mouse('move', 0.4)
    mouse('move', 0.6)
    mouse('up')
    expect(seeks).toEqual([600])
  })

  it('拖曳結束後，方向鍵照舊立刻跳轉', () => {
    const { progressControl, player, seekBar, seeks, mouse } = setup()
    deferSeekWhileDragging(progressControl)
    mouse('down', 0.25)
    mouse('up')
    seeks.length = 0
    const pause = vi.spyOn(player, 'pause')
    seekBar.handleKeyDown_(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(seeks).toHaveLength(1)
    expect(pause).not.toHaveBeenCalled()
  })

  it('右鍵按在進度條上不算拖曳，方向鍵照舊立刻跳轉', () => {
    const { progressControl, player, seekBar, seeks } = setup()
    deferSeekWhileDragging(progressControl)
    seekBar.handleMouseDown_(new MouseEvent('mousedown', { button: 2, buttons: 2 }))
    const pause = vi.spyOn(player, 'pause')
    seekBar.handleKeyDown_(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(seeks).toHaveLength(1)
    expect(pause).not.toHaveBeenCalled()
  })

  it('沒有套用時（Video.js 預設）每次移動都跳轉，所以這個測試看得出差別', () => {
    const { seeks, mouse } = setup()
    mouse('down', 0.1)
    for (const f of [0.2, 0.3]) mouse('move', f)
    mouse('up')
    expect(seeks.length).toBeGreaterThan(1)
  })
})
