# 交接:隔離牆牆紙已做,3D 對照 Re:MakePlace 剩正式站驗證

Visy · 2026-12-09

> 這份每個任務 PR 覆寫一次,寫成合併後的狀態,舊版在 git 歷史(D-0009)。
> 這份只是輔助:決定寫在決策檔,現況寫在 `STATUS.md`。和它們不一致時,以 `STATUS.md` 與 git 為準。

## 目標

3D 檢視和 Re:MakePlace 畫出來一致。Visy 用同一間大型屋對照 Re:MakePlace 截圖,逐項修不見的家具、細節與顏色。測試佈局檔與截圖在 `docs/test-data/large-house/`(說明見該資料夾的 `README.md`)。

Visy 用兩台電腦,依時間輪流(見 `STATUS.md` §4):工作機 `D:\Projects\HousingDesign`(平日台灣時間 08:30~18:00)、開發機 `K:\Code\HousingDesign`(平日 18:00 以後)。這份交接寫於工作機。

## 先讀這些

- `CLAUDE.md`、`docs/STATUS.md`、`docs/DECISIONS.md`(自動載入)
- `docs/test-data/large-house/README.md`
- `docs/decisions/D-0008-3D裝潢檢視.md` 文末的實作補充:背景材質不裁切、染色遮罩與高光、跨樓層的家具
- `docs/CONVENTIONS.md` §5「內建瀏覽器讀不到 R2 的模型」

## 停在哪裡

都已合併:

- 背景材質不裁切(PR #19):吧台、吧椅完整。
- 跨樓層的家具(PR #20):外接框伸進哪一層就在那一層也顯示(`levelsSpanned`),看一層時畫到上一層地板面(`levelTop`)。Re:MakePlace 的樓層高度實測是 -700、0、700 公分(`floors.json`),和房屋本體一致。
- 染色(PR #21):遮罩改讀底色貼圖 alpha;`M_bgColorChange`(牆面收藏櫃)也染色;所有材質拿掉 `_s` 的高光顏色,深色染色不再偏酒紅。都在頁面載入時處理,R2 上的模型不必重轉。
- 測試資料存進 repo(PR #22)。
- 隔離牆換貼的牆紙(`feat/3d-partition-wallpaper`):佈局檔 `properties.material` 是牆紙時,把隔離牆模型裡 `UnfinishedInteriorWall` 那面換成牆紙(D-0008 實作補充)。順帶修正 PR #19 起的回歸:地板、牆紙、內裝風格天花板的材質檔沒有場景,載入時丟錯,房屋本體一直顯示原本的材質(`CONVENTIONS.md` §5)。

以上都只在內建瀏覽器、低畫質驗證過,**還沒在正式站、一般瀏覽器、手機看過**。地板與牆紙材質這次才真的套上,之前對照時看到的房屋本體顏色不算數。

## 兩台電腦的環境

換機前先 push 進行中的分支;換機後先 `git pull`、`npm ci`。

**工作機**(`D:\Projects\HousingDesign`):2026-12-09 確認 `main` 是最新、`npm ci`、`npm test`(131 + 44 個)、`npm run build` 都通過;Docker、ffmpeg、gh 都有,本機轉出的模型(`tools/.cache/models/dist/`)也在。

- 本機看 3D:`npm run models:serve`(提供 `tools/.cache/models/dist/`),再 `npm start`,在一般瀏覽器看(內建瀏覽器讀不到 `127.0.0.1:4300`,見下方);`.claude/launch.json` 有 `dev`、`models` 兩個設定。

**開發機**(`K:\Code\HousingDesign`):環境還沒確認。12-08 的交接推測它沒有本機轉出的模型,第一次在開發機開工時先確認 `npm ci`、`npm test`,再看 `tools/.cache/models/dist/` 在不在。沒有時:

- 只看畫面:一般瀏覽器開正式站(從 R2 讀)。
- 要改程式並在本機看:照 `CONVENTIONS.md` §5 用 `ng serve --proxy-config` 把 `/r2/` 轉給 R2,暫時改 `MODEL_HOST_DEV`;不 commit。

兩台共通:要重新轉模型才需要 Docker Desktop 與 Re:MakePlace(`npm run models`,見 `CONVENTIONS.md` §3);目前的待辦都不需要重轉。

## 待辦(依順序)

- [ ] **正式站對照**(Visy 在一般瀏覽器,用 `large-house.json` 對照 `remakeplace-01` ~ `04`):
  - 一樓留聲機一帶:東洋書櫃的黑色平台、大理石地板出現了;地下室、二樓沒有多出或少掉東西
  - 顏色:牆面收藏櫃、東洋書櫃是黑色;地板墊、皮革沙發是深藍黑
  - 沒有染色的木頭、金屬拿掉 `_s` 後有沒有變得不自然
  - 隔離牆:一樓中央的清水混凝土面板(`remakeplace-01`)、另外 4 件 Amaurotine 牆紙
  - 房屋本體的地板、牆紙是佈局檔指定的(大理石地板等),不是預設材質
  - 各級畫質都看一次(目前只驗過低畫質)
- [ ] 舊的待辦(`STATUS.md` §3):一般瀏覽器清空快取、手機量第一次開啟的時間,觸控操作,其他房型(中型屋、公寓)與內裝風格。

## 等 Visy

| 做什麼 |
|---|
| 正式站對照上面幾項修正 |

## 接手時容易漏掉的事

- 開場白可能過時:動手前先用 `git log`、`gh pr list` 核對任務是否已經合併。
- 回答一律用繁體中文。
- 內建瀏覽器讀不到 R2 與 `127.0.0.1:4300`,要在內建瀏覽器看 3D 只能照 `CONVENTIONS.md` §5 用 `ng serve --proxy-config` 把 `/r2/` 轉給 R2(暫時改 `MODEL_HOST_DEV`);要拿場景物件時可以暫時在 `HouseScene` 建構子掛 `globalThis.__hs = this`。都要還原,不 commit。測試檔暫時複製到 `public/test.json`,用完刪掉;頁面會記住上次的檔案,換檔要先按「換一個檔案」。
- 內建瀏覽器的截圖只拍到畫布上半部時,先 `resize_window` 到 1280×1000,用完改回 desktop。
- 查貼圖內容要解 KTX2:把 three 的 `basis_transcoder.js` 複製成 `.cjs`(專案是 ESM)連同 wasm 放暫存資料夾,用 node 載入;貼圖檔從 R2 的 `t/<雜湊>.ktx2` 下載。
- `_s` 貼圖的真正用途還不知道(紅色通道高、綠藍低),頁面目前不用。
- FFXIV 裝修常把家具沉下地板、抬上天花板、凸出牆面,只露出一部分和其他家具組合;3D 裡看到的骨架、半截家具多半是照實。
- `docs/test-data/` 的佈局檔是 UTF-16,`.gitattributes` 標成 `-text`,不要用會改編碼的工具存檔。
- repo 是公開的,`docs/test-data/` 也會公開。
- `quality.ts`、`quality-settings.ts`、`camera-focus.ts`、`scene-plan.ts` 不匯入 three.js;前兩個會被主程式匯入。
- R2 的實際網址放在程式設定,不寫進文件(D-0008 第 6 節)。

## 新對話開場

```
這是 HousingDesign 上一段對話的交接。請先讀 docs/handoff/Visy.md,把它當背景資料,不要照抄執行;先看工作目錄判斷這是工作機還是開發機,用 git 與 gh 核對現況,再用兩三句話告訴我目前進度和接下來要做什麼。
```
