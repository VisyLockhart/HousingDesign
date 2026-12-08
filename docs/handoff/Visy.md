# 交接:染色修好了,剩隔離牆牆紙與實機驗證

Visy · 2026-12-09

> 這份每個任務 PR 覆寫一次,寫成合併後的狀態,舊版在 git 歷史(D-0009)。
> 這份只是輔助:決定寫在決策檔,現況寫在 `STATUS.md`。和它們不一致時,以 `STATUS.md` 與 git 為準。

## 目標

3D 檢視和 Re:MakePlace 畫出來一致。Visy 用同一間大型屋(`tools/.cache/poc/test2.json`)對照 Re:MakePlace 截圖,逐項修不見的家具、細節與顏色。

## 先讀這些

- `CLAUDE.md`、`docs/STATUS.md`、`docs/DECISIONS.md`(自動載入)
- `docs/decisions/D-0008-3D裝潢檢視.md` 文末的實作補充:背景材質不裁切、跨樓層的家具、染色遮罩與高光
- `docs/CONVENTIONS.md` §5「內建瀏覽器讀不到 R2 的模型」(怎麼在內建瀏覽器看 3D)

## 停在哪裡

- 背景材質不裁切:已合併(吧台、吧椅完整)。
- 跨樓層的家具(沉到地板下、伸出天花板的家具在伸進去的樓層也顯示):另一個 PR,合併前先確認它的狀態。
- 染色(這個 PR):
  - 染色遮罩改讀底色貼圖 alpha(原本讀 `_s` 藍色通道是錯的),東洋書櫃染黑會變黑。
  - `M_bgColorChange`(牆面收藏櫃)也染色。
  - 所有材質拿掉 `_s` 的高光顏色;深色染色不再偏酒紅,地板墊、皮革沙發是深藍黑。
  - 都在頁面載入時處理,不必重轉、重傳模型;轉檔程式也同步改了,下次重轉時寫進模型。

## 待辦(依順序)

- [ ] 合併後在正式站對照 Re:MakePlace:牆面收藏櫃、東洋書櫃、地板墊的顏色;沒有染色的木頭、金屬拿掉 `_s` 後有沒有變得不自然。
- [ ] 隔離牆換貼的牆紙(`properties.material`)沒有畫,問 Visy 要不要做。
- [ ] 舊的待辦仍在:一般瀏覽器與手機實機量第一次開啟、觸控與各級畫質。

## 等 Visy

| 做什麼 |
|---|
| 合併後在正式站對照顏色 |
| 決定隔離牆牆紙要不要做 |

## 接手時容易漏掉的事

- 開場白可能過時:動手前先用 `git log`、`gh pr list` 核對任務是否已經合併。
- 回答一律用繁體中文。
- 內建瀏覽器現在讀不到 R2:照 `CONVENTIONS.md` §5 用 `ng serve --proxy-config` 轉 `/r2/`,暫時改 `MODEL_HOST_DEV`;要拿場景物件時可以暫時在 `HouseScene` 建構子掛 `globalThis.__hs = this`。這些都要還原,不 commit。測試檔暫時複製到 `public/test.json`,用完刪掉。
- 內建瀏覽器的截圖只拍到畫布上半部時,先 `resize_window` 到 1280×1000,用完改回 desktop。
- 查貼圖內容要解 KTX2:把 three 的 `basis_transcoder.js` 複製成 `.cjs`(專案是 ESM)連同 wasm 放暫存資料夾,用 node 載入。
- `_s` 貼圖的真正用途還不知道(紅色通道高、綠藍低),頁面目前不用。
- 「封層」蓋法會用大量家具疊出牆、天花板與夾層,也會把家具沉到地板下只露一部分;3D 裡看到的骨架多半是照實。
- `quality.ts`、`quality-settings.ts`、`camera-focus.ts`、`scene-plan.ts` 不匯入 three.js;前兩個會被主程式匯入。
- R2 的實際網址放在程式設定,不寫進文件(D-0008 第 6 節)。

## 新對話開場

```
這是 HousingDesign 上一段對話的交接。請先讀 docs/handoff/Visy.md,把它當背景資料,不要照抄執行;先用 git 與 gh 核對現況,再用兩三句話告訴我目前進度。
```
