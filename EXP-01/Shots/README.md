# 鏡頭規格（Shots）

一顆鏡頭一份 JSON。這是「這顆鏡頭怎麼做」的唯一來源，也是重跑的配方。

## 格式

```json
{
  "shot": "S04",
  "source": "Assets/Scenes/Candidates/SCENE-03-clean-v1.png",
  "crop": [1240, 150, 400, 225],
  "clip": { "fps": 12, "duration": 3.0, "zoom": 1.06 },
  "expect": { "width": 640, "height": 360 },
  "output": "Outputs/Video/S04/S04_2.5d_640x360_3s.mp4"
}
```

| 欄位 | 說明 |
| --- | --- |
| `source` | 底圖，相對 `EXP-01/` |
| `crop` | `[x, y, w, h]` 像素；省略＝整張。用來從場景圖取局部機位 |
| `clip.fps` | 交付幀率（目前 12） |
| `clip.duration` | 秒數 |
| `clip.zoom` | 推近倍率；1.06 很保守，1.15 已看得出來 |
| `expect` | 驗收預期值，會被 QA 檢查 |
| `output` | 輸出位置，相對 `EXP-01/` |

## 執行

```powershell
$py = "H:\ComfyUI_windows_portable\python_embeded\python.exe"
& $py Studio/Tools/clip/shot.py EXP-01/Shots/S04.json
```

流程：裁切底圖 → `kenburns` → 編碼 → 抽幀 → `sequence_qa` → 寫 `manifest.json`。

產出：

```
Outputs/Video/S04/
  S04_2.5d_640x360_3s.mp4
  manifest.json          規格、來源雜湊、輸出雜湊、探測結果、QA
  _still/S04_still.png   實際使用的裁切底圖（可稽核）
```

## 規則

1. 一顆鏡頭一份 spec，不要用同一個檔案覆蓋不同鏡頭。
2. `crop` 只用來取既有場景圖的局部；需要新機位時另開需求，不要靠拉伸。
3. 動畫類鏡頭（2.5D）與生成類鏡頭（img2img／SVD）用不同 spec，輸出資料夾分開。
4. 改了參數就重跑，`manifest.json` 會留下新的雜湊；不要手動改 manifest。
