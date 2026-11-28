# 盤點程式:架構與擴充指南

加功能或改程式之前先讀這份。設計理由與路線圖在 `docs/live-count-design.md`,部署在 `nas/README.md`,評測在 `eval/README.md`。

## 一眼看懂

```
index.html ── 手機網頁(單一檔案,無建置步驟)
   │  POST {image, products, hints, points}
   ▼
supabase/functions/_shared/count.ts ── 辨識邏輯的唯一來源
   ├─ supabase/functions/count-photo/index.ts   Supabase 入口
   └─ nas/server.ts                             NAS 入口(同時提供網頁)
```

| 路徑 | 內容 |
|---|---|
| `index.html`、`sw.js` | 前端。資料存在手機的 localStorage |
| `supabase/functions/_shared/count.ts` | 提示詞、輸入驗證、呼叫 Claude、錯誤處理 |
| `nas/` | NAS 伺服器、Dockerfile、compose、部署說明 |
| `eval/` | 準確度與成本評測(`run_eval.py`)、點位評分(`score_points.py`) |
| `test/`、`nas/test/` | 自動化測試。`test/package.json` 只放測試工具 |

## 跑測試

```bash
cd stock-count/test
npm install && npx playwright install chromium   # 第一次
DENO=/路徑/deno npm test                         # 或 bash run-all.sh
```

全部檢查不會呼叫真實的 Claude API,也不需要金鑰。改 `stock-count/` 的 PR 會在 GitHub 上自動跑同一套(`.github/workflows/stock-count.yml`)。

**改完程式一定要跑,而且要為新功能或修掉的 bug 補測試。** 補完後,拿修改前的版本跑一次新測試,確認它真的會失敗。

## 前端(`index.html`)

程式依區段排列,每段以 `// ---------- 名稱 ----------` 開頭:狀態 → 復原 → 分頁 → 選擇商品對話框 → 加入/顯示 → 掃描 → 商品資料 → 差異 → 學習記憶 → 拍照辨識 → 即時點貨 → 啟動。

### 狀態與儲存(最容易出錯的地方)

| 變數 | localStorage 鍵 | 內容 |
|---|---|---|
| `master` | `sc_master` | 商品代碼 → `{name, erp, custom?}` |
| `counts` | `sc_counts` | 商品代碼 → 數量 |
| `locs` | `sc_locs` | 商品代碼 → 區位陣列 |
| `order` | `sc_order` | 加入順序 |
| `aiItems`、`batch` | `sc_ai`、`sc_batch` | 尚未確認的辨識結果、本張照片的修正紀錄 |
| `sessionDone` | `sc_done` | 本次盤點是否已按完成 |
| `mem` | `sc_mem` | 學習記憶 |
| (即時點貨) | `sc_live`、`sc_live_img` | 定格後的點位與畫面,計入或關閉後清除 |
| (設定) | `sc_api`、`sc_key`、`sc_pass`、`sc_diffCounted`、`sc_schema` | 後端網址、金鑰、密碼、報表選項、格式版本 |

規則:

1. **以商品代碼為鍵的物件一律用 `dict()` 建立**(無原型)。條碼可能是任何文字,普通物件遇到 `constructor`、`__proto__` 會壞掉。新增這類結構時不要寫 `{}`。
2. **讀進來的資料都要正規化**:`normMaster`、`normCounts`、`normLocs`、`normMem`。localStorage 可能損壞,匯入的檔案也不可信。在 `mem` 加欄位時,要同時改 `normMem` 和 `skuOf`。
3. **存檔用 `save()`**:不帶參數是全存;`save('counts','order')` 只存有變動的部分。熱路徑(每掃一件)只存變動的部分。新增狀態變數要加進 `STORE`。
4. **`save()` 會讓快取失效**(`remCache`、`sortCache`、`zeroIdx`)。直接改 `master` 或 `mem` 之後一定要呼叫對應的 `save('master')` 或 `save('mem')`,否則畫面會用到舊的排序。
5. **改變儲存格式**時把 `SCHEMA` 加一,並在 `migrate()` 補轉換。
6. **寫進 HTML 的文字都要經過 `esc()`**。品名來自 ERP 與 AI,不可信。

### 加入數量的兩個函式

- `add(code, n)`:使用者的單一動作。會建立復原點、存檔、重畫、跳提示。
- `bump(code, n)`:只改資料。批次計入時用,呼叫端自己在最後建立一個復原點、存檔一次、重畫一次。

### 常見的擴充點

| 想做的事 | 改哪裡 |
|---|---|
| 支援 ERP 的新欄位名稱 | `COLS` 的正規表示式 |
| 多讀一個主檔欄位(例如區域、每箱入數) | `mapColumns`、CSV 匯入、`normMaster`,再加測試 |
| 新的學習訊號 | `learn`、`skuOf`、`normMem`、`getHints`(送給模型的要有證據門檻) |
| 新的辨識錯誤訊息 | `API_ERR` |
| 新的分頁 | HTML 的 `.tabs` 與 `section`,加上 `showTab` 的清單 |
| 多人同步 | 把 `STORE` 的讀寫接到後端;個人層級的資料(誰常漏掉)不要上傳 |

### 為什麼維持單一檔案

沒有建置步驟,GitHub Pages、NAS、離線快取都只要處理一個檔案。拆檔之前要同時改:`nas/server.ts` 的 `STATIC` 白名單、`nas/Dockerfile` 的 `COPY`、`sw.js` 的預先快取清單,以及伺服器的內容安全政策。檔案超過約 1,500 行、或需要第三方套件時再拆。

## 後端(`_shared/count.ts`)

- 提示詞常數 `RULES_TEMPLATE`、`USER_TEXT`、`POINTS_TEXT`、`HINT_HEADER` 會被 `eval/run_eval.py` 用正規表示式讀取,**改名或改格式會讓評測失效**。
- **提示詞快取**:`system`(規則 + 商品清單)是可快取的前綴,任何會變動的內容(照片、提示、位置指示)都放在 user 訊息。商品清單先清理、依字元碼排序、再截斷到 `MAX_PRODUCTS`(前端也有同名常數,要一起改)。
- 所有來自請求的值都當成不可信:型別要檢查,文字要去換行並限制長度。錯誤回應用正確的狀態碼(400 / 401 / 405 / 413 / 422 / 502),500 只留給真正沒預期到的情況,而且不回傳內部訊息。
- 逾時:後端 75 秒、重試 1 次,前端 90 秒。後端要比前端短。
- **部署到 Supabase 的版本是複製品**。改了 `_shared/count.ts` 要重新部署才會生效(`imc-miaoli-bot` 專案的 `count-photo`)。

## NAS 伺服器(`nas/server.ts`)

- 只提供 `STATIC` 白名單裡的檔案。
- 流量限制依來源位址;`TRUST_PROXY=1` 時取 `X-Forwarded-For` 的**最後一段**(反向代理附加的),前面幾段可以被偽造。只有一層反向代理時才正確。
- 日誌只記時間、來源、方法、路徑、狀態碼、耗時。
- 上層資料夾不能放 `package.json`,Deno 會因此改變套件解析方式而無法啟動。

## 還沒驗證的事

正式 API 呼叫、使用者倉庫的照片、真實手機操作、Docker 映像建置、DS218+ 上的執行。細節見 `docs/live-count-design.md` 第 8 節。
