# 2026.12.02｜Godot 灰盒 → ComfyUI 風格化 驗證

回答一個問題：**用 Godot 定空間與機位、再交給 ComfyUI 風格化，這條路可行嗎？**

## 結論

**灰盒渲染可行，但沒有 ControlNet 的風格化會把構圖改掉。**
0.55 保住構圖但仍是灰盒；0.70 開始有質感但物件消失；0.85 房間直接變成另一個。
ControlNet depth 是這條路的必要條件，不是選項。

## 環境

| 項目 | 值 |
| --- | --- |
| Godot | 4.6.3 stable（`F:\Godot_v4.6.3`） |
| Renderer | Forward Mobile |
| 輸出 | `--write-movie` PNG 序列，640×360，12 fps |
| 專案 | `EXP-01/Layout/probe/` |

## 灰盒渲染

| 指標 | 值 |
| --- | --- |
| 幀數 | 24 幀（2 秒） |
| 實際耗時 | 1 秒（200% 即時速度） |
| CPU | 1.33 ms/frame |
| GPU | 0.03 ms/frame |

房間內容：地板、三面牆、後牆門洞＋暖光、左牆夜景窗、書桌、螢幕、鍵盤、桌燈、椅子。
兩個通道：`color`（平塗色塊）與 `depth`（自訂 shader，近白遠黑）。

深度圖目前對比偏弱（線性轉 sRGB 造成），若確定要走 ControlNet，需要改成
正規化到 0.5–5 m 的對比，或直接輸出 16-bit。

## 風格化測試

輸入：`color/frame00000012.png`，SD1.5（Anything-v5），640×360，seed 20261202。

| denoise | 耗時 | 峰值 VRAM | 構圖 | 質感 | 判定 |
| --- | --- | --- | --- | --- | --- |
| 0.55 | 29.0 s | 3,352 MiB | 保留 | 仍是灰盒 | 不可用 |
| 0.70 | 27.0 s | 3,366 MiB | 大致保留 | 有家具與門板 | 勉強，但螢幕消失 |
| 0.85 | 27.3 s | 3,358 MiB | **消失** | 完整場景 | 不可用 |

## 為什麼會這樣

img2img 的 denoise 同時控制「改多少」與「留多少」。灰盒只有大色塊，
模型要提升質感就必須重畫細節，而重畫就會重新解釋空間。
真正能「鎖住構圖、只換材質」的是 ControlNet（depth／line／normal）。

## 成本推估（若 ControlNet 可行）

| 路線 | 單幀 | 88 秒 @12fps（1,056 幀） | @24fps（2,112 幀） |
| --- | --- | --- | --- |
| 現況 SD1.5 | 27–29 s | 8.2 小時 | 16.4 小時 |
| 加 ControlNet depth | 估 32–40 s | 9.4–11.7 小時 | 18.8–23.5 小時 |

單機不可行，必須交給 OpenBuildNet 逐幀派工。

## 下一個決定點

**要不要下載 SD1.5 的 ControlNet depth 模型（約 1.45 GB）做一次驗證？**

- 通過 → Godot 灰盒成為正式流程，逐幀任務交給 OpenBuildNet
- 不通過（4 GB 放不下）→ 放棄灰盒路線，回到 2.5D＋SVD，並改寫 S08／S13

這是整條 3D 路線的閘門，不測就只能猜。

## 輸出

- 灰盒專案：`EXP-01/Layout/probe/`（`out/` 不進 git）
- 風格化結果：`H:\ComfyUI_windows_portable\ComfyUI\output\godot_style_d*.png`
- 工作流未存檔（單次實驗，參數已記錄在上面）
