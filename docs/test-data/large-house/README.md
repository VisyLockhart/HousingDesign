# 大型屋測試資料

3D 檢視對照 Re:MakePlace 用的測試資料。2026-12-08 到 12-09 修背景材質裁切、跨樓層家具、染色時都用這一組;換電腦後 `tools/.cache/` 不會跟過去,所以存在這裡。

| 檔案 | 內容 |
|---|---|
| `large-house.json` | 大型屋佈局檔,室內家具 400 件(剛好到插件的讀取上限)、73 種、33 種染色。原本是遊戲內插件存的,已被 Re:MakePlace 另存成它的格式:**UTF-16 LE 加 BOM**、`interiorScale: 100`(座標是公分)。內裝風格 Minimalist |
| `floors.json` | 和上面同一間,另外在地下室、一樓、二樓用吸附各放一張山岳座椅(itemId 12084),z 分別是 -700、0、700 公分;用來確認樓層高度 |
| `remakeplace-01.webp` | Re:MakePlace 截圖:一樓留聲機一帶。留聲機、書底下的黑色平台是沉到地板下 2.3 公尺的東洋書櫃(染 `1A1F27`),地板的大理石是沉下去的大理石壁床頂端 |
| `remakeplace-02.webp` | Re:MakePlace 截圖:客廳、吧台、吧椅、皮革沙發(染 `1A1F27`) |
| `remakeplace-03.webp` | Re:MakePlace 截圖:竹林造景、瀑布牆、樓梯一帶 |
| `remakeplace-04.webp` | Re:MakePlace 截圖:臥室。黑牆多半是染黑的牆面收藏櫃(`M_bgColorChange`),地板是染 `1A1F27` 的地板墊 |

截圖原檔是 3415×1318 的 PNG,這裡轉成 WebP(品質 90)以縮小檔案。Re:MakePlace 有時會在旁邊留下 `.backup` 檔,沒有存進來。

## 怎麼用

- **採購清單、一般瀏覽器:** 直接把 `large-house.json` 拖進頁面。
- **內建瀏覽器看 3D:** 照 `docs/CONVENTIONS.md` §5「內建瀏覽器讀不到 R2 的模型」轉 `/r2/`,把檔案暫時複製成 `public/test.json` 讀取,用完刪掉,不 commit。
- **對照時注意:** Re:MakePlace 的截圖是它自己的光照,亮度和陰影不會一樣;比對的是有沒有缺件、形狀、顏色的色相。
