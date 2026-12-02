# 2026.12.03｜SDXL 對照：更差的結果，更慢的速度

## 目的

驗證「換更大的 base model 能不能改善遮罩內的畫質」。SDXL 是本機唯一零下載的選項
（`oneObsession_v23`，6.46 GB，誤放在 `Lora\` 目錄，實為 SDXL checkpoint）。

## 設定

| 項目 | 值 |
| --- | --- |
| 底圖 | `LR_res1280.png` 縮到 1024×576（兩組相同） |
| 遮罩 | 沙發座位橢圓，高斯羽化 8 |
| 流程 | VAEEncode → SetLatentNoiseMask → KSampler（denoise 1.0 / 28 steps） |
| 差異 | **只有 checkpoint**（SD1.5 Anything-v5 vs SDXL oneObsession） |
| Seed | 20261400（相同） |
| 備註 | 沒有 SDXL 版 ControlNet，所以兩組都不上 ControlNet |

## 結果

| 指標 | SD1.5 | SDXL |
| --- | --- | --- |
| 耗時 | **92.8 秒** | **149.7 秒**（1.6×） |
| 峰值 VRAM | 3661 MiB | 3764 MiB |
| 畫面 | 沙發上一個坐著的人，光照與場景融合正常 | **沒有頭**：藍色楔形接在肩上，身體糊成一團 |

## 結論

**不換。** 三個理由：

1. **畫質更差**：SDXL 在這張 4 GB 卡上、用一般 checkpoint 做遮罩重繪，結果不如 SD1.5
2. **更慢**：1.6 倍時間
3. **缺配套**：我們沒有 SDXL 版的 ControlNet（SD1.5 的 depth／openpose 不能直接用），
   等於換過去要重買一整套控制模型

公平起見要說明：這不是 SDXL 的最佳狀態。正確的對照應該是「SDXL + 專用 inpaint checkpoint + SDXL ControlNet」，
但那是另一筆投資，而目前的證據不支持它會贏。

## 更大的模型呢

| 模型 | 4 GB 可行性 |
| --- | --- |
| Qwen-Image／Qwen-Image-Edit（20B） | ❌ 放不下，fp8 也要約 20 GB |
| Flux.1 schnell（12B） | ❌ 需要 12 GB 級 |
| SD3.5 Medium（2.5B） | ⚠️ 邊緣，且沒有對應的角色／風格資產 |
| SDXL | ⚠️ 可跑，但本次實測更差 |

還有一個非技術理由：**現有 22 顆是以 Oii 畫好的場景圖為錨**，換模型會讓遮罩內外出現兩種畫風。

## 過程中的一個副產物

為了讓 ComfyUI 看到 `Lora\oneObsession_v23.safetensors`，用硬連結（同磁碟、零複製）暫時放進
`Stable-diffusion\`。實驗後已刪除連結，原檔未動。

## 檔案

- `Studio/Workflows/ComfyUI/compare_inpaint_sd15_1024x576_v1.json`
- `Studio/Workflows/ComfyUI/compare_inpaint_sdxl_1024x576_v1.json`
- 輸出：`LR_cmp_sd15_1024x576.png`、`LR_cmp_sdxl_1024x576.png`
