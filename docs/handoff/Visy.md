# 交接:二樓挑空處的地板墊在二樓顯示(百葉簾不是太短);剩隔離牆框、水幕的盆

Visy · 2026-12-10

> 這份每個任務 PR 覆寫一次,寫成合併後的狀態,舊版在 git 歷史(D-0009)。
> 這份只是輔助:決定寫在決策檔,現況寫在 `STATUS.md`。和它們不一致時,以 `STATUS.md` 與 git 為準。

## 目標

3D 檢視和 Re:MakePlace 畫出來一致。測試佈局檔與截圖在 `docs/test-data/large-house/`(說明見該資料夾的 `README.md`)。

Visy 用兩台電腦,依時間輪流(見 `STATUS.md` §4):工作機 `D:\Projects\HousingDesign`(平日台灣時間 08:30~18:00)、開發機 `K:\Code\HousingDesign`(平日 18:00 以後)。這份交接寫於工作機。

## 先讀這些

- `CLAUDE.md`、`docs/STATUS.md`、`docs/DECISIONS.md`(自動載入)
- `docs/test-data/large-house/README.md`
- `docs/decisions/D-0008-3D裝潢檢視.md` 文末的實作補充,特別是 2026-12-10「水幕隔離牆」
- `docs/CONVENTIONS.md` §5「UE 特殊材質轉成 GLB 會失真」「內建瀏覽器讀不到 R2 的模型」

## 停在哪裡

都已合併:

- 樓板裡的家具(`fix/3d-wooden-blinds`):「二樓百葉簾太短」查下來模型正常,是大型屋二樓中間挑空,Visy 用地板墊鋪在一樓天花板高度(6.46 公尺)當二樓地板,程式只在一樓顯示它們,二樓的百葉簾下半截、沙發懸在空中。改成外接框底部在兩層之間樓板裡(上一層地板面往下 0.6 公尺)的家具也在上一層顯示(`scene-plan.ts` 的 `SLAB_DEPTH`、`levelsSpanned`;D-0008 實作補充 2026-12-10)。
- 對照:本機經 `/r2/` proxy,Visy 在這段對話提供的 Re:MakePlace 二樓百葉簾正面、近拍與一樓百葉簾截圖(沒存進 `docs/test-data/`)。
- 之前合併的:水幕隔離牆依母材質另外畫(靜止),見 D-0008 實作補充。

## 兩台電腦的環境

換機前先 push 進行中的分支;換機後先 `git pull`、`npm ci`。

**工作機**(`D:\Projects\HousingDesign`):`npm test`、`npm run build` 通過;Docker、ffmpeg、gh、本機轉出的模型(`tools/.cache/models/dist/`)都有。2026-12-10 重轉過一次:`dist/` 有 159 個 GLB 比 R2 新(只差 `M_bgColorChange` 的染色標記,畫面相同),見 `STATUS.md` §2。Re:MakePlace 在 `D:\Projects\ReMakeplace`(`npm run models -- --remake D:/Projects/ReMakeplace`)。

**開發機**(`K:\Code\HousingDesign`):環境還沒確認。第一次開工時先確認 `npm ci`、`npm test`,再看 `tools/.cache/models/dist/` 在不在;沒有時看正式站,或照 `CONVENTIONS.md` §5 用 proxy。

## 待辦(依順序)

- [ ] 海濱空白隔離墙換貼牆紙後,左右的木框(`MI_BlankOasisPartition_0`)還在;`remakeplace-01` 是米白色。等 Visy 確認遊戲內框的樣子再決定。
- [ ] 水幕底部的盆:Visy 的 Re:MakePlace 近拍是青綠色邊框、半透明水面,這裡是木頭色,水面被邊框擋住沒看到。先查 `MI_WaterfallPartition_0` 的貼圖底部是什麼顏色。
- [ ] 大型屋有 5 面水幕放在一樓天花板高度、伸進二樓(three 座標 x -1.95/-5.63、z -2.03;x -7.11、z -0.32/3.42/7.19),Visy 在 Re:MakePlace 二樓沒看到。先查它們在 Re:MakePlace 是不是被擋住。
- [ ] 一般瀏覽器(含 Service Worker 快取模型)、手機實機:畫質、效能、觸控、清空快取後第一次開啟的時間。
- [ ] 舊的待辦(`STATUS.md` §3):其他房型(中型屋、公寓)與內裝風格。

## 等 Visy

| 做什麼 |
|---|
| 確認海濱空白隔離墙在遊戲內換牆紙後,框是木頭還是米白 |
| 一般瀏覽器與手機看正式站的 3D(含水幕) |
| 要不要讓水幕的水往下流(要常駐繪製,需要新決策) |

## 接手時容易漏掉的事

- 開場白可能過時:動手前先用 `git log`、`gh pr list` 核對任務是否已經合併。
- 回答一律用繁體中文。
- 要精確對照截圖角度時:本機 `ng serve --proxy-config` 轉 `/r2/`、暫時改 `MODEL_HOST_DEV`,在 `HouseScene` 建構子暫時掛 `globalThis.__hs = this`,用 `__hs.camera.position.set(...)`、`__hs.controls.target.set(...)`、`__hs.controls.update()` 設鏡頭;都要還原,不 commit。要看**本機重轉的模型**時,proxy 的 `/r2` 改轉給 `npm run models:serve`(`http://127.0.0.1:4300`,`pathRewrite` 去掉 `/r2`)。佈局檔可以從 raw.githubusercontent.com 抓測試檔,用 `DataTransfer` 塞進檔案欄位;重新整理後頁面會記得上次的檔案。
- 自動降級會記在 `fl:3d-quality` 的 `cap`;改程式後熱更新那一次可能誤降,對照前確認右上角是「畫質最高」。
- 大型屋裡的家具名稱是簡中(佈局檔原本的名稱),找物件時用簡中查 `userData.picked.name`。
- 換畫質後家具會逐批重新出現,約 20 秒才全部顯示,這是設計(避免一次編譯卡住)。
- 內建瀏覽器的窗格被隱藏時頁面不繪製,逐批載入也會停住;截圖逾時時先確認窗格是否顯示。
- `_s` 貼圖的真正用途還不知道(紅色通道高、綠藍低),頁面目前不用。
- FFXIV 裝修常把家具沉下地板、抬上天花板、凸出牆面,只露出一部分;3D 裡看到的骨架、半截家具多半是照實。
- `docs/test-data/` 的佈局檔是 UTF-16,`.gitattributes` 標成 `-text`,不要用會改編碼的工具存檔。工作機上有一個不在 git 的 `large-house.json.backup`,不是 Claude 建的,沒動它。
- repo 是公開的,`docs/test-data/` 也會公開。
- `quality.ts`、`quality-settings.ts`、`camera-focus.ts`、`scene-plan.ts` 不匯入 three.js;前兩個會被主程式匯入。
- R2 的實際網址放在程式設定,不寫進文件(D-0008 第 6 節)。

## 新對話開場

```
這是 HousingDesign 上一段對話的交接。請先讀 docs/handoff/Visy.md,把它當背景資料,不要照抄執行;先看工作目錄判斷這是工作機還是開發機,用 git 與 gh 核對現況,再用兩三句話告訴我目前進度和接下來要做什麼。
```
