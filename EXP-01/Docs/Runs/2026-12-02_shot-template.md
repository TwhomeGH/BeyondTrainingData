# 2026.12.02｜單鏡模板與 S01／S04 重做

## 為什麼要做模板

手動串工具（裁切 → 推近 → 編碼 → 抽幀 → QA）每一步都可以漏，22 顆鏡頭就是 22 次機會。
把流程收斂成「一份 spec + 一個指令」，之後換底圖、換裁切、換秒數都只是改 JSON。

## 新增工具

| 工具 | 用途 |
| --- | --- |
| `Studio/Tools/clip/shot.py` | 吃 `Shots/<shot>.json`，產出影片 + `manifest.json` |
| `Studio/Tools/comfy/comfy_run.py` | 送 API 格式工作流到 ComfyUI，等結果、下載、記耗時與 VRAM |

`shot.py` 的流程：裁切底圖 → `kenburns` → 編碼 → 抽幀 → `sequence_qa` → manifest。
任一步失敗就回非零，不會留下「看起來成功」的產物。

## S01：換成去浮水印底圖

| 項目 | 值 |
| --- | --- |
| 底圖 | `SCENE-03-clean-v1.png`（1672×941） |
| 生成 | img2img, denoise 0.55, seed 20261202 |
| 耗時 | 31.8 秒 |
| 峰值 VRAM | 2,109 MiB（`/system_stats` 的 total−free） |
| 輸出 | `S01_img2img_640x360_d0.55_clean.png` |
| 2.5D | 5.0 秒 / 60 幀 / zoom 1.12 |
| QA | 平均差 2.25、最大 3.10、**通過** |

浮水印確認消失，角色在畫面內（背影、手在鍵盤附近）。

## S04：改用裁切

| 項目 | 值 |
| --- | --- |
| 底圖 | 同一張 clean 圖，裁切 `[1240,150,400,225]` |
| 2.5D | 3.0 秒 / 36 幀 / zoom 1.06 |
| QA | 平均差 0.82、最大 1.36、**通過** |

門板、門把、門檻與 S01 完全同源，不會出現兩種材質。

## 8 秒試剪 v2

`Outputs/Video/Continuity-S01-S04-v2/continuity-preview-v2.mp4`
1280×720、24 fps、192 幀、8.0 秒。**無浮水印、無燒錄字樣。**

## VRAM 數字的計法差異（避免誤讀）

先前記的「峰值 3,349 MiB」是用 `nvidia-smi` 讀整張卡的已用記憶體，包含其他程式的共享配置；
`comfy_run.py` 記的是 ComfyUI `/system_stats` 的 `vram_total − vram_free`。
兩者不可直接比較。本次開跑前 free 為 3,297 MiB，跑完峰值 2,109 MiB。

## 下一步

模板已可用。接著把 14 顆綠鏡頭逐一寫成 spec，批次產生。
