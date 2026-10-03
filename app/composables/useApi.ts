import axios from 'axios'

export const useApi = () => {
  const authStore = useAuthStore()

  const api = axios.create({
    baseURL: '/api',
    timeout: 10000, // 全域 API 超時 10 秒
  })

  api.interceptors.request.use((config) => {
    if (authStore.token) {
      config.headers.Authorization = `Bearer ${authStore.token}`
    }
    return config
  })

  api.interceptors.response.use(
    (response) => response,
    (error: { response: { status: number; data: { message: string } } }) => {
      if (error.response?.status === 401) {
        // 觸發全域錯誤對話框
        // 後端回傳的原始訊息僅輸出至 console，不顯示給使用者
        const rawMessage = error.response?.data?.message
        if (rawMessage) console.warn('401 後端訊息:', rawMessage)
        authStore.triggerSessionExpired()
      }
      return Promise.reject(error)
    },
  )

  return api
}