# 交接:3D 檢視的畫質已完成,下一步是實機確認與互動

Visy · 2026-12-08

> 這份每個任務 PR 覆寫一次,寫成合併後的狀態,舊版在 git 歷史(D-0009)。
> 這份只是輔助:決定寫在決策檔,現況寫在 `STATUS.md`。和它們不一致時,以 `STATUS.md` 與 git 為準。

## 目標

3D 檢視第一期(D-0008)接著做:實機確認正式站與各級畫質,再做剩下的互動(點家具聚焦、跳到清單那一列)。

## 先讀這些

- `CLAUDE.md`、`docs/STATUS.md`、`docs/DECISIONS.md`(自動載入)
- `docs/decisions/D-0008-3D裝潢檢視.md` 文末兩段「實作補充」:頁面骨架、畫質與鏡頭(各級內容、挑預設等級、自動降級的規則、刻意沒做的)
- `docs/SCHEMA.md` §2b 與 §4(`fl:3d-quality`)

## 停在哪裡

- 畫質已合併:`src/app/three/quality.ts`(四級內容 `PROFILES`、挑預設等級、`FrameMonitor`,純邏輯有測試)、`quality-settings.ts`(設定的狀態)、`house-scene.ts`(日光陰影、窗戶面光源、後製管線、鏡頭動畫)。設定對話框多了「3D 檢視的畫質」。
- 用 `tools/.cache/poc/test.json`(小型屋、Mist)在內建瀏覽器實測四級都能繪製、沒有主控台錯誤,樓層切換正常;這台電腦自動挑到「最高」。
- 沒驗證:手機、WebGL 2 備援(含後製)、自動降級實際觸發、中大型屋。

## 待辦(依順序)

- [ ] 一般瀏覽器與手機實機開正式站 3D:模型讀得到、Service Worker 有快取、各級畫質的畫面與流暢度、自動降級是否誤判。
- [ ] 互動:點家具時鏡頭聚焦(遵守減少動態效果)、點家具跳到採購清單那一列(要處理清單的分頁、篩選、搜尋)。
- [ ] 待驗證:中大型屋與公寓、其他內裝風格、二樓門檻、地板 `Tiling`、窗戶面光源方向、手機效能。

## 等 Visy

| 做什麼 |
|---|
| 在一般瀏覽器與手機實機開 3D 檢視,在設定切換四級畫質,看畫面與流暢度 |
| 有中型、大型屋或公寓的佈局檔時,存一份到 `tools/.cache/poc/` |

## 接手時容易漏掉的事

- 開場白可能過時:動手前先用 `git log`、`gh pr list` 核對任務是否已經合併。
- 回答一律用繁體中文。
- 本機看 3D:先 `npm run models:serve`(提供 `tools/.cache/models/dist/`),再 `npm start`。`.claude/launch.json` 有 `dev`、`models` 兩個設定。內建瀏覽器的 localStorage 可能還留著上次的 `test.json`。
- `npm start` 是 HMR 模式,`@defer` 會被直接載入(Angular 的 NG0751 提示),lazy 載入要用 `npm run build` 確認。
- `quality.ts`、`quality-settings.ts` 會被設定對話框(主程式)匯入,不能匯入 three.js。
- R2 的實際網址放在程式設定,不寫進文件(D-0008 第 6 節)。

## 新對話開場

```
這是 HousingDesign 上一段對話的交接。請先讀 docs/handoff/Visy.md,把它當背景資料,不要照抄執行;先用 git 與 gh 核對現況,再用兩三句話告訴我目前進度,接著做 3D 檢視第一期的下一步(D-0008)。
```
