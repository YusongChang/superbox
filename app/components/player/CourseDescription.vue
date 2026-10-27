<template>
  <div class="course-description-container">
    <!-- 載入中 -->
    <div v-if="loading" class="loading-state">
      <ProgressSpinner style="width: 40px; height: 40px" stroke-width="4" />
    </div>

    <!-- 暫時不顯示錯誤 -->
    <!-- <div v-else-if="errorMsg" class="empty-state">
      <i class="pi pi-info-circle"></i>
      <p>無教材可用</p>
    </div> -->

    <!-- 正常內容 -->
    <template v-else>
      <!-- A. 課程說明 -->
      <div v-if="description" class="description-section">
        <h3 class="section-title">課程說明</h3>
        <div class="description-box">
          <p class="description-text">{{ description }}</p>
        </div>
      </div>

      <!-- B. 下載講義 -->
      <div v-if="attachments.length > 0" class="resources-section">
        <h3 class="section-title">下載講義</h3>
        <div class="resource-list">
          <div v-for="(file, index) in attachments" :key="index" class="resource-item">
            <div class="file-icon-wrapper">
              <i :class="getFileIcon(file.name)"/>
            </div>
            <div class="file-info">
              <div class="file-name">{{ file.name }}</div>
            </div>
            <a :href="file.url" target="_blank" rel="noopener noreferrer" class="download-link">
              <Button icon="pi pi-download" label="下載" size="small" severity="success" />
            </a>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import type { ApiCourseContentResponse, ApiAttachment } from '~/types'

const props = defineProps<{
  /** 影片編碼 */
  videoName: string
}>()

const backendApi = useBackendApi()

// ============ 狀態 ============
const loading = ref(false)
const errorMsg = ref('')
const description = ref('')
const attachments = ref<ApiAttachment[]>([])

// ============ 工具函式 ============

/** 根據副檔名回傳對應的 PrimeIcons 圖示 class */
const getFileIcon = (fileName: string): string => {
  const ext = fileName.split('.').pop()?.toLowerCase() || ''
  if (ext === 'pdf') return 'pi pi-file-pdf'
  if (['xls', 'xlsx'].includes(ext)) return 'pi pi-file-excel'
  if (['doc', 'docx'].includes(ext)) return 'pi pi-file-word'
  if (['ppt', 'pptx'].includes(ext)) return 'pi pi-file'
  return 'pi pi-file'
}

// ============ API 呼叫 ============

/** 取得教材與課程說明 */
const fetchCourseContent = async () => {
  if (!props.videoName) return

  loading.value = true
  errorMsg.value = ''
  description.value = ''
  attachments.value = []

  try {
    const res = await backendApi.post<ApiCourseContentResponse>('/course/content', {
      video_name: props.videoName,
    })

    if (res.data.success && res.data.data) {
      description.value = res.data.data.description || ''
      attachments.value = res.data.data.attachments || []
    } else {
      errorMsg.value = res.data.message || '取得課程說明失敗'
      console.error('取得課程說明失敗:', errorMsg.value)
    }
  } catch (err: any) {
    const msg = err?.response?.data?.message
    // 針對 404 錯誤碼顯示友善提示
    if (err?.response?.status === 404) {
      errorMsg.value = msg || '此影片尚未上傳教材或教材未啟用'
    } else {
      errorMsg.value = msg || '取得課程說明時發生錯誤'
    }
    console.error('取得課程說明失敗:', err)
  } finally {
    loading.value = false
  }
}

// ============ 監聽影片切換 ============
watch(() => props.videoName, () => {
  fetchCourseContent()
}, { immediate: true })
</script>

<style scoped lang="scss">
.course-description-container {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  padding: 1.5rem;
  position: relative;
  background: white;
}

.section-title {
  font-size: 1.125rem;
  font-weight: 600;
  color: #0f172a;
  margin-bottom: 0.75rem;
  display: flex;
  align-items: center;

  &::before {
    content: '';
    display: block;
    width: 4px;
    height: 1.125rem;
    background: #f97316;
    margin-right: 0.5rem;
    border-radius: 2px;
  }
}

// 載入中
.loading-state {
  display: flex;
  justify-content: center;
  padding: 3rem;
}

// 空 / 錯誤狀態
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 3rem;
  color: #94a3b8;

  i {
    font-size: 2rem;
    margin-bottom: 0.5rem;
    opacity: 0.5;
  }

  p {
    font-size: 0.95rem;
  }
}

// A. 課程說明
.description-section {
  .description-box {
    background: #f8fafc;
    border: 2px solid #e2e8f0;
    border-radius: 8px;
    padding: 1rem 1.25rem;
  }

  .description-text {
    color: #334155;
    font-size: 0.95rem;
    line-height: 1.7;
    white-space: pre-wrap;
    margin: 0;
  }
}

// B. 下載講義
.resources-section {
  .resource-list {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .resource-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 1rem;
    border: 2px solid #e2e8f0;
    border-radius: 8px;
    background: white;
    transition: border-color 0.2s, background 0.2s;

    &:hover {
      border-color: #fdba74;
      background: #fff7ed;
    }
  }

  .file-icon-wrapper {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 2.5rem;
    height: 2.5rem;
    border-radius: 8px;
    background: #fff7ed;
    flex-shrink: 0;

    i {
      font-size: 1.25rem;
      color: #f97316;
    }
  }

  .file-info {
    flex: 1;
    margin-left: 0.75rem;

    .file-name {
      font-weight: 500;
      color: #0f172a;
      font-size: 0.95rem;
    }
  }

  .download-link {
    text-decoration: none;
    flex-shrink: 0;
  }
}

@media (prefers-color-scheme: dark) {
  .course-description-container {
    background: white !important;
    background-color: white !important;
  }

  .resources-section .resource-item {
    background: white !important;
    background-color: white !important;
    border-color: #e2e8f0 !important;
  }

  .resources-section .file-name {
    color: #0f172a !important;
  }
}
</style>