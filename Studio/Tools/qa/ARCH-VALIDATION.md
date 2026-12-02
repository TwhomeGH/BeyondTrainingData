# Arch 驗收單：一顆「子像素運鏡 → 編碼 → QA」

目的：確認 Arch 真的能承接 2.5D 任務，而不只是「看起來能做」。
**安裝成功、任務跑通、適合提供服務，是三個不同的驗收點**——這份只驗第二點。

## 素材

| 檔案 | 說明 |
| --- | --- |
| `fixtures/render25d/S20_still.png` | 480×270 底圖（工作室門口方向） |
| `fixtures/render25d/S20_expected.json` | 期望值與容差 |
| `tasks/clip.render25d.example.json` | 任務描述範本 |

台灣端參考產物：`EXP-01/Outputs/Video/S20/S20_2.5d_640x360_4s.mp4`（約 200 KB）。

## 步驟

1. **環境**：Python 3 + Pillow、`ffmpeg`、`ffprobe`（含 libx264）。
   目前 worker 映像只有 Pillow，需要先安裝 ffmpeg。
2. **跑 `clip.render25d`**：用範例 task，把仍圖 base64 換成 fixture。
3. **跑 `qa.sequence`**：把上一步的 MP4 解成影格，預期 96 幀、640×360、24fps。
4. **比對**：結構值必須完全相符；`mean_abs_diff` 允許 ±0.3。

## 通過條件

| 項目 | 標準 |
| --- | --- |
| `probe.frames` | 96 |
| `probe.duration` | 4.0 ± 0.2 秒 |
| `probe.width` / `height` | 640 / 360 |
| `qa.mean_abs_diff` | 0.44 ± 0.3 |
| `qa.black_border` | 四邊皆 ≤ 4 px |
| 退出碼 | 兩步都是 0 |

## 要回報的內容

- 機器規格與當下可用記憶體
- 兩步各自耗時（含檔案傳輸）
- `clip.json` 與 `sequence.json` 兩個 artifact 原檔
- 若失敗：完整錯誤訊息與當時的可用記憶體

## 已知風險

| 風險 | 影響 | 處置 |
| --- | --- | --- |
| 工作區 16 MiB | 96 張中間影格放不下 | 提高到 512 MiB，或改串流編碼 |
| 記憶體 128 MiB | Pillow 解 640×360 尚可，但仍偏緊 | 至少 512 MiB |
| 無 GPU | 不影響 2.5D 與編碼（純 CPU） | — |
| 傳輸 | 200 KB MP4 上行下行的時間要計入 | 量測後再決定是否值得 |

## 不在這份的範圍

- ComfyUI 部署與 CPU 基準（另一份）
- 關鍵幀生成（仍留 Windows，1650 跑 30 秒/張）
