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
        <div class="outline-text markdown-body" v-html="renderedHtml"></div>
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
import { marked } from 'marked'
import { useAuthStore } from '~/stores/auth'
import { API_TIMEOUT } from '~/utils/apiPolicy'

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

// --- marked 設定 ---
marked.setOptions({
  breaks: true,
  gfm: true
})

const renderedHtml = computed(() => {
  if (!outlineText.value) return ''
  return marked.parse(outlineText.value) as string
})

// ============ API 呼叫 ============

/** 取得課程大綱 (GET /summary/{videoCode}) */
const fetchCourseOutline = async () => {
  const requestedVideo = props.videoName
  if (!requestedVideo) return

  loading.value = true
  errorMsg.value = ''
  outlineText.value = ''

  try {
    const res = await backendApi.get(`/summary/${requestedVideo}`, {
      headers: {
        Authorization: `Bearer ${authStore.token}`
      },
      // 回應格式為純文字
      responseType: 'text',
      // 避免 axios 自動將回應視為 JSON 解析
      transformResponse: [(data: string) => data],
      timeout: API_TIMEOUT.background,
    })

    // 影片已切換，丟棄舊影片的回應
    if (props.videoName !== requestedVideo) return

    // 成功時 res.data 為純文字字串
    if (typeof res.data === 'string' && res.data.trim()) {
      // 檢查是否為 JSON 格式的錯誤回應
      try {
        const parsed = JSON.parse(res.data)
        if (parsed.error_code) {
          // 後端原始訊息僅輸出至 console，不顯示給使用者
          console.warn('取得課程大綱失敗:', parsed)
          errorMsg.value = '取得課程大綱失敗'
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
    if (props.videoName !== requestedVideo) return
    errorMsg.value = '尚未上架，敬請期待'
    console.error('取得課程大綱失敗:', err)
  } finally {
    if (props.videoName === requestedVideo || !props.videoName) {
      loading.value = false
    }
  }
}

// ============ 監聽影片切換 ============
onMounted(() => {
  fetchCourseOutline()
})
// 之後若有切換影片，再觸發更新
watch(() => props.videoName, (newVal, oldVal) => {
  if (newVal && newVal !== oldVal) {
    fetchCourseOutline()
  }
})
</script>

<style scoped lang="scss">
.course-outline-container {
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
    margin: 0;

    // markdown 內容樣式
    :deep(h1),
    :deep(h2),
    :deep(h3),
    :deep(h4) {
      margin-top: 1rem;
      margin-bottom: 0.5rem;
      font-weight: 600;
      color: #0f172a;
    }

    :deep(ul),
    :deep(ol) {
      padding-left: 1.5rem;
      margin: 0.5rem 0;
    }

    :deep(li) {
      margin-bottom: 0.25rem;
    }

    :deep(p) {
      margin: 0.5rem 0;
    }

    :deep(code) {
      background: #e2e8f0;
      padding: 0.125rem 0.375rem;
      border-radius: 4px;
      font-size: 0.875rem;
    }

    :deep(pre) {
      background: #1e293b;
      color: #e2e8f0;
      padding: 1rem;
      border-radius: 6px;
      overflow-x: auto;
      margin: 0.75rem 0;

      code {
        background: none;
        padding: 0;
        color: inherit;
      }
    }

    :deep(blockquote) {
      border-left: 3px solid #f97316;
      padding-left: 0.75rem;
      margin: 0.5rem 0;
      color: #64748b;
    }

    :deep(table) {
      width: 100%;
      border-collapse: collapse;
      margin: 0.75rem 0;

      th,
      td {
        border: 1px solid #e2e8f0;
        padding: 0.5rem 0.75rem;
        text-align: left;
      }

      th {
        background: #f1f5f9;
        font-weight: 600;
      }
    }
  }
}

@media (prefers-color-scheme: dark) {
  .course-outline-container {
    background: white !important;
    background-color: white !important;
  }

  .outline-section .outline-box {
    background: #f8fafc !important;
    background-color: #f8fafc !important;
    border-color: #e2e8f0 !important;
  }

  .outline-section .outline-text {
    color: #334155 !important;
  }
}
</style>
