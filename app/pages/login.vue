<template>
  <div class="login-page">
    <div class="login-container">
      <!-- 導覽列 -->
      <LoginNavbar @login-click="openLoginDialog" />

      <!-- 主要內容區 - 輪播圖 -->
      <main class="login-main">
        <LoginCarousel />
      </main>

      <!-- 頁腳 -->
      <LoginFooter />
    </div>

    <!-- 登入 Dialog -->
    <Dialog v-model:visible="displayLoginDialog" modal :header="dialogTitle" :style="{ width: '25rem' }"
      :draggable="false">
      <LoginContent :website="currentWebsite ?? undefined" @login-click="displayLoginDialog = false"
        @show-consent="handleShowConsent" />
    </Dialog>

    <!-- 同意書簽署 Dialog（獨立於登入 Dialog 之外） -->
    <Dialog v-model:visible="showConsentDialog" modal header="使用者同意書" :style="{ width: '50rem', maxWidth: '95vw' }"
      :draggable="false" :closable="true" @hide="handleConsentDialogClose">
      <!-- PDF 滾動容器 -->
      <div ref="markdownScrollContainer" class="consent-markdown-container" @scroll="handleMarkdownScroll">
        <div class="consent-markdown-content" v-html="consentHtml" />
      </div>

      <!-- 勾選與按鈕區 -->
      <div class="consent-actions">
        <div class="flex items-center gap-2">
          <Checkbox v-model="consentAgreed" :binary="true" input-id="consent-agree" :disabled="!hasScrolledToBottom" />
          <label for="consent-agree" class="consent-agree-label"
            :class="{ 'consent-agree-disabled': !hasScrolledToBottom }">
            已閱讀並同意
          </label>
        </div>
        <small v-if="!hasScrolledToBottom" class="consent-scroll-hint">
          <i class="pi pi-arrow-down" />
          請先將同意書捲動至底部
        </small>
        <div class="flex justify-end gap-2 mt-3">
          <Button label="取消" severity="secondary" outlined @click="handleConsentCancel" />
          <Button label="確認" :severity="consentBtnSeverity" :disabled="!consentAgreed" :loading="consentSubmitting"
            @click="handleConsentConfirm" />
        </div>
      </div>
    </Dialog>
  </div>
</template>

<script setup lang="ts">
import Dialog from 'primevue/dialog'
import Checkbox from 'primevue/checkbox'
import LoginContent from '~/components/login/LoginContent.vue'
import LoginNavbar from '~/components/login/LoginNavbar.vue'
import LoginFooter from '~/components/login/LoginFooter.vue'
import LoginCarousel from '~/components/login/LoginCarousel.vue'
import { useBackendApi } from '~/composables/useBackendApi'
import { useToast } from 'primevue/usetoast'
import { marked } from 'marked'

// --- marked 設定 ---
marked.setOptions({
  breaks: true,
  gfm: true
})

const renderMarkdown = (content: string): string => {
  return marked.parse(content) as string
}

const authStore = useAuthStore()
const api = useBackendApi()
const toast = useToast()

const currentWebsite = computed(() => authStore.website)
const route = useRoute()

const displayLoginDialog = ref(false)

const dialogTitle = computed(() => {
  return currentWebsite.value === 'superbox' ? '登入超級函授' : '登入金榜函授'
})

const openLoginDialog = () => {
  displayLoginDialog.value = true
}

onMounted(() => {
  // 載入登入頁時清除 cookie 中的登入資訊，確保乾淨的登入狀態
  // keepWebsite=true：保留品牌資訊，避免無法判斷品牌
  authStore.logout(true)

  if (route.query.q === 'popup') {
    openLoginDialog()
  }
})

definePageMeta({
  layout: false
})

// === 同意書簽署相關狀態 ===
const showConsentDialog = ref(false)
const consentMarkdown = ref('')
const consentHtml = computed(() => renderMarkdown(consentMarkdown.value))
const consentSnapshotToken = ref('')
const consentAgreed = ref(false)
const hasScrolledToBottom = ref(false)
const consentSubmitting = ref(false)
const markdownScrollContainer = ref<HTMLElement | null>(null)

// 暫存登入後待跳轉的資訊
const pendingBrand = ref<'superbox' | 'easylearn'>('superbox')
const pendingStudentPid = ref('')

// 使用者主動確認簽署後才允許關閉 Dialog，否則視為拒絕
const consentConfirmed = ref(false)

// 確認按鈕顏色依品牌決定
const consentBtnSeverity = computed(() => {
  return pendingBrand.value === 'superbox' ? 'warn' : 'primary'
})

/**
 * 接收 LoginContent 的 show-consent 事件，開啟同意書 Dialog
 */
const handleShowConsent = (data: {
  contentMarkdown: string
  snapshotToken: string
  brand: 'superbox' | 'easylearn'
  studentPid: string
}) => {
  consentMarkdown.value = data.contentMarkdown
  consentSnapshotToken.value = data.snapshotToken
  pendingBrand.value = data.brand
  pendingStudentPid.value = data.studentPid

  // 重置 Dialog 狀態
  consentAgreed.value = false
  hasScrolledToBottom.value = false
  consentConfirmed.value = false

  // 關閉登入 Dialog，再開啟同意書 Dialog
  displayLoginDialog.value = false
  showConsentDialog.value = true
}

/**
 * markdown 滾動偵測
 */
const handleMarkdownScroll = (event: Event) => {
  const el = event.target as HTMLElement
  if (!el) return
  // 允許 5px 誤差
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 5) {
    hasScrolledToBottom.value = true
  }
}

/**
 * 同意書 Dialog 關閉事件
 * 若非使用者主動確認簽署，則視為拒絕 → 強制登出
 */
const handleConsentDialogClose = () => {
  if (!consentConfirmed.value) {
    forceLogoutOnConsentRefusal()
  }
}

/**
 * 點擊取消按鈕 → 關閉 Dialog（@hide 會觸發強制登出）
 */
const handleConsentCancel = () => {
  showConsentDialog.value = false
}

/**
 * 拒絕簽署時的強制登出
 */
const forceLogoutOnConsentRefusal = () => {
  authStore.setIsRedirecting(false)
  authStore.logout(true)
  resetConsentState()
  toast.add({
    severity: 'warn',
    summary: '提示',
    detail: '您尚未同意使用者同意書，已自動登出。',
    life: 5000
  })
}

/**
 * 重置同意書相關狀態
 */
const resetConsentState = () => {
  consentMarkdown.value = ''
  consentSnapshotToken.value = ''
  consentAgreed.value = false
  hasScrolledToBottom.value = false
  consentSubmitting.value = false
  consentConfirmed.value = false
  pendingStudentPid.value = ''
}

/**
 * 點擊確認按鈕 → 呼叫 API 4.2 送出簽署資料
 */
const handleConsentConfirm = async () => {
  if (!consentAgreed.value) return

  consentSubmitting.value = true
  try {
    await api.post('/consent/signatures', {
      student_id: pendingStudentPid.value,
      category_type: authStore.website === 'easylearn' ? 'golden' : 'super',
      snapshot_token: consentSnapshotToken.value,
      signed_at: new Date().toISOString()
    })

    // 標記為使用者主動確認，避免 Dialog 關閉時觸發強制登出
    consentConfirmed.value = true
    showConsentDialog.value = false

    // 簽署成功，執行站點跳轉
    authStore.setIsRedirecting(true)
    try {
      await authStore.performSiteRedirect(pendingBrand.value)
    } catch (redirectError) {
      authStore.setIsRedirecting(false)
      console.warn('站點分流跳轉失敗', redirectError)
      toast.add({
        severity: 'warn',
        summary: '提示',
        detail: '伺服器繁忙中，請稍後再試！',
        life: 5000
      })
    }
  } catch (e: any) {
    // 後端原始訊息僅輸出至 console，不顯示給使用者
    console.warn('簽署失敗', e?.response?.status, e?.response?.data?.message)
    toast.add({
      severity: 'error',
      summary: '簽署失敗',
      detail: '簽署失敗，請稍後再試',
      life: 5000
    })
  } finally {
    consentSubmitting.value = false
  }
}
</script>

<style scoped lang="scss">
.login-page {
  min-height: 100vh;
  min-height: 100dvh;
  background-color: #e5e5e5; // 頁面底色（容器外側可見）
  display: flex;
  justify-content: center;
  overflow-y: auto;
}

.login-container {
  width: 100%;
  max-width: 1440px;
  min-height: 100vh;
  min-height: 100dvh;
  background-color: #f5f5f5; // 容器內背景色
  box-shadow: 0 0 20px rgba(0, 0, 0, 0.1); // 可選：增加陰影區分
  display: flex;
  flex-direction: column;
}

.login-main {
  flex: 1;
  min-height: 0;
  min-width: 0;
  padding: clamp(12px, 2vw, 24px);
}

.consent-markdown-container {
  max-height: 60vh;
  overflow-y: auto;
  border: 1px solid var(--p-surface-300);
  border-radius: 8px;
  padding: 1.5rem;
  background-color: var(--p-surface-100);
}

.consent-markdown-content {
  font-size: 0.95rem;
  line-height: 1.7;
  color: var(--p-text-color);

  :deep(h1),
  :deep(h2),
  :deep(h3),
  :deep(h4) {
    margin-top: 1rem;
    margin-bottom: 0.5rem;
    font-weight: 600;
    color: var(--p-text-color);
  }

  :deep(h1) {
    font-size: 1.4rem;
  }

  :deep(h2) {
    font-size: 1.2rem;
  }

  :deep(h3) {
    font-size: 1.05rem;
  }

  :deep(p) {
    margin-bottom: 0.75rem;
    font-weight: 700;
  }

  // 分隔線後的段落恢復正常粗細
  :deep(hr ~ p) {
    font-weight: normal;
  }

  :deep(th) {
    text-align: left;
  }

  :deep(ul),
  :deep(ol) {
    padding-left: 1.5rem;
    margin-bottom: 0.75rem;
  }

  :deep(li) {
    margin-bottom: 0.25rem;
  }

  :deep(a) {
    color: var(--p-primary-color);
    text-decoration: underline;
  }

  :deep(strong) {
    font-weight: 600;
  }

  :deep(blockquote) {
    border-left: 3px solid var(--p-surface-400);
    padding-left: 1rem;
    margin: 0.75rem 0;
    color: var(--p-text-muted-color);
  }
}

.consent-actions {
  margin-top: 1rem;
  padding-top: 1rem;
  border-top: 1px solid var(--p-surface-200);
}

.consent-agree-label {
  font-weight: 500;
  cursor: pointer;
  user-select: none;
}

.consent-agree-disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.consent-scroll-hint {
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--p-orange-500);
  margin-top: 0.5rem;
}
</style>
