/**
 * 併發控制工具
 */

/**
 * 以有限併發數執行非同步工作，結果格式與 Promise.allSettled 相同。
 *
 * - 同一時間最多只有 `limit` 個 `fn` 尚未完成；任一個完成就立刻開始下一個（不必等整批做完）
 * - 依輸入順序開始執行，回傳陣列的長度與順序與 `items` 一致
 * - `fn` 同步丟出例外或回傳 rejected promise，都記為 `{ status: 'rejected', reason }`；整體永遠不會 reject
 * - `limit` 小於 1 或不是有限數字時視為 1；小數無條件捨去（注意：傳入 Infinity 也視為 1，不代表「不限制」）
 * - `items` 為空陣列時直接回傳 `[]`，不呼叫 `fn`
 */
export async function allSettledWithLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const total = items.length
  const results: PromiseSettledResult<R>[] = new Array(total)
  if (total === 0) return results

  // limit 非有限數字或小於 1 時視為 1，小數捨去，且不超過項目數
  const safeLimit = Number.isFinite(limit) ? Math.max(1, Math.floor(limit)) : 1
  const workerCount = Math.min(safeLimit, total)

  let next = 0
  const worker = async (): Promise<void> => {
    while (next < total) {
      const index = next++
      try {
        // await 同時涵蓋同步丟出的例外與 rejected promise
        const value = await fn(items[index] as T, index)
        results[index] = { status: 'fulfilled', value }
      } catch (reason) {
        results[index] = { status: 'rejected', reason }
      }
    }
  }

  await Promise.all(Array.from({ length: workerCount }, worker))
  return results
}
