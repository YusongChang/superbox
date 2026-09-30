import axios from 'axios'
import { useAuthStore } from '~/stores/auth'

export const useBackendApi = () => {
    const authStore = useAuthStore()

    // 根據網域類型與環境設定判斷 API 路由前綴
    const { apiDomainPrefix } = useApiRoute()

    const api = axios.create({
        baseURL: `https://${apiDomainPrefix.value}.aivod.com.tw/backend/api`,
        timeout: 10000, // 全域 API 超時 10 秒
    })

    api.interceptors.request.use((config) => {

        const env = import.meta.server ? `SERVER (PID: ${process.pid})` : 'CLIENT (Browser)'
        console.log(`[API-CALL] [${env}] URL: ${config.baseURL}${config.url} | Time: ${new Date().toLocaleString()}`)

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
                const message = error.response?.data?.message || '登入狀態已過期，請重新登入。'
                authStore.triggerSessionExpired(message)
            } else {
                // 其他 HTTP 錯誤 (如 404, 500, 或是網路斷線) 彈出 Toast
                // toast.add({
                //     severity: 'warn',
                //     summary: '提示',
                //     detail: error.response?.data?.message || '與伺服器連線時發生錯誤',
                //     life: 5000
                // })
                console.error(error.response?.data?.message || '與伺服器連線時發生錯誤')
            }
            return Promise.reject(error)
        },
    )

    return api
}