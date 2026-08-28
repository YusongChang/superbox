<template>
  <div
:class="[
    'course-card group relative grid h-20 grid-rows-2 gap-0 overflow-hidden rounded border bg-transparent p-0 shadow-sm transition-colors duration-150',
    course.is_expire === 1
      ? 'is-expired cursor-not-allowed'
      : 'cursor-pointer'
  ]" @click.stop="emit('click')">
    <!-- 新課程小圓點 -->
    <!-- <span v-if="isNew && course.is_expire !== 1" class="absolute right-1.5 top-1.5 z-10 h-1.5 w-1.5 rounded-full bg-orange-500" aria-label="新課程" /> -->

    <!-- 已過期標籤 -->
    <div v-if="course.is_expire === 1" class="absolute right-1.5 top-1.5 z-10">
      <span
        class="inline-flex items-center rounded-full bg-gray-500 px-2 py-0.5 text-[10px] font-bold text-white shadow">已過期</span>
    </div>

    <!-- 科目名稱（暖色奶油底） -->
    <div class="flex h-full w-full items-center justify-center bg-[#FCF9F5] px-3 text-center">
      <h3 class="text-sm font-bold leading-none text-[#2D2D2D] line-clamp-1">
        {{ course.title }}
      </h3>
    </div>

    <!-- 師資名稱（暖色棕底） -->
    <div class="flex h-full w-full items-center justify-center border-t border-[#EFE5DA] bg-[#F7ECE1] px-3 text-center">
      <p class="text-xs font-medium leading-none text-[#5A5A5A] truncate">{{ course.instructor }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Course } from '~/types'

const props = defineProps<{
  course: Course
}>()

const emit = defineEmits(['click'])

// Simulated Logic for Visuals (since API data missing these fields)
const isNew = computed(() => props.course.progress === 0);
</script>

<style scoped>
/* 卡片邊框顏色（從 Tailwind 移出，避免 important:true 衝突） */
.course-card {
  border-color: #EFE5DA !important;
}

.course-card:not(.is-expired):hover {
  border-color: #fb923c !important;
  /* orange-300 */
}

/* 過期科目卡片樣式 */
.is-expired {
  background-color: #f3f4f6 !important;
  filter: grayscale(60%);
  opacity: 0.7;
}
</style>