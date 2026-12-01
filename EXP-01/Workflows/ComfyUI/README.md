# 凍結的工作流

這些是實驗當下實際送出的 API 格式工作流，**不是**可再編輯的 UI 圖形。
用途是重現：同樣的模型檔、同樣的參數、同樣的 seed，應該得到同樣的結果。

複製來源：`Studio/Workflows/ComfyUI/`。兩邊內容相同；`Studio/` 的版本會繼續演進，
這裡的副本不再修改。

| 檔案 | 對應實驗 | 結果 |
| --- | --- | --- |
| `keyframe_sd15_txt2img_512x288_v1.json` | S01 關鍵幀（512×288） | 成功，品質不足 |
| `keyframe_sd15_txt2img_640x360_v1.json` | S01 關鍵幀（640×360） | 成功，品質不足 |
| `keyframe_sd15_img2img_scene_640x360_v1.json` | S01 以場景為底（denoise 0.55） | 視覺可用，缺量測 |

重現方式：

```powershell
# ComfyUI 需已啟動（預設 127.0.0.1:8188）
curl.exe -X POST -H "Content-Type: application/json" `
  --data-binary "@keyframe_sd15_img2img_scene_640x360_v1.json" `
  http://127.0.0.1:8188/prompt
```

輸入圖需先放進 `H:\ComfyUI_windows_portable\ComfyUI\input\`。
