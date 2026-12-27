# SCHEMA — 資料格式與外部 API

與程式一致。格式或用法改變時,和程式放同一個 PR 更新。不自動載入,改到相關程式時才讀。
型別定義的正本在程式裡,這裡是導覽與重點。

## 1. 輸入:佈局檔(`.json`)

MakePlace / Re:MakePlace / 遊戲內插件存出。解析在 `src/app/core/layout-file.ts`(`parseLayout`),完整欄位說明見 `docs/research.md` §2。

**編碼:**Re:MakePlace 存成 UTF-16 LE 加 BOM,MakePlace 與插件是 UTF-8。讀檔一律經 `decodeLayoutBytes`:有 BOM 依 BOM;沒有時看前兩個位元組(佈局檔以 `{` 開頭,其中一個是 0 就是 UTF-16),否則當 UTF-8。不要用 `File.text()`,它一律當 UTF-8。localStorage 存的是解碼後的文字。

採購單只讀這些欄位:

| 欄位 | 用途 |
|---|---|
| `houseSize` | 房型 |
| `interiorFurniture[]`、`exteriorFurniture[]` | 家具:`itemId`、`name`(備用)、`properties.color`(RRGGBBAA,取前 6 碼)、`properties.material`(畫框內容;隔離牆是換貼的牆紙,3D 檢視用) |
| `interiorFixture[]`、`exteriorFixture[]` | 房屋部件:`itemId`、`level`、`type`;`Main` 視為 `Ground Floor`,以「樓層 + 類型 + itemId」去重(D-0005) |

3D 檢視另外讀 `interiorFixture` 裡 `type: District` 的 `name`(內裝風格)與家具的 `transform`(`location`、`rotation` 四元數、`scale`;缺的欄位用預設值,數字不合法時整個略過)。

**座標單位:**`location ÷ interiorScale`(庭具用 `exteriorScale`)是遊戲座標(公尺)。Re:MakePlace 本身存公分;Re:MakePlace 的遊戲內插件(ReMakePlacePlugin)存公尺、`interiorScale: 1`,插件讀檔時也是這樣還原(`SaveLayoutManager.cs` 的 `descale`)。解析時一律換成公分(`locationToCm`);`interiorScale` 缺少或不是正數時當作公分。軸向兩者相同,只差比例。

**District 名稱:**Re:MakePlace 存 `The Goblet`、`The Lavender Beds` 這類名稱;插件存 `Mist`、`Lavender Beds`、`Goblet`、`Shirogane`、`Empyreum`、`Minimalist`、`Dark Minimalist`。`resolveStyle` 把名稱去掉 `The `、空白並轉小寫後,先比對 `styleAliases` 的鍵(同樣正規化),再比對風格資料夾名;都對不上時用房型的預設風格。

解析結果是 `LayoutFile { fileName, houseSize, district, interior, exterior, fixtures }`,家具多一個選用的 `transform`;染色正規化成 6 碼大寫 RGB,沒染色為空字串。不是佈局檔時丟 `LayoutFileError`,訊息直接給使用者看。

## 2. 產生的資料(`public/data/`)

由 `npm run data`(`tools/build-data.mjs`、`tools/npc-shops.mjs`)從 `thewakingsands/ffxiv-datamining-tc` 產生。每個檔案都有 `generatedAt`、`source`。

### `items.json`

```
items:   { "<itemId>": [名稱, 圖示編號, 旗標, NPC 商店價, 分類, 版本] }
unnamed: [[起始 ID, 結束 ID, 版本], …]
```

- 型別 `ItemTuple`(`src/app/core/game-data.ts`)。
- 旗標位元:`1` 不可交易、`2` NPC 商店有賣、`4` 可上市場板(依 Universalis,D-0004)。
- 版本:繁中服在哪個版本開放(數字,例如 `7.15`、`7`),查不到為 0。FFXIV 的版本號可以直接當小數比大小。來源與修正規則見 D-0010:Teamcraft 的 `item-patch.json`、`patch-names.json`,加上 `tools/patch-fixes.json`(`{ <itemId>: 版本 }`,進 git,用 `npm run data -- --patch-fixes` 從 Re:MakePlace 的 `ItemData` 重做)。邏輯在 `tools/patches.mjs`,有測試。
- `unnamed`:Teamcraft 或 Re:MakePlace 有、繁中資料還沒有名稱的物品,依 ID 排序的區段。佈局檔用到新道具時,靠它知道是哪一版(`patchOf`)。包含所有種類的物品,不只家具。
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

## 2b. 3D 檢視的資料(`public/data/3d/`、模型檔)

由 `npm run models`(`tools/build-models.mjs`)從 Re:MakePlace 的資源檔產生(D-0008 第 2、3 節)。對照邏輯在 `tools/models/catalog.mjs`,有測試。
頁面怎麼用這些資料:`src/app/three/scene-plan.ts`(`planScene`,純資料轉換,有測試)整理出要擺的東西,`house-scene.ts` 用 three.js 載入與繪製。

**Service Worker:**`/data/3d/*.json` 在 `data-3d` 群組,第一次開 3D 檢視時才下載(lazy),之後隨新版本更新;KTX2 解碼器 `/basis/**`(建置時從 `three/examples/jsm/libs/basis` 複製)在 `assets` 群組。模型(R2)在 `models` dataGroup:用到時才快取(performance),上限 4,000 個檔案、7 天;網址和 `src/app/three/model-host.ts` 一致,改一處要兩處一起改。

### 座標

- 全部已換成 three.js / glTF 的座標:公尺、Y 朝上。換算(`toThree`):UE 位置 `(x, y, z)` 公分 → `(x, z, y) / 100`;四元數 `(x, y, z, w)` → `(-x, -z, -y, w)`;縮放 `(x, y, z)` → `(x, z, y)`。
- 佈局檔的家具座標是 UE 單位,頁面要自己用同一套換算(research.md §6)。

### `models.json`

```
items: { "<itemId>": { mesh?, material?, dye?, dyeable? } }
dyes:  { "<正規化名稱>": "RRGGBB" }
```

- `mesh`:家具模型的相對路徑(`m/…/X.glb`),相對於模型根目錄(託管位置見 D-0008 第 6 節)。
- `material`:地板、牆紙這類只換材質的部件(`mat/…/X.glb`)。
- `dye`:ItemData 的預設染色,已換成 6 碼 RGB。佈局檔有 `properties.color` 時以佈局檔為準;都沒有時不染。
- `dyeable`:ItemData 的 `Dyeable`。
- `dyes`:MakePlace 的染劑表(名稱去空白、小寫 → RGB),和 `public/data/dyes.json`(遊戲資料)是不同來源。
- 物品對照順序見 D-0008 第 2 節第 3 點;沒有模型也沒有材質的物品不列。

### `shells.json`

```
styles:       ["DarkMinimalist", "Empyreum", "Goblet", …]      內裝風格的資料夾名
styleAliases: { "<佈局檔 District 名稱>": "<資料夾名>" }       Mist(Re:MakePlace)與 Minimalist(插件)用真實佈局檔確認過;插件的名稱另由 `resolveStyle` 比對資料夾名
sizes: { Small | Medium | Large | Apartment: {
  defaultStyle,                   地圖原本用的風格;某風格缺模型時用它
  components: [{ actor, level, mesh, position, quaternion, scale, slot?, materials?, missingStyles?, materialMissingStyles?, missing? }],
  lights:     [{ type: point|rect, level, attachedTo?, position, quaternion?, size?, intensity, units, range, temperature, castShadows }]
} }
```

- `level`:`Basement` / `Ground Floor` / `Upper Floor`,和佈局檔 `interiorFixture[].level` 相同;依 UE 的 Z 每 700 公分一層,天花板燈算下面那層。
- `mesh`、`materials` 裡的 `{style}` 換成內裝風格的資料夾名。`missingStyles` 列出沒有這個模型的風格(改用 `defaultStyle`);`materialMissingStyles` 列出沒有這個元件 `{style}` 材質的風格(例如 DarkMinimalist 沒有 `MI_Ceiling`),頁面改用模型自帶的材質;`missing: true` 是模型沒轉出來。
- `materials[i]` 對應模型的第 `i` 個材質槽(GLB 材質的 `extras.slot`):`mat/…glb` 換成那個材質;`"{floor}"` / `"{wall}"` 換成佈局檔同一層 Floor / Wall 部件的 `models.json` `material`;`null` 不換。
- `slot`:會被佈局檔換掉的元件。`floor`、`wall`(換材質)、`light`(Light 部件)、`window`、`door`(室外部件,換模型)、`simpleFrame`(地圖裡用占位材質的簡易框架,預設不顯示,用途未查證)。
- `lights`:地圖裡的房屋照明(點光源)與窗戶的面光源。`intensity` 照 UE 原值,`units` 是它的單位(`Lumens`、`Candelas`;大型屋與公寓的點光源是 `null`),換算成 three.js 的亮度由頁面決定(`scene-plan.ts` 的 `pointLightCandela`);`range` 公尺、`temperature` 色溫(K,`null` 表示不用色溫)。

### 模型檔(`tools/.cache/models/dist/`,不進 git)

- 頁面讀模型的根目錄在 `src/app/three/model-host.ts`:正式站是 R2 的網址,開發時是 `npm run models:serve`(`http://127.0.0.1:4300/`)。

- 總大小與託管位置見 D-0008「實作補充」(2026-12-08:868 MB,Cloudflare R2)。`npm run models` 結束時印出各類大小,也寫在 `tools/.cache/models/size.json`。
- `m/<資源路徑>.glb`:一個模型一個檔。`mat/<資源路徑>.glb`:只有一個材質的檔(地板、牆紙、內裝風格的天花板),沒有場景(`gltf.scene` 是 `undefined`),用 GLTFLoader 的 `parser.getDependency('material', 0)` 取出。
- 可換貼牆紙的家具(空白隔離牆等)模型裡,未裝修的牆面材質名稱是 `UnfinishedInteriorWall`;佈局檔 `properties.material` 是牆紙時,頁面把它換成那張牆紙(`scene-plan.ts` 的 `WALLPAPER_SLOT`)。
- 需要的擴充:`EXT_meshopt_compression`(頁面要設 `MeshoptDecoder`)、`KHR_texture_basisu`(要設 `KTX2Loader`)、`KHR_materials_specular`。
- 貼圖:`t/<內容雜湊>.ktx2`,不內嵌在 GLB 裡;GLB 的 `images[].uri` 是相對於 GLB 的路徑(`../../t/…`),所以模型根目錄底下的 `m/`、`mat/`、`t/` 要放在一起。顏色貼圖 ETC1S(sRGB),法線與 `_s` 遮罩 UASTC(線性),保留原始解析度、含 mipmap。任何一張 KTX2 轉檔失敗時整個流程中斷;已轉好的保留,重跑會接著轉剩下的。
- 頂點屬性只留 `POSITION`、`NORMAL`、`TANGENT`、`TEXCOORD_0`。
- 每個材質的 `extras`(three.js 在 `material.userData`):

| 欄位 | 內容 |
|---|---|
| `master` | 母材質名稱(`M_MasterTintMask` 等) |
| `dye` | `"all"` 整個材質乘上染色、`"mask"` 只染底色貼圖 alpha 高的範圍、`null` 不染(research.md §6)。`M_bgColorChange` 是 `mask`;2026-12-09 以前轉出的模型這類材質是 `null`,頁面依 `master` 補判斷(`scene-plan.ts` 的 `dyeModeOf`) |
| `emissive` | 母材質是發光材質(燈) |
| `alpha` | `opaque` / `mask`(已設 alphaMode MASK)/ `blend` / `glass`(玻璃,頁面另外做半透明)。`M_bgColorChange` 雖然是 `mask`,頁面載入時取消裁切(alpha 是染色遮罩;`scene-plan.ts` 的 `usesAlphaCutout`);`M_bg` 照常裁切 |
| `twoSided` | 雙面 |
| `slot` | 模型的材質槽編號(只有模型檔有) |
| `scalars`、`vectors` | 材質實例的數值與顏色參數,原樣保留。例:地板的母材質 `M_MasterTile` 有 `Tiling`(平鋪次數),頁面要自己乘到 UV 上(未驗證) |

- `_s` 貼圖放在 `KHR_materials_specular` 的 `specularColorTexture`(three.js 的 `specularColorMap`)。它不是高光顏色,也不是染色遮罩;頁面載入時拿掉(`house-scene.ts` 的 `prepareMaterials`)。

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
| `fl:settings` | `{ basis, motion, patch }`:價格依據(`median` / `ask`)、特效偏好(`auto` / `standard` / `reduced`)、自選的伺服器版本(數字;`null` 是跟隨 `CURRENT_PATCH`,存的版本不比它新時也當 `null`) |
| `fl:last-file` | `{ name, text }`:上次開的佈局檔;關閉清單時寫 `null` |
| `fl:3d-quality` | `{ choice, cap? }`:3D 畫質。`choice` 是 `auto` 或 `ultra` / `high` / `medium` / `low`;`cap` 是自動模式下因為太慢降到的等級,選回「自動」時清掉。讀寫在 `src/app/three/quality.ts` |
| `fl:bought:<fingerprint>` | 已購買勾選;`fingerprint` 是檔案內容的 FNV-1a 指紋 |
