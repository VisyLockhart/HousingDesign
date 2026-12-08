# STATUS — 現況

最後更新:2026-12-08(feat/models-pipeline)

只記「現在的狀態」。為什麼這樣決定見 `DECISIONS.md`;過程見 git 歷史與 PR。
**更新方式是改寫,不是往下追加。**

階段用詞固定:`已實作` → `已 commit` → `已 push` → `已合併` → `已部署` → `已驗收`

## 1. 元件狀態

| 元件 | 狀態 | 目前版本 | 一句話現況 |
|---|---|---|---|
| 裝修採購單 PWA | 已部署 | 0.1.0(`CHANGELOG.md` 標未發佈,尚未打標籤) | 佈局檔 → 繁中採購清單、查價、NPC 地圖、兌換與製作管道 |
| 遊戲資料(`public/data/`) | 已部署 | 2026-12-07 產生 | 物品約 3,000 件、染劑 125 種 |
| 協作文件、code-reviewer、安全檢查 | 已合併 | — | 部分導入工作流範本(D-0001) |
| 3D 裝潢檢視 — 轉檔(`npm run models`) | 已合併 | — | 2,447 個模型、11,597 張貼圖,共 868 MB;對照資料在 `public/data/3d/`;模型在本機 `tools/.cache/models/dist/`,尚未上傳 |
| 3D 裝潢檢視 — 頁面 | 尚未實作 | — | 方案見 D-0008;託管定為 Cloudflare R2(尚未建立) |

## 2. 已知問題

| 問題 | 嚴重度 | 發現日 | 狀態 |
|---|---|---|---|
| 卡邦庫爾-綠寶石檯燈在解包資料找不到任何取得方式 | 低 | 2026-12-07 | 列在「無法交易或查無價格」,未追查 |
| Re:MakePlace 存的佈局檔是 UTF-16,採購單用 UTF-8 讀檔會打不開 | 高 | 2026-12-08 | 已確認原因(`list-store.ts` 的 `file.text()`),待修 |

## 3. 下一步候選

0. 3D 檢視第一期(D-0008):
   - Visy 建立 Cloudflare R2 bucket 並設定 CORS,再決定上傳方式、上傳 `tools/.cache/models/dist/`
   - 做 3D 頁面:讀 `public/data/3d/models.json`、`shells.json`(格式見 `SCHEMA.md` §2b);決定 `/data/3d/` 的 Service Worker 快取方式
   - 待驗證:中型、大型屋與公寓的房屋本體、其他內裝風格(`styleAliases` 只確認過 Mist)、地板 `Tiling` 的平鋪方式、`simpleFrame` 的用途

來自 `docs/shopping-list.md`「還沒做的」:

1. 可製作物品的成本(依材料價格計算)
2. 哪個伺服器最便宜的提示
3. 合併多份佈局檔計算總採購量
4. 匯出到 Teamcraft
5. 正式的 App 圖示(目前是程式畫的金色菱形)
6. 發布 0.1.0:打 `v0.1.0` 標籤

## 4. 操作備忘

- **本機:** `D:\Projects\HousingDesign`;`npm start` 開發、`npm test`、`npm run build`。
- **正式站:** <https://visylockhart.github.io/HousingDesign/>
