<template>
    <div class="subtitle-helper">
        <div class="subtitle-header">
            <div class="search-box">
                <i class="pi pi-search search-icon"/>
                <InputText v-model="searchQuery" placeholder="搜尋字幕關鍵字..." class="search-input" />
            </div>
            <div class="auto-locate-box">
                <Button
:class="['auto-locate-btn', { 'active': isAutoScrollEnabled }]"
                    @click="isAutoScrollEnabled = !isAutoScrollEnabled">
                    <i :class="['pi', isAutoScrollEnabled ? 'pi-map-marker' : 'pi-map']"/>
                    <span>自動尋找</span>
                </Button>
            </div>
        </div>

        <div class="subtitle-content">
            <div v-if="filteredSubtitles.length === 0" class="empty-state">
                <p>沒有找到符合的字幕</p>
            </div>

            <div v-else class="subtitle-list">
                <div
v-for="(sub, index) in filteredSubtitles" :id="`subtitle-${index}`" :key="index"
                    :class="['subtitle-item', { 'active': activeIndex === index && !searchQuery }]"
                    @click="emit('jump', sub.startTime)">
                    <div class="time-code">{{ formatTime(sub.startTime) }}</div>
                    <div class="text" v-html="highlightText(sub.text)"/>
                </div>
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
import type { ParsedSubtitle } from '~/types'

const props = defineProps<{
    currentTime?: number // Receive current playback time
}>()

const emit = defineEmits(['jump'])

const searchQuery = ref('')
const isAutoScrollEnabled = ref(false)
const { parsedSubtitles } = useSubtitles()
const activeIndex = ref(-1)

// Format seconds to HH:MM:SS
const formatTime = (seconds: number) => {
    const h = Math.floor(seconds / 3600)
    const m = Math.floor((seconds % 3600) / 60)
    const s = Math.floor(seconds % 60)
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
}

// Highlight search text
const highlightText = (text: string) => {
    if (!searchQuery.value) return text
    const regex = new RegExp(`(${searchQuery.value})`, 'gi')
    return text.replace(regex, '<span class="highlight">$1</span>')
}

// Filter based on search
const filteredSubtitles = computed(() => {
    if (!searchQuery.value) return parsedSubtitles.value
    return parsedSubtitles.value.filter((sub: ParsedSubtitle) =>
        sub.text.toLowerCase().includes(searchQuery.value.toLowerCase())
    )
})

// Calculate active subtitle based on currentTime
watch(() => props.currentTime, (time: number | undefined) => {
    if (time === undefined) return

    // 加一點容錯時間 (0.05秒)，解決點擊跳轉時因小數點精度造成的閃現上一個字幕問題
    const adjustedTime = time + 0.05
    // Find the last subtitle that started before or at the current time
    const index = parsedSubtitles.value.findIndex((sub: ParsedSubtitle, i: number) => {
        const nextSub = parsedSubtitles.value[i + 1]
        return adjustedTime >= sub.startTime && (!nextSub || adjustedTime < nextSub.startTime)
    })

    if (index !== -1 && index !== activeIndex.value) {
        activeIndex.value = index
        if (isAutoScrollEnabled.value) {
            scrollToActive(index)
        }
    }
})

const scrollToActive = (index: number) => {
    // 字幕列表滾動定位
    if (searchQuery.value || !isAutoScrollEnabled.value) return

    const el = document.getElementById(`subtitle-${index}`)
    if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
}

// Data is now fetched using useSubtitles from context
</script>

<style scoped lang="scss">
/* ... existing styles ... */
.subtitle-helper {
    background: var(--c-surface);
    border-radius: 8px;
    border: 1px solid var(--c-border);
    display: flex;
    flex-direction: column;
    height: 400px;
}

.subtitle-header {
    padding: 1rem;
    border-bottom: 1px solid var(--c-border-light);

    .search-box {
        position: relative;

        .search-icon {
            position: absolute;
            left: 0.75rem;
            top: 50%;
            transform: translateY(-50%);
            color: var(--c-text-muted);
        }

        .search-input {
            width: 100%;
            padding-left: 2.5rem;
            border-radius: var(--r-sm);
            border-color: var(--c-border);

            &:focus {
                border-color: var(--c-primary);
                box-shadow: 0 0 0 1px var(--c-primary);
            }
        }
    }

    .auto-locate-box {
        margin-top: 0.75rem;

        .auto-locate-btn {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            padding: 0.4rem 0.75rem;
            border-radius: var(--r-sm);
            font-size: 0.85rem;
            cursor: pointer;
            transition: all 0.2s;
            background: var(--c-surface);
            border: 1px solid var(--c-border);
            color: var(--c-text-2);

            i {
                font-size: 0.9rem;
            }

            &:hover {
                border-color: var(--c-border-strong);
                background: var(--c-bg);
            }

            &.active {
                background: var(--c-highlight-light);
                border-color: var(--c-highlight);
                color: var(--c-highlight-dark);
                font-weight: 600;

                &:hover {
                    background: rgba(var(--c-highlight-rgb), 0.12);
                }
            }
        }
    }
}

.subtitle-content {
    flex: 1;
    overflow-y: auto;
    padding: 0.5rem 0;
}

.subtitle-list {
    display: flex;
    flex-direction: column;
}

.subtitle-item {
    display: flex;
    padding: 0.75rem 1rem;
    cursor: pointer;
    transition: all 0.2s;
    align-items: flex-start;
    gap: 1rem;
    border-left: 3px solid transparent;

    &:hover {
        background: var(--c-bg);

        .time-code {
            color: var(--c-primary);
        }
    }

    &.active {
        background: var(--c-highlight-light);
        border-left-color: var(--c-highlight);

        .time-code {
            color: var(--c-highlight-dark);
            font-weight: 700;
        }

        .text {
            color: var(--c-highlight-dark);
            font-weight: 500;
        }
    }

    .time-code {
        font-family: monospace;
        color: var(--c-text-2);
        font-weight: 500;
        font-size: 0.85rem;
        padding-top: 0.15rem;
        min-width: 45px;
    }

    .text {
        flex: 1;
        color: var(--c-text);
        font-size: 0.95rem;
        line-height: 1.5;
    }
}

/* ... rest of styles ... */

.empty-state {
    text-align: center;
    padding: 2rem;
    color: var(--c-text-2);
}

:deep(.highlight) {
    background-color: var(--c-accent-light);
    color: var(--c-accent-dark);
    font-weight: 600;
}
</style>