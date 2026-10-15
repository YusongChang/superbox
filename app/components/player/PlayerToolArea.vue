<template>
  <div
    ref="rootEl"
    data-testid="player-tool-area"
    class="player-tool-area"
    :class="{ 'has-open-tool': activeTool !== null, 'is-tools-hidden': hideTools }"
  >
    <!-- 影片格：插槽放影片區；桌面時工具面板與它疊在同一格 -->
    <div class="tool-stage">
      <slot />
    </div>

    <!-- 工具按鈕：劇院模式與模擬全螢幕時不顯示 -->
    <div v-if="!hideTools" data-testid="tool-buttons" class="tool-buttons">
      <button
        v-for="tool in PLAYER_TOOLS"
        :key="tool.key"
        type="button"
        :data-testid="`tool-btn-${tool.key}`"
        class="tool-btn"
        :class="{ 'is-active': activeTool === tool.key }"
        :aria-pressed="activeTool === tool.key ? 'true' : 'false'"
        :aria-controls="panelId"
        @click="toggleTool(tool.key)"
      >
        {{ tool.label }}
      </button>
    </div>

    <!-- 工具面板：桌面蓋在影片上，手機在按鈕下方 -->
    <section
      v-show="activeTool !== null && !hideTools"
      :id="panelId"
      data-testid="tool-panel"
      class="tool-panel"
      :aria-labelledby="titleId"
    >
      <div class="tool-panel__header">
        <h2 :id="titleId" data-testid="tool-panel-title" class="tool-panel__title">
          {{ activeToolLabel }}
        </h2>
        <button
          type="button"
          data-testid="tool-panel-close"
          class="tool-panel__close"
          aria-label="關閉"
          title="關閉"
          @click="closeTool"
        >
          <i class="pi pi-times" aria-hidden="true" />
        </button>
      </div>

      <div class="tool-panel__body">
        <div
          v-if="mounted.outline"
          v-show="activeTool === 'outline'"
          data-testid="tool-content-outline"
        >
          <CourseOutline :video-name="videoName" />
        </div>
        <div v-if="mounted.quiz" v-show="activeTool === 'quiz'" data-testid="tool-content-quiz">
          <QuizPlayer
            :video-name="videoName"
            :subject-string="subjectString"
            :course-seq="courseSeq"
            :cour-name="courName"
          />
        </div>
        <div v-if="mounted.notes" v-show="activeTool === 'notes'" data-testid="tool-content-notes">
          <NoteTaker
            :subject-string="subjectString"
            :course-seq="courseSeq"
            :video-name="videoName"
            :current-time="currentTime"
            @jump="forwardJump"
          />
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import CourseOutline from '~/components/player/CourseOutline.vue'
import NoteTaker from '~/components/player/NoteTaker.vue'
import QuizPlayer from '~/components/player/QuizPlayer.vue'

/**
 * 看課頁左欄：影片（插槽）、重點摘要／隨堂測驗／電子筆記三顆按鈕與工具面板
 *
 * 桌面（≥ 1024px）的工具面板與影片格放在同一格 grid，以 z-index: 20 蓋在影片上；
 * 手機（< 1024px）移到按鈕下方，不蓋住影片。根元素與影片格都不設定 position，
 * 播放器的祖先因此不會產生定位或堆疊層，模擬全螢幕的 fixed／9999 才能蓋滿視窗。
 *
 * 每個工具第一次開啟時才掛載，之後只以 v-show 切換：關閉、切換或 hideTools
 * 都不卸載，尚未儲存的筆記草稿不會遺失。影片在面板下繼續播放。
 */
type PlayerTool = 'outline' | 'quiz' | 'notes'

withDefaults(
  defineProps<{
    /** 目前影片編碼（activeVideoFile） */
    videoName: string
    /** 科目代碼（route.params.id） */
    subjectString: string
    /** 班級選課序（route.params.classId） */
    courseSeq: string
    /** 目前課堂名稱 */
    courName: string
    /** 目前播放秒數 */
    currentTime: number
    /** 劇院模式或模擬全螢幕時為 true：不顯示按鈕與工具面板，已開啟的工具保留 */
    hideTools?: boolean
  }>(),
  { hideTools: false },
)

const emit = defineEmits<{
  /** 由電子筆記觸發，播放頁照現行 handleJumpTime 處理 */
  jump: [seconds: number]
}>()

/** 按鈕順序；label 同時是面板標題 */
const PLAYER_TOOLS: ReadonlyArray<{ key: PlayerTool; label: string }> = [
  { key: 'outline', label: '重點摘要' },
  { key: 'quiz', label: '隨堂測驗' },
  { key: 'notes', label: '電子筆記' },
]

/** 單欄版面的斷點，與播放頁的兩欄／單欄分界相同（PlayerSidePanel 也用同一個值） */
const NARROW_QUERY = '(max-width: 1023px)'

const rootEl = ref<HTMLElement | null>(null)

/** 目前開啟的工具；null 表示沒有 */
const activeTool = ref<PlayerTool | null>(null)

/** 已掛載過的工具：第一次開啟時設為 true，之後不再卸載 */
const mounted = reactive<Record<PlayerTool, boolean>>({
  outline: false,
  quiz: false,
  notes: false,
})

const activeToolLabel = computed(
  () => PLAYER_TOOLS.find((tool) => tool.key === activeTool.value)?.label ?? '',
)

const panelId = useId()
const titleId = useId()

/** 點擊按鈕：未開啟的工具 → 開啟（同時關閉其他工具）；開啟中的工具 → 關閉 */
const toggleTool = (tool: PlayerTool) => {
  if (activeTool.value === tool) {
    activeTool.value = null
    return
  }
  mounted[tool] = true
  activeTool.value = tool
}

/** 面板的 ×：關閉後把焦點還給該工具的按鈕，鍵盤使用者不會失去位置 */
const closeTool = () => {
  const tool = activeTool.value
  activeTool.value = null
  if (!tool) return
  nextTick(() => {
    rootEl.value?.querySelector<HTMLButtonElement>(`[data-testid="tool-btn-${tool}"]`)?.focus()
  })
}

/**
 * 電子筆記的跳轉：先轉交第一個參數（秒數）。
 * 桌面的工具面板蓋住影片，所以跳轉後關閉面板（與 × 相同），學員才看得到跳轉後的影片；
 * 窄螢幕的面板在影片下方，維持開啟。窄螢幕與否在跳轉當下讀取，不監聽 change。
 */
const forwardJump = (seconds: number) => {
  emit('jump', seconds)
  if (activeTool.value !== 'notes') return
  const isNarrow =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    Boolean(window.matchMedia(NARROW_QUERY)?.matches)
  if (!isNarrow) closeTool()
}
</script>

<style scoped lang="scss">
/*
 * 根元素與 .tool-stage 是播放器（插槽內的 .video-player-wrapper）的祖先：
 * 不得設定 position、z-index、transform、filter、backdrop-filter、perspective、contain、
 * will-change、overflow，否則模擬全螢幕的 position: fixed; z-index: 9999 會被困在這一層。
 */
.player-tool-area {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  // 父層把本元件拉高時，列高不跟著拉伸（影片與按鈕列的間距維持 0.5rem）
  align-content: start;
  align-self: start;
  row-gap: 0.5rem;
  /*
   * 影片 16:9，高度不超過「視窗高度 − 頂部列 − 按鈕列 2.5rem − 影片與按鈕列間距 0.5rem
   * − 頁面上下 padding 共 1rem」；超過時以高度為準縮小並水平置中。
   * 頁面 padding 寫在 [id].vue 的 .player-page（內層），兩處必須一起修改。
   */
  width: min(100%, calc((100vh - var(--header-h) - 2.5rem - 0.5rem - 1rem) * 16 / 9));
  margin-inline: auto;

  // 劇院模式（按鈕列隱藏、頁面 padding 為 0）：只扣頂部列，影片在視窗內盡量放大
  &.is-tools-hidden {
    width: min(100%, calc((100vh - var(--header-h)) * 16 / 9));
  }
}

// 影片格：16:9，插槽內的影片區填滿這一格
.tool-stage {
  grid-area: 1 / 1;
  min-width: 0;
  aspect-ratio: 16 / 9;
}

/*
 * 桌面（≥ 1024px）且不是劇院模式：影片框填滿影片欄寬度，高度延伸到按鈕列底邊貼齊視窗底部
 * （與右側面板同高：100vh − 頂部列 − 1rem）；影片欄比這個高度窄時，影片框最多是正方形。
 * 播放器在框內加黑邊（[id].vue 讓播放器填滿影片框）。高度公式的 2.5rem、0.5rem、1rem
 * 與上方寬度公式相同，修改時一起改。
 */
@media (min-width: 1024px) {
  .player-tool-area:not(.is-tools-hidden) {
    width: 100%;

    // grid 項目有 aspect-ratio 時 justify-self: normal 等同 start，加上 max-height 會連寬度一起縮小；
    // stretch 讓寬度維持影片欄寬度，只有高度受 max-height 限制
    .tool-stage {
      justify-self: stretch;
      aspect-ratio: 1 / 1;
      max-height: calc(100vh - var(--header-h) - 2.5rem - 0.5rem - 1rem);
    }
  }
}

// 按鈕列：第 2 列，三顆等寬；高度與上方寬度公式中的 2.5rem 一致
.tool-buttons {
  grid-row: 2;
  grid-column: 1;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.5rem;
  height: 2.5rem;
}

.tool-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
  height: 100%;
  padding: 0 0.75rem;
  border: 1px solid var(--c-border);
  border-radius: var(--r-xl);
  background-color: var(--c-surface);
  color: var(--c-text-2);
  font-size: 0.9375rem;
  font-weight: 600;
  line-height: 1.3;
  text-align: center;
  cursor: pointer;
  transition: var(--tr-fast);

  &:hover {
    border-color: var(--c-border-strong);
    color: var(--c-primary);
    box-shadow: var(--sh-sm);
  }

  &:focus-visible {
    outline: 2px solid var(--c-primary-mid);
    outline-offset: 2px;
  }

  // 開啟中：深藍邊框加粗一倍（內陰影，不改變尺寸）
  &.is-active {
    border-color: var(--c-primary);
    background-color: var(--c-primary-xl);
    color: var(--c-primary);
    box-shadow: inset 0 0 0 1px var(--c-primary);
  }
}

/*
 * 工具面板：桌面與 .tool-stage 同一格（grid-area: 1 / 1），z-index: 20 蓋在影片上
 * （grid 項目設 z-index 不需要 position；面板是影片的兄弟元素，不是祖先）。
 * height: 0 加 min-height: 100%：面板不撐高影片格、大小等於影片格，長內容在面板內捲動。
 */
.tool-panel {
  grid-area: 1 / 1;
  z-index: 20;
  display: flex;
  flex-direction: column;
  min-width: 0;
  height: 0;
  min-height: 100%;
  overflow: hidden;
  border: 1px solid var(--c-border);
  border-radius: var(--r-lg);
  background-color: var(--c-surface);
  box-shadow: var(--sh-md);
}

.tool-panel__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-shrink: 0;
  padding: 0.125rem 0.25rem 0.125rem 1rem;
  border-bottom: 1px solid var(--c-border);
  background-color: var(--c-bg);
}

.tool-panel__title {
  margin: 0;
  min-width: 0;
  font-size: 0.9375rem;
  font-weight: 700;
  line-height: 1.4;
  letter-spacing: 0.04em;
  color: var(--c-accent-dark);
}

.tool-panel__close {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 2.5rem;
  height: 2.5rem;
  padding: 0;
  border: none;
  border-radius: var(--r-pill);
  background: transparent;
  color: var(--c-text-2);
  cursor: pointer;
  transition: var(--tr-fast);

  &:hover {
    background-color: var(--c-bg-deep);
    color: var(--c-text);
  }

  &:focus-visible {
    outline: 2px solid var(--c-primary-mid);
    outline-offset: -2px;
  }
}

// 內容區：桌面在面板內捲動；捲到底不帶動整頁
.tool-panel__body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

// < 1024px：單欄，影片 → 按鈕 → 工具面板
@media (max-width: 1023px) {
  .player-tool-area,
  .player-tool-area.is-tools-hidden {
    width: 100%;
  }

  // 手機與平板維持 3.25rem，符合觸控目標大小；2.5rem 只用於桌面
  .tool-buttons {
    height: 3.25rem;
  }

  .tool-btn {
    padding: 0 0.5rem;
    border-radius: var(--r-lg);
    font-size: 0.9375rem;
  }

  // 工具面板移到按鈕下方，高度依內容，不蓋住影片
  .tool-panel {
    grid-area: 3 / 1;
    height: auto;
    min-height: 0;
    box-shadow: var(--sh-card);
  }

  .tool-panel__body {
    overflow: visible;
  }
}

@media (prefers-reduced-motion: reduce) {
  .tool-btn,
  .tool-panel__close {
    transition: none;
  }
}
</style>
