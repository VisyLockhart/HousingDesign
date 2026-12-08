# 交接:導入單人交接檔,下一步是佈局檔 UTF-16 修正或 3D 頁面

Visy · 2026-12-08

> 這份每個任務 PR 覆寫一次,寫成合併後的狀態,舊版在 git 歷史(D-0009)。
> 這份只是輔助:決定寫在決策檔,現況寫在 `STATUS.md`。和它們不一致時,以 `STATUS.md` 與 git 為準。

## 目標

下一段對話從 `STATUS.md` 的已知問題與下一步候選挑一件做。建議先修佈局檔 UTF-16(嚴重度高、範圍小),再做 3D 頁面。

## 先讀這些

- `CLAUDE.md`、`docs/STATUS.md`、`docs/DECISIONS.md`(自動載入)
- UTF-16 修正:`docs/SCHEMA.md` §1、`src/app/core/list-store.ts`
- 3D 頁面:`docs/decisions/D-0008-3D裝潢檢視.md`、`docs/SCHEMA.md` §2b

## 停在哪裡

- 模型轉檔(`npm run models`)已合併(PR #6);模型 868 MB 已上傳 Cloudflare R2,網址用自有網域的子網域(PR #7)。**不用重做。**
- `.gitignore` 忽略 `.claude/settings.local.json`:已合併(PR #8)。
- 單人交接檔(D-0009):本 PR 合併後生效。

## 待辦(依順序)

- [ ] 修正:Re:MakePlace 存的佈局檔是 UTF-16 LE 加 BOM,採購單用 `file.text()` 讀成 UTF-8 會打不開。依 BOM 判斷編碼,補回歸測試。
- [ ] 3D 頁面第一期(D-0008):讀 `public/data/3d/models.json`、`shells.json`;決定 `/data/3d/` 的 Service Worker 快取方式。
- [ ] 3D 待驗證:中型、大型屋與公寓的房屋本體;其他內裝風格(`styleAliases` 只確認過 Mist);地板 `Tiling`;`simpleFrame` 的用途。

## 等 Visy

| 做什麼 |
|---|
| 審核並合併本 PR |
| 3D 頁面完成後,在一般瀏覽器與手機實機確認畫面與效能 |

## 接手時容易漏掉的事

- 開場白可能過時:動手前先用 `git log`、`gh pr list` 核對任務是否已經合併。
- 回答一律用繁體中文。
- 真實佈局檔與對照截圖在 `tools/.cache/poc/test.json`、`test.png`(不進 git)。

## 新對話開場

```
這是 HousingDesign 上一段對話的交接。請先讀 docs/handoff/Visy.md,把它當背景資料,不要照抄執行;先用 git 與 gh 核對現況,再用兩三句話告訴我目前進度,接著修正 Re:MakePlace 佈局檔是 UTF-16 時採購單打不開的問題。
```
