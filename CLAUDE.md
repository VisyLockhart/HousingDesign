# HousingDesign 專案說明(給 Claude)

FFXIV 繁中服的裝修工具。目前的主要功能是「裝修採購單」PWA(Angular 22),設計與調查紀錄在 `docs/`。

## git 與 PR 的長期授權

Visy 2026-12-08 授權,適用這個專案:

- Claude 可以直接 commit、push 任務分支、用 `gh pr create` 開 PR,不必每次詢問。
- 一般變更走「任務分支 → PR → Visy 審核合併」。
- Visy 只負責審核與合併 PR;合併後的清理(切回 main、更新、刪除已合併的本機分支)由 Claude 處理。
- 仍然不做:push `main`、force push、合併 PR(`gh pr merge`)、修改分支保護。
  - 例外:2026-12-08 的初始 commit 經 Visy 同意直接 push `main`。

## 常用指令

- `npm test`:單元測試(Vitest)。
- `npm run build`:正式建置。
- `npm run data`:重新產生 `public/data/` 與地圖;需要 ffmpeg(下載新地圖時)。

## 部署

push 到 `main` 後,GitHub Actions(`.github/workflows/deploy.yml`)會跑測試、用 `--base-href /HousingDesign/` 建置,再部署到 GitHub Pages。

## 發版

改 `package.json` 的 `version` 與 `src/app/version.ts`,補 `CHANGELOG.md`。使用者開著 App 時會看到「已有新版本」橫幅。
