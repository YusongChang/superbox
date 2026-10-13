import { useCurrentSubjectStore } from '~/stores/currentSubject'
import { subjectFromRoute } from '~/utils/currentSubjectRoute'

/**
 * 進入看課頁時記錄當前班級與科目
 * 看課頁本身不寫入 store，由這裡統一處理，讓網址維持唯一事實來源。
 */
export default defineNuxtPlugin(() => {
  const router = useRouter()
  const sync = (route: Parameters<typeof subjectFromRoute>[0]) => {
    const current = subjectFromRoute(route)
    if (current) useCurrentSubjectStore().setCurrent(current.classId, current.subjectId)
  }
  // 先以目前的路由同步一次，再監聽之後的路由切換
  sync(router.currentRoute.value)
  // 導覽被中止或被拒絕（failure 有值）時不記錄
  router.afterEach((to, _from, failure) => {
    if (!failure) sync(to)
  })
})
