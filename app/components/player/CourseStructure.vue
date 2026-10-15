<template>
  <div class="course-structure">
    <!-- 標題區塊 -->
    <div class="header-section">
      <div class="title-row">
        <h2 class="course-title">{{ courseTitle }}</h2>
      </div>
      <!-- <p class="course-meta">
        課程堂數：{{ videos.length }} | 總時長：{{ totalDuration }}
      </p> -->

      <!-- 學習進度條 -->
      <div class="progress-section">
        <div class="progress-info">
          <span class="label">你的進度</span>
          <span class="percentage">{{ globalProgress }}% 已完成</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" :style="{ width: globalProgress + '%' }" />
        </div>
      </div>
    </div>

    <!-- 課程清單 -->
    <div class="unit-list-container">
      <ul :class="['unit-list', { 'is-loading': loading }]">
        <li v-for="video in videos" :key="video.VideoFile"
          :class="['unit-item', { active: video.VideoFile === activeVideoFile, disabled: loading }]"
          @click="!loading && handleNavigate(video.VideoFile)">
          <div class="status-icon">
            <i v-if="video.progress >= 100" class="pi pi-check-circle completed" />
            <div v-else class="empty-circle" />
          </div>
          <div class="info">
            <div class="unit-title-row">
              <h3 class="unit-title" data-testid="unit-title">{{ video.CourName }}</h3>
              <button
                class="favorite-btn"
                :disabled="loading"
                :title="favoriteIds.includes(video.VideoFile) ? '取消收藏' : '加入收藏'"
                @click.stop="$emit('toggle-favorite', video.VideoFile)">
                <i
                  :class="['pi', favoriteIds.includes(video.VideoFile) ? 'pi-heart-fill preferred' : 'pi-heart']" />
              </button>
            </div>
            <div class="unit-meta">
              <i class="pi pi-clock" />
              {{ Math.round(Number(video.VideoLength) || 0) }}分鐘
              <span class="unit-meta-sep" aria-hidden="true">·</span>
              <span class="unit-progress" data-testid="unit-progress">進度 {{ video.progress }}%</span>
            </div>
          </div>
        </li>
      </ul>

      <!-- 局部載入遮罩 -->
      <transition name="fade">
        <div v-if="loading" class="list-loading-overlay">
          <ProgressSpinner style="width: 30px; height: 30px" stroke-width="4" />
        </div>
      </transition>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { ApiVideoItem } from '~/types'
import ProgressSpinner from 'primevue/progressspinner'

const props = defineProps<{
  videos: ApiVideoItem[]
  activeVideoFile: string
  classId?: string
  courseTitle?: string
  totalDuration?: string
  globalProgress?: number
  favoriteIds: string[]
  loading?: boolean
}>()

const emit = defineEmits(['navigate', 'toggle-favorite'])

/**
 * 點擊影片項目時僅通知父元件切換影片，不觸發路由跳轉
 */
const handleNavigate = (videoFile: string) => {
  if (videoFile !== props.activeVideoFile) {
    emit('navigate', videoFile)
  }
}
</script>

<style scoped lang="scss">
.course-structure {
  background: var(--c-surface);
  display: flex;
  flex-direction: column;
  height: 100%;
  position: relative;

  .favorite-btn {
    background: transparent;
    border: none;
    padding: 0.25rem;
    flex-shrink: 0;
    cursor: pointer;
    color: var(--c-danger);
    transition: all 0.2s;
    display: flex;
    align-items: center;
    justify-content: center;

    &:hover:not(:disabled) {
      color: var(--c-danger);
      transform: scale(1.1);
    }

    &:disabled {
      cursor: not-allowed;
      opacity: 0.5;
    }

    .preferred {
      color: var(--c-danger);
    }

    i {
      font-size: 1rem;
    }
  }
}

.header-section {
  padding: 1rem;
  border-bottom: 1px solid var(--c-border);

  .title-row {
    margin-bottom: 0.25rem;

    .course-title {
      font-size: 1.125rem;
      font-weight: 700;
      color: var(--c-text);
      margin: 0;
      line-height: 1.4;
      flex: 1;
    }
  }

  .course-meta {
    font-size: 0.875rem;
    color: var(--c-text-2);
    margin-bottom: 1rem;
  }
}

.progress-section {
  margin-top: 1.5rem;

  .progress-info {
    display: flex;
    justify-content: space-between;
    font-size: 0.75rem;
    font-weight: 500;
    margin-bottom: 0.5rem;

    .label {
      color: var(--c-text-2);
    }

    .percentage {
      color: var(--c-highlight-dark);
    }
  }

  .progress-track {
    height: 1rem;
    background: var(--c-bg-deep);
    border-radius: var(--r-sm);
    overflow: hidden;
    position: relative;
    box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.05);

    .progress-fill {
      height: 100%;
      background: var(--c-highlight);
      transition: width 0.3s ease;
    }
  }
}

.unit-list-container {
  flex: 1;
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.unit-list {
  list-style: none;
  padding: 0;
  margin: 0;
  flex: 1;
  overflow-y: auto;
  transition: opacity 0.3s ease;

  &.is-loading {
    opacity: 0.6;
  }
}

.unit-item {
  display: flex;
  align-items: center;
  padding: 0.75rem 1rem;
  cursor: pointer;
  border-left: 3px solid transparent;
  transition: all 0.2s;
  border-bottom: 1px solid var(--c-border-light);

  &:hover:not(.disabled):not(.active) {
    background: var(--c-bg);
  }

  &.disabled {
    cursor: not-allowed;
  }

  &.active {
    background: var(--c-highlight-light);
    border-left-color: var(--c-highlight);
  }

  .status-icon {
    margin-right: 0.75rem;
    flex-shrink: 0;

    .completed {
      color: var(--c-success);
      font-size: 1.25rem;
    }

    .empty-circle {
      width: 1.25rem;
      height: 1.25rem;
      border: 2px solid var(--c-border-strong);
      border-radius: 50%;
    }
  }

  .info {
    flex: 1;
    min-width: 0;

    .unit-title-row {
      display: flex;
      // justify-content: space-between;
      align-items: center;
      gap: 0.5rem;

      .unit-title {
        font-size: 0.875rem;
        font-weight: 500;
        color: var(--c-text);
        margin: 0;
        // 中文僅在空白處換行，避免「第02堂」被拆開；極長無空白字串仍可斷行
        word-break: keep-all;
        overflow-wrap: anywhere;
      }
    }

    .unit-meta {
      font-size: 0.75rem;
      color: var(--c-text-2);
      display: flex;
      align-items: center;
      gap: 0.25rem;
      flex-wrap: wrap;

      i {
        font-size: 0.75rem;
      }
    }

    .unit-progress {
      font-size: 0.75rem;
      font-weight: 500;
      color: var(--c-text-2);
      white-space: nowrap;
    }
  }
}

.list-loading-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(255, 255, 255, 0.4);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 5;
}

/* 過場動畫 */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>