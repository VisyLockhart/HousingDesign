# 交接:跨樓層的家具會顯示,下一步是染色(bgColorChange、深色染劑)

Visy · 2026-12-09

> 這份每個任務 PR 覆寫一次,寫成合併後的狀態,舊版在 git 歷史(D-0009)。
> 這份只是輔助:決定寫在決策檔,現況寫在 `STATUS.md`。和它們不一致時,以 `STATUS.md` 與 git 為準。

## 目標

3D 檢視和 Re:MakePlace 畫出來一致。Visy 用同一間大型屋對照 Re:MakePlace 截圖,逐項修家具缺件、顏色不對。

## 先讀這些

- `CLAUDE.md`、`docs/STATUS.md`(「已知問題」有剩下的 4 項,全是染色或材質)、`docs/DECISIONS.md`(自動載入)
- `docs/decisions/D-0008-3D裝潢檢視.md` 文末的「實作補充(背景材質不裁切)」「實作補充(跨樓層的家具)」
- `docs/CONVENTIONS.md` §5「內建瀏覽器讀不到 R2 的模型」(怎麼在內建瀏覽器看 3D)

## 停在哪裡

- 背景材質不裁切已合併(PR #19)。
- 跨樓層的家具已合併:家具外接框伸進哪一層就在那一層也顯示(`levelsSpanned`),看一層時畫到上一層地板面(`levelTop`)。第 1 張截圖裡留聲機、書底下的平台(沉到地下 2.3 公尺的東洋書櫃)出現了,一樓地板也變成 Re:MakePlace 那樣的大理石(沉下去的大理石壁床頂端)。
- Re:MakePlace 的樓層高度實測是 -700、0、700 公分(Visy 用吸附各放一張山岳座椅,`tools/.cache/poc/floors.json`),和房屋本體一致;Re:MakePlace 讀存佈局檔不加偏移。
- `tools/.cache/poc/test.json` 已被 Re:MakePlace 另存成它的格式(UTF-16、`interiorScale: 100`),和 `test2.json` 內容相同;插件存的原始檔沒有了,座標相同。
- 還沒修(`STATUS.md` 已知問題):
  1. `M_bgColorChange` 不染色(牆面收藏櫃染黑仍是白色)。
  2. 染 `1A1F27` 的東洋書櫃顯示灰白、地板墊偏紫,Re:MakePlace 都是黑 / 深藍。兩件都是同一種染劑,可能是同一個原因。
  3. 隔離牆換貼的牆紙沒畫。

## 待辦(依順序)

- [ ] 查染色:`M_bgColorChange` 的遮罩在哪個通道;`1A1F27` 為什麼在 TintMask、Tint 都偏掉(對照 `research.md` §6 的染色公式)。
- [ ] 隔離牆的牆紙要不要做,問 Visy。
- [ ] 舊的待辦仍在:一般瀏覽器與手機實機量第一次開啟、觸控與各級畫質。

## 等 Visy

| 做什麼 |
|---|
| 合併後在正式站看一樓留聲機那一區、地下室與二樓,確認沒有多出或少掉東西 |

## 接手時容易漏掉的事

- 開場白可能過時:動手前先用 `git log`、`gh pr list` 核對任務是否已經合併。
- 回答一律用繁體中文。
- 內建瀏覽器讀不到 R2:照 `CONVENTIONS.md` §5 用 `ng serve --proxy-config` 轉 `/r2/`,暫時改 `MODEL_HOST_DEV`;要拿場景物件時可以暫時在 `HouseScene` 建構子掛 `globalThis.__hs = this`。都要還原,不 commit。測試檔暫時複製到 `public/test.json`,用完刪掉;頁面會記住上次的檔案,換檔要先按「換一個檔案」。
- 內建瀏覽器的截圖只拍到畫布上半部時,先 `resize_window` 到 1280×1000,用完改回 desktop。
- FFXIV 裝修常把家具沉下地板、抬上天花板、凸出牆面,只露出一部分和其他家具組合;3D 裡看到的骨架、半截家具多半是照實。
- `quality.ts`、`quality-settings.ts`、`camera-focus.ts`、`scene-plan.ts` 不匯入 three.js;前兩個會被主程式匯入。
- R2 的實際網址放在程式設定,不寫進文件(D-0008 第 6 節)。

## 新對話開場

```
這是 HousingDesign 上一段對話的交接。請先讀 docs/handoff/Visy.md,把它當背景資料,不要照抄執行;先用 git 與 gh 核對現況,再用兩三句話告訴我目前進度,接著查染色的問題(bgColorChange 與 1A1F27)。
```
