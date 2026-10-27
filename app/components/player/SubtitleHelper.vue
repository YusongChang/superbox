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
    background: white;
    border-radius: 8px;
    border: 1px solid #eee;
    display: flex;
    flex-direction: column;
    height: 400px;
}

.subtitle-header {
    padding: 1rem;
    border-bottom: 1px solid #f1f5f9;

    .search-box {
        position: relative;

        .search-icon {
            position: absolute;
            left: 0.75rem;
            top: 50%;
            transform: translateY(-50%);
            color: #94a3b8;
        }

        .search-input {
            width: 100%;
            padding-left: 2.5rem;
            border-radius: 6px;
            border-color: #e2e8f0;

            &:focus {
                border-color: #f97316;
                box-shadow: 0 0 0 1px #f97316;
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
            border-radius: 6px;
            font-size: 0.85rem;
            cursor: pointer;
            transition: all 0.2s;
            background: white;
            border: 1px solid #e2e8f0;
            color: #64748b;

            i {
                font-size: 0.9rem;
            }

            &:hover {
                border-color: #cbd5e1;
                background: #f8fafc;
            }

            &.active {
                background: #fff7ed;
                border-color: #f97316;
                color: #f97316;
                font-weight: 600;

                &:hover {
                    background: #ffedd5;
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
        background: #fff7ed;

        .time-code {
            color: #ea580c;
        }
    }

    &.active {
        background: #fff7ed;
        border-left-color: #f97316;

        .time-code {
            color: #ea580c;
            font-weight: 700;
        }

        .text {
            color: #c2410c;
            font-weight: 500;
        }
    }

    .time-code {
        font-family: monospace;
        color: #64748b;
        font-weight: 500;
        font-size: 0.85rem;
        padding-top: 0.15rem;
        min-width: 45px;
    }

    .text {
        flex: 1;
        color: #334155;
        font-size: 0.95rem;
        line-height: 1.5;
    }
}

/* ... rest of styles ... */

.empty-state {
    text-align: center;
    padding: 2rem;
    color: #94a3b8;
}

:deep(.highlight) {
    background-color: #ffedd5;
    color: #c2410c;
    font-weight: 600;
}

@media (prefers-color-scheme: dark) {
    .subtitle-helper {
        background: white !important;
        background-color: white !important;
    }

    .subtitle-content {
        background: white !important;
    }
}
</style>