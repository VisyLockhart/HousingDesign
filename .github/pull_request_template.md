## 改了什麼

<!-- 為什麼要改、改了哪些部分。文件與程式放同一個 PR。 -->

- 

相關決策:D-NNNN

## 驗證到哪

階段:`已 push`(本 PR 的 `docs/STATUS.md` 已寫成合併後的狀態)

**已驗證**(方式、範圍、結果):

- 

**尚未驗證**(例如手機、離線、Service Worker 換版、真實佈局檔):

- 

## 審查

<!-- CLAUDE.md「收尾審查」:改程式或設定時跑 code-reviewer,每個 PR 一次;只改文件時寫「不適用」 -->

- `code-reviewer`(或「不適用」):
- 必須修正的項目:已修正 / 不修正的理由

## 送出前檢查

- [ ] 分支只包含這個任務的改動
- [ ] 新決定已寫進 `docs/decisions/` 並更新 `docs/DECISIONS.md` 索引
- [ ] 佈局檔格式、`public/data/*.json` 結構或外部 API 用法有變動時,已更新 `docs/SCHEMA.md`
- [ ] 發版時已同步 `package.json`、`src/app/version.ts`、`CHANGELOG.md`
- [ ] 沒有機密、`.env`、本機路徑進到 commit
