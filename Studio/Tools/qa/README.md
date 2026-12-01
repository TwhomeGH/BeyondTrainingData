# Sequence QA

影格序列的驗收工具。只依賴 Pillow（對應 OpenBuildNet 的 `py3-pillow` image），不需要 numpy。

## 契約

| 項目 | 內容 |
| --- | --- |
| 輸入 | 一個資料夾，內含同一規格的影格（png／jpg／webp） |
| 輸出 | JSON：幀數、尺寸、逐幀差、平均／最大差、黑幀、超標幀、錯誤 |
| 退出碼 | 0 = 全部通過；1 = 有錯誤（尺寸、幀數、空資料夾、混合尺寸） |

```bash
python3 sequence_qa.py frames/ \
  --expect-width 640 --expect-height 360 --expect-frames 14 \
  --max-diff 40 --out report.json
```

## 為什麼要「一個資料夾一種規格」

`qa.frame` 的 expected 若寫死單一尺寸，混規格就會誤判。
把規格相同的影格放一起，並用 `manifest.json` 記錄規格與 SHA256，
task 就能直接帶 `--expect-width/--expect-height`，而不是靠慣例猜。

## Fixture

`fixtures/S01_svd_512x288_14f.json` 是實測值：

| 指標 | 值 |
| --- | --- |
| 平均差 | 15.38 |
| 最大差 | 36.53（第 2→3 幀） |
| 逐幀差 | 26.81, 19.04, 36.53, 20.51, 14.59, 13.83, 10.64, 9.71, 13.39, 9.53, 11.23, 6.92, 7.16 |

容差 0.5。用同一份輸入重跑，數值應該落在這個範圍內。

## 判讀

- 前 3 幀跳動最大，是 SVD 的「定型」階段；剪輯時多生 3–4 幀再裁掉開頭。
- 後段穩定在 7–11，對 512×288 的靜態鏡頭是可接受的。
- 若 `flagged_frames` 出現中段超標，通常代表場景元素在漂移，應重跑或降 denoise。
