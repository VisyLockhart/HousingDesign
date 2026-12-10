# 交接:3D 檢視加了「漫遊」(第一人稱自由飛行);剩一般瀏覽器驗證、其他房型、隔離牆框、水幕的盆

Visy · 2026-12-10

> 這份每個任務 PR 覆寫一次,寫成合併後的狀態,舊版在 git 歷史(D-0009)。
> 這份只是輔助:決定寫在決策檔,現況寫在 `STATUS.md`。和它們不一致時,以 `STATUS.md` 與 git 為準。

## 目標

3D 檢視完成 D-0008 第一期:小型、中型、大型屋與公寓的室內,畫面和 Re:MakePlace 一致,操作順手。測試佈局檔與截圖在 `docs/test-data/large-house/`(說明見該資料夾的 `README.md`),目前只有大型屋。

Visy 用兩台電腦,依時間輪流(見 `STATUS.md` §4):工作機 `D:\Projects\HousingDesign`(平日台灣時間 08:30~18:00)、開發機 `K:\Code\HousingDesign`(平日 18:00 以後)。這份交接寫於工作機。

## 先讀這些

- `CLAUDE.md`、`docs/STATUS.md`、`docs/DECISIONS.md`(自動載入)
- `docs/decisions/D-0008-3D裝潢檢視.md` 文末的實作補充,特別是 2026-12-10「漫遊」
- `docs/CONVENTIONS.md` §5「內建瀏覽器不能鎖定游標」「內建瀏覽器讀不到 R2 的模型」

## 停在哪裡

都已合併:

- 漫遊(`feat/3d-walk-mode`):3D 工具列加「漫遊 / 環繞」切換,有滑鼠時預設漫遊。點畫面鎖定游標,WASD / 方向鍵移動、E / Q(或空白鍵 / Shift)上下、滑鼠轉視角、滾輪調速度倍率、準星點家具看名稱、Esc 放開;自由飛行可穿牆。純數學在 `src/app/three/walk.ts`(有測試),接線在 `house-scene.ts`(`setCameraMode`、`listenWalk`、`startWalk`)與 `ui/house-viewer.ts`。手機、平板只有環繞。
- 漫遊全黑的修正(`fix/3d-walk-look-spike`):Visy 在正式站點進漫遊後畫面全黑、滑鼠轉不回來。內建瀏覽器重現不了,推測是 Chrome 剛鎖定游標時的假移動量;已過濾並改用原始輸入(`walk.ts` 的 `isLookSpike`、`house-scene.ts` 的 `requestLock`)。
- 同一段對話討論過:水幕的盆、二樓的水幕、海濱空白隔離墙的框都是個別道具的細節,優先度放在第一期的其他房型與一般瀏覽器 / 手機驗證之後。

## 兩台電腦的環境

換機前先 push 進行中的分支;換機後先 `git pull`、`npm ci`。

**工作機**(`D:\Projects\HousingDesign`):`npm test`、`npm run build` 通過;Docker、ffmpeg、gh、本機轉出的模型(`tools/.cache/models/dist/`)都有。`dist/` 有 159 個 GLB 比 R2 新(只差 `M_bgColorChange` 的染色標記,畫面相同),見 `STATUS.md` §2。Re:MakePlace 在 `D:\Projects\ReMakeplace`(`npm run models -- --remake D:/Projects/ReMakeplace`)。

**開發機**(`K:\Code\HousingDesign`):環境還沒確認。第一次開工時先確認 `npm ci`、`npm test`,再看 `tools/.cache/models/dist/` 在不在;沒有時看正式站,或照 `CONVENTIONS.md` §5 用 proxy。

## 待辦(依順序)

- [ ] Visy 在一般瀏覽器開正式站確認漫遊不再全黑(`fix/3d-walk-look-spike` 過濾 Chrome 鎖定游標時的假移動量;原因是推測)。還是全黑時,請 Visy 按 Esc 看畫面是否回來、按「看整層」能否恢復,並在主控台記下鎖定後前幾個 `mousemove` 的 `movementX/Y`。
- [ ] Visy 在一般瀏覽器開正式站試漫遊:鎖定游標、移動速度與滑鼠靈敏度的手感(`walk.ts` 的 `WALK_SPEED`、`LOOK_SENSITIVITY`)、切回環繞。手感要調時改那兩個常數。
- [ ] 其他房型(小型屋、中型屋、公寓)與內裝風格:要 Visy 提供佈局檔,最好附 Re:MakePlace 截圖,放進 `docs/test-data/`。
- [ ] 一般瀏覽器(含 Service Worker 快取模型)、手機實機:畫質、效能、觸控、清空快取後第一次開啟的時間。
- [ ] 個別道具的細節(`STATUS.md` §2):海濱空白隔離墙的框(等 Visy 確認遊戲內的樣子)、水幕底部的盆(先查 `MI_WaterfallPartition_0` 的貼圖)、二樓的 5 面水幕。

## 等 Visy

| 做什麼 |
|---|
| 一般瀏覽器試漫遊的手感,告訴 Claude 要不要調速度或靈敏度 |
| 提供中型屋、小型屋或公寓的佈局檔與 Re:MakePlace 截圖 |
| 確認海濱空白隔離墙在遊戲內換牆紙後,框是木頭還是米白 |
| 要不要讓水幕的水往下流(要常駐繪製,需要新決策) |

## 接手時容易漏掉的事

- 開場白可能過時:動手前先用 `git log`、`gh pr list` 核對任務是否已經合併。
- 回答一律用繁體中文。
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
