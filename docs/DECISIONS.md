# DECISIONS — 決策索引

**這份檔案只有索引。** 每項決策的內容在 `decisions/D-NNNN-*.md`。
**下一個可用編號:D-0011**(新增決策時順手更新這一行)

規則:

- 被推翻的決策不刪除,狀態改「已被取代」並註明被哪一號取代。
- 否決清單**請勿刪減**。提方案前先查。

狀態:✅ 有效 · 📝 提案(尚未拍板) · ↪ 已被取代

## 1. 決策

### 架構與部署

| ID | 一句話 | 狀態 | 決定者 | 日期 |
|---|---|---|---|---|
| [D-0003](decisions/D-0003-架構沿用eranaut.md) | Angular 22 PWA 沿用 eranaut 架構與 `AppUpdate`;資料建置時產生;push `main` 自動部署 GitHub Pages | ✅ | Visy + Claude | 2026-12-07 |
| [D-0008](decisions/D-0008-3D裝潢檢視.md) | 3D 檢視:Re:MakePlace 模型轉 GLB(Meshopt + KTX2);three.js WebGPU + TSL、即時光照與後製、四級畫質;貼圖存成共用檔;模型 868 MB,託管用 Cloudflare R2(自有網域的子網域);頁面骨架用清單 / 3D 切換加 `@defer`;畫質依顯示卡廠商挑、太慢自動降級 | ✅ | Visy + Claude | 2026-12-08 |

### 資料與計算

| ID | 一句話 | 狀態 | 決定者 | 日期 |
|---|---|---|---|---|
| [D-0004](decisions/D-0004-價格依據與總價計算.md) | 陸行鳥 7 服;預設 7 日成交中位數、可切最低掛單;NPC 較便宜用商店價;可交易以 Universalis 為準 | ✅ | Visy + Claude | 2026-12-07 |
| [D-0005](decisions/D-0005-清單整理與染劑對應.md) | 以 `itemId` 對照繁中;染色先找相同、否則 RGB 最近並標「近似」;一件一瓶;部件去重;400 件提醒 | ✅ | Visy + Claude | 2026-12-07 |
| [D-0006](decisions/D-0006-NPC地點從解包資料計算.md) | NPC 販售與兌換地點、製作配方從解包資料計算,不用灰機 wiki | ✅ | Visy + Claude | 2026-12-07 |
| [D-0010](decisions/D-0010-道具版本與未開放標註.md) | 道具版本以 Teamcraft 為主、Re:MakePlace 補小版本、換成繁中服版號;清單可選伺服器版本,未開放的用底色加鎖頭標示,價格照算 | ✅ | Visy + Claude | 2026-12-27 |

### 介面

| ID | 一句話 | 狀態 | 決定者 | 日期 |
|---|---|---|---|---|
| [D-0007](decisions/D-0007-介面只放一個特效.md) | 沿用 eranaut 深色主題;特效只有總價跳動加金色光澤,可關閉 | ✅ | Visy + Claude | 2026-12-07 |

### 流程與協作

| ID | 一句話 | 狀態 | 決定者 | 日期 |
|---|---|---|---|---|
| [D-0001](decisions/D-0001-部分導入協作工作流範本.md) | 只導入工作流範本的 deny、決策索引、STATUS / CONVENTIONS / SCHEMA、驗證回報規則、code-reviewer、PR 範本、依賴與金鑰檢查 | ✅ | Visy | 2026-12-08 |
| [D-0002](decisions/D-0002-Claude的git授權.md) | Claude 可 push 任務分支並開 PR、合併後自行清理;不 push `main`、不合併 PR | ✅ | Visy | 2026-12-08 |
| [D-0009](decisions/D-0009-單人交接檔.md) | 導入單人交接檔 `docs/handoff/Visy.md`,每個任務 PR 覆寫;不自動載入(補充 D-0001) | ✅ | Visy | 2026-12-08 |

## 2. 已否決的方案

| # | 被否決的方案 | 否決原因 | 現行做法 | 重啟條件 | 日期 |
|---|---|---|---|---|---|
| R-001 | 導入範本的多人協作機制(PENDING、ONBOARDING、角色、認領、一人一份 handoff 的分檔規則)。交接檔本身已由 D-0009 移出,重新導入 | 單人專案用不到 | D-0001;D-0009:單人交接檔,`visy:wrap` 從它產生開場白 | 有第二位成員加入 | 2026-12-08 |
| R-002 | 導入範本的 `open-pr`、`after-merge` skill | 和 `visy:wrap`、`/ship` 重疊 | D-0001、D-0002 | 有不用 visy 外掛的成員加入 | 2026-12-08 |
| R-003 | 導入範本的 `lint-on-edit` hook | 專案沒有 ESLint,腳本寫死目錄 | 無 | 加入 ESLint,或想要編輯後自動跑 Prettier | 2026-12-08 |
| R-004 | 導入範本的 App 內回饋(`optional/feedback/`) | 範本程式是 React,本專案是 Angular | 無 | 需要收集使用者回饋時另行設計 | 2026-12-08 |
| R-005 | 導入 `rules-security-reviewer` | 沒有後端、帳號或機密 | `code-reviewer` + security workflow | 加入後端、登入或金鑰 | 2026-12-08 |
| R-006 | Universalis 一次查 100 件 | 實測常逾時(504) | D-0004:一次 40 件 | Universalis 回應明顯改善 | 2026-12-07 |
| R-007 | 沿用 eranaut 的灰機 wiki NPC 資料 | 只涵蓋製作素材 | D-0006:從解包資料計算 | 有涵蓋家具與兌換的繁中資料來源 | 2026-12-07 |
| R-008 | 粒子、毛玻璃或常駐動畫 | 清單要長時間閱讀,會干擾 | D-0007:只在總價算好時一次 | 加入非清單類的展示頁面 | 2026-12-07 |
| R-009 | 讓 Dependabot 把 TypeScript 升到 7 | Angular 22 的 `@angular/build` 只接受 `>=6.0 <6.1`,`npm ci` 失敗 | D-0003;`dependabot.yml` 忽略 typescript `>=7` | Angular 的 peer 範圍納入 TS 7 | 2026-12-08 |
| R-010 | 像 bricelab.dev 在 Blender 事先烘焙光照 | 房間由佈局檔決定,無法事先烘焙 | D-0008:即時光照加後製 | 加入固定的展示房間 | 2026-12-08 |
| R-011 | 從遊戲檔(sqpack)取模型 | 本機沒裝遊戲,房屋本體與染色要自己重做,工程量最大 | D-0008:Re:MakePlace 資源檔 | Re:MakePlace 停更或改加密 | 2026-12-08 |
| R-012 | 用他人分享的通用 UE 5.3 欄位對照檔 | 來源不可靠,讀不到自訂的 `ItemData` | D-0008:UE4SS 從 MakePlace 匯出 | 無法再從 MakePlace 匯出 | 2026-12-08 |
| R-013 | 只做 2D 平面圖 | Visy 要高畫質 3D | D-0008 | 手機效能撐不住 3D | 2026-12-08 |
| R-014 | React Three Fiber | 專案是 Angular | D-0008:Angular 元件直接用 three.js | 專案改用 React | 2026-12-08 |
| R-015 | 膠片顆粒、色差、粒子特效 | 影響染色與材質辨識 | D-0008 第 7 點 | 加入不需辨色的純展示頁面 | 2026-12-08 |
| R-016 | 貼圖內嵌在每個 GLB 裡 | 共用貼圖重複存放,1,231 MB(共用檔 868 MB) | D-0008:共用的 `t/<雜湊>.ktx2` | 託管方不允許跨檔參照,或改成整間房屋打包 | 2026-12-08 |
| R-017 | 水幕轉檔改用 `T_ScrollRain` 當底色 | 和 Re:MakePlace 的水痕不像,還要重傳 R2 | D-0008 實作補充 2026-12-10:頁面依母材質另外畫 | 需要讓水往下流 | 2026-12-10 |
