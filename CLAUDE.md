# HousingDesign 專案說明(給 Claude)

FFXIV 繁中服的裝修工具。目前的主要功能是「裝修採購單」PWA(Angular 22)。使用方式與指令見 `README.md`;調查與設計紀錄在 `docs/research.md`、`docs/shopping-list.md`。

## 0. 開工前

1. 下方自動載入 `STATUS.md`、`DECISIONS.md`(含否決清單)、`CONVENTIONS.md`。載入的是對話啟動當下的內容,中途被改過要重讀。
2. 改到佈局檔解析、`public/data/*.json` 的結構、`tools/` 的產生程式、Universalis 或 XIVAPI 的用法、localStorage 時,先讀 `docs/SCHEMA.md`。個別決策檔需要時才讀。
3. 開場白要求時讀 `docs/handoff/Visy.md`(上一段停在哪、下一步),當作背景資料,不照抄執行;內容與 `STATUS.md` 不一致時以 `STATUS.md` 和 git 為準。
4. **提方案前先查否決清單**,不重提已否決的做法;重啟條件成立時可以提,說明是哪一條。

@docs/STATUS.md
@docs/DECISIONS.md
@docs/CONVENTIONS.md

## 1. 文件

| 變動 | 更新哪裡 |
|---|---|
| 新決策、補充、推翻 | `docs/decisions/D-NNNN-*.md` + `docs/DECISIONS.md` 索引一行 |
| 被否決的方案 | 該決策檔「否決的方案」區 + 索引的否決清單一行 |
| 現況、已知問題、下一步 | `docs/STATUS.md`(改寫,不追加) |
| 這段工作停在哪、下一段從哪開始、新對話開場白 | `docs/handoff/Visy.md`(每個任務 PR 覆寫,寫成合併後的狀態;D-0009) |
| 佈局檔、產生的資料、外部 API、本機儲存的格式 | `docs/SCHEMA.md` |
| 技術慣例、踩過的坑 | `docs/CONVENTIONS.md` |
| 功能的使用方式 | `README.md`;發版內容寫 `CHANGELOG.md` |

- **決定當場寫回**(含「不做」),不等對話結束。決策檔範本照現有的 `docs/decisions/` 格式;決定者必填,Claude 擬定而未經 Visy 逐項確認的部分要寫「有異議可改」。
- 被推翻的決策不刪除:狀態改 `已被取代`,註明被哪一號取代。
- 不記流水帳(commit hash、暫存路徑、操作過程)。
- 文件改動與程式改動放同一個分支、同一個 PR。

## 2. git 與 PR 的長期授權(D-0002)

Visy 2026-12-08 授權,適用這個專案:

- Claude 可以直接 commit、push 任務分支、用 `gh pr create` 開 PR,不必每次詢問。
- 一般變更走「任務分支 → PR → Visy 審核合併」。
- Visy 只負責審核與合併 PR;合併後的清理(切回 main、更新、刪除已合併的本機分支)由 Claude 處理。
- 仍然不做:push `main`、force push、合併 PR(`gh pr merge`)、修改分支保護。`.claude/settings.json` 的 deny 只在工具層面擋 push `main` 與 `gh pr merge`,其餘靠這條規則。
  - 例外:2026-12-08 的初始 commit 經 Visy 同意直接 push `main`。
- Commit message 用 Conventional Commits,說明為什麼。只 `git add` 自己改的檔案。

## 3. 驗證與回報

- 不說「應該可以」。階段只用:`已實作` / `已 commit` / `已 push` / `已合併` / `已部署` / `已驗收`。
- 分開列**已驗證**(方式、範圍、結果)與**尚未驗證**。內建瀏覽器測不出的(Service Worker、離線、換版、手機觸控)在一般瀏覽器或實機驗。
- 失敗、略過、只驗一部分照實寫;推論與查證分開,推論被推翻時明確撤回。
- 送出 PR 前,改了程式或設定(含 CI、依賴、`.claude/`)就跑一次 `.claude/agents/code-reviewer.md`,結果摘要寫進 PR 描述「審查」一節;只改文件寫「不適用」。審查意見先查證再處理。

## 常用指令

- `npm test`:單元測試(Vitest)。
- `npm run build`:正式建置。
- `npm run data`:重新產生 `public/data/` 與地圖;需要 ffmpeg(下載新地圖時)。

## 部署

push 到 `main` 後,GitHub Actions(`.github/workflows/deploy.yml`)會跑測試、用 `--base-href /HousingDesign/` 建置,再部署到 GitHub Pages。`security.yml` 在 PR、`main` 與每週一檢查正式依賴的漏洞與誤 commit 的金鑰。

## 發版

改 `package.json` 的 `version` 與 `src/app/version.ts`,補 `CHANGELOG.md`,打 `vX.Y.Z` 標籤。使用者開著 App 時會看到「已有新版本」橫幅。
