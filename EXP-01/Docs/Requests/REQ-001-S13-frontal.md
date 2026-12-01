# REQ-001｜S13 正面中景（工作室）

建立：2026.12.02｜狀態：待送出

## 用途

EXP-01 S13，主角坐在書桌前正面中景，4 秒，固定機位。
現有 `CH01-SCENE-03` 是「側後方」機位，無法拍正面。

## 參考

- `Assets/Scenes/CH01-SCENE-03_居家工作室.png`（SHA256 `a0aa28e9556f`）
- 出件時一併附上原圖，不要只給連結

## 必須保持不變

- 門在畫面右側、半掩、暖黃光從門縫透出
- 窗在左側、深藍夜景、窗外有城市燈
- 書架在後方、時鐘在門的左上方
- 長桌、黑色網椅、桌燈在左、螢幕在中央

## 機位

- 攝影機在書桌的另一側，面向角色
- 高度約 1.2 m（坐姿視線略高）
- 50 mm 等效，距離角色約 2.5 m
- 正面平視，不要廣角變形

## 光線

深夜。螢幕冷白為主光（打在角色臉上），右側門縫暖光為輪廓光，房間其餘壓暗。

## 輸出

2048×1152 PNG；無文字、無浮水印、無人物、無 UI。

## 禁止

- 改變家具位置或數量
- 改變時間（必須是深夜）
- 加入人物、貓、裝飾
- 加入文字、浮水印、邊框

## 驗收

1. 門／窗／書架／時鐘的相對位置與參考一致
2. 透視合理，無魚眼或扭曲
3. 無文字與浮水印
4. 尺寸與格式正確

## 可貼上的提示詞

```
Interior of a compact Japanese apartment home studio at night, viewed from the
opposite side of the desk facing toward the window: a long light-wood desk in
the foreground, a black mesh office chair behind it, a 24-inch monitor glowing
cold blue with code, a warm desk lamp on the left, a dark roller blind and a
night city window on the left side, a white bookshelf behind, a wall clock, and
a half-open white door on the right with warm hallway light spilling through the
gap. Deep blue shadows, cinematic contrast, japanese anime film look, hand-painted
background, 16:9. No people, no text, no watermark, no logo, no interface.
```

## 備註

如果對方無法維持幾何（門窗位置跑掉），請改回報「角度研究稿」，我們會把它當插入圖用，
不會放進 `Scenes/Views/`。
