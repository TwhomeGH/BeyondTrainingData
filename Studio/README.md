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

| 項目 | 值 |
| --- | --- |
| ComfyUI | 0.34.0 portable，`H:\ComfyUI_windows_portable` |
| PyTorch / CUDA | 2.13.0+cu130 / CUDA 13.0 |
| 模型來源 | `F:\SD-WEBUI\models`，經 `extra_model_paths.yaml` 掛載，**未複製** |
| 可用 checkpoint | Anything-v5.0-PRT-RE、Anything-v3.2pp-Ink、v1-5-pruned-emaonly |
| VAE | animevae.pt |
| 尚缺 | ControlNet、IPAdapter、超分模型（RealESRGAN_x4plus_anime_6B，約 64 MB） |

工作流：

| 檔案 | 用途 | 驗證狀態 |
| --- | --- | --- |
| `keyframe_sd15_txt2img_512x288_v1.json` | 文字生圖，最低成本煙霧測試 | 已跑通，品質不足 |
| `keyframe_sd15_txt2img_640x360_v1.json` | 同上，較大尺寸 | 已跑通，品質不足 |
| `keyframe_sd15_img2img_scene_640x360_v1.json` | 以場景主圖為底 | 有輸出，**缺量測** |

## 下一步

1. 關閉模擬器與虛擬顯示器，量測乾淨的 VRAM baseline。
2. 重跑 img2img 並補齊耗時、峰值 VRAM、RAM。
3. 決定是否需要下載 ControlNet（約 1–2 GB）或 IPAdapter。
