<script setup lang="ts">
import type { AnswerMarkup, EssayAnswerEditType } from '~/types/essay'

/*
 * 學生作答的 AI 修改標記：
 * 「AI 修改」畫面以 <del>／<ins> 標示刪除、補充、改寫，每處後面接編號按鈕；
 * 下方「為什麼這樣改」依編號列出理由，點文中修改或下方理由會互相標亮。
 * 「原文」畫面只顯示學生原文。兩個畫面一直渲染，用 is-hidden 切換（列印時固定印「AI 修改」）。
 * 學生原文、修改文字與理由一律文字插值，不插入 HTML。
 * 換到另一筆作答時，由父元件以 :key 重新掛載來重設畫面與標亮。
 */

const props = defineProps<{
  answer: string
  markup: AnswerMarkup
}>()

const KIND_LABELS: Record<EssayAnswerEditType, string> = {
  delete: '刪除',
  add: '補充',
  rewrite: '改寫',
}

const showOriginal = ref(false)
const activeN = ref<number | null>(null)
const rootEl = ref<HTMLElement | null>(null)
const headingId = `${useId()}-reasons-heading`

const markerLabel = (n: number): string => `第 ${n} 處修改說明`

const scrollToElement = (selector: string): void => {
  const el = rootEl.value?.querySelector<HTMLElement>(selector)
  el?.scrollIntoView?.({ block: 'nearest' })
}

// 點文中的修改或編號：標亮並把對應理由捲到可見範圍
const selectFromMark = (n: number): void => {
  activeN.value = n
  scrollToElement(`.markup-reason[data-n="${n}"]`)
}

// 點下方的理由：標亮並把文中對應的修改捲到可見範圍
const selectFromReason = (n: number): void => {
  activeN.value = n
  scrollToElement(`.markup-mark[data-n="${n}"]`)
}

const segments = computed(() => props.markup.segments)
const items = computed(() => props.markup.items)
</script>

<template>
  <div ref="rootEl" class="essay-answer-markup">
    <div class="markup-tabs" role="group" aria-label="作答顯示方式">
      <button
        type="button"
        class="markup-tab"
        :class="{ 'is-on': !showOriginal }"
        data-testid="markup-tab-marked"
        :aria-pressed="!showOriginal ? 'true' : 'false'"
        @click="showOriginal = false"
      >
        AI 修改
      </button>
      <button
        type="button"
        class="markup-tab"
        :class="{ 'is-on': showOriginal }"
        data-testid="markup-tab-original"
        :aria-pressed="showOriginal ? 'true' : 'false'"
        @click="showOriginal = true"
      >
        原文
      </button>
    </div>

    <!-- 段落之間不可留空白：容器是 pre-wrap，任何多出的空白都會顯示出來 -->
    <!-- prettier-ignore -->
    <div class="markup-answer markup-marked" :class="{ 'is-hidden': showOriginal }" data-testid="markup-marked"><template v-for="(seg, index) in segments" :key="index"><template v-if="seg.kind === 'text'">{{ seg.text }}</template><span v-else class="markup-mark" :class="[`is-${seg.kind}`, { 'is-active': activeN === seg.n }]" data-testid="markup-mark" :data-n="seg.n" @click="selectFromMark(seg.n)"><del v-if="seg.kind === 'delete'"><span class="sr-only">建議刪除：</span>{{ seg.quote }}</del><ins v-else-if="seg.kind === 'add'"><span class="sr-only">補充：</span>{{ seg.text }}</ins><template v-else><del>{{ seg.quote }}</del><ins><span class="sr-only">改寫為：</span>{{ seg.text }}</ins></template><button type="button" class="markup-marker" :class="`is-${seg.kind}`" data-testid="markup-marker" :data-n="seg.n" :aria-label="markerLabel(seg.n)" @click.stop="selectFromMark(seg.n)">{{ seg.n }}</button></span></template></div>

    <div
      class="markup-answer markup-original"
      :class="{ 'is-hidden': !showOriginal }"
      data-testid="markup-original"
    >{{ answer }}</div>

    <section
      class="markup-reasons"
      :class="{ 'is-hidden': showOriginal }"
      data-testid="markup-reasons"
      :aria-labelledby="headingId"
    >
      <h3 :id="headingId" class="markup-reasons-heading">為什麼這樣改</h3>
      <ol class="markup-reason-list">
        <li
          v-for="item in items"
          :key="item.n"
          class="markup-reason"
          :class="{ 'is-active': activeN === item.n }"
          data-testid="markup-reason"
          :data-n="item.n"
          @click="selectFromReason(item.n)"
        >
          <button
            type="button"
            class="markup-marker markup-reason-n"
            :class="`is-${item.type}`"
            :aria-label="`在作答中標示第 ${item.n} 處修改`"
          >
            {{ item.n }}
          </button>
          <p class="markup-reason-text">
            <span class="markup-kind" :class="`is-${item.type}`">{{ KIND_LABELS[item.type] }}</span
            >{{ item.reason }}
          </p>
        </li>
      </ol>
    </section>
  </div>
</template>

<style scoped lang="scss">
.essay-answer-markup {
  min-width: 0;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

// ---------- 切換鈕 ----------
.markup-tabs {
  display: inline-flex;
  gap: 0.25rem;
  max-width: 100%;
  margin-bottom: 0.625rem;
  padding: 3px;
  background: var(--c-bg-deep);
  border-radius: var(--r-md);
}

.markup-tab {
  padding: 0.25rem 0.875rem;
  border: 0;
  border-radius: var(--r-sm);
  background: none;
  color: var(--c-text-2);
  font: inherit;
  font-size: 0.875rem;
  line-height: 1.6;
  white-space: nowrap;
  cursor: pointer;
  transition: var(--tr-fast);

  &.is-on {
    background: var(--c-surface);
    color: var(--c-text);
    box-shadow: var(--sh-sm);
  }

  &:focus-visible {
    outline: 2px solid var(--c-ai);
    outline-offset: 2px;
  }
}

// ---------- 作答全文 ----------
.markup-answer {
  margin: 0;
  padding: 0.875rem 1.125rem;
  background: var(--c-bg);
  border-radius: var(--r-md);
  color: var(--c-text-2);
  line-height: 1.9;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.markup-mark {
  cursor: pointer;
  border-radius: var(--r-xs);

  &.is-active {
    outline: 2px solid var(--c-ai);
    outline-offset: 2px;
  }
}

del {
  color: var(--c-danger);
  background: var(--c-danger-light);
  text-decoration-thickness: 2px;
  border-radius: var(--r-xs);
}

ins {
  padding: 0 2px;
  text-decoration-line: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 3px;
  border-radius: var(--r-xs);
}

.markup-mark.is-add ins {
  color: var(--c-success);
  background: var(--c-success-light);
}

.markup-mark.is-rewrite ins {
  color: var(--c-ai-dark);
  background: var(--c-ai-light);
}

// 圓形編號（文中與理由清單共用）
.markup-marker {
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  margin: 0 2px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  color: var(--c-text-inverse);
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
  vertical-align: 2px;
  cursor: pointer;

  &.is-delete {
    background: var(--c-danger);
  }

  &.is-add {
    background: var(--c-success);
  }

  &.is-rewrite {
    background: var(--c-ai-dark);
  }

  &:focus-visible {
    outline: 2px solid var(--c-ai);
    outline-offset: 2px;
  }
}

// ---------- 為什麼這樣改 ----------
.markup-reasons-heading {
  margin: 1.125rem 0 0.5rem;
  font-size: 0.9375rem;
  font-weight: 700;
  line-height: 1.4;
  color: var(--c-text);
}

.markup-reason-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.markup-reason {
  display: flex;
  align-items: flex-start;
  gap: 0.625rem;
  min-width: 0;
  padding: 0.625rem 0.875rem;
  border: 1px solid var(--c-border);
  border-radius: var(--r-md);
  line-height: 1.7;
  cursor: pointer;
  transition: var(--tr-fast);

  &.is-active {
    border-color: var(--c-ai);
    background: var(--c-ai-light);
  }
}

.markup-reason-n {
  flex: none;
  width: 22px;
  height: 22px;
  margin: 2px 0 0;
  font-size: 12px;
  vertical-align: 0;
}

.markup-reason-text {
  flex: 1;
  min-width: 0;
  margin: 0;
  font-size: 0.875rem;
  color: var(--c-text);
  overflow-wrap: anywhere;
}

.markup-kind {
  display: inline-block;
  margin-right: 0.375rem;
  padding: 0 0.5rem;
  border-radius: var(--r-pill);
  font-size: 0.75rem;
  line-height: 1.6;
  white-space: nowrap;

  &.is-delete {
    background: var(--c-danger-light);
    color: var(--c-danger);
  }

  &.is-add {
    background: var(--c-success-light);
    color: var(--c-success);
  }

  &.is-rewrite {
    background: var(--c-ai-light);
    color: var(--c-ai-dark);
  }
}

// 只在螢幕上切換畫面；列印時固定印「AI 修改」與「為什麼這樣改」
@media screen {
  .is-hidden {
    display: none;
  }
}

@media print {
  .markup-tabs {
    display: none !important;
  }

  .markup-original {
    display: none !important;
  }

  .markup-marked,
  .markup-reasons {
    display: block !important;
  }

  .markup-mark.is-active {
    outline: none;
  }

  .markup-reason.is-active {
    border-color: var(--c-border);
    background: none;
  }

  .markup-reason {
    break-inside: avoid;
  }

  .markup-reasons-heading {
    break-after: avoid;
  }

  // 背景色預設不會印出：標記、編號與種類小標要保留顏色
  .markup-answer,
  .markup-marker,
  .markup-kind,
  del,
  ins {
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
}
</style>
