# 重開機後起手式

沒有設定開機自啟，所以**重開機後什麼都不會自己跑**。這裡是「要做某件事時該開哪一組」。

## 一、只寫稿／看成品（最常用）

| 步驟 | 動作 |
| --- | --- |
| 1 | 雙擊 `Tools/StoryPad/start.cmd` |
| 2 | 電腦開 `http://127.0.0.1:4321/`（免配對） |
| 3 | 平板連同一個 Wi-Fi，開啟動視窗印出的「平板」那行 |
| 4 | 收工：關掉那個視窗就好 |

配對碼：啟動視窗會印，服務頁（◍）也會顯示，也可以在服務頁按「重新產生」。

## 二、要生圖時才開 ComfyUI

| 步驟 | 動作 |
| --- | --- |
| 1 | 先確認 VRAM 乾淨：`nvidia-smi --query-gpu=memory.used,memory.total --format=csv` |
| 2 | StoryPad → 服務頁 → **啟動 ComfyUI**（14–46 秒，視快取） |
| 3 | 生完不一定要停止：實測模型会留在 VRAM（見下） |
| 4 | 要跑別的 GPU 工作（如 SVD）前再停，或直接讓它自己汰換 |

### VRAM 實測（2026-12-03）

| 時点 | 已用 VRAM |
| --- | --- |
| 剛啟動、還沒生圖 | 799 MiB |
| 生完一張 640×360（31 秒） | 1668 MiB |
| 閒置 30 秒 | 1668 MiB |
| 閒置 60 秒 | 1668 MiB |
| 閒置 120 秒 | 1668 MiB |

**ComfyUI 閒置時不會自己釋放模型**（smart memory 會把它留在 VRAM，下一次生成才快）。
停止才會回到 ~800 MiB，也就是多占約 0.9 GB。要不要停，看接下來要不要跑更重的模型。

> 空閒時 VRAM 已經被其他工具吃掉 1.3 GB 左右（MuMu／Parsec／虛擬顯示）。
> 只剩約 2.7 GB 可用時，跑大模型會 OOM，而且錯誤訊息不會講原因。

## 三、要 3D 定景時

Godot 開 `EXP-01/Layout/livingroom`（客廳 blockout）或 `EXP-01/Layout/probe`（工作室），
輸出 color／depth 給 ComfyUI 做深度控制。這一步需要桌面 session，不能在背景跑。

## 四、三個服務的分工

| 服務 | 埠 | 什麼時候要開 | 成本 |
| --- | --- | --- | --- |
| StoryPad | 4321 | 幾乎一直（平板入口） | 幾乎 0 |
| ComfyUI | 8188 | 只在要生圖 | 0.8–3.8 GB VRAM |
| Godot | — | 只在要定景 | 需要 GPU＋桌面 |

## 五、常見狀況

| 症狀 | 原因與處理 |
| --- | --- |
| 平板連不上 | 電腦 IP 變了（DHCP）。看啟動視窗印的「平板」那行，或 `ipconfig` 找目前的 192.168.／10.x 位址 |
| 配對碼錯誤 | 過期或被重置 → 服務頁「重新產生」（**只在電腦上**看得到，平板看這頁會顯示提示） |
| ComfyUI 起不來 | 服務頁的日誌框看最後幾行；多半是 VRAM 被佔用或模型路徑跑掉 |
| `git status` 很髒但成品頁有東西 | 媒體不進 git，只有 `manifest.json`／`recipe.json`／`status.json` 會進版控 |

## 六、目前這台的事實

| 項目 | 值 |
| --- | --- |
| StoryPad | `Tools/StoryPad/server.mjs`，Node 24，零依賴 |
| ComfyUI | `H:\ComfyUI_windows_portable`（portable，torch 2.13 + cu130） |
| 服務設定 | `Studio/Config/services.json`（含每個平台的路徑覆寫） |
| 日誌 | `Tools/StoryPad/.state/logs/comfyui.log` |
