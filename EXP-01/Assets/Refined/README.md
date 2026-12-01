# 修復實驗輸出（Refined）

放「不改內容、只改善畫質」的衍生圖：超分、降採樣、紋理清理、邊緣平滑。
與 `Characters/Fixup/` 的差別：Fixup 會改變外觀，Refined 不會。

## 目錄

```
Refined/
  CH01-CHAR-01/
    REF-01_lanczos-4x-回原尺寸/
      CH01-CHAR-01_REF-01.png
      notes.md
    REF-02_realesrgan-anime-4x/
      ...
```

每個實驗一個資料夾，內含輸出與 `notes.md`（參數、耗時、峰值 VRAM、驗收）。

## 實驗對照（來自 AssetRefinement.md）

| ID | 方法 | 需要模型 |
| --- | --- | --- |
| REF-00 | 原圖，不處理 | 無 |
| REF-01 | Lanczos 放大再縮回原尺寸 | 無 |
| REF-02 | 動漫超分後降採樣（候選 RealESRGAN_x4plus_anime_6B） | 約 64 MB |
| REF-03 | 邊緣保留平滑 | 依工具 |
| REF-04 | 低降噪 Img2Img | 需 checkpoint |
| REF-05 | 遮罩式局部修復 | 需 checkpoint |

先做 REF-00～REF-02。**REF-01 不需要任何模型**，適合當 ComfyUI 的第一次煙霧測試：
能跑通就代表節點、Python、影像 I/O 都正常，再把變數留給模型。

## 命名

`CH01-CHAR-01_REF-02.png`，資料夾帶方法與倍率。

## 驗收

同尺寸、同裁切區域比對；看頭髮、臉部、衣物平塗區、線條邊緣。
數值指標（平坦區高頻能量）只能輔助，不能單獨判定。
祖母皺紋、父親條紋、主角眼部特徵若被抹掉，直接拒絕。
