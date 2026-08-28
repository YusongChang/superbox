module.exports = {
    apps: [
        {
            name: 'nuxt-v4-app',
            script: './server/index.mjs', // 核心編譯檔路徑
            cwd: '/var/www/frontend/web',         // 指定 PM2 執行的工作目錄
            exec_mode: 'cluster',                 // 啟用叢集模式
            instances: 'max',                     // 自動善用所有 CPU 核心
            autorestart: true,                    // 程式異常崩潰時自動重啟
            watch: false,                         // 生產環境請關閉 watch，避免刪除檔案時觸發無限重啟
            max_memory_restart: '1G',             // 記憶體超過 1GB 自動重啟防止洩漏
            env: {
                NODE_ENV: 'production',
                PORT: 3000,                         // 您可以自行修改網頁服務的連接埠
                HOST: '127.0.0.1'                   // 若有搭配 Nginx 建議設為 127.0.0.1 提高安全性
            }
        }
    ]
}