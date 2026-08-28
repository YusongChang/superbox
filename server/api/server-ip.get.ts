import { networkInterfaces } from 'os'

/**
 * 取得主機 IP 最後一段（octet）
 * 用於分流備援判斷：最後一段為 80 → 1-3 站，90 → 4-6 站
 */
export default defineEventHandler(() => {
    const nets = networkInterfaces()
    let ipSuffix: string | null = null

    // 遍歷所有網路介面，找到第一個非內部的 IPv4 位址
    for (const name of Object.keys(nets)) {
        const interfaces = nets[name]
        if (!interfaces) continue

        for (const iface of interfaces) {
            // 跳過 loopback 和非 IPv4
            if (iface.internal || iface.family !== 'IPv4') continue

            // 取得 IP 最後一段
            const parts = iface.address.split('.')
            ipSuffix = parts[parts.length - 1] ?? null
            break
        }
        if (ipSuffix) break
    }

    return {
        ip_suffix: ipSuffix
    }
})
