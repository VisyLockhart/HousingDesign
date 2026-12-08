# SCHEMA — 資料格式與外部 API

與程式一致。格式或用法改變時,和程式放同一個 PR 更新。不自動載入,改到相關程式時才讀。
型別定義的正本在程式裡,這裡是導覽與重點。

## 1. 輸入:佈局檔(`.json`)

MakePlace / Re:MakePlace / 遊戲內插件存出。解析在 `src/app/core/layout-file.ts`(`parseLayout`),完整欄位說明見 `docs/research.md` §2。

採購單只讀這些欄位:

| 欄位 | 用途 |
|---|---|
| `houseSize` | 房型 |
| `interiorFurniture[]`、`exteriorFurniture[]` | 家具:`itemId`、`name`(備用)、`properties.color`(RRGGBBAA,取前 6 碼)、`properties.material`(畫框內容) |
| `interiorFixture[]`、`exteriorFixture[]` | 房屋部件:`itemId`、`level`、`type`;`Main` 視為 `Ground Floor`,以「樓層 + 類型 + itemId」去重(D-0005) |

解析結果是 `LayoutFile { fileName, houseSize, interior, exterior, fixtures }`;染色正規化成 6 碼大寫 RGB,沒染色為空字串。不是佈局檔時丟 `LayoutFileError`,訊息直接給使用者看。

## 2. 產生的資料(`public/data/`)

由 `npm run data`(`tools/build-data.mjs`、`tools/npc-shops.mjs`)從 `thewakingsands/ffxiv-datamining-tc` 產生。每個檔案都有 `generatedAt`、`source`。

### `items.json`

```
items: { "<itemId>": [名稱, 圖示編號, 旗標, NPC 商店價, 分類] }
```

- 型別 `ItemTuple`(`src/app/core/game-data.ts`)。
- 旗標位元:`1` 不可交易、`2` NPC 商店有賣、`4` 可上市場板(依 Universalis,D-0004)。
- 圖示網址由 `iconUrl(icon)` 組成 XIVAPI 路徑。

### `dyes.json`

```
dyes: [{ id, itemId, name, hex, shade, order }]
```

- `hex` 是 6 碼大寫 RGB;染劑對應見 `matchDye`(D-0005)。

### `shops.json`

型別 `ShopsFile`(`src/app/core/shops.ts`):

| 鍵 | 內容 |
|---|---|
| `maps` | `{ <地圖 Id>: { file, sf, region, name, labels, marks } }`;`labels`、`marks` 的 x / y 是底圖上 0~1 的比例 |
| `places` | `[NPC 名稱, 稱號, 地圖 Id, x, y]` 陣列;x / y 是遊戲內地圖座標 |
| `items` | `{ <itemId>: [places 索引…] }`,用 gil 買 |
| `ex` | `{ <itemId>: [[[兌換物品, 數量]…], [places 索引…]]… }`,兌換 |
| `cur` | `{ <兌換物品 Id>: [名稱, 圖示] }` |
| `craft` | `{ <itemId>: [[職業, 等級]…] }` |
| `_license` | 地圖素材的著作權聲明 |

### `public/game/`

- `maps/<file>.webp`:地圖底圖(XIVAPI 下載後轉 WebP)。
- `map-icons/<i>.png`:地圖標示圖示。

## 3. 外部 API

### Universalis(查價)

`src/app/core/market.ts`。

- `GET https://universalis.app/api/v2/陸行鳥/<id,id,…>?listings=20&entries=100&entriesWithin=604800`
- 一次最多 40 件(`BATCH_SIZE`,R-006),逾時 15 秒。伺服器錯誤(5xx)或網路斷線重試一次;429 與逾時不重試,429 時停止查剩下的批次。
- 只計 `WORLDS` 裡的 7 個開放伺服器。
- 整理成 `MarketPrice { itemId, median7d, sales, salesCapped, minListing, minListingWorld, lastUpload }`。

### XIVAPI(物品圖示)

- `https://v2.xivapi.com/api/asset?path=ui/icon/<folder>/<id>_hr1.tex&format=png`
- 執行時載入,由 Service Worker 的 `item-icons` dataGroup 快取 30 天。

## 4. 本機儲存(localStorage)

`src/app/core/storage.ts`,鍵名前綴 `fl:`。

| 鍵 | 內容 |
|---|---|
| `fl:settings` | `{ basis, motion }`:價格依據(`median` / `ask`)、特效偏好(`auto` / `standard` / `reduced`) |
| `fl:last-file` | `{ name, text }`:上次開的佈局檔;關閉清單時寫 `null` |
| `fl:bought:<fingerprint>` | 已購買勾選;`fingerprint` 是檔案內容的 FNV-1a 指紋 |
