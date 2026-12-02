# 產出物（Outputs）

這裡放**實際生成或剪出來的媒體檔**。它們存在磁碟上，但**多數不進 git**——這就是為什麼
`git status` 看不到它們，看起來像「沒存」。

## 哪些進 git、哪些不進

| 類型 | 進 git | 原因 |
| --- | --- | --- |
| `manifest.json`、`*report.json`、`README.md` | ✅ | 幾 KB，是可追溯的紀錄 |
| `.png`／`.jpg` | ❌ | 每張數百 KB～MB，且可由流程重跑 |
| `.mp4`／`.webm`／`.wav` | ❌ | 檔案大，且是衍生結果 |
| `.webp`（序列動畫） | ❌ | 同上 |

`.gitignore` 的規則在 repo 根目錄，對應 `EXP-01/Outputs/**/*.png` 等。

**代價：這些媒體檔沒有版控、也沒有異地備份。** 磁碟壞了就只能重跑流程。
正式定版請另外複製到 `Releases/` 或外部硬碟，並在該處留一份說明。

## 目前內容（2026-12-02）

```
Outputs/
  Keyframes/S01/
    640x360/   4 張關鍵幀 + manifest.json          （進 git：manifest）
    512x288/   1 張低顯存測試 + manifest.json      （進 git：manifest）
  Video/S01/
    S01_svd_512x288_14f.webp   SVD 原始輸出（14 幀）
    S01_svd_512x288_14f.mp4    同上，編碼版 219 KB
    S01_kenburns_640x360_14f.mp4  2.5D 推近 107 KB
  Video/Continuity-S01-S04-v1/
    continuity-preview.mp4     8 秒試剪（1280×720 / 24fps / 192 幀）1.57 MB
    S01-empty.mp4              前 5 秒素材
    S04-door.mp4               後 3 秒素材
    cut-check.png              切點檢查用
    S01-report.json／S04-report.json
    README.md                  該次試剪的說明
```

## 怎麼重跑

| 產物 | 指令／來源 |
| --- | --- |
| 關鍵幀 | ComfyUI + `Studio/Workflows/ComfyUI/keyframe_sd15_img2img_scene_640x360_v1.json` |
| 2.5D 推近 | `python Studio/Tools/clip/kenburns.py <still> out.mp4 --fps 6 --duration 2.33` |
| 編碼與驗收 | `python Studio/Tools/clip/clip_encode.py <frames-dir> out.mp4 --fps 6` |
| 序列穩定性 | `python Studio/Tools/qa/sequence_qa.py <frames-dir> --expect-width 640 --expect-height 360` |
| SVD | `Studio/Workflows/ComfyUI/i2v_svd_xt_512x288_14f_v1.json` |

## 規則

1. 每個子資料夾附一份說明（`README.md` 或 `manifest.json`），寫清楚「這是什麼、怎麼來的」。
2. 同一資料夾只放同一種規格（尺寸／ fps），避免驗收時混用預期值。
3. 研究片可以燒字，但**正式版不得有燒錄字樣與浮水印**。
4. 定版另存 `Releases/`，不要只留在這裡。
