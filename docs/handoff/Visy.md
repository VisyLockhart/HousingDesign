# 交接:3D 檢視頁面骨架已完成,下一步是填正式網址與畫質

Visy · 2026-12-08

> 這份每個任務 PR 覆寫一次,寫成合併後的狀態,舊版在 git 歷史(D-0009)。
> 這份只是輔助:決定寫在決策檔,現況寫在 `STATUS.md`。和它們不一致時,以 `STATUS.md` 與 git 為準。

## 目標

3D 檢視第一期(D-0008)接著做:讓正式站讀得到 R2 的模型,再加畫質(陰影、後製、四級畫質)與互動。

## 先讀這些

- `CLAUDE.md`、`docs/STATUS.md`、`docs/DECISIONS.md`(自動載入)
- `docs/decisions/D-0008-3D裝潢檢視.md`,特別是文末「實作補充(3D 頁面骨架)」:這一版做了什麼、刻意沒做什麼
- `docs/SCHEMA.md` §2b(頁面怎麼用 `public/data/3d/`、Service Worker 設定)

## 停在哪裡

- 3D 頁面骨架已合併:`src/app/three/scene-plan.ts`(純資料轉換,有測試)、`house-scene.ts`(three.js WebGPURenderer,不支援時自動用 WebGL 2)、`ui/house-viewer.ts`(`@defer` 載入)。
- 用 `tools/.cache/poc/test.json`(小型屋、Mist)實測:WebGPU 正常繪製,地板、牆紙替換正確,服裝展示櫃套上預設染色,點家具顯示繁中名稱,沒有主控台錯誤。
- **正式站的模型網址還是空的**(`src/app/three/model-host.ts` 的 `MODEL_HOST_PROD`),填入前正式站不顯示「3D 檢視」切換,只有開發環境看得到。

## 待辦(依順序)

- [ ] 把 R2 網址填進 `MODEL_HOST_PROD`,`ngsw-config.json` 加模型的 `dataGroups`(performance、設上限)。
- [ ] 畫質:陰影、GTAO、SMAA/TRAA、bloom、四級畫質(`fl:3d-quality`)、窗戶面光源。
- [ ] 互動:鏡頭平滑移動、點家具跳到清單那一列。
- [ ] 待驗證:中大型屋與公寓、其他內裝風格、二樓門檻、地板 `Tiling`、WebGL 2 備援、手機效能。

## 等 Visy

| 做什麼 |
|---|
| 提供 R2 的正式網址(或自己填進 `model-host.ts`) |
| 在一般瀏覽器與手機實機開 3D 檢視,確認畫面與效能 |
| 有中型、大型屋或公寓的佈局檔時,存一份到 `tools/.cache/poc/` |

## 接手時容易漏掉的事

- 開場白可能過時:動手前先用 `git log`、`gh pr list` 核對任務是否已經合併。
- 回答一律用繁體中文。
- 本機看 3D:先 `npm run models:serve`(提供 `tools/.cache/models/dist/`),再 `npm start`。`.claude/launch.json` 有 `dev`、`models` 兩個設定。
- `npm start` 是 HMR 模式,`@defer` 會被直接載入(Angular 的 NG0751 提示),lazy 載入要用 `npm run build` 確認。
- R2 的實際網址放在程式設定,不寫進文件(D-0008 第 6 節)。

## 新對話開場

```
這是 HousingDesign 上一段對話的交接。請先讀 docs/handoff/Visy.md,把它當背景資料,不要照抄執行;先用 git 與 gh 核對現況,再用兩三句話告訴我目前進度,接著做 3D 檢視第一期的下一步(D-0008)。
```
