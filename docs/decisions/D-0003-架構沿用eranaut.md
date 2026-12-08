# D-0003 架構沿用 eranaut

| | |
|---|---|
| 狀態 | 有效 |
| 日期 | 2026-12-07 |
| 決定者 | Visy(需求)、Claude(細節) |
| 範圍 | 前端架構、PWA、部署 |
| 相關 | `docs/shopping-list.md`「架構」 |

## 決定

1. Angular 22:standalone、signals、zoneless、OnPush。
2. Angular Service Worker 做離線與更新;`AppUpdate` 照搬 eranaut,只拿掉推播:每 30 分鐘與回到前景時檢查,啟動 5 秒後直接比對 `index.html` 的主程式檔名;發現新版只顯示橫幅,按「立即更新」才換版。
3. 版本號在 `src/app/version.ts`,測試檢查它和 `package.json` 一致。
4. 遊戲資料全部在建置時產生(`npm run data`),執行時只有查價與物品圖示需要連網。
5. push `main` 後由 GitHub Actions 測試、用 `--base-href /HousingDesign/` 建置並部署到 GitHub Pages。

## 理由

- 做成 PWA、版本更新方式參考 eranaut 是 Visy 的需求;沿用同一套架構可以直接移植 eranaut 的元件(地圖對話框、更新橫幅)。
- 資料預先產生,離線也能開清單,也不必在執行時處理解包資料。

## 誰決定了哪一部分

- **Visy 決定:** PWA、版本更新參考 eranaut、樣式參考 eranaut 深色主題。
- **Claude 擬定、尚未有人逐項確認(有異議可改):** 第 3 ~ 5 點。
