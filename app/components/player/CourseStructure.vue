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
              <h3 class="unit-title">{{ video.CourName }}</h3>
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
              {{ formatLessonMinutes(video.durationSec) }}
            </div>
          </div>
          <div class="unit-progress">進度 : {{ video.progress }}%</div>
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
import { formatLessonMinutes } from '~/utils/videoDuration'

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
  background: white;
  display: flex;
  flex-direction: column;
  height: 100%;
  position: relative;

  .favorite-btn {
    background: transparent;
    border: none;
    padding: 0.25rem;
    cursor: pointer;
    color: #f87171;
    transition: all 0.2s;
    display: flex;
    align-items: center;
    justify-content: center;

    &:hover:not(:disabled) {
      color: #ef4444;
      transform: scale(1.1);
    }

    &:disabled {
      cursor: not-allowed;
      opacity: 0.5;
    }

    .preferred {
      color: #f87171;
    }

    i {
      font-size: 1rem;
    }
  }
}

.header-section {
  padding: 1rem;
  border-bottom: 1px solid #e5e7eb;

  .title-row {
    margin-bottom: 0.25rem;

    .course-title {
      font-size: 1.125rem;
      font-weight: 700;
      color: #0f172a;
      margin: 0;
      line-height: 1.4;
      flex: 1;
    }
  }

  .course-meta {
    font-size: 0.875rem;
    color: #64748b;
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
      color: #475569;
    }

    .percentage {
      color: #0f172a;
    }
  }

  .progress-track {
    height: 1rem;
    background: #f1f5f9;
    border-radius: 0.375rem;
    overflow: hidden;
    position: relative;
    box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.05);

    .progress-fill {
      height: 100%;
      background: linear-gradient(to right, #f97316, #ea580c);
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
  border-left: 4px solid transparent;
  transition: all 0.2s;
  border-bottom: 1px solid #f8fafc;

  &:hover:not(.disabled) {
    background: #f8fafc;
  }

  &.disabled {
    cursor: not-allowed;
  }

  &.active {
    background: #fff7ed;
    border-left-color: #f97316;

    .unit-title {
      color: #c2410c;
    }
  }

  .status-icon {
    margin-right: 0.75rem;
    flex-shrink: 0;

    .completed {
      color: #22c55e;
      font-size: 1.25rem;
    }

    .empty-circle {
      width: 1.25rem;
      height: 1.25rem;
      border: 2px solid #cbd5e1;
      border-radius: 50%;
    }
  }

  .info {
    flex: 1;

    .unit-title-row {
      display: flex;
      // justify-content: space-between;
      align-items: center;
      gap: 0.5rem;

      .unit-title {
        font-size: 0.875rem;
        font-weight: 500;
        color: #1e293b;
        margin: 0;
      }
    }

    .unit-meta {
      font-size: 0.75rem;
      color: #64748b;
      display: flex;
      align-items: center;
      gap: 0.25rem;

      i {
        font-size: 0.75rem;
      }
    }
  }

  .unit-progress {
    font-size: 0.75rem;
    font-weight: 500;
    color: #64748b;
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

@media (prefers-color-scheme: dark) {
  .course-structure {
    background: white !important;
    background-color: white !important;
  }

  .header-section {
    background: white !important;
  }

  .unit-list-container {
    background: white !important;
  }

  .unit-item {
    background: white !important;
    color: #334155 !important;
  }
}
</style>