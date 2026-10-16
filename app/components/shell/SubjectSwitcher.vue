<template>
  <!-- 播放器在 window 上監聽快捷鍵；在選單內按方向鍵、空白鍵時不得冒泡出去 -->
  <div data-testid="subject-switcher" class="subject-switcher" @keydown.stop>
    <span
      v-if="courseOptions.length === 0"
      data-testid="subject-switcher-empty"
      class="subject-switcher__empty"
    >尚未選擇課程</span>
    <template v-else>
      <Select
        data-testid="course-select"
        class="subject-switcher__select"
        size="small"
        :model-value="selectedClassId"
        :options="courseOptions"
        option-label="label"
        option-value="value"
        option-disabled="disabled"
        placeholder="選擇課程"
        aria-label="當前課程"
        @update:model-value="selectCourse"
      />
      <Select
        data-testid="subject-select"
        class="subject-switcher__select"
        size="small"
        :model-value="selectedSubjectId"
        :options="subjectOptions"
        option-label="label"
        option-value="value"
        option-disabled="disabled"
        placeholder="選擇科目"
        aria-label="當前科目"
        :disabled="!selectedClassId"
        @update:model-value="selectSubject"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
import { useSubjectSwitcher } from '~/composables/useSubjectSwitcher'

/**
 * 頂部列的「當前課程 / 當前科目」選單
 * 選項與導頁邏輯全部來自 useSubjectSwitcher，這裡只負責顯示。
 */
const {
  courseOptions,
  selectedClassId,
  subjectOptions,
  selectedSubjectId,
  selectCourse,
  selectSubject,
  ensureLoaded,
} = useSubjectSwitcher()

onMounted(() => {
  ensureLoaded()
})
</script>

<style scoped lang="scss">
.subject-switcher {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
}

.subject-switcher__empty {
  font-size: 0.8125rem;
  color: var(--c-text-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 兩個選單平分可用寬度；名稱過長時由選單內的文字以省略號截斷 */
.subject-switcher__select {
  flex: 0 1 13rem;
  min-width: 0;
  max-width: 13rem;
  height: 2rem;
  align-items: center;

  :deep(.p-select-label) {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-size: 0.8125rem;
    font-weight: 600;
  }

  :deep(.p-select-label.p-placeholder) {
    font-weight: 400;
    color: var(--c-text-2);
  }
}

@media (max-width: 768px) {
  .subject-switcher {
    gap: 0.25rem;
  }

  .subject-switcher__select {
    flex: 1 1 0;
    height: 2.5rem;

    :deep(.p-select-label) {
      padding-left: 0.5rem;
      padding-right: 0;
    }

    :deep(.p-select-dropdown) {
      width: 1.5rem;
    }
  }
}
</style>
