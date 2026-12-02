# 2026.12.02｜Inpainting 建置：遮罩可用，姿勢還是不受控

## 建置結果

新增 `Studio/Workflows/ComfyUI/keyframe_sd15_inpaint_640x360_v1.json`：

```
CheckpointLoaderSimple → LoadImage(底圖) → ImageScale
LoadImageMask(遮罩) → SetLatentNoiseMask
VAEEncode → SetLatentNoiseMask → KSampler(denoise 1.0) → VAEDecode → SaveImage
```

**不需要下載 4 GB 的 inpaint 模型**：用現有的 Anything-v5 搭配 `SetLatentNoiseMask` 就能只重畫遮罩區域。
（先前的評估誇大了成本，這裡更正。）

## 三次實測

| 版本 | 做法 | 結果 |
| --- | --- | --- |
| v1 | `VAEEncodeForInpaint` + denoise 1.0 | 遮罩區被沙發紋理填滿，沒有人 |
| v2 | 同上，換遮罩與提示詞 | 仍然沒有人 |
| v3 | `SetLatentNoiseMask` + 人形剪影底圖 | 生成出一雙**橫躺在沙發上的腿**，沒有上半身 |

### 為什麼 v1 失敗

`VAEEncodeForInpaint` 是給 9 通道 inpaint 模型用的。用一般模型時它把遮罩區填灰，
但 KSampler 的 denoise 1.0 會**把整張圖重新噪聲化**，等於原圖完全沒被保留。

### 為什麼 v3 只生出腿

遮罩確實生效了（只有遮罩區被重畫），但模型只看得到「一個橢圓＋一個矩形」的剪影，
沒有骨架資訊，於是把它理解成躺著的身體。

**結論：遮罩解決了「畫哪裡」，沒有解決「畫成什麼姿勢」。**

## 這代表什麼

| 能力 | 現況 |
| --- | --- |
| 指定重畫區域 | ✅ 已具備 |
| 指定姿勢／骨架 | ❌ 缺 |
| 保留角色身份 | ⚠️ 只有從設定圖當底圖時可行 |

要讓父親「坐在沙發上」，缺的是**姿勢控制**，不是遮罩。

## 選項

| | 做法 | 成本 | 解到哪 |
| --- | --- | --- | --- |
| A | ControlNet openpose（約 1.4 GB）＋骨架圖 | 下載＋畫骨架 | 姿勢可控；同時解 S03／S05／S20 的動作 |
| B | 專用 inpaint 模型（約 4 GB） | 下載＋測試 | 解剖更合理，但姿勢仍不受控 |
| C | 外部 REQ：一張「父親＋主角在客廳」 | 一次來回 | 只解這 17 秒 |
| D | 改寫：父親只有聲音 | 0 | 敘事偏差 |

## 順帶修好的工具問題

`comfy_run.py` 原本遇到 HTTP 400 只會印 `Bad Request`，看不到 ComfyUI 的驗證細節。
現在會把回應內容印出來——這次就是靠它發現 `LoadImageMask` 只有一個輸出（index 0，不是 1）。
