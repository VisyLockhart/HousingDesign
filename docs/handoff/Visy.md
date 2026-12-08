# 交接:3D 載入凍結已修好,下一步是實機確認

Visy · 2026-12-08

> 這份每個任務 PR 覆寫一次,寫成合併後的狀態,舊版在 git 歷史(D-0009)。
> 這份只是輔助:決定寫在決策檔,現況寫在 `STATUS.md`。和它們不一致時,以 `STATUS.md` 與 git 為準。

## 目標

3D 檢視第一期(D-0008)收尾:在一般瀏覽器與手機實機確認正式站的 3D 與點家具的互動,再決定第一期還缺什麼。

## 先讀這些

- `CLAUDE.md`、`docs/STATUS.md`、`docs/DECISIONS.md`(自動載入)
- `docs/decisions/D-0008-3D裝潢檢視.md` 文末的實作補充(畫質與鏡頭、點家具的互動)
- `docs/SCHEMA.md` §1(座標單位、District 名稱)

## 停在哪裡

- 點家具的互動已合併(PR #13):鏡頭聚焦、「在清單中查看」、「看整層」、拖曳不誤選。
- 插件佈局檔的修正已合併:`location ÷ interiorScale` 換成公分(`layout-file.ts` 的 `locationToCm`),插件的 District 名稱(`Minimalist` 等)由 `resolveStyle` 比對資料夾名。依據是 Re:MakePlace 插件原始碼(`SaveLayoutManager.cs` 存的是遊戲座標、讀檔時除以 `interiorScale`)。
- 剖面高度已合併:工具列「剖面」滑桿,用 `ClippingGroup` 切掉目前樓層地板以上 0.5~7 公尺(`house-scene.ts` 的 `setSection`);被切掉的部分點不到。封層大型屋切到 3 公尺時,一樓客廳、廚房、樓梯都看得到,點得到沙發;二樓的牆在 3 公尺處切開。
- 載入凍結已合併:物件經 `house-scene.ts` 的 `reveal` 排隊、每格逐批顯示(批次依繪製時間調整),一開始就只開目前樓層的燈。大型屋「最高」36.8 秒載完、最長任務 0.9 秒(原本凍結 56 秒)。
- 用 `tools/.cache/poc/test.json`(插件存的大型屋、Minimalist、400 件,「封層」蓋法)對照 Re:MakePlace 截圖:二樓的白牆、樹林地板、壁燈,一樓沙發旁的淺藍色牆都對得上。木架是封層用的家具骨架,照實畫出來是對的。
- 沒驗證:Re:MakePlace 本身存的檔案是否都寫 `interiorScale: 100` 或不寫(目前兩種都當公分);手機觸控;最高畫質下的聚焦動畫。

## 待辦(依順序)

- [ ] 一般瀏覽器與手機實機開正式站 3D:模型、Service Worker 快取、各級畫質、自動降級、點家具(觸控)。
- [ ] 有中型屋或公寓的佈局檔時對照一次。
- [ ] 互動的後續(從清單跳到 3D 看那件家具、選到的家具加外框)要不要做,問 Visy。

## 等 Visy

| 做什麼 |
|---|
| 在一般瀏覽器與手機實機開 3D 檢視,試點家具、「在清單中查看」、「看整層」、剖面滑桿 |
| 有中型屋或公寓的佈局檔時,存一份到 `tools/.cache/poc/` |

## 接手時容易漏掉的事

- 開場白可能過時:動手前先用 `git log`、`gh pr list` 核對任務是否已經合併。
- 回答一律用繁體中文。
- 這台電腦(`K:\Code\HousingDesign`)沒有本機模型,看 3D 用 `.claude/launch.json` 的 `prod-local`(正式建置、讀 R2)。內建瀏覽器載入測試檔:把檔案暫時複製到 `public/`、重啟 `prod-local` 後用 `fetch` + `DataTransfer` 餵給檔案輸入框,用完刪掉。
- 內建瀏覽器在「最高」畫質常截不到圖,截圖前把 `fl:3d-quality` 設成 `{"choice":"low"}` 再重新整理,測完改回 `auto`。
- 「封層」蓋法會用大量家具疊出牆、天花板與夾層;3D 裡看到的骨架、重疊的板子多半是照實,不是錯誤。
- `quality.ts`、`quality-settings.ts`、`camera-focus.ts` 不匯入 three.js;前兩個會被主程式匯入。
- R2 的實際網址放在程式設定,不寫進文件(D-0008 第 6 節)。

## 新對話開場

```
這是 HousingDesign 上一段對話的交接。請先讀 docs/handoff/Visy.md,把它當背景資料,不要照抄執行;先用 git 與 gh 核對現況,再用兩三句話告訴我目前進度,接著做 3D 檢視第一期的實機確認(D-0008)。
```
