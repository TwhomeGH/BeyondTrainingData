# 產出物（Outputs）

**這一層只放「可重跑的中間產物」與「重跑所需的配方」。** 定版交付物放 `EXP-01/Releases/`。

## 分工

| 位置 | 放什麼 | 進 git | 可重跑 |
| --- | --- | --- | --- |
| `Studio/Workflows/` | 工作流 JSON（唯一來源） | ✅ | — |
| `Outputs/<...>/recipe.json` | 這次用的工作流、模型、參數、輸入雜湊 | ✅ | ✅ |
| `Outputs/<...>/manifest.json` | 產出的規格與 SHA256 | ✅ | — |
| `Outputs/<...>/*.png`、`*.mp4` | 中間產物 | ❌ | ✅ |
| `Releases/<version>/` | **定版**（mp4、字幕、manifest） | ✅ | — |

## 為什麼媒體不進 git

- 每張 PNG 數百 KB～MB，每段 mp4 數 MB，重跑一次就多一份
- 它們是衍生結果，配方（recipe）才是資產
- 代價：**沒有版控也沒有異地備份**；磁碟壞了只能重跑

## 目前內容（2026-12-02）

```
Outputs/
  Keyframes/S01/
    640x360/   4 張關鍵幀 + 1 張去浮水印版 + manifest.json + recipe.json
    512x288/   1 張低顯存測試 + manifest.json
  Video/S01/
    S01_2.5d_640x360_5s.mp4    由 shot.py 產生（乾淨關鍵幀）
    S01_svd_512x288_14f.webp / .mp4
    S01_kenburns_640x360_14f.mp4
  Video/S04/
    S04_2.5d_640x360_3s.mp4    裁切＋2.5D，manifest 在旁
  Video/Continuity-S01-S04-v1/  舊版（含浮水印與燒字）
  Video/Continuity-S01-S04-v2/  乾淨版 8 秒試剪
```

## 怎麼重跑

| 產物 | 指令／來源 |
| --- | --- |
| 單顆鏡頭（整條流程） | `python Studio/Tools/clip/shot.py EXP-01/Shots/S04.json` |
| 關鍵幀 | `python Studio/Tools/comfy/comfy_run.py <workflow.json> --set 2.image=... --out ...` |
| 2.5D 推近 | `python Studio/Tools/clip/kenburns.py <still> out.mp4 --fps 6 --duration 2.33` |
| 編碼與驗收 | `python Studio/Tools/clip/clip_encode.py <frames-dir> out.mp4 --fps 6` |
| 序列穩定性 | `python Studio/Tools/qa/sequence_qa.py <frames-dir> --expect-width 640 --expect-height 360` |
| SVD | `Studio/Workflows/ComfyUI/i2v_svd_xt_512x288_14f_v1.json` |

## 規則

1. 每個生成批次都要有 `recipe.json`；沒有配方的中間產物視為拋棄式。
2. 同一資料夾只放同一種規格（尺寸／fps）。
3. 研究片可以燒字；**正式版不得有燒錄字樣與浮水印**。
4. 升為定版時：複製到 `Releases/`，連同 recipe 與 manifest，不要只留在這裡。
