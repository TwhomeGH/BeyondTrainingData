# S01 → S04 場景連續性小樣

2026-12-02。影片：`continuity-preview.mp4`，1280×720、24 fps、192 幀、8 秒，H.264，無音軌。

- 0–5 秒：`Assets/Scenes/Candidates/SCENE-03-clean-v1.png`，空景替代 S01，中心緩推 1.00→1.06。
- 5–8 秒：`Assets/Scenes/Candidates/S04-door-v1.png`，中心緩推 1.00→1.04。
- 第 5 秒硬切，刻意省略 S02、S03；影片上有英文測試標示。
- 使用既有 `Studio/Tools/clip/kenburns.py`，再以 ffmpeg concat 與 drawtext 合成；未修改原圖或工具。
- 本輪只有畫面連續性測試，不包含角色、祖母呼喚、聲音設計或正式 S04 推軌攝影；平面縮放不等於三維運鏡。

## 驗證

ffprobe 確認尺寸、24 fps、192 幀及 8 秒；ffmpeg 完整解碼無錯誤。個別鏡頭報告見 `S01-report.json`、`S04-report.json`。
`cut-check.png` 是第 119 與 120 幀（切點前後）並排，供視覺比對。編碼時 fontconfig 有設定警告，實際文字是否呈現以此預覽為準。

## 判讀範圍

冷藍工作室接暖光門縫的色調方向一致；門縫鏡頭的舊化、門板比例與材質接口仍需修訂，未升格為正式資產。空景不能驗證主角工作被打斷的演出；整段播放的節奏仍需觀看者評估。
