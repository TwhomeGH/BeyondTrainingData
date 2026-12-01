# 共用製作管線

兩個作品（BTDF 主番劇、EXP-01 實驗短片）共用這裡的東西。**內容不放在這裡**，只放可重複使用的流程。

## 目錄

| 路徑 | 內容 |
| --- | --- |
| `Workflows/ComfyUI/` | ComfyUI 工作流（`.json`），一個檔案一個用途，檔名帶版本 |
| `Workflows/ComfyUI/exports/` | 從 ComfyUI 匯出的 API 格式工作流，供批次執行 |
| `Baselines/` | 硬體與環境基準：顯卡、VRAM、驅動、PyTorch／CUDA 版本、可用模型清單 |

## 規則

1. **一個工作流一個檔案**，命名 `用途_模型_版本.json`，例如 `keyframe_sd15-ipadapter_v1.json`。
2. 每次實驗要凍結一份當時用的工作流到該專案：`EXP-01/Workflows/ComfyUI/`。
   原因是三個月後 `Studio/` 的工作流會繼續演進，但實驗紀錄必須能重現。
3. 模型本身不進 git（權重太大）。`Baselines/models.md` 只記「檔名、來源、SHA256 前 12 碼、放哪裡」。
4. 任何調參結論都要附上「當時的顯卡與 VRAM」，否則換機器就不能複用。

## 目前狀態

- 尚未建立任何工作流。
- 硬體：GTX 1650（VRAM 待確認，規格為 4GB），其餘環境待探測。
- 第一個目標：跑通 EXP-01 的單顆鏡頭（深夜工作室打字）。

## 下一步

1. 探測環境：`nvidia-smi`、ComfyUI 版本、PyTorch／CUDA、可用 VRAM。
2. 把結果寫進 `Baselines/Hardware.md`。
3. 依實測 VRAM 選模型，不要先買／先下載大模型。
