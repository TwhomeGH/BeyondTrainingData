# QA 契約（v0.1）

我方（BeyondTrainingData）先定契約，OpenBuildNet 之後照這份對齊。**這份是來源，不是參考。**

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

### `clip.kenburns`

單張靜圖 → 緩慢推近／拉遠。不經過任何模型，可在 CPU 上跑。

```json
{
  "type": "clip.kenburns",
  "input": { "image.b64": "...", "source.sha256": "..." },
  "clip": { "fps": 6, "duration": 2.333, "zoom": 1.08 },
  "command": ["python3", "kenburns.py"],
  "artifact": "clip.json",
  "timeout_seconds": 60
}
```

輸出與 `clip.encode` 相同（`probe`、`verdict`、`errors`），另加 `input.zoom`。

實測（S01、640×360、14 幀 @6fps、zoom 1.08）：耗時約 0.3 秒，相鄰幀平均差 4.28。

注意：用 `crop` 的 `n` 逐幀変化不會生效（實測差値 0.01）；必須用 `zoompan` 的 `on`。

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
| 實測 fixture | `Studio/Tools/qa/fixtures/S01_svd_512x288_14f.json` |
| Task 範例 | `Studio/Tools/qa/tasks/qa.frame.example.json`、`qa.sequence.example.json` |
| 影格 manifest | `EXP-01/Outputs/Keyframes/S01/640x360/manifest.json` |

## 與 OpenBuildNet 的關係

OpenBuildNet 現有的 `qa_frame_worker.py` 把 expected 寫死為 640×360，
`accept_qa_frame.py` 也在斷言裡硬編碼同一個值。**先不急著改那一邊**：

1. 我方先用這份契約把 CLI、fixture、task 範例固定下來。
2. 等那邊目前的未提交變更落地、工作區乾淨後，再一次性對齊。
3. 對齊時只改三處：worker 讀 `qa.expect`、accept 腳本逐案傳值、新增序列 worker。
