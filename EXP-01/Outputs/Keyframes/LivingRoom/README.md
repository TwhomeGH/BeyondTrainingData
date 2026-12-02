# 客廳素材測試紀錄（索引）

2026-12-02 一連串嘗試的產物。**媒體檔不進 git**，這份索引才是可追溯的紀錄。

## 目前採用

| 檔案 | 用途 |
| --- | --- |
| `LR_res1280.png` | 1280×720 **空景底圖**（佈景起點） |
| `LR_father_inpaint_openpose_720.png` | 父親入景（S15 基礎） |
| `LR_two_720_v1.png` | **父親＋主角背影雙人圖**（S07／S14／S17 基礎） |

兩張都**未經使用者驗收**，僅為目前最佳。

## 全部產物與判定

| 檔案 | 做了什麼 | 判定 |
| --- | --- | --- |
| `LR_two_640x360_d0.55.png` | 客廳＋「兩人」提示詞 | 淘汰：只有一人、銀髮 |
| `LR_father_640x360_d0.55.png` | 父親特寫提示詞 | 淘汰：蜷縮的小人 |
| `LR_two_640x360_d0.70.png` | 同上，denoise 0.70 | 淘汰：兩人出現但房間全換 |
| `LR_father_640x360_d0.70.png` | 同上 | 淘汰：手臂壓碗的怪特寫 |
| `LR_father_close_640x360_d0.50.png` | 用設定圖臉部當底 | 淘汰：臉對但白底保留 |
| `LR_father_close_640x360_comp.png` | 臉硬貼到房間 | 淘汰：白色方框 |
| `LR_father_close_640x360_blend.png` | 臉羽化融合 | 淘汰：像浮在空中的頭 |
| `LR_father_inpaint_v1.png` | `VAEEncodeForInpaint` + denoise 1.0 | 淘汰：整張重畫、無人 |
| `LR_father_inpaint_v2.png` | 換遮罩與提示詞 | 淘汰：仍無人 |
| `LR_father_inpaint_v3.png` | `SetLatentNoiseMask` + 剪影 | 淘汰：一雙橫躺的腿 |
| `LR_father_openpose_v1.png` | openpose，denoise 0.72 | 淘汰：坐地上、房間變榻榻米 |
| `LR_father_openpose_v2.png` | denoise 0.58 | 淘汰：兩個人 |
| `LR_father_openpose_v3.png` | denoise 0.50 | 淘汰：完全沒有人 |
| `LR_father_openpose_v4.png` | 膝蓋併攏骨架，0.62 | 備選：單人坐沙發、偏年輕 |
| `LR_father_openpose_v5.png` | 提示詞強調年齡 | 淘汰：房間跑到別的屋子 |
| `LR_father_openpose_v6.png` | denoise 0.56 | 備選：房間最好、人年輕 |
| `LR_father_headfix_v1.png` | 換臉 inpaint | 淘汰：白框、身體消失 |
| `LR_res960.png` | 960×540 空景 | 素材：解析度測試 |
| `LR_res1280.png` | 1280×720 空景 | **採用** |
| `LR_father_720_openpose.png` | 720p＋openpose | 備選：人在背景，房間好 |
| `LR_father_inpaint_openpose_720.png` | 720p＋遮罩＋openpose | **採用** |

## 工作檔（不歸檔，可重生）

`H:\ComfyUI_windows_portable\ComfyUI\input\`：

| 檔案 | 用途 |
| --- | --- |
| `living-sofa.png` | 客廳沙發區裁切（1400×788） |
| `father-face.png`、`father-front.png` | 設定圖裁切 |
| `pose-seated*.png` | 骨架（640、1280、含位移版） |
| `father-seat-mask-720.png` | 720p 座位遮罩 |
| `LR_res1280.png` | 720p 空景（佈景起點） |

## 已清理

`ComfyUI\output\LR_*.png` 的 19 個檔案與本資料夾內容**位元完全相同**，已全部送進資源回收桶。
ComfyUI 每跑一次都會寫一份到自己的 output 目錄，那是暫存；正式紀錄以本資料夾為準。
