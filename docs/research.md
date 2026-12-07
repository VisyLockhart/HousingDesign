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
