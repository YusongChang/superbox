/**
 * 併發控制工具
 */

/**
 * 以有限併發數執行非同步工作，結果格式與 Promise.allSettled 相同。
 *
 * - 同一時間最多只有 `limit` 個 `fn` 尚未完成；任一個完成就立刻開始下一個（不必等整批做完）
 * - 依輸入順序開始執行，回傳陣列的長度與順序與 `items` 一致
 * - `fn` 同步丟出例外或回傳 rejected promise，都記為 `{ status: 'rejected', reason }`；整體永遠不會 reject
 * - `limit` 小於 1 或不是有限數字時視為 1；小數無條件捨去
 * - `items` 為空陣列時直接回傳 `[]`，不呼叫 `fn`
 */
export async function allSettledWithLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  // Wave 0 凍結簽章，實作於下一波補上
  void items
  void limit
  void fn
  throw new Error('allSettledWithLimit: not implemented')
}
