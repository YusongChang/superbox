<template>
  <StudentAreaPage :title="navLabel('ai-essay')">
    <section class="essay-section">
      <h2 class="essay-section-title">開始作答</h2>
      <EssayPracticeForm @submitted="onSubmitted" @submit-uncertain="onSubmitted" />
    </section>
    <section class="essay-section">
      <h2 class="essay-section-title">作答紀錄</h2>
      <EssaySubmissionList ref="listRef" />
    </section>
  </StudentAreaPage>
</template>

<script setup lang="ts">
import { navLabel } from '~/constants/navigation'
import StudentAreaPage from '~/components/ui/StudentAreaPage.vue'
import EssayPracticeForm from '~/components/essay/EssayPracticeForm.vue'
import EssaySubmissionList from '~/components/essay/EssaySubmissionList.vue'

definePageMeta({
  middleware: 'auth',
})

const listRef = ref<InstanceType<typeof EssaySubmissionList> | null>(null)

// 送出成功（或逾時而結果未確定）後立刻重新載入紀錄：新的一筆會以「批改中」出現並開始輪詢，
// 逾時的情況則讓使用者從紀錄確認是否已送出
const onSubmitted = () => {
  void listRef.value?.reload()
}
</script>

<style scoped lang="scss">
.essay-section + .essay-section {
  margin-top: 2rem;
  padding-top: 1.5rem;
  border-top: 1px solid var(--c-border-light);
}

.essay-section-title {
  margin: 0 0 1rem;
  font-size: 1.125rem;
  font-weight: 700;
  color: var(--c-text);
}
</style>
