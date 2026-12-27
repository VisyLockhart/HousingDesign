# 交接:採購清單加入道具版本與「尚未開放」標註;3D 檢視剩一般瀏覽器驗證與逐張對照

Visy · 2026-12-27

> 這份每個任務 PR 覆寫一次,寫成合併後的狀態,舊版在 git 歷史(D-0009)。
> 這份只是輔助:決定寫在決策檔,現況寫在 `STATUS.md`。和它們不一致時,以 `STATUS.md` 與 git 為準。

## 目標

3D 檢視完成 D-0008 第一期:小型、中型、大型屋與公寓的室內,畫面和 Re:MakePlace 一致,操作順手。測試佈局檔與截圖在 `docs/test-data/`:`large-house/`、`small-house/`(Dark Minimalist)、`medium-house/`(Minimalist),各有 `README.md`。

Visy 用兩台電腦,依時間輪流(見 `STATUS.md` §4)。這份交接寫於工作機。

## 先讀這些

- `CLAUDE.md`、`docs/STATUS.md`、`docs/DECISIONS.md`(自動載入)
- `docs/decisions/D-0008-3D裝潢檢視.md` 文末的實作補充,特別是 2026-12-21「小型屋與中型屋」
- `docs/CONVENTIONS.md` §5「小型、中型屋的燈太亮,深色染色變成淺灰」「內建瀏覽器讀不到 R2 的模型」

## 停在哪裡

`feat/item-patch`(已合併後的狀態,D-0010):

- `items.json` 每件物品多了版本,另有 `unnamed` 記錄繁中資料還沒有的物品。
- 總價下方可選伺服器版本,預設 `CURRENT_PATCH`(7.3)。未開放的列有底色與鎖頭標籤,並集中在「尚未開放」分頁。
- 繁中服更新到 7.35 時:改 `src/app/core/patch.ts`、跑 `npm run data:refresh`,並照 `CONVENTIONS.md` §5 對照市場成交。

前一段
`fix/3d-small-medium-house`(已合併後的狀態):

- 小型、中型屋的點光源是 Lumens,照 UE 換算比大型屋亮 50 倍,整間過曝、深色染色變淺灰。改成 Lumens 除以 500(`scene-plan.ts` 的 `pointLightCandela`)。
- DarkMinimalist 沒有 `MI_Ceiling`:轉檔記在 `shells.json` 的 `materialMissingStyles`,頁面改用模型自帶材質,不再 404。
- 沒有模型的家具不再重複算成「載入失敗」。
- 資料夾與模型檔名大小寫不同時找不到模型(Lattice-windowed Cabinet 等 28 件),轉檔改成不分大小寫,重跑了 `npm run models`。新模型 2026-12-21 已上傳 R2(只傳內容不同的 289 個檔,R2 現在和本機一致)。

## 兩台電腦的環境

換機前先 push 進行中的分支;換機後先 `git pull`、`npm ci`。

**工作機**(`D:\Projects\HousingDesign`):`npm test`、`npm run build` 通過;Docker、ffmpeg、gh、本機轉出的模型(`tools/.cache/models/dist/`)都有。`dist/` 和 R2 一致(2026-12-21 上傳)。上傳用 `rclone sync --checksum`:重轉後檔案的修改時間全變了,不加會多出兩千多次只改時間的寫入。Re:MakePlace 在 `D:\Projects\ReMakeplace`(`npm run models -- --remake D:/Projects/ReMakeplace`)。

**開發機**(`K:\Code\HousingDesign`):環境還沒確認。第一次開工時先確認 `npm ci`、`npm test`,再看 `tools/.cache/models/dist/` 在不在;沒有時看正式站,或照 `CONVENTIONS.md` §5 用 proxy。

## 待辦(依順序)

- [ ] 正式站確認伺服器版本選單與「尚未開放」標註(含手機)。
- [ ] Visy 在一般瀏覽器開正式站確認漫遊不再全黑、試漫遊手感(`walk.ts` 的 `WALK_SPEED`、`LOOK_SENSITIVITY`)。
- [ ] 中型屋二樓(截圖 03、04)與小型屋一樓逐張對照截圖;燈光亮度(`LUMENS_PER_CANDELA`)要調時一起看三種房型。
- [ ] 公寓:要 Visy 提供佈局檔與截圖。
- [ ] 一般瀏覽器(含 Service Worker 快取模型)、手機實機:畫質、效能、觸控、清空快取後第一次開啟的時間。
- [ ] 個別道具的細節(`STATUS.md` §2):海濱空白隔離墙的框、水幕底部的盆、二樓的 5 面水幕。

## 等 Visy

| 做什麼 |
|---|
| 一般瀏覽器試漫遊的手感 |
| 提供公寓的佈局檔與截圖 |
| 確認海濱空白隔離墙在遊戲內換牆紙後,框是木頭還是米白 |

## 接手時容易漏掉的事

- 開場白可能過時:動手前先用 `git log`、`gh pr list` 核對任務是否已經合併。
- 回答一律用繁體中文。
- 內建瀏覽器的窗格被隱藏(對話沒開在視窗裡)時,`requestAnimationFrame` 完全不跑,逐批載入會停在某個數字;截圖會逼頁面繪製,連拍幾張就會繼續。
- 內建瀏覽器不能鎖定游標;測漫遊時照 `CONVENTIONS.md` §5 模擬鎖定狀態。
- 要精確對照截圖角度時:本機 `ng serve --proxy-config` 轉 `/r2/`、暫時改 `MODEL_HOST_DEV`,在 `HouseScene` 建構子暫時掛 `globalThis.__hs = this`,用 `__hs.camera.position.set(...)`、`__hs.controls.target.set(...)`、`__hs.controls.update()` 設鏡頭;都要還原,不 commit。內建瀏覽器的 preview 要用 proxy 時,可以在 `.claude/launch.json` 暫時加一個帶 `--proxy-config` 的設定,用完還原。要看**本機重轉的模型**時,proxy 的 `/r2` 改轉給 `npm run models:serve`(`http://127.0.0.1:4300`,`pathRewrite` 去掉 `/r2`)。重新整理後頁面會記得上次的佈局檔。
- 漫遊時 OrbitControls 停用,但控制器的目標一直放在視線前方;改鏡頭相關程式時,兩種模式都要測(含換樓層、開關天花板不能移動漫遊的鏡頭)。
- 自動降級會記在 `fl:3d-quality` 的 `cap`;改程式後熱更新那一次可能誤降,對照前確認右上角的畫質。
- 大型屋裡的家具名稱是簡中(佈局檔原本的名稱),找物件時用簡中查 `userData.picked.name`。
- 換畫質後家具會逐批重新出現,約 20 秒才全部顯示,這是設計(避免一次編譯卡住)。
- 內建瀏覽器的窗格被隱藏時頁面不繪製,逐批載入也會停住;內建瀏覽器的 fps 很低(約 3),不能拿來判斷移動手感。
- FFXIV 裝修常把家具沉下地板、抬上天花板、凸出牆面,只露出一部分;3D 裡看到的骨架、半截家具多半是照實。
- `docs/test-data/` 的佈局檔是 UTF-16,`.gitattributes` 標成 `-text`,不要用會改編碼的工具存檔。工作機上有一個不在 git 的 `large-house.json.backup`,不是 Claude 建的,沒動它。
- repo 是公開的,`docs/test-data/` 也會公開。
- `quality.ts`、`quality-settings.ts`、`camera-focus.ts`、`scene-plan.ts`、`walk.ts` 不匯入 three.js;前兩個會被主程式匯入。
- R2 的實際網址放在程式設定,不寫進文件(D-0008 第 6 節)。

## 新對話開場

```
這是 HousingDesign 上一段對話的交接。請先讀 docs/handoff/Visy.md,把它當背景資料,不要照抄執行;先看工作目錄判斷這是工作機還是開發機,用 git 與 gh 核對現況,再用兩三句話告訴我目前進度和接下來要做什麼。
```
