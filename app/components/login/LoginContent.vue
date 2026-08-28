<template>
  <div class="login-dialog-container">
    <Form v-slot="$form" :resolver="resolver" class="flex flex-col gap-3" @submit="handleLogin">
      <div class="flex flex-col gap-2">
        <div class="flex justify-start items-center">
          <label for="username">帳號</label>
          <span class="text-red-500 font-medium ml-2">請輸入身分證</span>
        </div>
        <InputText
id="username" v-model="studentpid" name="studentpid" placeholder=""
          @blur="studentpid = studentpid.toUpperCase()" />
        <Message v-if="$form.studentpid?.invalid" severity="error" size="small" variant="simple">
          {{ $form.studentpid.error?.message }}
        </Message>
      </div>
      <div class="flex flex-col gap-2">
        <label for="password">密碼</label>
        <Password
id="password" v-model="studentpw" name="studentpw" :feedback="false" show-clear toggle-mask fluid
          placeholder="" />
        <Message v-if="$form.studentpw?.invalid" severity="error" size="small" variant="simple">
          {{ $form.studentpw.error?.message }}
        </Message>
        <a
href="https://www.public.com.tw/foundpwd" target="_blank" rel="noopener noreferrer"
          class="text-sm flex items-center gap-1.5 self-start text-surface-600 dark:text-surface-400 hover:text-primary transition-colors mt-1">
          <i class="pi pi-exclamation-circle text-orange-500 text-sm"/>
          <span>忘記密碼?</span>
        </a>
      </div>

      <Message v-if="error" severity="error" :closable="false" class="mb-2">{{ error }}</Message>

      <Button type="submit" label="登入" :severity="severity" :loading="loading" class="w-full" />
    </Form>
  </div>
</template>

<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import { useBackendApi } from '~/composables/useBackendApi'
import { useToast } from 'primevue/usetoast'
import { Form } from '@primevue/forms'

const props = defineProps<{
  website?: 'superbox' | 'easylearn'
}>()

const studentpid = ref('')
const studentpw = ref('')
const loading = ref(false)
const error = ref('')
const authStore = useAuthStore()
const api = useBackendApi()
const toast = useToast()

const severity = computed(() => {
  return props.website === 'superbox' ? 'warn' : 'primary'
})

const emit = defineEmits(['login-click', 'show-consent'])


// 表單驗證規則
const resolver = ({ values }: any) => {
  const errors: Record<string, any[]> = {}

  const pid = values.studentpid || ''
  if (!pid) {
    errors.studentpid = [{ message: '請輸入帳號' }]
  } else {
    if (pid.length !== 10) {
      errors.studentpid = [{ message: '帳號必須為 10 碼' }]
    }
    if (!/^[a-zA-Z]/.test(pid)) {
      errors.studentpid = [{ message: '帳號開頭必須為英文字母' }]
    }
    // eslint-disable-next-line no-control-regex
    if (/[^\x00-\x7F]/.test(pid)) {
      errors.studentpid = [{ message: '帳號禁止輸入全型字元' }]
    }
  }

  const pw = values.studentpw || ''
  if (!pw) {
    errors.studentpw = [{ message: '請輸入密碼' }]
  } else {
    if (pw.length < 4) {
      errors.studentpw = [{ message: '密碼不得少於 4 碼' }]
    }
    // eslint-disable-next-line no-control-regex
    if (/[^\x00-\x7F]/.test(pw)) {
      errors.studentpw = [{ message: '密碼禁止輸入全型字元' }]
    }
  }

  return { errors }
}

const handleLogin = async (e: any) => {
  // 如果驗證不通過，直接返回
  if (!e.valid) {
    return
  }

  studentpid.value = studentpid.value.toUpperCase()

  // 暫存登入資訊（清空輸入後 API 仍需使用原始值）
  const loginPid = studentpid.value
  const loginPw = studentpw.value

  loading.value = true
  error.value = ''

  try {
    const uuid = crypto.randomUUID()
    const prodkind = props.website === 'easylearn' ? 'C' : 'B'
    const response = await api.post('/login', {
      studentpid: loginPid,
      studentpw: loginPw,
      uuid: uuid,
      prodkind: prodkind,
      client: 'web'
    })

    const data = response.data

    if (data.error_code === 0) {
      const { student, token } = data
      const brand = props.website || 'superbox'

      // 標記準備跨網域跳轉，避免觸發全域快取同步遮罩
      authStore.setIsRedirecting(true)

      // 建立使用者物件（不含課程資料，課程由 courseStore 管理）
      const newUser = {
        studentpid: student.studentpid,
        name: student.name,
        check: student.check,
        depcode: student.depcode,
        branch: student.branch,
        website: brand,
      }

      // 存入 store
      authStore.setUser(newUser)
      authStore.setToken(token)
      authStore.setWebsite(props.website || null)

      // 暫時停用同意書直接跳轉
      tempDirect()
      // // === 同意書簽署檢查 (API 4.3) ===
      // try {
      //   const signatureRes = await api.post('/consent/signatures/check', {
      //     student_id: student.studentpid,
      //     category_type: authStore.website === 'easylearn' ? 'golden' : 'super'
      //   })

      //   if (signatureRes.data?.data?.has_signature === true) {
      //     // 已簽署 → 直接跳轉分站
      //     try {
      //       await authStore.performSiteRedirect(brand)
      //     } catch (redirectError) {
      //       authStore.setIsRedirecting(false)
      //       console.warn('站點分流跳轉失敗', redirectError)
      //       toast.add({
      //         severity: 'warn',
      //         summary: '提示',
      //         detail: '伺服器繁忙中，請稍後再試！',
      //         life: 5000
      //       })
      //     }
      //   } else {
      //     // 未簽署 → 取得同意書 (API 4.1) 並通知父元件開啟 Dialog
      //     authStore.setIsRedirecting(false)

      //     try {
      //       const consentRes = await api.post('/consent/form', {
      //         category_type: authStore.website === 'easylearn' ? 'golden' : 'super'
      //       })

      //       const consentData = consentRes.data?.data
      //       // 通知父元件 (login.vue) 開啟同意書 Dialog
      //       emit('show-consent', {
      //         contentMarkdown: consentData?.content_markdown || '',
      //         snapshotToken: consentData?.snapshot_token || '',
      //         brand: brand,
      //         studentPid: student.studentpid
      //       })
      //     } catch (consentError: any) {
      //       console.error('取得同意書失敗', consentError)
      //       toast.add({
      //         severity: 'error',
      //         summary: '錯誤',
      //         detail: '無法取得同意書，請稍後再試。',
      //         life: 5000
      //       })
      //       // 取得同意書失敗 → 登出
      //       authStore.logout(true)
      //     }
      //   }
      // } catch (signatureError: any) {
      //   console.error('查詢簽署狀態失敗', signatureError)
      //   toast.add({
      //     severity: 'error',
      //     summary: '錯誤',
      //     detail: '無法查詢簽署狀態，請稍後再試。',
      //     life: 5000
      //   })
      //   authStore.setIsRedirecting(false)
      //   authStore.logout(true)
      // }
    } else {
      const msg = data.message || '請稍後再試'
      error.value = msg
      toast.add({
        severity: 'error',
        summary: '提示',
        detail: msg,
        life: 5000
      })
    }

  } catch (e: any) {
    const msg = e.response?.status === 502 ? '智基伺服器忙碌中，請稍後再試' : (e.response?.data?.message || '發生未知的錯誤')
    error.value = msg
    toast.add({
      severity: 'error',
      summary: '提示',
      detail: msg,
      life: 5000
    })
  } finally {
    loading.value = false
  }
}
/**
 * 暫時直接跳轉
 */
const tempDirect = async () => {
  const brand = props.website || 'superbox'

  try {
    await authStore.performSiteRedirect(brand)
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
}
</script>

<style scoped lang="scss">
label {
  font-weight: 500;
  color: var(--p-text-color);
}
</style>