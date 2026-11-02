/**
 * 拖曳進度條時只移動進度條，放開才跳轉一次。
 * Video.js 預設在桌機上每次滑鼠移動都跳轉一次。切片串流每次跳轉都要重抓段落，所以拖曳中進度條停在原處、
 * 一直轉圈，還會吃掉每位學員的限速額度。
 * Video.js 給手機與智慧電視用的「拖曳中不跳轉」模式（pendingSeekTime）正是要的行為，但它也會改變方向鍵：
 * 先暫停，按 Enter 才跳轉。所以只在滑鼠或觸控拖曳期間打開。
 * 這個模式也讓 Video.js 拖曳時不暫停，所以拖曳開始後照它原本的做法自己暫停，放開時 Video.js 會接著播放。
 * 觸控拖曳被瀏覽器取消時（touchcancel，例如系統手勢）Video.js 收不到放開，這時放棄這次拖曳：不跳轉，照原狀態繼續。
 * 拖曳中要重畫進度條，播放器也要設 enableSmoothSeeking: true。
 * 傳入的是進度列（ProgressControl）：細細的進度條外圍也算進度列，從外圍開始的拖曳由它在文件上掛監聽，收尾也要經過它。
 */
type SeekBar = {
  handleMouseDown: (event: Event) => void
  handleMouseUp: (event?: Event) => void
  hasClass: (name: string) => boolean
  isDisposed: () => boolean
  pendingSeekTime: (time: number | null) => unknown
  player: () => { pause: () => unknown }
  shouldDisableSeekWhileScrubbing_?: boolean
}

type ProgressControl = {
  getChild: (name: string) => SeekBar | undefined
  handleMouseUp: (event: Event) => void
}

export const deferSeekWhileDragging = (progressControl: ProgressControl) => {
  const seekBar = progressControl.getChild('SeekBar')
  if (!seekBar) return
  const initial = seekBar.shouldDisableSeekWhileScrubbing_ ?? false
  const down = seekBar.handleMouseDown.bind(seekBar)
  const up = seekBar.handleMouseUp.bind(seekBar)
  const cancel = (event: Event) => {
    if (seekBar.isDisposed()) return
    seekBar.pendingSeekTime(null)
    progressControl.handleMouseUp(event)
  }
  seekBar.handleMouseDown = (event) => {
    seekBar.shouldDisableSeekWhileScrubbing_ = true
    down(event)
    // 右鍵等不會開始拖曳，也就不會有放開事件來關掉
    if (!seekBar.hasClass('vjs-sliding')) {
      seekBar.shouldDisableSeekWhileScrubbing_ = initial
      return
    }
    if (!initial) seekBar.player().pause()
    if (event.type === 'touchstart') document.addEventListener('touchcancel', cancel, { once: true })
  }
  seekBar.handleMouseUp = (event) => {
    document.removeEventListener('touchcancel', cancel)
    up(event)
    seekBar.shouldDisableSeekWhileScrubbing_ = initial
  }
}
