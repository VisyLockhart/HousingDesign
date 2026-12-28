# CONVENTIONS — 技術慣例與踩過的坑

`CLAUDE.md` 放跨任務的工作規則;這裡放**這個專案的技術做法**。
每條附來源(決策編號,或哪一次出事)。沒有來源的規則不寫進來。

## 1. 程式

| 規則 | 為什麼 | 來源 |
|---|---|---|
| 元件一律 standalone、signals、OnPush;不引入 zone.js | 沿用 eranaut 架構,zoneless 下靠 signals 觸發更新 | D-0003 |
| 物品一律用 `itemId` 對照 `public/data/items.json`,佈局檔裡的名稱只當備用 | 佈局檔名稱可能是英文或簡中 | D-0005 |
| 繁中服伺服器清單只在 `src/app/core/market.ts` 的 `WORLDS` 一處 | 伺服器開關時只改一處 | D-0004 |
| 繁中服目前版本只在 `src/app/core/patch.ts` 的 `CURRENT_PATCH` 一處;官方更新後改它,並跑 `npm run data:refresh` | 判斷道具是否已開放的預設值;忘了改會把新開放的道具標成未開放 | D-0010 |
| localStorage 一律經 `src/app/core/storage.ts` 的 `readJson` / `writeJson`,鍵名前綴 `fl:` | 無痕模式或空間滿時不丟錯;鍵名集中管理 | D-0003 |
| `public/data/*.json` 與 `public/game/` 是產生物,不手改;改 `tools/` 的產生程式後跑 `npm run data` | 手改會在下次產生時被覆蓋 | D-0003 |

## 2. 測試

| 規則 | 為什麼 | 來源 |
|---|---|---|
| 一定寫測試:價格計算與備援、染劑對應、佈局檔解析、清單合併、修過的 bug(回歸) | 錯了畫面看不出來,會直接算錯總價 | D-0004、D-0005 |
| 純版面、文字不寫測試 | 常改又抓不到錯 | 工作流範本 |
| 測行為,不測實作;邏輯相同、輸入不同的用 `it.each` | 重構時不必跟著改 | 工作流範本 |
| 不寫死本機絕對路徑;不在測試裡打 Universalis 等外部 API | 換電腦或離線就跑不起來 | 工作流範本 |
| 驗證指令不接管線;一定要接時先 `set -o pipefail` | 管線的結束代碼是最後一個指令的,失敗會被吃掉 | 工作流範本(見 §5) |
| `tools/` 的純邏輯寫成 `.mjs` 模組,測試放同資料夾的 `*.spec.mjs`,由 `npm test` 後半段的 `vitest run --dir tools` 執行 | Angular 的測試只掃 `src/`;轉檔對照錯了要等 3D 頁面才看得出來 | D-0008 |

**審查員會執行的檢查指令**(`code-reviewer` 依這裡執行):

- `npm test`
- `npm run build`(改到程式、設定或 `ngsw-config.json` 時)

## 3. 發版與部署

| 規則 | 為什麼 | 來源 |
|---|---|---|
| 發版同步改 `package.json` 的 `version`、`src/app/version.ts`、`CHANGELOG.md`,打 `vX.Y.Z` 標籤 | `npm test` 會檢查兩個版本號一致;版本號顯示在 App 裡 | D-0003 |
| 部署用 `--base-href /HousingDesign/`;程式裡的資源路徑用相對路徑或 `document.baseURI` | GitHub Pages 的網址有子路徑,絕對路徑 `/data/...` 會 404 | D-0003 |
| three.js 只在 `src/app/three/` 與 `ui/house-viewer.ts` 匯入,`house-viewer` 只放在 `app.ts` 的 `@defer` 區塊裡;`three/` 裡會被主程式匯入的 `model-host.ts`、`quality.ts`、`quality-settings.ts` 不能匯入 three.js | three.js 約 1.2 MB,只在打開 3D 檢視時才下載,不拖慢採購清單 | D-0008 |
| 新增要離線可用的檔案時,同步檢查 `ngsw-config.json` 的 `assetGroups` / `dataGroups` | 沒列進去的檔案不會被 Service Worker 快取 | D-0003 |
| TypeScript 版本跟著 Angular 的 peer 範圍走,不單獨升主版號;Dependabot 已忽略 typescript `>=7` | `@angular/build` 鎖 `typescript >=6.0 <6.1`,超出就 `npm ci` 失敗 | R-009 |
| `npm run data` 下載新地圖時需要 PATH 上有 ffmpeg;下載的 CSV 暫存在 `tools/.cache/` | 底圖要轉成 WebP | D-0006 |
| `npm run models` 一律在 Docker 容器(`tools/models/Dockerfile`,.NET SDK + KTX-Software)裡讀檔與轉 KTX2;要先啟動 Docker Desktop,用 `--remake <資料夾>` 或 `REMAKEPLACE_DIR` 指定 Re:MakePlace | 本機的 .NET 與未簽章執行檔可能被「智慧型應用程式控制」擋下;容器讓換電腦也能重跑 | D-0008 |
| KTX-Software 在 Dockerfile 釘版本並驗 SHA-256;升版時兩個值一起改 | 下載的執行檔要能確認沒被換掉 | D-0008 |
| 欄位對照檔放 `tools/models/MakePlace-<引擎版本>.usmap`(進 git),只在 Re:MakePlace 換引擎版本時重做;`tools/models/` 底下只能有一個 `.usmap` | 資源檔沒有欄位資訊,沒有對照檔什麼都讀不出來;重做要裝 UE4SS | D-0008 |
| 轉出的模型在 `tools/.cache/models/dist/`,不進 git;對照資料 `public/data/3d/*.json` 進 git | 模型約數百 MB,另外託管(D-0008 第 6 節) | D-0008 |
| 重轉後上傳 R2 用 `rclone sync --checksum`(`t/`、`m/`、`mat/` 分開,快取標頭照 D-0008 第 6 節),先 `--dry-run` 看筆數 | `npm run models` 會重寫所有 GLB,修改時間全變;不加 `--checksum` 會多出兩千多次只改時間的寫入(R2 的 Class A 操作) | 2026-12-21 上傳 |

## 4. 介面

| 規則 | 為什麼 | 來源 |
|---|---|---|
| 不加常駐動畫;新的動態效果要能被設定關閉,並遵守「減少動態效果」 | 清單要長時間閱讀 | D-0007 |
| 3D 檢視只在畫面有變化(轉動鏡頭、載入、切換)時繪製,不跑常駐的繪製迴圈 | 省電;清單頁旁的頁面不應該一直佔用顯示卡 | D-0007、D-0008 第 7 點 |
| 手機版每列改卡片排版;新增欄位時兩種排版都要確認 | 窄螢幕放不下表格 | D-0007 |

## 5. 踩過的坑

### Universalis 一次查太多件會逾時

- **現象:** 一次查 100 件時常回 504。
- **之後:** 一次 40 件;5xx 或斷線重試一次,保留已查到的價格(D-0004、R-006)。
- **來源:** 2026-12-07 開發時實測

### 解包資料的「可交易」不等於能上市場板

- **現象:** 一般染劑在解包資料標成可交易,但市場板查不到。
- **之後:** 能否上市場板以 Universalis 的可交易清單為準(D-0004 第 4 點)。
- **來源:** 2026-12-07 開發時發現

### 插件存檔的房屋部件重複、家具上限 400

- **現象:** 同一個部件同時記在 `Main` 和 `Ground Floor`;剛好 400 件的檔案可能被截斷。
- **之後:** 解析時去重,400 件時提醒(D-0005)。
- **來源:** `docs/research.md` §2

### 3D 載入大型屋時整頁凍結

- **現象:** 正式站載入大型屋(400 件),進度停在房屋本體載完(48 / 448),瀏覽器跳出「網頁無回應」;實測單一任務 56 秒。
- **根因:** three 的著色器快取鍵包含開著的燈;載入時燈全開、載完才依樓層關,每個材質編兩次,而且同一格同步編幾百個。
- **之後:** 3D 場景的物件一律經 `house-scene.ts` 的 `reveal` / 排隊逐批顯示,不要直接 `root.add` 一個看得到的物件;改燈光開關時經 `applyVisibility`,它會把要重編的物件排隊(D-0008 實作補充)。材質的參數(染色顏色等)用 `uniform`,不要用常數節點:常數會寫進著色器,每個值各編一份。
- **來源:** 2026-12-08 Visy 在正式站實測發現

### 插件存的佈局檔座標是公尺

- **現象:** 遊戲內插件存的大型屋(400 件)在 3D 檢視裡,家具全擠在房子中央;房屋本體也套錯內裝風格。
- **根因:** 插件存遊戲座標(公尺)並寫 `interiorScale: 1`,程式一律當公分;插件的 District 名稱(`Minimalist` 等)不在 `styleAliases` 裡,退回預設風格。
- **之後:** 座標一律經 `layout-file.ts` 的 `locationToCm` 依 `interiorScale` 換成公分;District 經 `resolveStyle` 比對資料夾名(`SCHEMA.md` §1)。
- **來源:** 2026-12-08 用插件存的真實大型屋佈局檔與 Re:MakePlace 截圖對照發現

### 家具的樓層只看原點,沉到地板下的家具不見

- **現象:** 沉到一樓地板下、只露出頂端的書櫃,看一樓時整件不見。
- **根因:** 樓層只依原點高度判斷(`levelOfZ`),一次只顯示一層。沉下地板、伸出天花板是 FFXIV 裝修的技巧。
- **之後:** 在哪幾層顯示看外接框(`scene-plan.ts` 的 `levelsSpanned`),每層畫到上一層地板面(`levelTop`);樓層地板高度只在 `FLOOR_Y` 一處。底部在兩層之間樓板裡(`SLAB_DEPTH`)的家具也在上一層顯示:大型屋二樓中間挑空,地板墊鋪在一樓天花板高度(6.46)當二樓地板。某層的家具看起來懸空、比 Re:MakePlace 短時,先查它下面的「地板」是不是別層的家具。
- **來源:** 2026-12-09 Visy 對照 Re:MakePlace 截圖發現;2026-12-10 二樓的百葉簾看似太短

### 背景材質照貼圖 alpha 裁切,家具缺一塊

- **現象:** 吧台、吧椅在 3D 檢視少了木邊、木框,上面的東西像浮在半空。
- **根因:** `M_bgColorChange` 在 UE 是 Masked,但底色貼圖的 alpha 是染色遮罩,不是透明度。`M_bg` 的 alpha 才是透明度:一併取消裁切時,極北造物院座椅的枝葉變成不透明的面(2026-12-10)。
- **之後:** 只有 `M_bgColorChange` 在 `house-scene.ts` 載入 GLB 時取消裁切(`scene-plan.ts` 的 `usesAlphaCutout`);新增要裁切或不裁切的母材質時改那一處並補測試。改裁切規則時,枝葉(竹林造景)和吧台、吧椅兩邊都要看。
- **來源:** 2026-12-08 Visy 對照 Re:MakePlace 截圖發現;2026-12-10 正式站對照修正

### UE 特殊材質轉成 GLB 會失真

- **現象:** 水幕隔離牆畫成藍白斑點,底部水池沒有顏色。
- **根因:** cooked 的材質只留下參數與 `ReferencedTextures`;貼圖寫死在材質圖裡的(`M_Rain`)不知道哪張接到哪裡,CUE4Parse 匯出時隨便挑一張當底色。SingleLayerWater、TranslucentGreyTransmittance 這類 shading model 在 three.js 沒有對應。
- **之後:** 看到奇怪的材質,先在 `tools/.cache/models/raw/materials.json` 查母材質的 `BlendMode`、`ShadingModel`、`ReferencedTextures`、`CachedExpressionData` 的參數值。要另外畫的母材質加進 `scene-plan.ts` 的 `waterLookOf`(或同類的對照),在 `house-scene.ts` 的 `prepareMaterials` 換材質並補測試;能用 GLB 已有的貼圖就不重轉、不重傳 R2。
- **來源:** 2026-12-10 對照 Re:MakePlace 截圖修水幕

### `_s` 貼圖不是高光顏色,也不是染色遮罩

- **現象:** 東洋書櫃染黑仍是灰白;地板墊、沙發染深藍時偏酒紅。
- **根因:** 轉檔把 `_s` 放在 `specularColorMap`,頁面原本拿它的藍色通道當染色遮罩;實際遮罩是底色貼圖的 alpha。`_s` 紅色通道高,留在高光會讓深色偏紅。
- **之後:** 染色遮罩讀底色貼圖 alpha(`dyed`);載入 GLB 時拿掉所有材質的 `specularColorMap`(`prepareMaterials`)。改母材質的染色方式時改 `scene-plan.ts` 的 `dyeModeOf` 與 `catalog.mjs` 的 `dyeMode`,兩處一致並補測試。
- **來源:** 2026-12-09 Visy 對照 Re:MakePlace 截圖發現,解碼貼圖統計確認

### 只有材質的 GLB 沒有場景

- **現象:**PR #19 之後,房屋本體的地板、牆紙、內裝風格的天花板都沒換上佈局檔的材質,沒有錯誤訊息。
- **根因:**`mat/…glb` 只有材質,`gltf.scene` 是 `undefined`;載入時處理材質的 `prepareMaterials(g.scene)` 丟錯,`load` 吃掉錯誤回 `null`。
- **之後:**載入 GLB 後處理材質的程式要容許沒有場景;材質檔在 `material()` 取出時另外處理(`prepareMaterial`)。改 `house-scene.ts` 的載入流程後,確認 `materialCache` 裡有地板與牆紙。
- **來源:**2026-12-09 實作隔離牆牆紙時發現

### 小型、中型屋的燈太亮,深色染色變成淺灰

- **現象:** 小型屋的深色沙發(染 `2B2923`)、中型屋的深綠皮沙發與深藍地毯,在 3D 檢視是淺灰、灰綠、灰藍;染成純紅會變成粉紅。
- **根因:** 小型、中型屋地圖的點光源標 Lumens、值 30000~35000,照 UE 除以 4π 約 2,400 燭光;大型屋不標單位、值 35~50。Re:MakePlace 有自動曝光,這裡曝光固定,整間過曝,AgX 把亮的顏色壓向白色。染色本身沒錯。
- **之後:** 點光源亮度一律經 `scene-plan.ts` 的 `pointLightCandela`(Lumens 除以 `LUMENS_PER_CANDELA`)。看到顏色整體偏淡、深色染不深時,先把染色換成純紅:變粉紅就是過曝,查燈光,不是查染色。
- **來源:** 2026-12-21 對照小型、中型屋截圖

### Re:MakePlace 的佈局檔是 UTF-16

- **現象:** 用 Re:MakePlace 存的佈局檔,採購單顯示「這個檔案不是 JSON 格式」。
- **根因:** 檔案是 UTF-16 LE 加 BOM,`File.text()` 一律當 UTF-8 解碼。
- **之後:** 讀佈局檔一律經 `layout-file.ts` 的 `decodeLayoutBytes`(格式見 `SCHEMA.md` §1);回歸測試涵蓋 UTF-8 / UTF-16 LE / BE、有無 BOM。
- **來源:** 2026-12-08 用 Re:MakePlace 存的真實佈局檔發現

### 驗證指令接管線,失敗被當成通過

- **現象:** 本機回報通過,CI 卻失敗。
- **根因:** `npm test 2>&1 | tail -1` 的結束代碼是 `tail` 的。
- **之後:** 不接管線;一定要接時先 `set -o pipefail`。
- **來源:** 工作流範本

### 內建瀏覽器讀不到 R2 的模型

- **現象:** 2026-12-08 起,Claude 桌面版的內建瀏覽器擋下模型網域與 `127.0.0.1:4300`,3D 檢視顯示「448 個載入失敗」(504)。
- **之後:** 在內建瀏覽器看本機的 3D 時,用 `ng serve --proxy-config <暫存的 proxy.json>` 把同來源的 `/r2/` 轉給 `model-host.ts` 的 `MODEL_HOST_PROD`,並暫時把 `MODEL_HOST_DEV` 改成 `new URL('r2/', document.baseURI).href`;驗證完還原,不 commit。2026-12-10 起內建瀏覽器開**正式站**可以直接讀 R2(448 個模型載完)。經 proxy 載入時偶爾有 1–3 件停在載入中,重新整理就好,正式站沒有發生。
- **來源:** 2026-12-08 實測;2026-12-10 再測

### 內建瀏覽器不能鎖定游標

- **現象:** 在 Claude 桌面版的內建瀏覽器點 3D 畫面,`requestPointerLock` 丟 `WrongDocumentError`,漫遊進不去。
- **之後:** 在內建瀏覽器測漫遊時,用 `Object.defineProperty(document, 'pointerLockElement', { get: () => 畫布 })` 加上 `pointerlockchange` 事件模擬鎖定,再用程式送出鍵盤與滑鼠事件(`movementX` / `movementY`);真實的鎖定游標在一般瀏覽器驗證。
- **來源:** 2026-12-10 實作漫遊時實測

### 鎖定游標後的滑鼠移動有假值

- **現象:** 正式站點進漫遊後畫面全黑,滑鼠轉不回來(Visy 在一般瀏覽器遇到;內建瀏覽器無法重現)。
- **根因(推測,未在真實瀏覽器確認):** Chrome 在 Windows 剛鎖定游標時,`movementX/Y` 會有幾百到上千像素的假值,一下轉到朝天。
- **之後:** 漫遊的轉視角一律經 `walk.ts` 的 `isLookSpike` 過濾;鎖定時先要 `unadjustedMovement`。
- **來源:** 2026-12-10 Visy 實測

### 內建瀏覽器不能驗證 Service Worker

- **現象:** 在 Claude 桌面版的內建瀏覽器開正式建置,Service Worker 註冊失敗。
- **之後:** 離線與換版行為用一般瀏覽器或真實手機驗證;`npm start` 本來就不註冊 Service Worker。
- **來源:** 工作流範本

### Re:MakePlace 的資源檔沒有欄位資訊

- **現象:** 不給 `.usmap` 時,CUE4Parse 讀任何資源都失敗或讀出空的屬性。
- **之後:** 用 UE4SS 從執行中的 MakePlace 匯出對照檔:UE4SS 解壓到 `MakePlace/Binaries/Win64/`,加一個啟動後呼叫 `DumpUSMAP()` 的 Lua mod;UE4SS 的 DLL 沒有簽章,要先關閉「智慧型應用程式控制」。Visy 的電腦上 `D:\Projects\ReMakeplace-dump` 是裝好 UE4SS 的 Re:MakePlace 複本,重做對照檔時用它。
- **來源:** 2026-12-08 實測(`research.md` §6)

### 國際服的版本號不等於繁中服的開放版本

- **現象:** 宇宙長椅等 5 件在國際服是 7.31 加入,繁中服 7.3 就能買到(市場板有成交);照國際服版號會誤標未開放。Teamcraft 另外把 6.15~6.25 的道具都記成 6.28。
- **之後:** 繁中服更新後,用 Universalis 查「標成未開放、但可交易」的道具有沒有成交;有就在 `tools/patches.mjs` 的 `TC_PATCH` 加對照。
- **來源:** 2026-12-27 實測(D-0010)

### 資料夾同名的資源不一定是模型

- **現象:** 地板、牆紙的資料夾同名資源(`Flooring/GladeFlooring/GladeFlooring`)是材質實例;`ItemData.Mesh` 有時指到碰撞模型(檔名含 `Collision`)。
- **之後:** 先用 `Extract types` 查 export 種類再對照;碰撞模型改用資料夾同名模型(`catalog.mjs` 的 `mapItems`)。
- **來源:** 2026-12-08 實作 `npm run models`

### Git Bash 會改寫 docker 參數裡的路徑

- **現象:** 在 Git Bash 執行 `docker run ... /work/x`,`/work` 被改成 `C:/Program Files/Git/work`。
- **之後:** 呼叫 docker 時設 `MSYS_NO_PATHCONV=1`(`tools/models/docker.mjs` 已處理)。
- **來源:** 2026-12-08 實測

### CUE4Parse 的 Linux 版需要額外的原生函式庫

- **現象:** 在 Linux 容器裡輸出貼圖時,SkiaSharp 找不到原生函式庫。
- **之後:** `Extract.csproj` 加 `SkiaSharp.NativeAssets.Linux.NoDependencies`。Oodle 解壓函式庫第一次執行時由 CUE4Parse 內建的來源下載到 `tools/.cache/models/oodle/`,**沒有驗證雜湊**(已知的例外,只在本機轉檔容器裡載入)。
- **來源:** 2026-12-08 實測(`research.md` §6)

### 轉檔中途中斷後的快取

- **現象:** `npm run models` 以「檔案存在」判斷 GLB 已匯出、PNG 已抽出;Ctrl+C 或容器被終止時留下半寫的檔案,下次重跑會當成完成,之後讀檔失敗或轉出壞的貼圖。
- **之後:** 異常中斷後用 `npm run models -- --refresh` 全部重來。KTX2 是先寫暫存檔再改名,不受影響。
- **來源:** 2026-12-08 程式碼審查
