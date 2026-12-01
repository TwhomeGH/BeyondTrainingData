# AGENTS

## MemoryKit

- 有實質工作、決策或驗收結果時，用 `memory_fact_write` 寫入
  `project:beyondtrainingdata` 的關鍵事實；先查重，不要重複寫入相同內容。
- 工作結束時呼叫 `memory_session_end`；即使 `memory_consolidate` 回傳
  `sessionId: null`，也要把本次摘要 append 到最近 session 的既有 episode。
- 寫入時使用精確的 `subject`／`predicate`，並在內容中保留可追蹤的 commit、
  檔案路徑或既有 `project:<scope>`／`domain:<scope>` 名稱。
- 不要寫入秘密、token、憑證、模型檔內容或 branch／CI 等 operational state。
- scope 由 repo root 自動推導；不要硬編碼其他專案的 scope。
