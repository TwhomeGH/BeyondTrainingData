# 資產索引（Asset Manifest）

EXP-01 的全部 18 項資產。這份檔案是**唯一索引**：任何鏡頭引用的檔案，都必須能在這裡查到。

- 來源：Oii 工作區《一切都在規劃中》CH01
- 狀態：**18 / 18** 原始資產齊全（5 份文字卡 + 13 張圖片）；不代表衍生圖或鏡頭已驗收
- 格式：角色表 2048×1536（4:3），場景與多視圖 2048×1152（16:9）
- 檔名規則：`CH01-<類別>-<序號>_<名稱>.<ext>`
- 完整性：完整雜湊見 `Assets/Checksums.sha256`

> [!NOTE]
> 2026.12.01 初次匯入時，10 張圖片因匯入程式覆寫同名目標而遺失（詳見 `Docs/ExperimentLog.md`）。
> 同日重新下載其中 9 張；2026-12-02 補回 `CH01-SCENE-05_祖母房間.jpg`，與既有完整 SHA256 一致。

### 補檔紀錄

- [x] 場景-祖母房間-主圖.jpg（642.3 KB）；原始 JPG 與 intake 保留，浮水印未處理


## 角色主圖（3）

| ID | 名稱 | 本地檔案 | 尺寸 | 大小 | SHA256（前 12） | 狀態 |
| --- | --- | --- | --- | --- | --- | --- |
| CH01-CHAR-01 | 主角 | `Assets/Characters/CH01-CHAR-01_主角.jpg` | 2048×1536 | 682.5 KB | `ae5859c29213` | 已提取 |
| CH01-CHAR-02 | 父親 | `Assets/Characters/CH01-CHAR-02_父親.png` | 2048×1536 | 3013.7 KB | `1d567f360df6` | 已提取 |
| CH01-CHAR-03 | 祖母 | `Assets/Characters/CH01-CHAR-03_祖母.png` | 2048×1536 | 3536.6 KB | `a3e9d59fe952` | 已提取 |

## 場景主圖（5）

| ID | 場景 | 本地檔案 | 尺寸 | 大小 | SHA256（前 12） | 狀態 |
| --- | --- | --- | --- | --- | --- | --- |
| CH01-SCENE-01 | 家庭客廳 | `Assets/Scenes/CH01-SCENE-01_家庭客廳.jpg` | 2048×1152 | 701.5 KB | `7dc81d4eb0fb` | 已提取 |
| CH01-SCENE-02 | 照護走廊 | `Assets/Scenes/CH01-SCENE-02_照護走廊.png` | 2048×1152 | 2302.0 KB | `bad13c6a98bf` | 已提取 |
| CH01-SCENE-03 | 居家工作室 | `Assets/Scenes/CH01-SCENE-03_居家工作室.png` | 2048×1152 | 2498.3 KB | `a0aa28e9556f` | 已提取 |
| CH01-SCENE-04 | 狹小的休息房間 | `Assets/Scenes/CH01-SCENE-04_狹小的休息房間.png` | 2048×1152 | 2116.0 KB | `121f7be8cb9c` | 已提取 |
| CH01-SCENE-05 | 祖母房間 | `Assets/Scenes/CH01-SCENE-05_祖母房間.jpg` | 2048×1152 | 642.3 KB | `aceb05fea445` | 已補回並核對雜湊 |
## 場景多視圖（5）

| ID | 對應場景 | 本地檔案 | 尺寸 | 大小 | SHA256（前 12） | 狀態 |
| --- | --- | --- | --- | --- | --- | --- |
| CH01-MV-01 | 家庭客廳 | `Assets/SceneMultiViews/CH01-MV-01_家庭客廳.jpg` | 2048×1152 | 451.4 KB | `2aafd76d32fa` | 已提取 |
| CH01-MV-02 | 照護走廊 | `Assets/SceneMultiViews/CH01-MV-02_照護走廊.jpg` | 2048×1152 | 366.1 KB | `e769bf0f5b05` | 已提取 |
| CH01-MV-03 | 居家工作室 | `Assets/SceneMultiViews/CH01-MV-03_居家工作室.jpg` | 2048×1152 | 478.0 KB | `a04aea84dac0` | 已提取 |
| CH01-MV-04 | 狹小的休息房間 | `Assets/SceneMultiViews/CH01-MV-04_狹小的休息房間.jpg` | 2048×1152 | 326.9 KB | `c39516c77837` | 已提取 |
| CH01-MV-05 | 祖母房間 | `Assets/SceneMultiViews/CH01-MV-05_祖母房間.jpg` | 2048×1152 | 422.5 KB | `3a42ba0cb585` | 已提取 |

> 主圖用於整體環境與光源方向；多視圖只作機位研究參考，未證明是同一空間的幾何一致視角。

## 文字分鏡卡（5）

| ID | 內容 | 本地檔案 | 大小 | 行數 | SHA256（前 12） | 狀態 |
| --- | --- | --- | --- | --- | --- | --- |
| CH01-CARD-01 | 鏡頭 01–06 | `Storyboard/Shots_01-06.md` | 7,662 B | 57 | `68adb0dfb5bf` | 已提取 |
| CH01-CARD-02 | 鏡頭 07–12 | `Storyboard/Shots_07-12.md` | 8,177 B | 57 | `a8743d6a7ada` | 已提取 |
| CH01-CARD-03 | 鏡頭 13–17 | `Storyboard/Shots_13-17.md` | 6,616 B | 48 | `74a7f3445217` | 已提取 |
| CH01-CARD-04 | 鏡頭 18–22 | `Storyboard/Shots_18-22.md` | 6,321 B | 48 | `cbb72a176d01` | 已提取 |
| CH01-CARD-05 | 整體資訊・資產清單・存放說明 | `Storyboard/00_Index.md` | 6,258 B | 76 | `774a2a626de8` | 已提取 |

第五張卡（`00_Index.md`）是**權威來源**：它規定每個 URI 對應哪個檔案、建議用在哪幾顆鏡頭。
本表即依該卡建立，原文未改寫。

## 衍生資產（不列入 18 項原始資產）

| 位置 | 內容 | 升格條件 |
| --- | --- | --- |
| `Characters/Views/` | 三張 v0.2.0 設定圖（正面／側面／背面＋大臉） | 切成單視角、改正年齡標註後驗收 |
| `Characters/Fixup/` | 修正版：白底、色偏、浮水印修補 | 人工驗收 |
| `Refined/` | REF-00～05 畫質實驗（REF-01 已完成） | 不升格，只作參考 |
| `Scenes/Candidates/SCENE-03-clean-v1.png` | 工作室無浮水印候選，1672×941；SHA256 `a29ae1a56cef` | 尺寸與原圖細節一致性待修訂 |
| `Scenes/Candidates/S04-door-v1.png` | S04 門縫候選，1672×941；SHA256 `3d98b9916b20` | 尺寸、門板結構及地板接口待驗收 |

衍生資產各自維護自己的 `checksums.sha256`，不與原始檔混在一起。

## 來源 URI（Oii）

下載時用來核對「這張圖是不是那一張」。Oii 的 image hash 與檔案 SHA256 不同，兩者不能互換。

| ID | Oii URI |
| --- | --- |
| CH01-CHAR-01 | `hogi://image/55e079c4f84c14d0d4127384619066e3e5972dcc0b277c3a1f390d8ef617870f.jpg` |
| CH01-CHAR-02 | `hogi://image/2d64936fb120e6c28c2771a61ccc4303f0bd547f013819bbbbcb91dc295b5663.png` |
| CH01-CHAR-03 | `hogi://image/134ede13e9862148a0136f9cf0d406732c98f446a2db64eaf18f78b9d6fb1560.png` |
| CH01-SCENE-01 | `hogi://image/9895ae7199e48254ade36e358c720523bbe082546babc618893b0669689ee6fd.jpg` |
| CH01-SCENE-02 | `hogi://image/4fdc4f6888f5675505168bf7de9adaed7d2ba8266651743423515e474204a85f.png` |
| CH01-SCENE-03 | `hogi://image/e37b10c050b3e9859b99d5fb189bc9a97268dd6f20745745f8219dd5f5a9afae.png` |
| CH01-SCENE-04 | `hogi://image/cbb96a8cb00f429a56d02e71320dbafeb60ce897d674f6f06c155ff81389e94b.png` |
| CH01-SCENE-05 | `hogi://image/299590d2f68b0933326625920db264f58991685c3a20011981d55029b2ab1c0c.jpg` |
| CH01-MV-01 | `hogi://image/337b3fa8beeda238067b334029d7692a525b063d84f68eb330dd99bb331f3e97.jpg` |
| CH01-MV-02 | `hogi://image/703e2f7f7f4075c3cf76fddbddb1ef05be40097d07d6b564966cf0a27d783d2e.jpg` |
| CH01-MV-03 | `hogi://image/b7b07f22d63e27eb60ee1fa670d2f111f3f8c7938f91a51f25481ca632518f24.jpg` |
| CH01-MV-04 | `hogi://image/fccfa4ad1d3bed23ddcd31d58ef3276fb2f6bfb018a8f119b2343b9688564356.jpg` |
| CH01-MV-05 | `hogi://image/bc856eb37f432b7ced921224481e0f2f368e4f99b6dabb71933b7c585e1f1de0.jpg` |

## 完整性驗證

```powershell
cd H:\BeyondTrainingData\EXP-01
Get-Content Assets\Checksums.sha256 | ForEach-Object {
  $h, $p = $_ -split '\s+', 2
  $actual = (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLower()
  if ($actual -eq $h) { "OK   $p" } else { "FAIL $p" }
}
```

原始資產已補齊；衍生候選圖另見 `Scenes/Candidates/checksums.sha256` 與 `Docs/Runs/2026-12-02_scene-assets.md`。

## 待確認

- [x] 角色名稱：主角、父親、祖母（來自索引卡，非看圖猜測）
- [x] 場景名稱：家庭客廳、照護走廊、居家工作室、狹小的休息房間、祖母房間
- [x] 10 張圖片重新下載並通過雜湊比對
- [x] 補上 `CH01-SCENE-05_祖母房間.jpg`
- [ ] 祖母房間沒有專屬鏡頭（僅 S08 門內空間），多視圖目前為備用
- [ ] CHAR-01 三視圖與大臉參考（見 `Characters/Views/README.md`）
