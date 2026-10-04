/**
 * 網域角色判斷：區分入口站與分站
 */

/** 分站網域：superbox1~10 / easylearn1~10 後接 "."（含不存在的第 7 站） */
const SHARD_HOSTNAME_PATTERN = /^(superbox|easylearn)(10|[1-9])\./

/**
 * 判斷 hostname 是否為分站網域 (superbox1~10 / easylearn1~10，含不存在的第 7 站)
 * 入口站、POC 入口站、localhost、IP 位址皆回傳 false
 *
 * 刻意區分大小寫：呼叫端須傳入已轉小寫且不含埠號的 hostname（即 URL.hostname 的結果）
 */
export function isShardHostname(hostname: string): boolean {
  return SHARD_HOSTNAME_PATTERN.test(hostname)
}
