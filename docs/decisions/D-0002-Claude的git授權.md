# D-0002 Claude 的 git 授權

| | |
|---|---|
| 狀態 | 有效 |
| 日期 | 2026-12-08 |
| 決定者 | Visy |
| 範圍 | git、PR |
| 相關 | D-0001 第 1 點(deny 設定) |

## 決定

1. 一般變更走「任務分支 → PR → Visy 審核合併」。
2. Claude 可以直接 commit、push 任務分支、用 `gh pr create` 開 PR,不必每次詢問。
3. 合併後的清理(切回 `main`、更新、刪除已合併的本機分支)由 Claude 處理。
4. Claude 不 push `main`、不 force push、不合併 PR、不改分支保護。`.claude/settings.json` 的 deny 只擋常見寫法的 `git push … main` 與 `gh pr merge`,不是完整防線,其餘靠規則。
5. 例外:2026-12-08 的初始 commit 經 Visy 同意直接 push `main`。

## 理由

Visy 只想負責審核與合併,其餘 git 操作交給 Claude;但進 `main` 的時機(會觸發部署)由 Visy 決定。

## 誰決定了哪一部分

- **Visy 決定:** 全部。
