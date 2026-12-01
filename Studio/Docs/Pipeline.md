# 製作管線：Godot × ComfyUI × OpenBuildNet

## 一、先講結論

**Godot 不是拿來「渲染成品」的，是拿來定空間、機位與時間的。**
成品畫面仍然由 ComfyUI 風格化。兩者接的是「控制圖」，不是最終畫格。

| 工具 | 負責 | 不負責 |
| --- | --- | --- |
| **Godot 4.6.3** | 場景灰模、機位與運鏡、剪接節奏、輸出 depth／normal／line 控制圖與相機 manifest | 最終畫質、光影質感、角色細節 |
| **ComfyUI** | 關鍵幀、插入圖、逐幀風格化、I2V、超分 | 空間正確性、鏡頭運動 |
| **OpenBuildNet** | 逐幀派工、超分批次、編碼、驗收（雜湊／尺寸／幀數／浮水印） | 創作決策、提示詞、驗收判斷 |
| **人** | 分鏡、構圖、驗收、剪輯 | — |

## 二、為什麼不直接用 Godot 出片

Godot 的 3D 是光柵化渲染（Forward+／Mobile），沒有路徑追蹤。低模灰盒加上 cel shader
可以做到「色塊正確」，但達不到《妳的心意》要的日系手繪質感。
它能提供的是**幾何與機位的正確性**——而這正是 ComfyUI 缺的東西。

反過來說，如果只做 2.5D（現有單張場景圖推拉），完全不需要 Godot。
Godot 的價值只在「需要真正移動鏡頭」或「需要同一個空間的多個機位」時出現。

## 三、什麼時候才導入

| 階段 | 做法 | 需要 Godot？ |
| --- | --- | --- |
| 88 秒試播 | 2.5D 運鏡＋插入圖＋SVD 活照片 | **不需要**，除非 S08 堅持要跟拍 |
| 紅鏡頭（S08／S13／S10） | 灰模定機位，輸出控制圖，ComfyUI 風格化 | 需要 |
| 系列化 | 每個場景一份灰模，成為共用空間；所有機位從這裡出 | 需要，且是主軸 |

**建議：試播先不要導 Godot。** 等確定要保留 S08 的跟拍（或 S13 的正面）再做，
否則會變成「先建了五個房間，結果只用到一個機位」。

## 四、Godot 要輸出什麼

每次渲染輸出一組「同一個機位的多通道」：

| 通道 | 用途 |
| --- | --- |
| `color` | 灰模上色版，作為 img2img 的構圖參考 |
| `depth` | ControlNet depth，鎖住透視與前後景 |
| `normal` | ControlNet normal，鎖住表面方向 |
| `line` | 線稿，對應日系動畫的輪廓 |
| `camera.json` | 每幀的位置、旋轉、FOV，供後續重現 |

Godot 的 `--write-movie <dir>/frame.png --fixed-fps 12` 可以輸出固定影格的 PNG 序列，
逐幀一致、可重跑。深度與法線需要自訂 shader 把 `DEPTH_TEXTURE`／`NORMAL` 畫到螢幕再錄。

## 五、成本模型（決定要不要交給 OpenBuildNet）

| 路線 | 88 秒的運算量 | 單機時間（1650） |
| --- | --- | --- |
| SVD I2V（14 幀／次） | 約 38 次 | **2.8 小時**（已實測換算） |
| 逐幀風格化 @12fps | 1,056 幀 × 28 秒 | **8.2 小時** |
| 逐幀風格化 @24fps | 2,112 幀 × 28 秒 | **16.4 小時** |

逐幀路線品質可控（每幀都能用 ControlNet 鎖構圖），但單機不可行。
**這就是 OpenBuildNet 的切入點**：每一幀都是獨立、可驗證、可重試的工作單元。

## 六、交給 OpenBuildNet 的任務

只交「輸入明確、輸出可驗證、不需要創作判斷」的工作：

| 任務 | 輸入 | 輸出 | 驗收 |
| --- | --- | --- | --- |
| `frame.stylize` | 幀號、灰模 color／depth、工作流雜湊、模型修訂 | 風格化 PNG | 尺寸、幀數、與 depth 的對齊 |
| `frame.upscale` | PNG、模型（RealESRGAN）、倍率 | 放大 PNG | 尺寸、無新浮水印 |
| `clip.encode` | PNG 序列、fps、編碼參數 | mp4／webm | 幀數、時長、雜湊 |
| `qa.frame` | PNG、規格 | 通過／失敗＋原因 | 尺寸、黑邊、浮水印分數 |
| `asset.conform` | 資產 | 改名、尺寸、SHA256 | 與 manifest 一致 |

不交出去的：分鏡、構圖、提示詞、驗收判斷、剪輯節奏。

任務描述範例：

```json
{
  "type": "frame.stylize",
  "project": "EXP-01",
  "shot": "S08",
  "frame": 42,
  "inputs": {
    "color": "sha256:...",
    "depth": "sha256:...",
    "workflow": "keyframe_cn_depth_v1@sha256:...",
    "model": "Anything-v5.0-PRT-RE.safetensors@sha256:..."
  },
  "resources": { "gpu": "any", "vramMiB": 4096 },
  "timeoutSec": 120,
  "output": { "width": 768, "height": 432, "format": "png" },
  "acceptance": ["size", "no_watermark", "depth_alignment"],
  "retry": { "max": 2, "on": ["timeout", "oom"] }
}
```

## 七、第一步（可驗證的最小實驗）

不要先建模整個公寓。先做一件事：

1. Godot 建一個 **單一房間的灰盒**（地板、牆、門洞、桌子）
2. 匯出 **24 幀 @12fps 的相機推近**，同時輸出 depth 與 color
3. 用其中一幀做 ComfyUI img2img（denoise 0.55），看風格化後是否還保留透視
4. 記錄耗時、VRAM、畫面是否可用

這一步只花幾小時，就能回答「Godot＋ComfyUI 這條路值不值得」。

## 八、風險

| 風險 | 對策 |
| --- | --- |
| 灰模太醜，AI 救不回來 | 先做單幀驗證，不通過就換路線（純 2.5D） |
| 逐幀風格化幀間閃爍 | 固定 seed、相同 workflow、必要時用 optical flow 補 |
| 4 GB VRAM 不夠跑 ControlNet | 需實測；不足就降解析度或改走 I2V |
| Godot 渲染與 ComfyUI 色彩不一致 | 以灰模只做構圖、不做顏色，色彩全交給 AI |
