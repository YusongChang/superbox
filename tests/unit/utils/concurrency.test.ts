import { describe, it, expect, vi } from 'vitest'
import { allSettledWithLimit } from '~/utils/concurrency'

interface Deferred<T = string> {
  promise: Promise<T>
  resolve: (v: T) => void
  reject: (e: unknown) => void
}

const deferred = <T = string>(): Deferred<T> => {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

// 以 macrotask 讓所有已排入的 microtask 跑完（不依賴實作內的 microtask 數量）
const tick = async () => {
  await new Promise<void>((resolve) => setTimeout(resolve, 0))
}

/**
 * 建立可手動控制的 fn：每個 index 一個 deferred，並記錄開始順序與同時進行數
 */
const setup = (count: number) => {
  const defs = Array.from({ length: count }, () => deferred<string>())
  const started: number[] = []
  const args: Array<[unknown, number]> = []
  const state = { current: 0, max: 0 }
  const fn = vi.fn((item: unknown, index: number) => {
    started.push(index)
    args.push([item, index])
    state.current++
    state.max = Math.max(state.max, state.current)
    return defs[index]!.promise.finally(() => {
      state.current--
    })
  })
  return { defs, started, args, state, fn }
}

const items = (n: number) => Array.from({ length: n }, (_, i) => `item-${i}`)

describe('allSettledWithLimit', () => {
  it('同時進行數不超過 limit，且全部完成後回傳全部結果', async () => {
    const { defs, state, fn, started } = setup(7)
    const p = allSettledWithLimit(items(7), 3, fn)
    await tick()
    expect(started).toEqual([0, 1, 2])

    for (let i = 0; i < 7; i++) {
      defs[i]!.resolve(`r${i}`)
      await tick()
    }
    const res = await p
    expect(state.max).toBe(3)
    expect(started).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(res).toHaveLength(7)
    expect(res.every((r) => r.status === 'fulfilled')).toBe(true)
  })

  it('任一個完成就立刻啟動下一個（滑動視窗，不等整批）', async () => {
    const { defs, started, fn } = setup(4)
    const p = allSettledWithLimit(items(4), 2, fn)
    await tick()
    expect(started).toEqual([0, 1])

    // 只完成 item 0，item 1 仍 pending，item 2 應該已經開始
    defs[0]!.resolve('a')
    await tick()
    expect(started).toEqual([0, 1, 2])

    // 再完成 item 2（item 1 依然 pending），item 3 應該接著開始
    defs[2]!.resolve('c')
    await tick()
    expect(started).toEqual([0, 1, 2, 3])

    defs[1]!.resolve('b')
    defs[3]!.resolve('d')
    const res = await p
    expect(res.map((r) => (r as PromiseFulfilledResult<string>).value)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('依輸入順序啟動，且 fn 收到 (item, index)', async () => {
    const list = ['國文', '英文', '數學', '自然']
    const { defs, args, fn } = setup(4)
    const p = allSettledWithLimit(list, 1, fn)
    for (let i = 0; i < 4; i++) {
      await tick()
      // 每次只會有一個啟動
      expect(args).toHaveLength(i + 1)
      defs[i]!.resolve(`ok${i}`)
    }
    await p
    expect(args).toEqual([
      ['國文', 0],
      ['英文', 1],
      ['數學', 2],
      ['自然', 3],
    ])
  })

  it('混合成功與失敗時，結果長度與順序與輸入一致（即使完成順序相反）', async () => {
    const { defs, fn } = setup(4)
    const err = new Error('壞掉了')
    const p = allSettledWithLimit(items(4), 4, fn)
    await tick()
    // 以相反順序完成
    defs[3]!.resolve('第四')
    defs[2]!.reject(err)
    defs[1]!.resolve('第二')
    defs[0]!.reject('字串原因')
    const res = await p

    expect(res).toHaveLength(4)
    expect(res[0]).toEqual({ status: 'rejected', reason: '字串原因' })
    expect(res[1]).toEqual({ status: 'fulfilled', value: '第二' })
    expect(res[2]).toEqual({ status: 'rejected', reason: err })
    expect(res[3]).toEqual({ status: 'fulfilled', value: '第四' })
  })

  it('與 Promise.allSettled 的結果形狀一致', async () => {
    const fn = (item: number) => (item % 2 === 0 ? Promise.resolve(item * 2) : Promise.reject(new Error(`bad ${item}`)))
    const input = [0, 1, 2, 3, 4]
    const expected = await Promise.allSettled(input.map((x) => fn(x)))
    const actual = await allSettledWithLimit(input, 2, fn)
    expect(actual).toEqual(expected)
  })

  it('fn 同步丟出例外記為 rejected，整體仍 resolve，且其餘項目照常執行', async () => {
    const boom = new Error('sync boom')
    const fn = vi.fn((item: number): Promise<number> => {
      if (item === 1) throw boom
      return Promise.resolve(item)
    })
    const res = await allSettledWithLimit([0, 1, 2], 2, fn)
    expect(fn).toHaveBeenCalledTimes(3)
    expect(res).toEqual([
      { status: 'fulfilled', value: 0 },
      { status: 'rejected', reason: boom },
      { status: 'fulfilled', value: 2 },
    ])
  })

  it('同步丟出例外不會佔用併發名額', async () => {
    const { defs, started, fn } = setup(3)
    const wrapped = (item: unknown, index: number) => {
      if (index === 0) throw new Error('sync')
      return fn(item, index)
    }
    const p = allSettledWithLimit(items(3), 1, wrapped)
    await tick()
    // index 0 同步失敗後，index 1 應立即接手
    expect(started).toEqual([1])
    defs[1]!.resolve('x')
    await tick()
    expect(started).toEqual([1, 2])
    defs[2]!.resolve('y')
    const res = await p
    expect(res.map((r) => r.status)).toEqual(['rejected', 'fulfilled', 'fulfilled'])
  })

  it.each([
    ['0', 0],
    ['-1', -1],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['-Infinity', Number.NEGATIVE_INFINITY],
    ['0.5', 0.5],
  ])('limit = %s 視為 1（同一時間只執行 1 個）', async (_label, limit) => {
    const { defs, started, state, fn } = setup(3)
    const p = allSettledWithLimit(items(3), limit, fn)
    await tick()
    expect(started).toEqual([0])
    for (let i = 0; i < 3; i++) {
      defs[i]!.resolve(`r${i}`)
      await tick()
    }
    await p
    expect(state.max).toBe(1)
    expect(started).toEqual([0, 1, 2])
  })

  it('limit = 2.9 無條件捨去為 2', async () => {
    const { defs, started, state, fn } = setup(5)
    const p = allSettledWithLimit(items(5), 2.9, fn)
    await tick()
    expect(started).toEqual([0, 1])
    for (let i = 0; i < 5; i++) {
      defs[i]!.resolve(`r${i}`)
      await tick()
    }
    await p
    expect(state.max).toBe(2)
  })

  it('limit 大於項目數時全部一起啟動', async () => {
    const { defs, started, state, fn } = setup(3)
    const p = allSettledWithLimit(items(3), 100, fn)
    await tick()
    expect(started).toEqual([0, 1, 2])
    defs.forEach((d, i) => d.resolve(`r${i}`))
    const res = await p
    expect(res).toHaveLength(3)
    expect(state.max).toBe(3)
  })

  it('limit 等於項目數', async () => {
    const { defs, started, fn } = setup(3)
    const p = allSettledWithLimit(items(3), 3, fn)
    await tick()
    expect(started).toEqual([0, 1, 2])
    defs.forEach((d, i) => d.resolve(`r${i}`))
    await p
  })

  it('空陣列回傳 []，且不呼叫 fn', async () => {
    const fn = vi.fn(() => Promise.resolve('x'))
    const res = await allSettledWithLimit([], 4, fn)
    expect(res).toEqual([])
    expect(fn).not.toHaveBeenCalled()
  })

  it('單一項目', async () => {
    const res = await allSettledWithLimit(['只有一個'], 4, (s) => Promise.resolve(s.length))
    expect(res).toEqual([{ status: 'fulfilled', value: 4 }])
  })

  it('全部失敗時仍 resolve 並保留各自的 reason', async () => {
    const res = await allSettledWithLimit([1, 2, 3], 2, (n) => Promise.reject(new Error(`e${n}`)))
    expect(res.every((r) => r.status === 'rejected')).toBe(true)
    expect(res.map((r) => (r as PromiseRejectedResult).reason.message)).toEqual(['e1', 'e2', 'e3'])
  })

  it('不會在所有項目結束前提早 resolve', async () => {
    const { defs, fn } = setup(3)
    let done = false
    const p = allSettledWithLimit(items(3), 2, fn).then((r) => {
      done = true
      return r
    })
    await tick()
    defs[0]!.resolve('a')
    defs[1]!.resolve('b')
    await tick()
    expect(done).toBe(false)
    defs[2]!.resolve('c')
    await p
    expect(done).toBe(true)
  })

  it('支援 CJK 項目（字串長度、順序保持）', async () => {
    const list = ['超級函授', '金榜函授', '看課系統', '𠮷野家']
    const res = await allSettledWithLimit(list, 2, async (s, i) => `${i}:${s}:${s.length}`)
    expect(res.map((r) => (r as PromiseFulfilledResult<string>).value)).toEqual([
      '0:超級函授:4',
      '1:金榜函授:4',
      '2:看課系統:4',
      '3:𠮷野家:4', // 𠮷 為代理對，.length 為 2
    ])
  })
})
