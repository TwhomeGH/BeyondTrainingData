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

## 待補

- [ ] ComfyUI 是否已安裝、版本與路徑
- [ ] PyTorch 版本、CUDA 版本、`torch.cuda.is_available()`
- [ ] 已下載的模型清單（檔名、大小、SHA256 前 12）
- [ ] 關閉模擬器後的實際可用 VRAM
