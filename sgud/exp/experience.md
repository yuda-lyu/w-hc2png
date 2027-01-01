# 累積經驗

本檔為執行工作時特有之累積經驗,留給後續之嘗試、執行與判斷,由agent自行編列、擴充與維護.

2026-12-29 以前者已抽出為 `experience_20261230.md`(環境與測試執行、打包、頁面注入、w-html2png 升版、平行測試取得 Chrome、輸入參數之檢測、嚴格之 cors 與 whOpt、轉圖服務改走關卡);無日期之〈驗證手法〉留在本檔.

## 沒有畫出圖表之判定與多個服務之停止(2026-12-30;帳本 R11、R34)

- **Playwright 之 `waitForFunction` 不等待非同步函數之值**:每次輪詢只看回傳值是否為真,而 Promise 恆為真,故非同步之 `funPageWait` 只呼叫一次,結束即截圖,回報 `false` 亦同。凡包一層使用端之 `funPageWait` 者,非同步之結束即為截圖之時點。自寫之假頁面以 `await` 取值,看不出此差別,由真瀏覽器案檢出。
- **w-html2png 對外只給固定訊息**(`funPageWait failed (Error) in fun(page)`),原錯誤只交 `funLog`;要分辨失敗之原因,只能包一層 `funLog`,並保留使用端之 `funLog`、`logDetail`、`debug` 之輸出。
- **由字串 `opt` 自行繪圖者,本套件不會關閉其動畫**:畫完即截圖得到動畫之中途,非白像素數較少而不固定。測試須自行給 `plotOptions.series.animation: false`。
- **頁面內執行之程式碼為模板字串,機械變異工具改不到**:判定之各條件須手寫變異。
- **測試汙染 `Object.prototype` 時,Hapi 亦會讀到**(路由設定之 `timeout`、伺服器設定之 `mode`):須於建立 Hapi 之前移除,或只於處理請求之期間加上。
- **紅案留下未關閉之服務時 mocha 不會結束**:對改前之 `src` 跑新測試即遇到。起服務之案一律由共用函數於 `finally` 停止,執行時另加 `--exit`。

## 沒有畫出圖表者不再重試,包裝使用端之 `funPageWait`(2026-12-31;帳本 R11、R21、R36、R37)

- **包裝使用端之函數,以[直接交給下層]為對照**:逐案比對接收者、引數、所拋之錯誤與解析後之值。只看[圖有沒有出來]時,`this` 由 `window` 變成包裝函數、thenable 物件少等一次,都不會轉紅。
- **下層之紀錄先於下層之詢問**:w-html2png 每次失敗先交 `funLog` 再呼叫 `funRetry`,故可由紀錄認出失敗之種類後決定是否再試。同一次嘗試可能有兩則紀錄(`funPageWait` 失敗後,關閉頁面亦失敗),只認該步驟之紀錄,否則後一則會蓋掉判定。
- **把自己之內容併入使用端之陣列前,先檢查使用端之陣列**:下層以整個鍵為單位判定有效與否,一個不合之元素即使自己之內容一併失效,而回報成另一種錯誤。
- **替身於 `vm` 領域產生之錯誤,經 wsemi `getDiag` 輸出時為 `[Stack unavailable]`**:真品收到的是 Playwright 於 Node 端建立之 `Error`,替身須以原訊息另建一個。
- **升版 w-html2png 會清掉套件內之 `bin-cache/`**:不得連網時,先核對上游 repo 之 `bin/manifest.json` 與已裝者相同,再自其 `bin-cache/` 複製同一組檔案。
- **守門模組 `no-installed-browser` 會連套件自帶之免安裝 Chrome 一併攔下**(它不在 Playwright 之瀏覽器夾內):本套件之真瀏覽器測試不可掛它,只掛迴路與磁碟根之守門。

## Shadow DOM 之判定、頁面錯誤之訊息、伺服器端路徑之定案(2027-01-01;帳本 R11、R38)

- **由下層之訊息文字轉換,比於頁面內另行收集錯誤安全**:頁面錯誤之時點、取捨與 ` | ` 之相接皆由 w-html2png 決定,自行收集必有出入;轉換只刪去本套件自己加入之兩處,頁面錯誤之文字原樣保留(其內可含換行與 ` | `)。下層之訊息格式若改變,轉換不成立而原樣交出,由逐字比對之真瀏覽器案檢出。
- **字串 `opt` 之語法錯誤不可與直接交給 w-html2png 者比對文字**:本套件把 `opt` 與自己之程式碼置於同一段執行,語法錯誤之位置因而不同(`Unexpected token` 對 `Unexpected end of input`);對照案須用執行時之錯誤。
- **服務之設定要分「建立」「啟動」「請求」三個時點看**:`whOpt` 於建立時取副本,但其中之路徑直到請求時才由下層解析,取副本並不等於定案。
- **驗證路徑不須起瀏覽器**:`executablePath` 指到放在甲夾之文字檔,啟動失敗之錯誤檔即寫入 `fdErr`,由檔案落在哪一夾可同時驗三個鍵。
- **修前紅要看失敗原因,不只看有沒有紅**:服務路徑案初版之子行程沒有給 `host`(預設 `localhost`,本機解析為 `::1`),以 `127.0.0.1` 連線被拒,改前改後皆紅;看見「絕對路徑」之對照案於改前也紅才發現。子行程起服務者明給 `host: '127.0.0.1'`。
- **新增 api 測試檔先查帳本 `rulebook_test.md` 之埠**:全套為平行執行,與他檔同埠者只在同時跑到時才失敗(本次初版用到 `api-WHc2pngServerStart` 之 9039)。
- **交給下層之函數不以 `===` 驗接線**:`funRetry` 外多一層訊息轉換後,「同一個函數」之斷言即失敗而行為未變;改為呼叫它,驗引數與回傳值原樣通過。

## 驗證手法

- **頁面實際載入哪一版 Highcharts**:以字串 opt `let opt = { title: { text: 'Highcharts.version=' + Highcharts.version }, series: [{ data: [1,3,2,4] }] }` 出圖,版本直接畫在標題。
- **外部使用者模擬**:`npm pack` 暫存之套件副本 → 在 `./tmp/consumer/<名>/` 安裝 → 把探測腳本複製進 consumer 目錄執行(模組解析以檔案位置為準)。注意:consumer 位於 repo 內時,找不到的模組會往上解析到 **repo 自己的 `node_modules`**(pnpm `hoist=false` 之測試即因此失真);凡測「解析不到」之情境,先印出 `createRequire(...).resolve()` 之落點,並於出圖後稽核 `Object.keys(require.cache)` 是否全在 consumer 目錄內(`tmp/probe/consumer-audit.cjs`)。pnpm 可用 `npx --yes pnpm@9.15.9 --dir <dir> add <spec> --ignore-scripts --store-dir <./tmp 內> --config.hoist=false`。
- 頁面端沒有畫出圖表者自 2026-12-30 起 reject(帳本 R11);圖表畫了一部分才失敗者仍 resolve,故驗收出圖仍須斷言非白像素數,不能只看有無 base64。
- PNG 逐像素比對可暫用 `playwright-core/lib/utilsBundle` 之 `PNG`(僅探測用;正式測試不宜依賴他套件內部 API)。
