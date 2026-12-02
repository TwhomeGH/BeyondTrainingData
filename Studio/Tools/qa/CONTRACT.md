# QA 契約（v0.2）

我方（BeyondTrainingData）先定契約，OpenBuildNet 之後照這份對齊。**這份是來源，不是參考。**

## v0.2 變更（2026-12-02）

| 變更 | 內容 |
| --- | --- |
| 新增 `clip.render25d` | 取代 `clip.kenburns`；改用浮點取景窗＋bicubic，預設 24 fps |
| 棄用 `clip.kenburns` | `zoompan` 的 x/y 只吃整數，慢速運鏡會抖；不要再用 |
| `qa.sequence` 新增 `black_border` | 量測四邊連續黑邊，偵測裁切越界或 letterbox |
| 新增「執行環境需求」 | `clip.*` 需要 ffmpeg／ffprobe，目前 worker 映像沒有 |

## 任務型別

### `qa.frame`

單張影格。

```json
{
  "type": "qa.frame",
  "input": {
    "frame.b64": "<base64 of the PNG>",
    "source.sha256": "<sha256 of the same bytes>"
  },
  "qa": { "expect": { "width": 640, "height": 360 } },
  "command": ["python3", "qa.py"],
  "artifact": "frame.json",
  "timeout_seconds": 30
}
```

輸出：

```json
{ "sha256": "...", "expected": [640, 360], "actual": [640, 360], "verdict": "通過" }
```

| 欄位 | 規則 |
| --- | --- |
| `expected` | 來自 `qa.expect`；**沒有時才**退回 `[640, 360]` |
| `verdict` | `通過` 或 `素材尺寸不符` |
| 退出碼 | 0 = 通過；1 = 不符 |

### `qa.sequence`

一段影格序列。傳**單一檔案**（webp／gif），不要逐幀 base64。

```json
{
  "type": "qa.sequence",
  "input": {
    "sequence.webp.b64": "<base64 of the animated webp>",
    "source.sha256": "<sha256 of the same bytes>"
  },
  "qa": { "expect": { "width": 512, "height": 288, "frames": 14, "max_diff": 40 } },
  "command": ["python3", "qa.py"],
  "artifact": "sequence.json",
  "timeout_seconds": 60
}
```

輸出：

```json
{
  "frames": 14,
  "spec": { "width": 512, "height": 288 },
  "mean_abs_diff": 15.38,
  "max_abs_diff": 36.53,
  "per_frame_diff": [26.81, 19.04, 36.53],
  "flagged_frames": [],
  "blank_frames": [],
  "black_border": { "top": 0, "bottom": 0, "left": 0, "right": 0 },
  "errors": []
}
```

| 欄位 | 規則 |
| --- | --- |
| `mean_abs_diff` | 相鄰幀 RGB 平均絕對差，0–255，兩位小數 |
| `max_abs_diff` | 同上取最大 |
| `per_frame_diff` | 長度 = `frames - 1` |
| `flagged_frames` | 超過 `max_diff` 的幀對，元素為 `{from, to, diff}` |
| `blank_frames` | 灰階標準差 < 3 的幀 |
| `black_border` | 首帧四邊連續全黑像素列／行數；任一 > 4 即視為裁切越界或 letterbox |
| `errors` | 尺寸不一致、幀數不符、檔案損壞等；非空即失敗 |

### `clip.encode`

將影格序列編成 H.264 mp4，並用 ffprobe 驗回幀數、尺寸與時長。

```json
{
  "type": "clip.encode",
  "input": { "frames": ["frame00000000.png", "frame00000001.png"] },
  "clip": { "fps": 12, "crf": 18, "pix_fmt": "yuv420p" },
  "command": ["python3", "encode.py"],
  "artifact": "clip.json",
  "timeout_seconds": 120
}
```

輸出：

```json
{
  "type": "clip.encode",
  "input": { "frames": 24, "fps": 12.0 },
  "output": { "file": "...", "bytes": 23104, "sha256": "8e03..." },
  "probe": { "width": 640, "height": 360, "frames": 24, "avg_frame_rate": "12/1", "duration": 2.0 },
  "verdict": "通過",
  "errors": []
}
```

| 欄位 | 規則 |
| --- | --- |
| `verdict` | `通過` 或 `失敗` |
| `probe.frames` | 必須等於輸入幀數 |
| `probe.duration` | 必須接近 `frames / fps`（容差 0.15 秒） |
| `input.frames` | 以資料夾內實際檔案數為準，不看命名 |

實作細節：

- 影格編號必須連號（`frame00000000.png`、`f000.png` 皆可），否則先改名再編。
- 尺寸必須是偶數，否則 `yuv420p` 會失敗。
- **容器需要 `ffmpeg` 與 `ffprobe`**，目前的 `py3-pillow` image 不夠。

### `clip.render25d`

單張靜圖 → 運鏡（推近／拉遠／平移）。不經過任何模型，純 CPU。

```json
{
  "type": "clip.render25d",
  "input": { "image.b64": "...", "source.sha256": "..." },
  "clip": {
    "fps": 24, "duration": 4.0,
    "zoomFrom": 1.0, "zoomTo": 1.08,
    "pan": [0.5, 0.5, 0.5, 0.5],
    "ease": true, "width": 640, "height": 360
  },
  "command": ["python3", "render_25d.py"],
  "artifact": "clip.json",
  "timeout_seconds": 120
}
```

| 參數 | 說明 |
| --- | --- |
| `zoomFrom` / `zoomTo` | 起迄倍率；1.0 = 整張圖。`zoomTo < zoomFrom` 就是拉遠 |
| `pan` | 取景中心 `[cx0, cy0, cx1, cy1]`，0.5 = 置中，單位為畫面比例 |
| `ease` | 緩入緩出（短鏡頭建議開） |
| `width` / `height` | 交付尺寸，必須是偶數 |

輸出：

```json
{
  "type": "clip.render25d",
  "input": { "image": "...", "frames": 96, "fps": 24.0, "duration": 4.0,
             "zoom_from": 1.0, "zoom_to": 1.08, "pan": [0.5,0.5,0.5,0.5], "ease": true },
  "output": { "file": "...", "bytes": 210686, "sha256": "..." },
  "probe": { "width": 640, "height": 360, "frames": 96, "avg_frame_rate": "24/1", "duration": 4.0 },
  "verdict": "通過",
  "errors": []
}
```

驗收規則與 `clip.encode` 相同（幀數、時長、偶數尺寸）。

實測（640×360、96 幀 @24fps、zoom 1.04→1.08）：約 **2–3 秒**，峰值記憶體 < 200 MB。

### `clip.kenburns`（棄用）

舊工具用 ffmpeg `zoompan`。**已證實不適合慢速運鏡**：x/y 只接受整數，
0.25 px/幀 的移動會變成不規則的 1px 跳格；實測逐幀差値 1.43 / 0.62 / 0.96 / 0.74 交替，
畫面上就是抖動。保留檔案只為歷史對照，新任務一律用 `clip.render25d`。

## 執行環境需求

| 任務 | 需要 |
| --- | --- |
| `qa.frame`、`qa.sequence` | Python 3 + Pillow（Alpine `py3-pillow` 即可） |
| `clip.encode` | 上述 + **`ffmpeg`、`ffprobe`（含 libx264）** |
| `clip.render25d` | 上述 + Pillow ≥ 9（`Image.AFFINE` + BICUBIC） |

目前的 worker 映像只有 Pillow，**沒有 ffmpeg／ffprobe**，所以 `clip.*` 在修好映像前跑不起來。
推奬做法：在映像安裝 ffmpeg（Alpine：`apk add --no-cache ffmpeg`），或指定一個已含 ffmpeg 的映像。

容器記憶體 128 MiB、工作區 16 MiB 也不夠：一顆 4 秒 640×360 鏡頭要存 96 張中間影格，
建議準備至少 512 MiB 記憶體與 512 MiB 工作區，或改成串流編碼（不落 96 張暫存）。

## 失敗回報

三種情況都要回報，不要靜默重試：

| 情況 | 期望行為 |
| --- | --- |
| 參數錯誤（尺寸奇數、缺檔案） | `verdict: 失敗`，`errors` 寫明原因，退出碼 1 |
| 執行超時 | 殺掉子程序，回報 `timeout` 與已耗秒數，不留半成品 |
| 產物不符（幀數／尺寸／黑邊） | 保留 MP4、回報 `verdict: 失敗` 與實測值 |

`errors` 非空就是失敗；不要把部分成功當成通過。

## 通用規則

1. **一個資料夾／一個 task 一種規格。** 混規格會讓 expected 失去意義。
2. `expected` 一律由 task 傳入；worker 的預設值只為相容舊 fixture。
3. 兩個 worker 都只依賴 Pillow（Alpine `py3-pillow`），不得引入 numpy。
4. 輸出 JSON 一律 UTF-8、不加 BOM，鍵名固定；新增欄位只能往後加。
   **以 artifact 檔為準**；stdout 受主機 console code page 影響，不保證中文正確。
5. `source.sha256` 必須等於實際位元組的 SHA256；不符就報錯，不要靜默繼續。

## 對應檔案

| 用途 | 位置 |
| --- | --- |
| 單幀 CLI | `Studio/Tools/qa/frame_qa.py` |
| 序列 CLI | `Studio/Tools/qa/sequence_qa.py` |
| 運鏡渲染 | `Studio/Tools/clip/render_25d.py` |
| 編碼 | `Studio/Tools/clip/clip_encode.py` |
| 2.5D fixture | `Studio/Tools/qa/fixtures/render25d/` |
| 實測 fixture（SVD） | `Studio/Tools/qa/fixtures/S01_svd_512x288_14f.json` |
| Task 範例 | `qa.frame`、`qa.sequence`、`clip.encode`、`clip.render25d`（`Studio/Tools/qa/tasks/`） |
| Arch 驗收單 | `Studio/Tools/qa/ARCH-VALIDATION.md` |
| 影格 manifest | `EXP-01/Outputs/Keyframes/S01/640x360/manifest.json` |

## 與 OpenBuildNet 的關係

OpenBuildNet 現有的 `qa_frame_worker.py` 把 expected 寫死為 640×360，
`accept_qa_frame.py` 也在斷言裡硬編碼同一個值。**先不急著改那一邊**：

1. 我方先用這份契約把 CLI、fixture、task 範例固定下來。
2. 等那邊目前的未提交變更落地、工作區乾淨後，再一次性對齊。
3. 對齊時只改三處：worker 讀 `qa.expect`、accept 腳本逐案傳值、新增序列 worker。
