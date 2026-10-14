<template>
  <StudentAreaPage :title="navLabel('favorites')">
    <SavedCoursesTab />
  </StudentAreaPage>
</template>

<script setup lang="ts">
import { navLabel } from '~/constants/navigation'
import StudentAreaPage from '~/components/ui/StudentAreaPage.vue'
import SavedCoursesTab from '~/components/student-area/SavedCoursesTab.vue'

definePageMeta({
  middleware: 'auth',
})
</script>
