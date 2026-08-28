<template>
  <div class="course-outline-container">
    <!-- 載入中 -->
    <div v-if="loading" class="loading-state">
      <ProgressSpinner style="width: 40px; height: 40px" stroke-width="4" />
    </div>

    <!-- 錯誤 / 空狀態 -->
    <div v-else-if="errorMsg" class="empty-state">
      <i class="pi pi-info-circle" />
      <p>{{ errorMsg }}</p>
    </div>

    <!-- 正常內容 -->
    <div v-else-if="outlineText" class="outline-section">
      <h3 class="section-title">課程大綱</h3>
      <div class="outline-box">
        <p class="outline-text">{{ outlineText }}</p>
      </div>
    </div>

    <!-- 無資料 -->
    <div v-else class="empty-state">
      <i class="pi pi-info-circle" />
      <p>無課程大綱。</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'

const authStore = useAuthStore()

const props = defineProps<{
  /** 影片編碼 */
  videoName: string
}>()

const backendApi = useBackendApi()

// ============ 狀態 ============
const loading = ref(false)
const errorMsg = ref('')
const outlineText = ref('')

// ============ API 呼叫 ============

/** 取得課程大綱 (GET /summary/{videoName}.txt) */
const fetchCourseOutline = async () => {
  if (!props.videoName) return

  loading.value = true
  errorMsg.value = ''
  outlineText.value = ''

  try {
    const res = await backendApi.get(`/summary/${props.videoName}.txt`, {
      headers: {
        Authorization: `Bearer ${authStore.token}`
      },
      // 回應格式為純文字
      responseType: 'text',
      // 避免 axios 自動將回應視為 JSON 解析
      transformResponse: [(data: string) => data],
    })

    // 成功時 res.data 為純文字字串
    if (typeof res.data === 'string' && res.data.trim()) {
      // 檢查是否為 JSON 格式的錯誤回應
      try {
        const parsed = JSON.parse(res.data)
        if (parsed.error_code) {
          errorMsg.value = parsed.message || '取得課程大綱失敗'
          return
        }
      } catch {
        // 非 JSON，代表是正常的純文字大綱內容
      }
      outlineText.value = res.data.trim()
    } else {
      errorMsg.value = '此影片尚無課程大綱'
    }
  } catch (err: any) {
    const status = err?.response?.status
    if (status === 404) {
      errorMsg.value = '此影片尚無課程大綱'
    } else {
      errorMsg.value = err?.response?.data?.message || '即將上線，敬請期待'
    }
    console.error('取得課程大綱失敗:', err)
  } finally {
    loading.value = false
  }
}

// ============ 監聽影片切換 ============
watch(() => props.videoName, () => {
  fetchCourseOutline()
}, { immediate: true })
</script>

<style scoped lang="scss">
.course-outline-container {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  padding: 1.5rem;
  position: relative;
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

// 課程大綱
.outline-section {
  .outline-box {
    background: #f8fafc;
    border: 2px solid #e2e8f0;
    border-radius: 8px;
    padding: 1rem 1.25rem;
  }

  .outline-text {
    color: #334155;
    font-size: 0.95rem;
    line-height: 1.7;
    white-space: pre-wrap;
    margin: 0;
  }
}
</style>
