# REQ-001｜S13 正面中景（工作室）

建立／修訂：2026.12.02｜狀態：需求已釐清，先做機位研究，尚未送正式生成

## 用途

EXP-01 S13，主角坐在書桌前正面中景，4 秒，固定機位。
現有 `CH01-SCENE-03` 是「側後方」機位，無法拍正面。

## 參考

- `Assets/Scenes/CH01-SCENE-03_居家工作室.png`（SHA256 `a0aa28e9556f`）
- 出件時一併附上原圖，不要只給連結
- 配置假說：`Docs/Requests/WorkspaceTopology.md`；未知背牆不得自行補成已確認設計。

## 必須保持不變

- 保持門、窗、書架、時鐘與桌椅在房間內的相對位置；換機位後不強制維持畫面左右。
- 窗與螢幕在角色面向的一側；正面鏡頭不要求窗出現在角色背後。
- 長桌、黑色網椅、桌燈與螢幕不搬動；門半掩，走廊暖光與深夜狀態保留。
- 原分鏡英文稿的「書架在角色背後」與主圖空間未獲一致性證實，本需求不照搬；原始分鏡文字保留。

## 機位

- 攝影機由螢幕側略偏軸面向角色，先驗證遮擋與空間是否足夠
- 高度約 1.2 m（坐姿視線略高）
- 50 mm 等效作起始值；距離依配置驗證，不假定房內存在 2.5 m 淨距
- 正面平視，不要廣角變形

## 光線

深夜。螢幕冷白照向預留角色位置，暖桌燈與門縫光依實際位置投射，不強制為畫面右側或輪廓光。背景以低細節暗部處理未知區，不新增家具。

## 輸出

2048×1152 PNG；無文字、無浮水印、無人物、無 UI。

## 禁止

- 改變家具位置或數量
- 改變時間（必須是深夜）
- 加入人物、貓、裝飾
- 加入文字、浮水印、邊框

## 驗收

1. 房間內的家具位置與配置假說相容；門窗不必全部入鏡，也不可為了入鏡而搬動
2. 透視合理，無魚眼或扭曲
3. 無文字與浮水印
4. 尺寸與格式正確

## 可貼上的提示詞

```
Camera study for the supplied home studio, at deep night. View from near the
monitor side of the existing desk toward the empty seated character position,
slightly off axis to avoid monitor occlusion. Medium frontal eye-level framing,
light-wood desk foreground and black mesh chair. Preserve furniture world-space
positions from the reference and attached provisional topology; do not relocate
the window or bookshelf behind the chair. Keep the unseen rear area subdued and
unadorned; do not invent furniture. Screen light comes from the existing monitor,
with existing warm desk and hallway lights. Monitor face may remain out of frame;
if visible use a plain diffuse glow, no code or interface. Hand-painted Japanese
anime background, 16:9, 2048x1152 PNG. No people, text, logo or watermark.
```

## 備註

無法維持幾何時只收為「角度研究稿」，不自動改當插入圖，也不放進 `Scenes/Views/`。機位研究通過後才製作正式空景；角色、筆與行事曆動作另行合成驗證。
