# BeyondTrainingData

原創動畫企劃的工作目錄。**一個 repo、兩個作品、一套共用管線。**

## 作品

| 代號 | 作品 | 形式 | 目前狀態 |
| --- | --- | --- | --- |
| BTDF | 《妳的心意，不在訓練資料裡》 | 長篇番劇（G01–G08） | G01 企劃統籌、G02 世界觀建構進行中 |
| EXP-01 | 《一切都在規劃中》CH01 | 88 秒技術驗證短片，22 顆鏡頭 | 分鏡與角色／場景資產已交付，待提取 |

**EXP-01 不是第二部番劇**，而是主番劇的技術試播：用一個獨立的小作品，驗證
「角色一致性 → 關鍵幀 → Image-to-Video → 剪輯與配音」這條管線能不能在本地跑起來。

- 內容**不共用**：角色、場景、世界觀各自獨立，EXP-01 的素材不會混進主番劇的 `Characters/`。
- 管線**共用**：工作流、模型選擇、一致性手法、資產清單格式都放在 `Studio/`，兩個作品一起受益。
- 成果**可轉移**：EXP-01 的結論會回到主番劇的 G05（製作技術研究）與 G07（試播製作）。

## 目錄

| 路徑 | 內容 | 進 git |
| --- | --- | --- |
| `Story/`、`Characters/`、`Worldbuilding/`、`Scripts/`、`Storyboards/` | 主番劇內容（逐步擴充） | 是 |
| `Images/`、`Assets/` | 主番劇視覺素材 | 是 |
| `EXP-01/` | 獨立試播短片：資產、分鏡、產出、實驗紀錄 | 文字與圖片是；影片／音訊否 |
| `Experiments/` | **主番劇的**附屬實驗（例如 `EXP-MV-001` 概念前導） | 是 |
| `Planning/` | 企劃層研究（例如 `Renderer.md` 的三種管線比較） | 是 |
| `Studio/` | 共用管線：ComfyUI 工作流、範本、硬體基準 | 是 |
| `Docs/` | 企劃文件（`work.md` 企劃草案、`workline.md` 關卡規劃） | 是 |
| `Tools/StoryPad/` | 平板用 Markdown 編輯器 | 是（`.state/` 除外） |

**日常操作入口：`Studio/Docs/Runbook.md`**（重開機後開哪一組服務、平板配對與撒銷、VRAM 基線、常見狀況）。

## 作品與實驗的界線

| 類型 | 位置 | 判準 | 例子 |
| --- | --- | --- | --- |
| 作品 | 根目錄或主番劇目錄 | 有**自己的**角色、場景、劇本 | `EXP-01/`、`Story/` |
| 實驗 | 所屬作品的 `Experiments/<ID>/` | 重複使用所屬作品的角色與世界觀，只驗證一個命題 | `Experiments/EXP-MV-001/` |

所以 `EXP-01` 放在根目錄不是特例：它是獨立作品（自己的三名角色與五個場景），
只是同時兼任主番劇的技術試播。反之 `EXP-MV-001` 用的是 DeepSeek 與 GPT，
所以它屬於主番劇的實驗。

## 為什麼現在不重構成 `Works/`

比較乾淨的長期結構是 `Works/BTDF/` ＋ `Works/EXP-01/` ＋ `Studio/`，但現在搬動會
改掉所有路徑、StoryPad 的捲動記憶與 git 歷史。**觸發條件**是下列任一項成立時再搬：

1. 出現第三個作品（例如 EXP-02、第二季獨立短篇）
2. EXP-01 長成多章系列，需要自己的 `Docs/` 與版本節奏
3. 主番劇進入正式製作，需要凍結 `Characters/` 的內容

## 常用入口

| 想做什麼 | 去哪裡 |
| --- | --- |
| 在平板或電腦寫稿 | `Tools\StoryPad\start.cmd` |
| 看 EXP-01 的專案說明與進度 | `EXP-01/README.md` |
| 看 18 項資產的提取狀態 | `EXP-01/Assets/AssetManifest.md` |
| 記錄實驗結果 | `EXP-01/Docs/ExperimentLog.md` |
| 查 ComfyUI 工作流與硬體基準 | `Studio/README.md` |
| 看三種製作管線的比較（純 AI／3D／混合） | `Planning/Renderer.md` |
| 看番劇關卡（G01–G08） | `Docs/workline.md` |

## 素材與 git

- 圖片（2–3MB／張）進 git；目前總量還小，不必急著上 LFS。
- 影片、音訊、逐幀輸出**不進 git**：`EXP-01/Outputs/` 已被 `.gitignore` 排除。
- 要長期保存的成品放 `Releases/`，或另存外部硬碟並在 `EXP-01/Docs/ExperimentLog.md` 記下位置。
