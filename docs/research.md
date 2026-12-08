# 研究與分析紀錄

這份文件整理專案開始前的調查:MakePlace / Re:MakePlace 是什麼、佈局檔的格式、從截圖或影片還原裝潢的可行性,以及插件能不能存別人房子的確認結果。裝修採購單本身的設計見 [shopping-list.md](shopping-list.md)。

調查時間:2026 年 12 月。

## 1. Re:MakePlace 相關專案

### RemakePlaceAutoupdater(TrainerHol/RemakePlaceAutoupdater)

Re:MakePlace 的自動更新器,用 Tauri 做的小程式。它會檢查 `RemakePlace/app` 的 GitHub Releases,有新版就下載並解壓縮。它本身不包含 Re:MakePlace。

### RemakePlace/app

不是原始碼 repo,而是 Re:MakePlace 的發佈站。

- repo 裡只有 README、預覽圖和兩個 issue 範本(回報 bug、回報家具資料錯誤),沒有程式碼,也沒有授權條款。
- 編好的程式放在 Releases,每版一個約 2 GB 的 `.7z`,大約每幾週一版。調查時最新是 v7.57.1(2026-10-15)。
- Re:MakePlace 是原版 MakePlace(作者 Jawslouis)的 fork,由志工維護。原版的線上功能都已停用。
- 要搭配 FFXIV 的 Dalamud 插件才能把佈局存出或載入遊戲,存檔時會順便匯出一份購物清單。
- 只支援 Windows 10/11 x64,需要支援 DX11 的獨立顯卡。

結論:Re:MakePlace 的原始碼沒有公開,`RemakePlace/app` 只用來放 README、收 issue 和發佈。

## 2. 佈局檔格式

MakePlace 與 Re:MakePlace 存出的 `.json` 結構:

| 欄位 | 內容 |
|---|---|
| `houseSize` | 房型:`Small`、`Medium`、`Large`、`Apartment` |
| `interiorFixture` / `exteriorFixture` | 房屋部件:各樓層的地板、內牆、燈,以及門窗。`level` 是樓層(Basement、Ground Floor、Upper Floor),`type` 是部件種類 |
| `interiorFurniture` / `exteriorFurniture` | 家具清單,檔案的主體 |
| `lightLevel`、`interiorScale`、`exteriorScale` | 場景設定 |
| `metaData.version` | 檔案格式版本 |

每件家具:

- `itemId` + `name`:FFXIV 的物品 ID 與名稱。名稱可能是英文、簡中或繁中,所以採購單一律用 `itemId` 對照繁中資料。
- `transform.location`:`[x, y, z]`,z 是高度。地下室是負值,一樓從 0 開始,二樓約 200 以上;檔案沒有直接寫家具在哪一層。
- `transform.rotation`:四元數 `[x, y, z, w]`,幾乎只有繞垂直軸的水平旋轉。
- `properties.color`:染色,8 碼十六進位(RGB 加 `00`),沒染色時是空物件。
- `properties.material`:畫框這類可以換內容的家具才有,記錄放進去的物品。

注意事項:

- 有些家具座標完全相同,可能是刻意疊放的裝修技巧。
- 單位、Z 軸朝上、四元數,都和 Unreal Engine 的慣例一致(推測,官方沒有說明)。
- 插件存檔時同一個房屋部件可能同時記在 `Main` 和 `Ground Floor`,要去掉重複。
- 插件讀取室內家具的迴圈上限是 400 個物件,剛好 400 件的檔案可能被截斷。

## 3. 從截圖或影片還原裝潢的可行性

目標是在 MakePlace 裡盡可能還原遊戲截圖或裝潢影片中的場景。

### 要解決的問題

| 問題 | 難度 | 說明 |
|---|---|---|
| 認出是哪件家具(`itemId`) | 中到高 | 家具有數千件,同系列只差顏色或大小的很多 |
| 算出位置 | 高 | 單張圖沒有深度與比例;房型室內尺寸、家具尺寸已知,可以當尺 |
| 算出旋轉 | 中 | 大多只有水平旋轉,而且常是 45°、90° 的倍數 |
| 判斷染色 | 中 | 染劑顏色有限,但遊戲光線會讓顏色偏掉 |

### 可行的做法

1. 建立家具目錄:ID、名稱、圖示,最好有 3D 模型的多角度渲染圖。
2. 用分割模型(SAM、Grounding DINO)切出畫面中的每件家具。
3. 用影像特徵向量(CLIP、DINOv2)在目錄裡找最像的前幾名,再讓視覺模型挑一個。
4. 重建 3D 位置:單張截圖靠深度估計加已知結構對齊,誤差可能到幾十公分;影片可以做多視角重建(COLMAP、MASt3R),準確很多。
5. 把候選家具放進場景渲染,和原圖比對後微調。

### 做不到的部分

- 被遮住、沒拍到的東西。
- 疊放、嵌牆、穿模拼出來的造型,從畫面幾乎分辨不出用了哪些家具。
- 書、蠟燭這類小物,在影片解析度下很難認出是哪一件。

### 影片的實測觀察

拿一支 bilibili 上的裝修影片(3 分 55 秒)抽幀觀察:

- 原始 4K 超寬,但未登入時播放器只給 640×336。
- 夜景偏暗、角色常入鏡、有剪接和浮水印。
- 鏡頭移動平順,適合多視角重建。
- 畫面一大半是家具拼出的牆面、燈條、懸空樓梯,正是最難還原的部分。

影片比單張截圖適合做重建:多視角能重建 3D、角色身高可以當比例尺、同一件家具可以跨幀投票。但這支影片的條件下,預期只能做到「大型家具清單加粗略位置」。

### 結論

| 程度 | 可行性 | 產出 |
|---|---|---|
| A. 列出家具清單 | 高 | 畫面中有哪些家具,加上購物清單 |
| B. 粗略佈局草稿 | 中 | 主要家具大致放對,再手動修 |
| C. 精確重現 | 低 | 不建議當目標 |

建議的第一步是用一份已知答案的佈局檔加 MakePlace 截圖,測試家具辨識的準確率;辨識夠準再往位置重建走。從遊戲檔案取出圖示和模型在社群很常見,但屬於使用條款的灰色地帶。

## 4. 插件能不能存別人的房子

### 官方說法

MakePlacePlugin 與 ReMakePlacePlugin 的 README FAQ 都寫明不能用來複製別人房子的佈局。

### 程式碼裡的實際狀況

讀了 `jawslouis/MakePlacePlugin` 與 `RemakePlace/plugin` 的原始碼,兩邊邏輯一樣:

1. 擋住存檔的是介面上的檢查:`ConfigurationWindow.cs` 的 `CheckModeForSave()` 要求在家具佈置模式,否則顯示 `Unable to save layouts outside of Layout mode`。只有有裝修權限的人能進佈置模式。
2. 讀家具資料的 `LoadInterior()` 透過房屋物件管理器(`HousingModule->GetCurrentManager()->Objects`)讀出 ID、座標、旋轉、染色、材質,本身不檢查權限。

### 實驗

在本機從 v7.3.3(Dalamud API 13)開了 `visitor-save` 分支,改寫 `CheckModeForSave()`:

- 人在室內時,不在佈置模式也可以存檔,並顯示 `[Experiment] Saving interior outside of Layout mode`。
- 室外和島嶼仍然擋住,因為室外家具要讀房主的庭院物品欄,訪客讀不到。
- 存檔後顯示讀到的家具與部件筆數,方便判斷有沒有讀到資料。

實驗版只在本機編譯,沒有公開,也還沒在遊戲裡驗證。

### 要考慮的地方

這個限制是作者刻意的設計,目的是保護裝修者的作品。社群對「複製別人的佈局」很敏感,存別人的房子應先取得房主同意。影像分析同樣是在參考別人的設計,只是精準度低,比較像參考而不是拷貝。

| 情境 | 最佳做法 |
|---|---|
| 自己的房子,或房主同意 | 用插件直接存檔,100% 準確 |
| 只有截圖或影片 | 影像分析,產出參考用的草稿 |

## 5. 後續方向

調查之後決定先做「裝修採購單」:拿到佈局檔後,整理出繁中名稱、數量、染色,並估算在繁中服買齊要花多少 gil。這對應上面可行性表的 A 程度,不論佈局檔是自己存的還是別人分享的都用得上。

## 6. 在 PWA 做 3D 裝潢模擬的實測(2026-12-08)

目標:讀佈局檔,在網頁上用 3D 模型重現房間。模型來源是 Re:MakePlace 的資源檔(素材授權比照 eranaut,依 Square Enix 的 Materials Usage License)。實測程式放在 `tools/.cache/poc/`(不進版控)。

### Re:MakePlace 的資源檔

- UE 5.3,IoStore 格式,Oodle 壓縮,**沒有加密**,約 2 GB、5.6 萬個檔案。
- 打包時**沒有寫入欄位資訊**(unversioned properties),一定要有欄位對照檔(`.usmap`)才讀得出任何資源。
- 對照檔用 UE4SS 從執行中的 MakePlace 匯出:UE4SS 解壓到 `MakePlace/Binaries/Win64/`,加一個啟動後呼叫 `DumpUSMAP()` 的 Lua mod,檔名帶引擎版本(`MakePlace-5.3.2-…usmap`)。UE4SS 的 DLL 沒有簽章,開著 Windows「智慧型應用程式控制」時會被擋。
- 讀取與轉檔用 CUE4Parse(C#)。本機的 .NET 程式也會被智慧型應用程式控制擋下,所以改在 Docker 的 `mcr.microsoft.com/dotnet/sdk:10.0` 裡跑;Linux 上要另外加 `SkiaSharp.NativeAssets.Linux.NoDependencies` 才能輸出貼圖。

### 內容與對照方式

| 資料 | 內容 |
|---|---|
| `Data/ItemData`(DataTable) | 以物品 ID 為鍵,2,812 列:英文名、`Dyeable`、`Mesh`、`CollisionMesh`、`Tags`(FloorSnap、TableSnap、WallSnap…)、預設染色(`Properties.Dye`)、版本 |
| `GameAssets/`、`HouseAssets/`、`YardAssets/` | 每件物品一個資料夾:模型、縮圖 `_T`、`_d`/`_n`/`_s` 貼圖、材質 `MI_*`、碰撞 `col_*` |
| `Maps/XIV*House.umap` | 房型本體:地板、牆、柱、窗、門、樓梯、吊燈的模型與位置 |

物品 ID 對到模型:`Mesh` 有值的 197 件;`Mesh` 空白但 `CollisionMesh` 所在資料夾有同名模型的 998 件;用英文名對資料夾名的 1,266 件;合計 2,461 件(87.5%)。對不到的 351 件多是只差顏色的花卉、遊戲功能道具,推測共用其他模型(未查證)。

### 轉檔與顯示

- 家具轉成 GLB(模型加貼圖一個檔),14 件平均約 440 KB(PNG 貼圖)。全部約 1,600 個模型估計 700 MB;改 WebP 或 KTX2、降低貼圖解析度後可以再小很多(未實測)。
- GLB 的座標是 UE 的 1/100、Y 與 Z 對調。UE 位置 `(x, y, z)` 換成 three.js 是 `(x, z, y) / 100`,UE 四元數 `(x, y, z, w)` 換成 `(-x, -z, -y, w)`。
- 地圖(World)只能匯出 USD,所以改成讀地圖裡每個 `StaticMeshComponent` 的模型與位置,在網頁上組回房屋本體。小型屋有 22 個元件、18 個模型。
- three.js 測試頁(`tools/.cache/poc/viewer/`)載入小型屋本體與 15 件家具的測試佈局:家具大小彼此一致,盆栽剛好放在書桌桌面高度(84 單位),沒有主控台錯誤,載入約 0.1 秒(本機)。

### 用真實佈局檔對照

Visy 用 Re:MakePlace 在小型屋擺 6 件家具存成佈局檔,並從斜上方截圖。測試頁用相近視角截圖比對,6 件的位置、高度、朝向(含一件轉 -45° 的樓梯)、桌上小物、壁掛燈都和 MakePlace 一致。由此確認:

- **佈局檔座標就是 UE 單位(公分)**,和地圖同一套:隔離牆 `y = -600` 正好貼在牆線上。
- **佈局檔是 UTF-16 LE 加 BOM**。以 UTF-8 解碼會解析失敗(用 Node 的 `TextDecoder` 驗證);採購單的 `list-store.ts` 用 `file.text()` 讀檔,遇到這種檔案會失敗。
- 名稱跟著 Re:MakePlace 的介面語言(這份是簡體中文),`metaData.version` 是 144。
- 有些物品 `ItemData.Mesh` 指的是碰撞用模型(檔名含 `Collision`),要改用資料夾同名的模型。
- 玻璃是獨立的 `M_MasterGlass` 材質,要另外做成半透明。

### 染色

- 能不能染色看材質實例的**母材質**:`M_MasterTint*`(Tint、TintMask、TintFixed、EmissiveTintMask…)可以,`M_MasterMat`、`M_MasterBaseMat` 不行。同一件家具的木框和裡面的衣服分屬不同母材質。
- `Tint` 整個部件乘上染色;`TintMask` 只染**底色貼圖 alpha** 高的部分。由貼圖統計推得:吧台、林間長椅、東洋矮櫃、東洋書櫃的遮罩材質,alpha 大於 127 的像素 97–100% 是灰階(可染色的部分是灰的),alpha 低的部分有木紋等顏色。背景材質 `M_bgColorChange`(牆面收藏櫃)也照底色貼圖 alpha 染,它的 alpha 全是 255,整件染色,和 Re:MakePlace 染黑的畫面一致。
- 早先以為遮罩是 `_s` 的藍色通道(Riviera Desk 的分佈),已推翻:用 `_s` 藍色當遮罩,東洋書櫃染黑仍是灰白。`_s` 的紅色通道偏高、綠藍偏低,也不是高光顏色(當高光顏色會讓深色染色偏酒紅);用途未查,頁面目前不用它。
- 佈局檔沒寫染色時,要用 ItemData 的預設染色,顏色查 `Data/Dyes`(109 種,有 RGB)。不套的話會是白色或灰色。
- 套用後,服裝展示櫃的木框成為預設的 Russet Brown,衣服保持原色,和 MakePlace 截圖一致。乘色的實際公式、亮度與 MakePlace 的差異還沒比較。

### 房屋部件

地板、牆紙是 `HouseAssets/Flooring`、`HouseAssets/Wallpaper` 底下以物品命名的貼圖組,MakePlace 執行時替換房屋本體的材質。測試頁用世界座標平鋪貼圖(平鋪尺寸是猜的),Glade Flooring 和 Storm Blue Interior Wall 看起來正確。

### 還沒驗證

- 佈局檔有寫染色時的效果(這份測試檔都沒染色)。
- 平鋪尺寸、燈光與 MakePlace 的亮度差異。
- 中型、大型屋、公寓、室外、樓上樓層。
- 手機效能、模型的放置位置(GitHub Pages 有容量與流量上限)。
