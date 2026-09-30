import { useAuthStore } from '~/stores/auth'

export default defineNuxtRouteMiddleware((to, _from) => {
  const authStore = useAuthStore()
  // 允許 login 頁面無需驗證
  const publicPaths = ['/login']
  if (publicPaths.includes(to.path)) {
    return
  }

  if (!authStore.isAuthenticated) {
    return navigateTo(`https://${authStore.website || 'superbox'}.aivod.com.tw/login`, { external: true, replace: true })
  }
})