# 交接:點家具的互動已完成,下一步是修大型屋的座標單位與外觀

Visy · 2026-12-08

> 這份每個任務 PR 覆寫一次,寫成合併後的狀態,舊版在 git 歷史(D-0009)。
> 這份只是輔助:決定寫在決策檔,現況寫在 `STATUS.md`。和它們不一致時,以 `STATUS.md` 與 git 為準。

## 目標

3D 檢視第一期(D-0008)接著做:讓 `tools/.cache/poc/test.json`(大型屋、400 件)在 3D 裡的位置與外觀對得上 Re:MakePlace 的截圖 `test_01~04.png`,再做實機確認。

## 先讀這些

- `CLAUDE.md`、`docs/STATUS.md`(已知問題前兩條)、`docs/DECISIONS.md`(自動載入)
- `docs/decisions/D-0008-3D裝潢檢視.md` 文末的實作補充,特別是「點家具的互動」
- `docs/SCHEMA.md` §1(佈局檔的 `transform`)與 §2b(座標換算)
- `src/app/three/scene-plan.ts` 的 `levelOfZ`、`toThreePosition`

## 停在哪裡

- 點家具的互動已合併:點家具時鏡頭聚焦(`src/app/three/camera-focus.ts`,純數學有測試;動畫在 `house-scene.ts` 的 `moveCamera`)、「在清單中查看」跳到採購清單那一列(`core/view-nav.ts` 傳遞,`ui/item-list.ts` 捲動與標示)、「看整層」、拖曳不再誤選。
- 在內建瀏覽器實測過(畫質「低」、大型屋):點家具會拉近並顯示名稱;拖曳只轉鏡頭、不換選取;「看整層」在一樓、二樓都回到該層全景;「在清單中查看」切回清單、捲到那一列置中、標示並取得焦點。
- 實測時發現 `test.json` 的座標是公尺(約 ±21),目前程式當公分除以 100,家具全擠在中央;手動把座標乘 100 後家具會散開、大致對上房屋本體。
- 沒驗證:手機觸控、減少動態效果時的直接跳轉(只讀過程式)、最高畫質下的聚焦動畫(這台內建瀏覽器在最高畫質截不到圖)。

## 待辦(依順序)

- [ ] 查 `test.json` 來自哪個工具(Re:MakePlace 新版?遊戲內插件?),決定怎麼判斷座標單位(可以問 Visy),修 `scene-plan.ts` 並補測試與 `SCHEMA.md`。
- [ ] 對照 `test_01~04.png` 確認家具位置、方向沒有左右鏡像。
- [ ] 查大型屋的房屋本體為什麼是木樑風格(截圖是深色牆、白色大理石地板):內裝風格、`interiorFixture` 的牆紙與地板有沒有套上。
- [ ] 一般瀏覽器與手機實機開正式站 3D:模型、Service Worker 快取、各級畫質、自動降級、點家具(觸控)。

## 等 Visy

| 做什麼 |
|---|
| 告訴我 `test.json` 是用哪個工具、哪個版本存的 |
| 在一般瀏覽器與手機實機開 3D 檢視,試點家具、「在清單中查看」、「看整層」 |

## 接手時容易漏掉的事

- 開場白可能過時:動手前先用 `git log`、`gh pr list` 核對任務是否已經合併。
- 回答一律用繁體中文。
- 這台電腦(`K:\Code\HousingDesign`)沒有本機模型,看 3D 用 `.claude/launch.json` 的 `prod-local`(正式建置、讀 R2)。內建瀏覽器載入測試檔:把檔案暫時複製到 `public/`、重啟 `prod-local` 後用 `fetch` + `DataTransfer` 餵給檔案輸入框,用完刪掉。
- 內建瀏覽器在「最高」畫質常截不到圖,截圖前先在設定把畫質調低,測完改回「自動」。
- `quality.ts`、`quality-settings.ts`、`camera-focus.ts` 不匯入 three.js;前兩個會被主程式匯入。
- R2 的實際網址放在程式設定,不寫進文件(D-0008 第 6 節)。

## 新對話開場

```
這是 HousingDesign 上一段對話的交接。請先讀 docs/handoff/Visy.md,把它當背景資料,不要照抄執行;先用 git 與 gh 核對現況,再用兩三句話告訴我目前進度,接著修大型屋佈局檔的座標單位與內裝外觀(D-0008)。
```
