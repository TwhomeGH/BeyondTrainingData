# 硬體基準（2026.12.01 實測）

| 項目 | 實測值 |
| --- | --- |
| CPU | AMD Ryzen 5 5500GT（6 核 12 執行緒，內顯 Radeon） |
| RAM | 63.4 GB |
| GPU | NVIDIA GeForce GTX 1650 |
| VRAM | 4096 MiB（4 GB） |
| 驅動 | 621.24（Win32 回報 32.0.16.2124） |
| OS | Windows 11 專業版 |
| Python | 3.10.11（`%LOCALAPPDATA%\Programs\Python\Python310`） |
| ComfyUI | 0.34.0 portable，Python 3.13.14 embedded |
| PyTorch / CUDA | 2.13.0+cu130 / CUDA 13.0 |

## 關鍵限制

**VRAM 只有 4 GB，而且實測當下已用 2,548 MiB、GPU 使用率 25%。**

那 2.5 GB 不是 ComfyUI 用的（當時沒在跑），來源可能是虛擬顯示器或模擬器：

- MuMuPlayer Virtual Display Adapter
- Parsec Virtual Display Adapter
- Virtual Display Driver

**每次生成前先關掉模擬器與不必要的 GPU 程式，再確認 `nvidia-smi` 的 `memory.used` 接近 0。**
否則可用 VRAM 只剩約 1.5 GB，任何模型都會 OOM，而錯誤訊息不會告訴你是模擬器佔走的。

## 量測方式

```powershell
# 生成前
nvidia-smi --query-gpu=memory.used,memory.total --format=csv

# 生成中（另開一個終端，每 2 秒取樣）
while ($true) { nvidia-smi --query-gpu=memory.used,utilization.gpu --format=csv,noheader; Start-Sleep 2 }
```

每次實驗記錄：峰值 VRAM、峰值 GPU 使用率、單顆鏡頭耗時、系統 RAM 峰值。

## 推論（待實測，不要當成結論）

| 方向 | 假設 | 驗證方式 |
| --- | --- | --- |
| 關鍵幀 SD1.5 + IPAdapter／ControlNet | 4 GB 有機會，需降解析度或分塊 VAE | 先跑 512×512 單張 |
| 關鍵幀 SDXL | 4 GB 很緊，需 fp16 + 低 VRAM 模式 | 有 OOM 就放棄，不硬調 |
| Image-to-Video（SVD 類） | 4 GB 大概率不足 | 先量測，不行就改用更小的模型或縮短幀數 |
| 低階 I2V（AnimateDiff-Lightning 類） | 可能可行，解析度與幀數受限 | 以 512×288、14–25 幀為起點 |

## 實測讀數

| 時機 | `memory.used` | 備註 |
| --- | --- | --- |
| ComfyUI 未啟動，模擬器開著 | 2,548 MiB | 可用只剩 1.5 GB |
| ComfyUI 啟動後、生成前 | 2,630 MiB | `vram_free` 3.46 GB |
| SD1.5 640×360 生成中 | **3,515 MiB** | 剩約 580 MiB |
| 重新開機後、未跑生成 | 1,629 MiB | 模擬器關閉後的 baseline |

## 事故紀錄

2026.12.02 凌晨在 4 GB VRAM 幾乎用滿的情況下整台機器當機並重開。
原因未確認；下次執行前先確認 baseline，必要時加 `--disable-cuda-malloc`。

## 待補

- [x] ComfyUI 是否已安裝、版本與路徑（0.34.0，`H:\ComfyUI_windows_portable`）
- [x] PyTorch 版本、CUDA 版本、`torch.cuda.is_available()`（2.13.0+cu130，True）
- [x] 已下載的模型清單（見 `Studio/README.md`）
- [ ] 關閉模擬器後的 baseline（已量得 1,629 MiB，待正式記錄）
