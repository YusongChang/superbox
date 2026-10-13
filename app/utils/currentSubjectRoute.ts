/**
 * 從路由取出看課頁的班級與科目
 * 只認 /courses/:classId/:id；任一參數不是非空字串時回傳 null。
 */
export function subjectFromRoute(route: {
  path: string
  params: Record<string, string | string[] | undefined>
}): { classId: string; subjectId: string } | null {
  if (!route.path.startsWith('/courses/')) return null
  const { classId, id } = route.params
  if (typeof classId !== 'string' || classId === '') return null
  if (typeof id !== 'string' || id === '') return null
  return { classId, subjectId: id }
}
