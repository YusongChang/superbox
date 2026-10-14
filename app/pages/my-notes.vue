<template>
  <StudentAreaPage :title="navLabel('my-notes')">
    <MyNotesTab />
  </StudentAreaPage>
</template>

<script setup lang="ts">
import { navLabel } from '~/constants/navigation'
import StudentAreaPage from '~/components/ui/StudentAreaPage.vue'
import MyNotesTab from '~/components/student-area/MyNotesTab.vue'

definePageMeta({
  middleware: 'auth',
})
</script>
