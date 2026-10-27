<template>
  <Dialog v-model:visible="visible" modal :draggable="false" :style="{ width: '40rem', maxWidth: '95vw' }"
    class="opinion-submit-dialog" data-testid="opinion-submit-dialog">
    <template #header>
      <div class="opinion-header-title">
        <i class="pi pi-envelope" aria-hidden="true" />
        <span>提交意見</span>
      </div>
    </template>

    <div class="opinion-field">
      <label class="opinion-field-label" for="opinion-content">
        意見內容
        <span class="required-mark">*</span>
      </label>
      <div class="opinion-textarea-wrapper">
        <Textarea id="opinion-content" v-model="content" rows="6" :maxlength="MAX_LENGTH" auto-resize
          placeholder="請輸入您的意見或建議" class="opinion-textarea" data-testid="opinion-content-input" />
        <span class="char-count">{{ content.length }} / {{ MAX_LENGTH }}</span>
      </div>
    </div>

    <template #footer>
      <Button label="取消" severity="secondary" outlined @click="visible = false" />
      <Button label="送出意見" icon="pi pi-send" :disabled="!canSubmit" data-testid="opinion-submit-btn"
        @click="submit" />
    </template>
  </Dialog>
</template>

<script setup lang="ts">
/**
 * 提交意見
 * 輸入意見內容後送出；實際儲存由上層處理（目前為前端展示用）。
 */
const emit = defineEmits<{
  /** 送出意見，帶入去除前後空白的內容 */
  submit: [content: string]
}>()

const visible = defineModel<boolean>('visible', { default: false })

const MAX_LENGTH = 500

const content = ref('')

const canSubmit = computed(() => content.value.trim().length > 0)

// 每次開啟都從空白開始
watch(visible, (open) => {
  if (open) content.value = ''
})

function submit() {
  if (!canSubmit.value) return
  emit('submit', content.value.trim())
  visible.value = false
}
</script>

<style scoped lang="scss">
:deep(.opinion-submit-dialog) {
  .p-dialog-header {
    padding: 1.25rem 1.5rem 0;
  }

  .p-dialog-content {
    padding: 1rem 1.5rem 1.5rem;
  }

  .p-dialog-footer {
    padding: 0 1.5rem 1.25rem;
  }
}

.opinion-header-title {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 1.15rem;
  font-weight: 700;
  color: var(--c-text);

  i {
    color: var(--c-primary);
    font-size: 1.25rem;
  }
}

.opinion-field-label {
  display: block;
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--c-text);
  margin-bottom: 0.5rem;

  .required-mark {
    color: var(--c-danger);
    margin-left: 0.125rem;
  }
}

.opinion-textarea-wrapper {
  position: relative;
}

.opinion-textarea {
  width: 100%;
  border-radius: 0.5rem;
  font-size: 0.9rem;
  line-height: 1.7;
  padding-bottom: 1.75rem;
}

.char-count {
  position: absolute;
  bottom: 0.5rem;
  right: 0.75rem;
  font-size: 0.72rem;
  color: var(--c-text-muted);
  pointer-events: none;
}
</style>
