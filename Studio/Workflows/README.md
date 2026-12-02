# ComfyUI 工作流

這裡的 `.json` 全部是 **API 格式**，直接 POST 到 `/prompt`，不需要打開 ComfyUI 的節點畫布。

## 兩種格式，不要混用

| | API 格式（這裡） | 畫布格式（UI） |
| --- | --- | --- |
| 內容 | `{"1": {"class_type": ..., "inputs": ...}}` | 節點圖（含座標、連線、群組） |
| 用在哪 | `comfy_run.py`、自動化 | 瀏覽器裡拖節點 |
| 存哪 | `Studio/Workflows/ComfyUI/`（進 git） | ComfyUI 自己的 `user/` 目錄 |
| 誰是來源 | **這裡** | 只是操作介面 |

**畫布上開著什麼，跟伺服器在跑什麼無關。** 畫布是編輯器，佇列才是執行。

所以看到畫布出現「缺少的模型」紅字時，先確認那是哪一份工作流——
很可能是 UI 裡還開著別的模板（例如 Z-Image），不是我們的管線出問題。
判斷方法：看「佇列」裡跑完的檔名，或是節點數與模型名。

## 目前的工作流

| 檔案 | 用途 |
| --- | --- |
| `keyframe_sd15_img2img_scene_640x360_v1.json` | 以場景圖為底生成關鍵幀（主力） |
| `keyframe_sd15_txt2img_640x360_v1.json` | 純文字生成（僅供對照，會忽略場景） |
| `keyframe_sd15_txt2img_512x288_v1.json` | 低顯存測試 |
| `keyframe_sd15_cn-depth_640x360_v1.json` | 灰盒深度圖 → 風格化 |
| `i2v_svd_xt_512x288_14f_v1.json` | SVD 圖生影 |

## 常用指令

```powershell
$py = "H:\ComfyUI_windows_portable\python_embeded\python.exe"

# 以場景圖生成關鍵幀（覆寫輸入圖與輸出前綴）
& $py Studio/Tools/comfy/comfy_run.py `
    Studio/Workflows/ComfyUI/keyframe_sd15_img2img_scene_640x360_v1.json `
    --set 2.image=CH01-SCENE-03-clean.png `
    --set 9.filename_prefix=S01_clean `
    --out EXP-01/Outputs/Keyframes/S01/640x360/S01_img2img_640x360_d0.55_clean.png
```

## 修改流程

1. 改這裡的 JSON（或先在畫布上試，再匯出成 API 格式）
2. 在 `EXP-01/Workflows/ComfyUI/` 留一份凍結副本
3. 在 `recipe.json` 記下工作流路徑與 SHA256
