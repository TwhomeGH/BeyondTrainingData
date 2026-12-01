# 資產目錄規則

對應 `Docs/AgentSpecs-v0.1.0/AssetStandards.md` 的三層版本，但**不搬動既有原始檔**：

| 規格中的層 | 實際位置 | 內容 |
| --- | --- | --- |
| Original（v0.1.0） | `Characters/`、`Scenes/`、`SceneMultiViews/` | 從 Oii 取回的原始圖，**唯讀** |
| Standardized（v0.2.0 候選） | `Characters/Views/` | 三視圖與大臉參考，尚未驗收 |
| Refined（修復衍生） | `Refined/` | 超分、紋理清理等 REF-xx 實驗輸出 |
| —（額外一層） | `Characters/Fixup/` | 修正版：去背、白底、色偏、局部修補 |

## 硬規則

1. **原始檔不改、不覆寫、不移動。** 任何處理都另存新檔。
2. 衍生檔名要能追回來源與方法，範例：
   - `Characters/Fixup/CH01-CHAR-01_fixup-20261202_whitebg.png`
   - `Characters/Views/CH01-CHAR-01_v0.2.0_front.png`
   - `Refined/CH01-CHAR-01/REF-02_realesrgan-4x/CH01-CHAR-01_REF-02.png`
3. `Fixup` 與 `Refined` 職責不同，不要混用：
   - **Fixup**：改內容（背景、色偏、缺角、錯誤標註），會改變外觀。
   - **Refined**：不改內容，只降低雜訊／提升解析度。
4. 兩者都**不會自動升格**為正式母版；要升格需人工驗收並在 `AssetManifest.md` 改版本號。
5. 每個衍生資料夾各自維護 `checksums.sha256`，不與原始資產混在一起。

## 目前狀態

| 資料夾 | 數量 | 狀態 |
| --- | --- | --- |
| `Characters/` | 3 | 原始主圖（缺三視圖） |
| `Scenes/` | 4 | 原始主圖，缺祖母房間 |
| `SceneMultiViews/` | 5 | 原始多視圖 |
| `Characters/Views/` | 3 | v0.2.0 設定圖（正面／側面／背面＋大臉），待切為單視角 |
| `Characters/Fixup/` | 0 | 待處理（場景浮水印、CHAR-01 年齡標註） |
| `Refined/` | 1 | REF-01 對照組完成；REF-02 需下載超分模型 |

## 相關文件

- 規格：[`../Docs/AgentSpecs-v0.1.0/AssetStandards.md`](../Docs/AgentSpecs-v0.1.0/AssetStandards.md)
- 修復實驗：[`../Docs/AgentSpecs-v0.1.0/AssetRefinement.md`](../Docs/AgentSpecs-v0.1.0/AssetRefinement.md)
- 索引與雜湊：[`AssetManifest.md`](AssetManifest.md)、[`Checksums.sha256`](Checksums.sha256)
