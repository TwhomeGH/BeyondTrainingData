# StoryPad

平板用的 Markdown 編輯器。直接修改這個 repo 的 `.md`，不引入資料庫、不改檔案格式。
目標裝置是 iPad（Safari），電腦端只要有 Node.js 18 以上即可（本機為 Node 24）。

---

## 最短啟動路徑

日常操作（開哪一組服務、平板配對與撒銷、VRAM 基線、常見狀況）看 **`Studio/Docs/Runbook.md`**。

```powershell
# 1. 啟動（也可以直接雙擊 start.cmd）
node H:\BeyondTrainingData\Tools\StoryPad\server.mjs

# 2. 只有平板連不到時，才需要開防火牆（管理員 PowerShell，一次就好）
powershell -ExecutionPolicy Bypass -File H:\BeyondTrainingData\Tools\StoryPad\setup-firewall.ps1
```

啟動後終端機會印出：

```
  電腦   http://127.0.0.1:4321/  （免配對）
  平板   http://192.168.x.x:4321
  平板配對碼：123456（10 分鐘內有效，可給多台裝置）
```

iPad 與電腦連同一個 Wi-Fi → Safari 開「平板」那一行 → 輸入配對碼 → 完成。
之後用 Safari 的「分享 → 加入主畫面」，就變成一個 App 圖示。

- **電腦端**（`127.0.0.1`）不需要配對，直接開網址就能用
- **平板／手機**才需要配對碼；同一組碼在 10 分鐘內可以給多台裝置用（上限 8 台）
- 配對成功後裝置會記住 token，重啟伺服器也不用重新配對

> 連續打錯 5 次會鎖住配對，重啟伺服器即可。要讓所有平板登出，刪掉 `.state/token` 後重啟（電腦端不受影響）。

---

## 它能做什麼

| 功能 | 寫入？ |
| --- | --- |
| 編輯 `.md`（含平板預覽、版本快照、搜尋） | 會 |
| **成品視圖**：列出 `EXP-01/Outputs`、`Releases` 的影片與圖片，按場景分組並可直接播放 | 唯讀 |
| **服務視圖**：看 StoryPad／ComfyUI 狀態，啟動／停止 ComfyUI | 僅寫 `.state` 的 pid 記錄 |
| 素材判定（採用／備選／淘汰） | 寫資料夾的 `status.json` |

成品面板的數字是從 **`EXP-01/Shots/plan.json`（分母）＋ `Outputs/Video/` 的 manifest（分子）** 推導出來的，
所以進度是「計畫 → 已渲出」兩層狀態，不需要另外維護一份進度表。

呈現方式：成品是**獨立視圖**（不是疊在編輯器上的抽廃）。頂部是「整片」（最新粗剪），下面按場景分組，
每顆左邊是**影片縮圖**，不播也知道內容；點一粒就在同一個視圖裡播放，返回回清單。
圖片素材仍用抽廃（那是細部檢視，不是工作區）。

## 服務管理（ComfyUI）

服務設定只有一份：`Studio/Config/services.json`（進 git）。右上角 ◍ 開啟服務視圖：

| 顯示 | 意義 |
| --- | --- |
| 綠點／灰點 | 程序是否活著（ComfyUI 以 `/system_stats` 回答為準，不是「程序起來了」） |
| `VRAM x / 4.0 GB` | 目前占用／全部，數字來自 ComfyUI 自己的回報 |
| 啟動／停止 | 啟動約 20–40 秒（載入模型另計）；停止會終止整個程序樹 |

實測：啟動 14–46 秒（冷/熱快取差異）、停止 < 1 秒、pid 寫在 `.state/comfyui.pid`（StoryPad 重啟後仍能停掉它）。
重複點「啟動」會被 409 擋下，不會開出兩個 ComfyUI。

### 輸出要看哪裡

ComfyUI 的輸出現在走三路：

| 去處 | 用途 |
| --- | --- |
| `.state/logs/comfyui.log` | 事後查（最多 5 MB，滿了就重來） |
| StoryPad 自己的終端 | 用 `start.cmd` 啟動 StoryPad 時，ComfyUI 的輸出直接印在同一個視窗 |
| 服務頁的日誌框 | 平板也看得到，不用碰電腦 |

> 不要用「另開一個 CMD 視窗」的做法：實測 `cmd /c start` 在非互動啟動的環境下
> 開不出可見視窗，而且 pid 檔也寫不出來（等 120 秒後失敗）。

### 跨平台

`Studio/Config/services.json` 的頂層是預設值，`platforms` 底下用 `process.platform` 的值（`win32`／`linux`／`darwin`）覆寫：

```json
"comfyui": {
  "python": "H:/ComfyUI_windows_portable/python_embeded/python.exe",
  "platforms": { "linux": { "python": "/home/u/ComfyUI/venv/bin/python" } }
}
```

- 路徑一律用**正斜線**（Windows 也接受），這樣同一份檔才能帶到別的系統
- 終止程序樹：Windows 用 `taskkill /T`，POSIX 用程序群組（`kill -pid`，因為 detached 啟動時 pid 就是 group leader）
- 開瀏覽器：`start`／`open`／`xdg-open` 三個分支

仍限 Windows 的部分（不影響主程序）：`setup-firewall.ps1`、`start.cmd`，以及未實作的自啟（三平台三套機制）。

### 配對碼

服務頁會顯示目前配對碼、剩餘時間、已配對台數，可**重新產生**（重置嘗試次數與 10 分鐘倒數）。

- 只在 **127.0.0.1（本機）** 顯示；平板開這頁會看到「配對碼只在電腦上顯示」
- 理由：已配對裝置若能拿到配對碼，就能不斷新增裝置，等於把配對碼變成公開資訊

ComfyUI **預設不隨開機啟動**：閒置就佔 0.8 GB VRAM，只有要生圖才需要它。
StoryPad 的開機自啟是 P2，尚未實作。

---

## 已配對裝置（每台一把 token）

配對時每台裝置拿到**自己的 token**，而不是共用一把。

| 能力 | 說明 |
| --- | --- |
| 撤銷單台 | 服務頁的「撤銷」，那台立刻 401，其他人的連線不受影響 |
| 臨時授權 | 超過上限時可核「允許 24 小時」，到期自動失效 |
| 精確計數 | 重啟不會歸零（存在 `.state/devices.json`） |

超過 8 台時，配對不會直接失敗：平板會顯示「已送出請求」，電腦的服務頁出現核准列
（**允許／允許 24 小時／拒絕**）。核准只能在 `127.0.0.1` 按——否則拿到配對碼的人自己按就沒意義。

> 舊版共用 token 仍以「舊憑證」列在裝置清單，可以按「停用」關掉（之後舊裝置需重新配對）。

### 看得見的代價

撤銷是立即且不可逆的：那台平板要重新輸入配對碼。這是刻意的取捨——
不能撤銷的上限等於沒有上限。

## 素材判定（採用／備選／淘汰）

素材**不搬動**，而是就地標記：每個素材資料夾可以有一份 `status.json`，記錄哪一張是採用、備選或淘汰。

```json
{ "files": { "LR_pose1.png": { "verdict": "reject", "note": "坐地上、房間變榻榻米" } } }
```

- 縮圖左下角直接顯示標籤，淘汰的壓暗；資料夾列顯示 `採用 3 · 備選 5 · 淘汰 18`
- 全尺寸檢視下方三顆按鈕可就地改判定，寫入後由既有機制自動 commit
- 為什麼不搬到資料夾：素材路徑被 manifest、README 與重跑剛本引用，搬動會打斷這些連結，也丟掉實驗脈絡

---

## 它會寫哪些檔案

| 路徑 | 用途 |
| --- | --- |
| `<repo>/Story`、`Characters`、`Planning`、`Docs`、`Scripts`、`Worldbuilding` … | 可編輯的 `.md` |
| `<repo>/*.md` | 根目錄的 md（例如 `README.md`、`TODO.md`） |
| `Tools/StoryPad/.state/` | **不進 git**：token、埠號、快照、回收區、commit log |

除了上面這些，StoryPad 不會寫任何檔案，也不會刪除 `.md` 以外的東西。

---

## 儲存與版本（三層）

| 層 | 時機 | 位置 | 用途 |
| --- | --- | --- | --- |
| 自動儲存 | 停止輸入 0.9 秒 | 原檔（原子寫入） | 不丟字 |
| 快照 | 每次儲存 | `.state/snap/`（每檔 40 份） | 平板可直接還原任一版本 |
| git commit | 檔案閒置 15 分／最長 120 分／關閉伺服器／重啟補送 | repo | 可 diff、可回溯 |

平板上的 **版本** 按鈕會列出快照：可以唯讀預覽、還原、或另存新檔。還原前會先留一份新快照，所以還原本身也能反悔。

git 自動 commit 的特性：

- 只提交 StoryPad 實際寫過的檔案，**不會** `git add -A`
- 只更新它自己提交的路徑在 index 裡的狀態；你已 stage 的其他東西不會被夾帶
- 永遠不會自動 `push`
- repo 正在 merge／rebase／有其他 git 指令時會暫緩，之後重試

---

## 設定

`Tools/StoryPad/.state/config.json`（不存在時使用預設值，修改後重啟生效）：

```json
{
  "port": 4321,
  "idleMinutes": 15,
  "maxAgeMinutes": 120,
  "snapshotsPerFile": 40,
  "autosaveMs": 900
}
```

命令列可覆寫：`--port`、`--idle`、`--max-age`、`--snapshots`、`--no-git`、`--root`、`--state`、`--no-local-trust`。

`--no-local-trust` 會連 `127.0.0.1` 都要求 token；只有在同一台電腦有其他使用者、或想強制所有裝置都配對時才需要。

---

## 常見操作

| 想做的事 | 怎麼做 |
| --- | --- |
| 新增檔案 | 右上「＋」：資料夾預設跟目前開啟的文件相同，清單也列「尚未建立」的規劃目錄；下方即時顯示完整路徑（例：`Story/第一集大綱.md`） |
| 改名 | 編輯畫面「⋯ → 重新命名」 |
| 刪除 | 編輯畫面「⋯ → 刪除」（移到 `.state/trash/`，可救回） |
| 找內容 | 清單上方搜尋框（跨所有 md） |
| 立刻 commit | 清單底部「立即 commit」 |
| 字體 | 編輯畫面「⋯ → 字體」：系統字體（預設）／明體／楷體 |
| 調字級 | 編輯畫面「A−／A＋」 |
| 深色模式 | 清單右上「◐」 |
| 快速搜尋 | 電腦上按 `Ctrl/⌘ + K` |
| 關閉預覽／面板 | `Esc` |

### 桌機版

視窗寬度 ≥ 1024px 且主指標是滑鼠時，會自動變成**左目錄／右內文**的雙欄：清單不會被替換，
沒選檔案時右邊顯示提示；內文寬度固定在 760px、置中，捲軸留在窗格最右邊。
平板（主指標是觸控）永遠維持全螢幕單欄，即使横放 1180px 也不會被切成雙欄。

字體設定只影響**正文與預覽**，介面固定用系統黑體。三個選項都使用系統內建字型（iPad 的 PingFang／Songti／Kaiti，Windows 的正黑體／新細明體／標楷體），不下載 webfont，離線也不會壞。

---

## 連不上時

1. 確認 iPad 與電腦在同一個 Wi-Fi，且 Windows 網路設定為「私人」而非「公用」。
2. 防火牆：Windows 對 `node.exe` 只在**第一次**監聽時詢問，按過「允許」就記住、不再問。
   如果你當時按過「取消」，Windows 會建立一條 **Block** 規則而且不再詢問，之後都會靜默失敗。
   執行 `setup-firewall.ps1` 會建立一條具名規則（只開 4321–4330、只 Private），不受這個問題影響；
   但若存在針對 `node.exe` 的 Block 規則，它的優先權高於 Allow，需要先移除。
3. 電腦的 IP 是否變了：看終端機印出的「平板」網址。
4. 如果終端機顯示的埠不在 4321–4330（全部被佔用時會用系統臨時埠），防火牆規則沒涵蓋到，
   依畫面提示執行 `setup-firewall.ps1 -BasePort <該埠>`。
5. 忘記配對碼：重啟伺服器會產生新的。
6. 想讓所有裝置失效：刪掉 `.state/token` 再重啟。

## 出問題時看哪裡

| 檔案 | 內容 |
| --- | --- |
| 終端機 | 啟動、埠號、commit 成敗 |
| `.state/autocommit.log` | 每一次自動 commit／暫緩／錯誤 |
| `.state/trash/` | 刪除的檔案 |
| `.state/snap/` | 所有快照（純文字，可直接開） |
| `git log --oneline` | 已 commit 的節點 |

---

## 已知限制

- 走 HTTP 而非 HTTPS，因此**不能**用 Service Worker／PWA 離線快取；「加入主畫面」仍可用，只是需要連得到電腦。
- 圖片上傳尚未實作（Phase 2）。目前可在電腦把圖放進 `Images/`，在 md 用相對路徑引用，平板預覽看得到。
- 同一份檔案同時被兩個來源編輯時會回報衝突（不會默默覆蓋），需要你選「載入新版／以我的覆寫／另存新檔」。
- 只處理 `.md`；`Tools/`、`.state/`、`.git/` 一律不可透過 API 存取。
- 媒體（圖片／影片）是**唯讀**：`/media` 只允許 `EXP-01`、`Releases`… 等白名單目錄下的已知副檔名。
- 影片支援 HTTP Range（206），所以 iPad 上可以拖動進度條；大檔以串流輸出，不整份載入記憶體。
- 「本機免配對」有 Host／Origin 檢查：其他網站無法冒充 `127.0.0.1` 讀寫你的檔案。
- 同機的其他 Windows 使用者也能從 `127.0.0.1` 免配對進入；若電腦是多使用者共用，請加 `--no-local-trust`。

## 驗證

```powershell
node H:\BeyondTrainingData\Tools\StoryPad\selftest.mjs
```

在系統暫存目錄建一個獨立 repo，跑 26 項檢查（存檔、衝突、快照、改名、搜尋、commit 不夾帶已 stage 檔案、重啟補送），不會碰到真正的內容與 `.state`。

## 目錄

```
Tools/StoryPad/
  server.mjs              伺服器（零依賴）
  public/                 前端
  templates/              新增檔案用的範本（可直接改）
  setup-firewall.ps1      一次性防火牆設定
  start.cmd               雙擊啟動
  .state/                 執行期狀態（gitignored）
```

## API（成品面板用）

| 端點 | 說明 |
| --- | --- |
| `GET /api/assets` | 回傳 `totals`（幾顆／幾秒）、`shots`（逐顆狀態與影片路徑）、`groups`（其餘素材目錄） |
| `GET /media?path=…` | 唯一媒體入口，支援 `Range` |
| `GET /thumb?path=…&w=320` | 縮圖（ffmpeg 抽帧，快取到 `.state/thumbs`，冷啟動约 140ms） |
| `POST /api/verdict` | 標記素材判定：`{ path, verdict: adopt|candidate|reject, note? }` |
| `GET /api/services` | StoryPad／ComfyUI 狀態與設定檔路徑 |
| `GET /api/services/comfy/log` | ComfyUI 日誌尾巴（預設 60 行） |
| `GET /api/pair/code` | 目前配對碼（僅限本機呼叫） |
| `GET /api/devices` | 裝置清單與待核准請求（核准欄位只在電腦端有效） |
| `POST /api/devices/approve` \| `.../reject` \| `.../revoke` | 核可／拒絕／撤銷（僅限本機） |
| `POST /api/pair/status` | 待核准裝置領取結果（核准後取得自己的 token） |
| `POST /api/services/comfy/start` | 啟動 ComfyUI（等就緒才回傳，重複呼叫回 409） |
| `POST /api/services/comfy/stop` | 停止 ComfyUI（taskkill /T，含子程序） |
| `GET /api/tree` | Markdown 目錄樹（原功能） |
