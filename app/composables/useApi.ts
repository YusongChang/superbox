import axios from 'axios'

export const useApi = () => {
  const authStore = useAuthStore()

  const api = axios.create({
    baseURL: '/api',
  })

  api.interceptors.request.use((config: any) => {
    if (authStore.token) {
      config.headers.Authorization = `Bearer ${authStore.token}`
    }
    return config
  })

  api.interceptors.response.use(
    (response: any) => response,
    (error: { response: { status: number; data: { message: string } } }) => {
      if (error.response?.status === 401) {
        // 觸發全域錯誤對話框
        const message = error.response.data?.message || '登入狀態已過期，請重新登入。'
        authStore.triggerSessionExpired(message)
      }
      return Promise.reject(error)
    },
  )

  return api
}