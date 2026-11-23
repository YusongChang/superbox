# cf_note_read 已讀 API

本版支援公告（`announcement`）、一般推播（`push`）及私訊推播（`private_push`）。

## 共用 Header

兩支 API 都需要帶登入後取得的 Bearer Token：

```http
Authorization: Bearer <登入後取得的 Token>
```

## POST：記錄已讀

```text
POST https://cf_note_read.jurui2008.workers.dev/reads
```

Header 另外帶：

```http
Content-Type: application/json
```

請求 Body：

```json
{
  "type": "announcement",
  "id": "101"
}
```

- `type`：公告使用 `announcement`，一般推播使用 `push`，私訊推播使用 `private_push`。
- `id`：原公告／推播的 ID，必須傳字串，例如 `"101"`，不可直接傳數字 `101`。
- 相同學生重複標記同一則內容，依樣會回傳成功，但不會重複新增。

私訊推播請求 Body：

```json
{
  "type": "private_push",
  "id": "123"
}
```

私訊的 `id` 使用原私訊內容 API 的 ID。只記錄目前 Token 所屬學生的已讀狀態，不需傳收件學生清單；哪些學生能接收／查看私訊，由原私訊內容 API 管理。

成功回應（HTTP 200）：

```json
{
  "success": true
}
```

## GET：取得全部已讀 ID

```text
GET https://cf_note_read.jurui2008.workers.dev/reads
```

帶共用 Header 即可，不需 Body 或 Query 參數。

成功回應（HTTP 200）：

```json
{
  "announcement": ["101", "102"],
  "push": ["6", "7"],
  "private_push": ["123", "124"]
}
```

沒有已讀紀錄時：

```json
{
  "announcement": [],
  "push": [],
  "private_push": []
}
```

回傳目前 Token 所屬學生的全部已讀 ID，三個陣列內的 ID 都是字串；沒有該類型的已讀紀錄時，該欄位回傳空陣列。

## 錯誤說明

錯誤回應範例：

```json
{
  "message": "Invalid type or id"
}
```

| HTTP 狀態碼 | message                             | 說明                                                        |
| ----------- | ----------------------------------- | ----------------------------------------------------------- |
| 400         | `Invalid JSON body`               | Body 不是有效 JSON                                          |
| 400         | `Invalid type or id`              | type 不合法，或 id 不是字串、為空值或只有空白               |
| 401         | `Invalid or missing bearer token` | 未帶 Bearer Token、Token 格式無法解析，或缺少有效的學生 sub |
| 403         | `Origin not allowed`              | 呼叫網站的 Origin 不在允許清單                              |
| 403         | `Headers not allowed`             | 瀏覽器跨網域預檢包含不允許的 Header                         |
| 404         | `Not found`                       | API 路徑錯誤                                                |
| 405         | `Method not allowed`              | HTTP 方法不支援                                             |

資料庫錯誤會回傳 `code`、`retryable` 與 `request_id`：

```json
{
  "message": "資料庫忙碌，請稍後重試",
  "code": "DB_BUSY",
  "retryable": true,
  "request_id": "2d2dbbfa-0838-4e3d-928c-bd80d7bf2b05"
}
```

| HTTP 狀態碼 | code                       | message                                    | retryable |
| ----------- | -------------------------- | ------------------------------------------ | --------- |
| 503         | `DB_BUSY`                | 資料庫忙碌，請稍後重試                     | true      |
| 504         | `DB_TIMEOUT`             | 資料庫回應逾時，請稍後重試                 | true      |
| 503         | `DB_UNAVAILABLE`         | 資料庫暫時無法連線，請稍後重試             | true      |
| 503         | `DB_QUOTA_EXCEEDED`      | 已讀服務使用額度已達上限，請聯絡管理員     | false     |
| 503         | `DB_STORAGE_FULL`        | 已讀服務儲存空間不足，請聯絡管理員         | false     |
| 500         | `DB_CONFIGURATION_ERROR` | 已讀服務設定異常，請聯絡管理員             | false     |
| 500         | `DB_ERROR`               | 已讀服務發生異常，請提供錯誤編號聯絡管理員 | false     |

讀取失敗時不要視為全部未讀；寫入失敗時不要直接標記已讀。
