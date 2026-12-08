# 交接:佈局檔 UTF-16 已修正,下一步是 3D 頁面第一期

Visy · 2026-12-08

> 這份每個任務 PR 覆寫一次,寫成合併後的狀態,舊版在 git 歷史(D-0009)。
> 這份只是輔助:決定寫在決策檔,現況寫在 `STATUS.md`。和它們不一致時,以 `STATUS.md` 與 git 為準。

## 目標

下一段對話做 3D 裝潢檢視第一期的頁面(D-0008):讀轉檔產生的對照資料,從 R2 載入模型,把佈局檔擺出來。

## 先讀這些

- `CLAUDE.md`、`docs/STATUS.md`、`docs/DECISIONS.md`(自動載入)
- `docs/decisions/D-0008-3D裝潢檢視.md`(技術方案、四級畫質、R2 設定)
- `docs/SCHEMA.md` §1(佈局檔與編碼)、§2b(`public/data/3d/`)
- `docs/research.md` §6(座標換算、實測紀錄)

## 停在哪裡

- 模型轉檔(`npm run models`)已合併(PR #6);模型 868 MB 已上傳 Cloudflare R2(PR #7)。**不用重做。**
- 單人交接檔(D-0009)已合併(PR #9)。
- Re:MakePlace 的 UTF-16 佈局檔:讀檔改用 `decodeLayoutBytes`,依 BOM 判斷編碼,有回歸測試。本 PR 合併後部署到正式站。

## 待辦(依順序)

- [ ] 3D 頁面:讀 `public/data/3d/models.json`、`shells.json`;從 R2 載入 GLB 與共用 KTX2 貼圖。
- [ ] 決定 `/data/3d/` 與 R2 模型的 Service Worker 快取方式(`ngsw-config.json`)。
- [ ] 3D 待驗證:中型、大型屋與公寓的房屋本體;其他內裝風格(`styleAliases` 只確認過 Mist);地板 `Tiling`;`simpleFrame` 的用途。

## 等 Visy

| 做什麼 |
|---|
| 審核並合併本 PR |
| 部署後在正式站用 Re:MakePlace 存的佈局檔實際開一次 |
| 3D 頁面完成後,在一般瀏覽器與手機實機確認畫面與效能 |

## 接手時容易漏掉的事

- 開場白可能過時:動手前先用 `git log`、`gh pr list` 核對任務是否已經合併。
- 回答一律用繁體中文。
- 真實佈局檔與對照截圖在 `tools/.cache/poc/test.json`、`test.png`(不進 git)。這個檔案是小型屋,中大型屋與公寓沒有實測檔。
- R2 的實際網址放在程式設定,不寫進文件(D-0008 第 6 節)。

## 新對話開場

```
這是 HousingDesign 上一段對話的交接。請先讀 docs/handoff/Visy.md,把它當背景資料,不要照抄執行;先用 git 與 gh 核對現況,再用兩三句話告訴我目前進度,接著開始 3D 裝潢檢視第一期的頁面(D-0008)。
```
