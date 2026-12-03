# 場景補檔與候選生成

日期：2026-12-02。工具：內建 image_gen；沒有使用 CLI 或本機 ComfyUI。

## 素材整理

- 祖母房間 A1 主圖複製到 `Assets/Scenes/CH01-SCENE-05_祖母房間.jpg`，完整雜湊與既有 `Assets/Checksums.sha256` 一致；保留 intake 原檔。
- 工作室 A2 主圖、工作室 A2 多視圖、祖母房間 A1 多視圖與既有資產分別相同，不重複入庫，也不刪除。
- 候選敘事記入 `Docs/NarrativeChangeLog.md`；原 22 顆分鏡未改。

## 生成結果與驗收

兩張都要求 2048×1152 PNG，但工具實際交付 1672×941 PNG（近似 16:9），不放大冒充原生解析度。保存於 `Assets/Scenes/Candidates/`，完整雜湊見該目錄的 `checksums.sha256`。

| 候選 | 視覺檢查 | 尚未通過 |
| --- | --- | --- |
| `SCENE-03-clean-v1.png` | 浮水印已消失，冷暖光及主要家具配置保留 | 工具全圖重繪，螢幕、紙張與物件細節改變；非逐像素局部修復，尺寸不符 |
| `S04-door-v1.png` | 無人物、文字、浮水印；有門框、冷藍前景與暖光門縫 | 門板與五金細節改變；木地板／磨石子接口為提案，尚未證實；尺寸不符 |

工作室候選保留原圖中的螢幕與紙張紋理，僅以去浮水印為本次目標，不宣稱滿足通用「無文字／UI」規格。S04 是靜態終點候選，不代表 3 秒運鏡完成。

## 提示詞：工作室乾淨底圖

Reference/edit target: `Assets/Scenes/CH01-SCENE-03_居家工作室.png`。

```text
Use case: precise-object-edit. Edit target: supplied home studio scene. Produce a clean production background at 2048x1152 PNG, same full-frame composition. Remove only the OiiOii watermark in the bottom right, reconstructing the wooden floor naturally. Preserve camera, all furniture, door opening, window, clock, books, desk objects, monitor content, textures and night lighting as closely as possible. No new objects, no people, no added lettering, no logo. This is a localized restoration, not a redesign.
```

## 提示詞：S04 門縫

Image 1: `Assets/Scenes/CH01-SCENE-03_居家工作室.png`；Image 2: `Assets/Scenes/CH01-SCENE-02_照護走廊.png`。

```text
Use case: illustration-story. Asset: EXP-01 S04 empty doorway insert, single 16:9 frame, 2048x1152 PNG. Image 1 is the authoritative studio door design, opening direction, night palette and painting style. Image 2 is supporting corridor material reference only, NOT a floorplan or a new camera to copy. Move close to the studio's existing half-open white paneled door from inside the studio, frame the door edge and jamb in foreground with a narrow warm yellow gap showing only a small patch of beige corridor wall and terrazzo beyond threshold. Retain the studio door's lever handle and panel design from image 1, do not substitute the corridor round knobs. Cool blue dark studio foreground, wooden floor inside ends at threshold, warm light beyond on terrazzo, subtle wood handrail glimpse only if visible. Tight crop avoids inventing unseen room connections. Keep opening direction consistent with image 1. No people, no shadows of people, no text, logo, watermark or UI. Japanese anime hand-painted interior, detailed shadows. Still endpoint for a slow approach, no motion blur.
```

## 下一步

1. 修訂兩張候選的尺寸與一致性，通過後才升格到正式衍生資產。
2. 依 `Docs/Requests/WorkspaceTopology.md` 驗證 S13 機位；未知背牆維持待定，不直接生成定稿。
3. 已製作 S01＋S04 的 8 秒無聲空景小樣：`Outputs/Video/Continuity-S01-S04-v1/continuity-preview.mp4`。1280×720、24 fps、192 幀與完整解碼通過；候選圖未升格。角色、聲音及正式節奏仍待驗證，見同目錄 README。
