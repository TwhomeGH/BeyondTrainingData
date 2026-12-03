# EXP-01 Agent 執行指南

版本：v0.1.0｜狀態：草案，待本地驗證

## 專案目標
建立《一切都在規劃中》可攜式動畫製作管線。OiiOii 提供前期概念資產與文字分鏡，ComfyUI 作為候選外部生成及修復後端。OpenBuildNet 為未來派工整合方向，並非目前必要依賴。

## 文件入口
- [美術資產規格](Docs/AssetStandards.md)
- [資產修復與實驗規格](Docs/AssetRefinement.md)
- [光照規格（候選）](Docs/LightingStandards.md)
- [人物融合與動畫攝影（候選）](Docs/CompositingPipeline.md)
- [合成品質驗收（候選）](Docs/QualityValidation.md)

## 執行順序
1. 探測現有目錄、資產、ComfyUI 版本、GPU、VRAM、RAM、可用模型與節點；不得假設環境已安裝。
2. 建立資產索引，記錄來源、版本、尺寸、SHA-256 與相對路徑。
3. 選取 CHAR-01 作為首輪測試，依修復規格建立對照組。
4. 保存工作流 JSON、模型版本及參數，執行單張測試並記錄耗時與資源使用。
5. 提交比較圖及驗收報告，待人工確認後才擴展至其他角色與場景。

## 操作限制
- 不覆蓋、刪除或移動原始資產；衍生結果另存。
- 不擅自修改角色身份、年齡、服裝、配件或場景結構。
- 不擅自購買服務、啟動付費 API 或下載大型模型；先說明需求與成本。
- 不將未測試的工作流標記為已驗證；遇到缺失資產、模型或顯存不足，記錄阻塞並停止該分支。
- 不自動將單張測試擴展為 22 鏡頭批次生成。

## 建議目錄（依現有專案調整）
```text
Assets/Original/
Assets/Standardized/
Assets/Refined/
Workflows/ComfyUI/
Tests/AssetRefinement/
Docs/
```
