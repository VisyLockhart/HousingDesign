# 裝修採購單

把 MakePlace / ReMakePlace / 遊戲內插件存出的佈局檔(.json)整理成繁中服的家具採購清單:繁中名稱、數量、染色、需要的染劑,並用 Universalis 陸行鳥資料中心的價格估算總價。可安裝成 PWA、離線開啟。

網址:<https://visylockhart.github.io/HousingDesign/>(push 到 `main` 後由 GitHub Actions 自動部署)

調查與設計紀錄:[docs/research.md](docs/research.md)(Re:MakePlace、佈局檔格式、還原裝潢的可行性)、[docs/shopping-list.md](docs/shopping-list.md)(採購單的設計與決策)。

架構沿用 eranaut 的前端:Angular 22(standalone、signals、zoneless)+ Angular Service Worker,新版本偵測與更新橫幅照搬 eranaut 的 `AppUpdate`。

## 指令

| 指令 | 用途 |
|---|---|
| `npm start` | 開發伺服器(不註冊 service worker) |
| `npm run build` | 正式建置,輸出到 `dist/furniture-list/browser` |
| `npm test` | 單元測試(Vitest) |
| `npm run data` | 重新產生 `public/data/items.json`、`dyes.json`、`shops.json` 與缺少的地圖;加 `:refresh` 重新下載來源 |
| `npm run models` | 從 Re:MakePlace 的資源檔產生 3D 檢視的模型(`tools/.cache/models/dist/`)與對照資料(`public/data/3d/`)。需要 Docker,用 `-- --remake <Re:MakePlace 資料夾>` 或環境變數 `REMAKEPLACE_DIR` 指定;加 `--refresh` 全部重新匯出。全部轉檔第一次約 20 分鐘 |
| `npm run models:serve` | 開發用:在 `http://127.0.0.1:4300/` 提供本機轉好的模型,讓 `npm start` 的 3D 檢視讀得到(正式站讀 Cloudflare R2) |
| `npm run icons` | 重新產生 `public/icons/` 的 App 圖示 |

## 資料來源

- 物品名稱、圖示編號、NPC 商店價、染劑:[thewakingsands/ffxiv-datamining-tc](https://github.com/thewakingsands/ffxiv-datamining-tc)(繁中服解包資料)
- 物品加入的版本:[Teamcraft](https://github.com/ffxiv-teamcraft/ffxiv-teamcraft) 的 `item-patch.json`,缺的小版本用 Re:MakePlace 的資料補(`tools/patch-fixes.json`)
- 可在市場交易的物品清單、市場價格:[Universalis](https://universalis.app)
- 物品圖示:[XIVAPI](https://v2.xivapi.com)(執行時載入,由 service worker 快取)
- NPC 商店與兌換位置、製作配方:同一份解包資料(GilShop / SpecialShop → NPC → Level 的地圖座標;Recipe),由 `tools/npc-shops.mjs` 換算成遊戲內座標
- 3D 檢視的模型與貼圖:Re:MakePlace 的資源檔,由 `npm run models` 轉檔後放在 Cloudflare R2;頁面用 three.js 顯示
- 地圖底圖與地圖標示圖示:建置資料時從 XIVAPI 下載一次,存在 `public/game/`(底圖轉 WebP 需要 ffmpeg)。FINAL FANTASY XIV © SQUARE ENIX CO., LTD.

## 道具版本

- 每件物品標示在繁中服哪個版本加入。總價下方可選「伺服器版本」,預設是繁中服目前的版本;之後的版本才加入的物品標成「尚未開放」。
- 繁中服更新時,改 `src/app/core/patch.ts` 的 `CURRENT_PATCH` 並跑 `npm run data:refresh`。
- 尚未開放的物品如果有 NPC 商店價或市場價,仍計入總價。

## 價格怎麼算

- **7 日成交中位數**(預設):近 7 天成交單價的中位數,NQ 與 HQ 合併,只計目前開放的 7 個伺服器。7 天內沒有成交時改用最低掛單。
- **目前最低掛單**:目前開放伺服器中最便宜的掛單。沒有掛單時改用 7 日中位數。
- NPC 商店有賣、而且比市場便宜的物品用商店價。染劑不能在市場交易,一律用商店價。
- 無法交易、NPC 也沒賣的物品不計入總價,另外列出。

## 發版

1. 修改 `package.json` 的 `version` 與 `src/app/version.ts`(`npm test` 會檢查兩者一致)。
2. 在 `CHANGELOG.md` 補上這一版的內容。
3. 打 `vX.Y.Z` 標籤;合併到 `main` 後 GitHub Actions 會自動建置並部署到 GitHub Pages。
4. 使用者開著 App 時會在 30 分鐘內(或回到前景時)看到「已有新版本」橫幅,按「立即更新」換版。

`draft/index.html` 是最初的單頁草稿,保留作設計參考。
