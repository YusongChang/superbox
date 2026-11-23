取得推播記錄列表 API 格式說明
URL: https://[品牌].aivod.com.tw/backend/api/notification/list
Method: POST
Header: {"Authorization": "Bearer Token"}
Body: 傳入 json 範例 {"status": "success", "page": 1, "per_page": 20}
傳入參數意義:
status: success 查詢成功推播, failed 查詢失敗推播
page: 當前頁碼
per_page: 每頁顯示資料筆數
成功回應(200):
{
  "success": true,
  "message": "獲取推播列表成功",
  "data": {
    "list": [
      {
        "id": 6,
        "title": "114年司法⼆試考試報名",
        "body": "114年司法特考第⼆試報名將於近期開始，請相關考⽣留意報名時間",
        "status": "success",
        "error_code": 25,
        "message": "Azure推播發送成功",
        "azure_status": 200,
        "created_at": "2026-04-24 14:50:43"
      },
      {
        "id": 7,
        "title": "115年司法⼆試考試報名1",
        "body": "115年司法特考第⼆試報名將於近期開始，請相關考⽣留意報名時間",
        "status": "success",
        "error_code": 25,
        "message": "Azure推播發送成功",
        "azure_status": 200,
        "created_at": "2026-04-24 14:50:43"
      }
    ],
    "pagination": {
      "current_page": 1,
      "per_page": 20,
      "total": 2,
      "last_page": 1
    }
  }
}
參數說明:
success: true 成功 false 失敗
message: 成功或失敗訊息
data: 回傳資料物件
list: 列表陣列
id: 推播ID
title: 推播標題
body: 推播內容
status: 推播狀態
error_code: 錯誤碼
message: 錯誤或成功訊息
azure_status: Azure推播狀態
created_at: 推播時間
pagination: 分頁資訊
current_page: 當前頁碼
per_page: 每頁顯示資料筆數
total: 資料總數
last_page: 最後頁碼
錯誤回應(400)
{
  "success": false,
  "message": "請求參數錯誤：每⾴筆數必須為整數",
  "error_code": "VALIDATION_ERROR"
}
參數說明
success: true 成功 false 失敗
message: 成功或失敗訊息
error_code: 錯誤碼
