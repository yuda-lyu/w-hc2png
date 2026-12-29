# 規則帳本

本檔為套件設計與開發階段之規則帳本,為要求程式碼須長成什麼樣,或由規格產出之測試(項目/說明/流程)有哪些,包含軸、單一擁有者、已知限制、破壞性變更紀錄,以及對應是哪些測試檔案或指令等,由agent自行編列、擴充與維護.

## 0. 來源與範圍

- 來源:主控任務 20261014042248(dist 載入即找不到 chromium-bidi)之審計 run01(主控任務資料夾之 agent-out/run01-審計回應.md)與主控複審裁示(同任務資料夾之 review/run01-複審.md,2026-10-14)。
- 類別:本套件在每一種使用方式下(`main` 之 dist、`src/*.mjs`、Server)皆能載入並完成一次最小繪圖;打包設定與實際相依一致;建置失敗以非 0 結束;不因打包或工作目錄而失真;Server 不讓請求端控制路徑、行程與寫檔。
- 判準用語:**已套**(程式已符合,附 `file:line`)/**未套**(待修)/**刻意不套**(附理由)。

### 分檔索引(2026-12-11 起;本檔逾 30KB,新規則依類型另立分檔,既有之 R1–R19 仍在本檔)

| 檔 | 內容 | 條號 |
|---|---|---|
| `sgud/rule/rulebook.md`(本檔) | 打包、建置、解析、注入、Server 安全、測試執行與取得 Chrome;測試檔對照(§2)、站點(§2.1)、已知限制(§3)、破壞性變更紀錄(§4) | R1–R19 |
| `sgud/rule/rulebook_input.md` | 輸入參數之檢測:WHc2png 尺寸之預設與上下限(含上限實測表)、`execJs*` 取值、highcharts 讀取失敗訊息、Server 之 `opt`/`port`/`cors`/`whOpt`、請求尺寸、錯誤回應與 log、`whOpt` 本身、`opt`、啟動失敗訊息、請求目標不含路徑;同類站點全集;變異之摘要與處置 | R20–R30、〈變異〉 |
| `sgud/rule/rulebook_server.md` | 轉圖服務之行為:請求一律經關卡、出圖名額、時限、停止服務、安全相關之鍵之取值 | R31–R35 |

## 1. 規則

### R1 打包策略與外部模組一致性(裁示 D-2,方案 S9)

- 規則:dist 不內嵌任何自有套件之有狀態模組;`src/WHc2png.mjs` 以 `import WHtml2png from 'w-html2png'`(其 main 為 CJS dist)引用,打包時列 external。dist 之 UMD 頭外部模組集合 = `toolg/gDistRollup.mjs` 之 `external` = `globals` 之鍵 = `fs`、`module`、`w-html2png`,且 ⊆ Node 內建模組 ∪ `package.json` 之 `dependencies`。
- 理由:playwright-core 以 `__dirname`/動態 require 定位自身檔案,打包必失真;內嵌 w-html2png 會帶入 playwright-core 並造成多份常駐瀏覽器(審計 F1、F2、F13)。
- 單一擁有者:`toolg/gDistRollup.mjs`(選項寫於本檔;寫法依 dspec〈自有套件之發布與建置腳本〉規則 4,測試以副本並指定 cwd 執行該腳本,不共用設定檔)。
- 盤點:建置後讀產物頭 `module.exports=t(require(...))` 之清單與 `*.umd.js.map` 之 `sources`。
- 測試:`test/unit-dist.test.mjs`(外部模組集合於測試內明列、sourcemap、載入、出圖)。

### R2 本套件為 Node-only,建置一律 `runin: 'nodejs'`

- 站點:`toolg/gDistRollup.mjs`(`runin: 'nodejs'`)。
- 理由:未給時 w-package-tools 預設 browser(node-resolve `preferBuiltins:false`),Node 內建模組全列「could not be resolved」,且同名 npm 套件可遮蔽內建模組(審計 F4)。
- 測試:`test/unit-dist.test.mjs`(建置輸出「could not be resolved」0 筆、無 `invalid runin`)。現行 src 用到之 Node 內建模組皆已列 external,故另有一案於副本之入口加入 `path` 之 import 作探針;同檔之建置類案中,只有此案能抓「拿掉 `runin`」(2026-12-09 變異實證)。
- 改寫建置副本之入口時,插入之內容不得新增具名匯出:入口已有 `export default`,混用即被 w-package-tools 之建置檢查(`WPT_MIXED_EXPORTS`,1.1.40 實測)擋下而建置失敗。要使插入之使用保留於產物,用頂層副作用(寫 `globalThis` 之屬性)。盤點:Grep `writeFileSync\([^\n]*(fpEntry|'src')` 於 `test/`(現有 2 處:`unit-dist` 之探針案;`unit-buildScript` 寫入語法錯之入口、只有 `export default`、預期建置失敗)。

### R3 建置與清空失敗以非 0 結束

- 規則:依 dspec〈自有套件之發布與建置腳本〉規則 4 之標準寫法,本套件不另立寫法:`toolg/cleanFolder.mjs` 直接呼叫 w-package-tools 之 `cleanFolder('dist')`、`cleanFolder('docs')`(該函數失敗即拋錯並重試,故腳本以非 0 結束);`toolg/gDistRollup.mjs` 於建置失敗時印出錯誤並 `process.exitCode = 1`。
- 站點:`toolg/gDistRollup.mjs`、`toolg/cleanFolder.mjs`。
- 測試:`test/unit-buildScript.test.mjs`(以副本並指定 cwd 執行 toolg 腳本:語法錯之來源 → `gDistRollup.mjs` 離開碼 1;`dist` 或 `docs` 為檔案 → `cleanFolder.mjs` 非 0;正常 → 清空既有內容並建立缺少者、離開碼 0)。
- 刻意不套:執行器是否於非 0 時中止屬主控發布流程(裁示 D-13)。

### R4 套件自身相依之檔案以模組位置解析,且延遲讀取(裁示 D-9,方案 S5')

- 規則:highcharts 程式碼以 `createRequire(import.meta.url).resolve('highcharts/…')` 解析,第一次呼叫時才讀並快取;不得以 cwd 相對路徑讀檔;不得於頂層宣告 `__filename`/`__dirname`(rollup umd 之 `import.meta.url` 墊片自我參照 TDZ);`import.meta` 只用 `url`。
- 站點:`src/WHc2png.mjs`。
- 盤點:Grep `\./node_modules|readFileSync\(['"]\.|^\s*(export\s+)?(let|const|var)\s+__(filename|dirname)|import\.meta\.(dirname|filename|resolve)` 於 `src/`(0 筆為已套)。
- 測試:`test/unit-hcResolve.test.mjs`(cwd 指向含替身 highcharts 之資料夾仍正常出圖)、`test/unit-dist.test.mjs`(cwd 在他處可載入出圖)。

### R5 dist 以「由現行 src 建出」者測載入與出圖

- 規則:不得只測 src、不得只測可載入;repo 之 `dist/` 只於發布時重建,測試一律把 `src`、`toolg`、`package.json` 複製到 `test/_tmp/<案名>/` 副本,以 `spawn` 指定 cwd=副本執行 `toolg/gDistRollup.mjs` 自建(輔助 `test/tools/buildCopy.mjs`;dspec〈自有套件之發布與建置腳本〉規則 4)。
- 測試:`test/unit-dist.test.mjs`。

### R6 圖像斷言:語意為主,像素容差為補強;非 Windows 以 skip 呈現(裁示 D-4、D-7、D-8)

- 規則:斷言 PNG 簽章、尺寸(寬高 × scale)、非空白(非白像素數);與基準/參考圖之比對用容差(差異像素數 ≤ 門檻),不用逐位元相等;不重產 `test/*.b64`;比對失敗之 capture/baseline/diff 三聯組落 `./testPending/`(ms 時間戳,不覆蓋、不自動刪);非 Windows 之出圖案例 `this.skip()`,建置/載入/靜態案例全平台跑。
- 單一擁有者:`test/tools/png.mjs`(以 Node `zlib` 自解 8-bit RGB/RGBA 非交錯 PNG,不新增相依)。
- 測試:全部出圖測試。

### R7 不以字串替換值把資料注入模板

- 規則:本套件程式注入資料一律用模板字面值或替換函式,不用 `str.replace('{x}', 字串)`(替換字串之 `$&`、`$'`、`$$`、`` $` `` 為特殊樣式)。
- 站點:`src/*.mjs`(目前 0 處);w-html2png 側之同型問題已由主控排程(第 29 項)。
- 盤點:Grep `\.replace\(['"]\{` 於 `src/`。

### R8 嵌入 inline script 之 JSON 須跳脫(裁示 D-10,方案 S10)

- 規則:物件 opt 以 `JSON.stringify` 得其文字,再以字串字面值嵌入,於頁面內以 `JSON.parse` 還原(2026-12-30 起;原直接寫成物件字面值,部分鍵名於 JavaScript 內另有語意而與所給者不同)。字串字面值內之 `<` 轉 `\u003c`(防 `</script>`)、`$` 轉 `\u0024`(防 w-html2png 模板之 `$` 特殊樣式)。頁面內所得之 `opt` 須與 `JSON.parse(JSON.stringify(opt))` 相同,鍵名與文字皆不得改變(含 U+2028、U+2029,兩者於字串字面值內合法,不另跳脫)。字串 opt 為呼叫端之程式碼,不改寫,文件載明不得含字面 `</script>`。
- 站點:`src/WHc2png.mjs`。
- 測試:`test/unit-inject.test.mjs`(真瀏覽器之呈現)、`test/unit-WHc2pngInput.test.mjs`(執行交給下層之程式碼,所得之 `opt` 與所給者相同,且程式碼不含兩字元)。測試以 `test/tools/pageOpt.mjs` 取得頁面內之 `opt`,不釘住嵌入之寫法。

### R9 不內嵌有模組層狀態之自有套件

- 規則:dist 之 sourcemap 不得含 `w-html2png/`;同行程 main(dist)與 src 並用時只有一個常駐瀏覽器。
- 測試:`test/unit-dist.test.mjs`(sourcemap、同行程實例數)。

### R10 測試不得以「非 Windows 恆過」充當綠燈

- 規則:出圖案例於非 Windows `this.skip()`(呈現為 pending),不得以 `1 === 1` 通過。發布流程是否跑測試屬主控(裁示 D-13)。
- 盤點:Grep `rr = 1|rt = 1` 於 `test/`(0 筆為已套)。

### R11 繪圖失敗不得以空白圖 resolve(裁示 D-1:待 w-html2png 第 29 項)

- 規則(2026-12-30 起已套於 API;此前刻意不套):頁面上沒有畫出圖表者使該次嘗試失敗,依 `whOpt.retry` 重試後 reject 固定之 Error(`code` 為 `'E_INVALID_OPT'`,訊息為 `'invalid opt: must draw a chart'`,不附 `cause`);Server 依既有分類(R31)回 400 `invalidOpt`。字串與物件之 `opt` 相同。
- 判定[沒有畫出]:頁面完成後,圖表容器(`#hc`)仍在、全頁沒有任何繪製完成之圖表,且容器之子節點為零個,或皆屬未畫任何可見圖形即失敗之圖表。下列照常出圖:字串 `opt` 自行繪圖或自行填入容器、圖表畫了一部分才失敗(如 `formatter` 拋錯)、容器已被移除。只在容器之外放內容而沒有圖表者視為沒有畫出。
- 作法:由 `genPageWait` 產生交給 w-html2png 之 `funPageWait`(以文字交付,不受打包改寫);使用端自給 `whOpt.funPageWait` 者於其回報完成後才檢查;非同步函數於其結束時一律檢查(Playwright 不看其值,結束即截圖)。w-html2png 對外只給固定訊息,原錯誤只交 `funLog`,故另包一層 `funLog` 認出該錯誤;使用端之 `funLog`、`logDetail`、`debug` 之輸出照舊。只有最後一次嘗試因此而失敗者才改以固定之 Error,其餘失敗(逾時、截圖失敗、`rejectOnPageError` 之頁面錯誤)原樣交出。
- 刻意不採 `rejectOnPageError`:頁面有錯誤而圖已畫出者(使用端之附加腳本拋錯等)會由成功變成失敗。
- 站點:`src/WHc2png.mjs` 之 `genPageWait`、`MARK_NO_CHART`、`MSG_OPT_DRAW` 與主流程末段。
- 測試:`test/unit-WHc2pngInput.test.mjs`(以假頁面驗判定之各種形狀、各次嘗試之先後、使用端之 `funPageWait` 與紀錄)、`test/unit-WHc2pngDraw.test.mjs`(真瀏覽器)、`test/api-WHc2pngServerGate.test.mjs`(Server 之回覆);成功路徑一律斷言非空白(R6)。

### R12 Server 請求端 `whOpt` 白名單(裁示 D-11①)

- 規則:請求端 `whOpt` 只採白名單鍵 `mode`、`scriptsHead`、`stylesHead`、`execJsHead`、`execJsPost`;其餘(含 `executablePath`、`modeHeadless`、`retry`、`timeout`〔R18〕、`writeError`、`fdHtml`、`fdErr`、`fdPng`、`fdProfile`、`funGetUrl`、`funPageWait`)一律忽略,於 log 與回應之 `ignoredWhOpt` 註明(成功者於最外層;失敗者於 `data`,2026-12-25 起;紀錄之格式與上限見 R26)。涉及路徑、行程、寫檔之設定只能由伺服器端建構參數 `opt.whOpt` 提供;請求端白名單鍵覆蓋伺服器端同名鍵。
- `mode`(2026-12-30 起):請求端之值恰為 `'single'` 或 `'alive'` 才採用,其餘(空字串、`null`、數字、大小寫不符、前後帶空白、其他文字)視為未給,沿用伺服器端之設定;伺服器端未給或無效者為 `'alive'`。測試:`test/api-WHc2pngServerGate.test.mjs`(伺服器端六種 × 請求端十二種)。
- 站點:`src/WHc2pngServer.mjs`。
- 2026-12-11(第 1056 項,HC6):伺服器端 `opt.whOpt` 改以 `getOptReader` 讀取,只讀 `opt` 之自有屬性(R23);被忽略之鍵於 log 前去控制字元(R26)。2026-12-23(第 1499 項)起為嚴格鍵,給了而非可讀取之一般物件即同步拋錯,並於啟動時取副本(R23)。
- 測試:`test/api-WHc2pngServerSecurity.test.mjs`(請求端給 `executablePath` 不採用、給 `writeError`+`fdErr` 不寫檔、回應列出被忽略之鍵;伺服器端 `whOpt` 生效);`test/api-WHc2pngServerOpt.test.mjs`(`Object.prototype` 上之 `whOpt` 不被讀取)。

### R13 Server `host` 預設 `'localhost'`(裁示 D-11②)

- 規則:未給 `opt.host` 時綁 `'localhost'`;給則從之。
- 測試:`test/api-WHc2pngServerSecurity.test.mjs`(listener 位址為 loopback;以本機非 loopback 位址連線被拒,無此位址時略過該子斷言並註明)。

### R14 Server 允許之來源由 `allowedOrigins` 決定,給了而無效即拒絕啟動(裁示 D-11③;2026-12-23,主控排程第 1499 項;2026-12-25 改寫,Gitea #1531)

- 規則:
  1. 允許之網頁來源只由 `opt.allowedOrigins` 決定:沒有此鍵或為 `null` 時為 `'*'`(允許任意來源,維持現行);給陣列者只允許所列者,`[]` 不允許任何帶 Origin 之請求。不允許者由關卡回 403 `badOrigin` 且不出圖(不只是不帶 CORS 標頭);沒有 Origin 標頭之請求不受限。
  2. `allowedOrigins` 為安全相關之鍵,給了而無效即**同步**拋錯(不含值),不改用最寬之預設;**有自有鍵而其值為 `undefined`** 者亦同(來源清單之變數未定義時,不可變成允許任意來源)。`rd.strict` 把 `undefined` 當成未給,故於其後以 `hasOwnProperty` 補判(R35)。
  3. `opt.cors` 只收 origin 以外之 Hapi cors 設定(`credentials`、`maxAge`、`additionalHeaders`、`additionalExposedHeaders` 等),未給、`null`、`{}` 取 Hapi 之預設。給了而非一般物件(含布林)、含 `origin` 鍵(不論其值)、Hapi 不接受其內容、讀取即拋錯者,同步拋 `Error('invalid opt.cors: must be Hapi cors settings without origin, use opt.allowedOrigins')`。內容以一個不啟動之 `Hapi.server({ routes: { cors } })` 檢查,並於檢測當下取副本。
  4. `allowedOrigins` 所列者須與 `new URL(v).origin` 逐字相同(http、https 來源即小寫主機、不寫預設埠、無結尾斜線);`null` 與自訂協定(桌面或行動殼層)不可列入,改用 `'*'` 並設 `token` 或 `verify`。格式由關卡判定,本套件不繞過;支援自訂協定屬 w-serv-gate 之擴充(`sgud/feedback/feedback.md` #15)。
  5. `opt.cors` 之設定只作用於本套件之路由;使用端以 `server.app.gate.route` 自加之路由只受 `allowedOrigins` 約束,其餘 cors 設定須於該路由自寫 `options.cors`。
- 已廢(1.1.87 以前):`opt.cors` 收布林或含 `origin` 之物件、`cors: false` 不允許跨來源、Hapi 拒收其內容時非同步 reject。原「刻意不套」(未列 `origin` 而有其他鍵之物件允許任意來源)隨之消滅:來源一律由 `allowedOrigins` 決定。
- 測試:`test/api-WHc2pngServerStart.test.mjs`(無效之 `cors` 逐一同步拋錯且埠未被監聽、`allowedOrigins` 為 `undefined`、有效值之狀態碼與回應標頭正反對照);`test/api-WHc2pngServerGate.test.mjs`(`allowedOrigins` 之各無效值、`null` 與沒有該鍵、清單外 403 且不出圖、預檢、`cors` 之各標頭全文);`test/api-WHc2pngServerOpt.test.mjs`、`test/api-WHc2pngServerSecurity.test.mjs`(預設允許、空清單 403 且不帶 `access-control-allow-origin`;以無效之 `opt` 使其不需出圖即回應)。

### R15 README 載明 Server 之安全前提(裁示 D-11④)

- 規則:README 載明字串 opt 於 `--no-sandbox` 之 Chrome 執行任意 JS 屬功能固有、Server 應只綁本機或設驗證並置於閘道之後、未設驗證時任何能連線者皆可使用、允許之來源、請求端 `whOpt` 白名單、各上限(本體大小、同時出圖數、等候數、等候時間)及其作用。
- 站點:`README.md`、`src/WHc2pngServer.mjs` JSDoc。

### R16 測試執行方式(裁示 D-3)

- 規則:`package.json` 之 test 為 `mocha --parallel "test/*.test.mjs" --timeout 180000`(w-html2png 1.0.54 已修跨行程首次下載撞檔,2026-10-16 改回並連跑 2 次 33 passing)。
- 測試檔一律 `test/*.test.mjs` 並以 `unit-`/`api-` 前綴分層(裁示 D-6);輔助工具放 `test/tools/`;暫存放 `test/_tmp/<案名>/` 並於 `after` 清除;埠沿用 9021,新增 9022–9049(各檔之埠見 §2)。
- 2026-10-31(w-html2png 1.0.57、wsemi 1.9.33 後):全套 `npm test` 37 passing(33 + R17 新增 4)。
- 2026-11-02(toolg 改回 dspec 標準寫法、測試改以副本並指定 cwd 執行 toolg 腳本後):全套 38 passing(`unit-buildScript` 5→4、`unit-dist` 7→9、其餘不變)。
- 2026-11-03(w-html2png 1.0.65、R18 新增 6 案後):全套 44 passing(`unit-whOptTimeout` 4、`api-WHc2pngServerSecurity` +2;埠新增 9027、9028)。
- 2026-11-25(主控排程第 632 項、R19 後):`wsemi` 升 `^1.9.75`;新增 `test/unit-chromeAcquire.test.mjs` 29 案;清空 `bin-cache` 後 `npm test`(平行)73 passing;`scripts.test` 不改(固定寫法,不靠 `--require` 全域前置)。
- 2026-11-25(主控排程第 633 項、R19 修訂後;相依 `w-html2png` 1.0.95、`wsemi` 1.9.76):移除 `test/tools/chromeExe.mjs` 之 seed 步驟,取得只經公開入口;預算改呼叫 `fsEnsureBinsBudget`;`unit-chromeAcquire` 29→35 案(新增 `test/tools/childAcquire.mjs` 子行程工具);清空 `bin-cache` 後 `npm test`(平行)79 passing,1 個行程下載 8 檔、其餘行程 `lock-wait` 皆 `end hit:true`。`src/` 0 行改動、`scripts.test` 不改。

### R17 對 w-html2png 一律走公開入口(2026-10-31,主控排程第 182 項)

- 規則:本套件之 `src/`、`test/`(不含 `test/_tmp/`)、`toolg/`、根目錄腳本對 w-html2png 之匯入只用公開入口 `'w-html2png'`(其 main 為 CJS dist),不得深層匯入其 `src/`、`dist/` 內檔(例如 1.0.57 已移除之 `w-html2png/src/autoDownloadFiles.mjs`)。需要自帶 chrome.exe 路徑者經 `WHtml2png.ensureBins()`,取組 chrome 內符合 `portable/App/Chrome-bin/<版本>/chrome.exe` 之唯一一筆(版本不寫死;組根層之 `Chrome-bin/chrome.exe` 為啟動器,不取),單一定義於 `test/tools/chromeExe.mjs`(`getChromeExe(ctx)`、`getChromeInfo(ctx)`;取得之時限、集中與跨程序只下載一次見 R19)。R19 之預算以 wsemi 之 `fsEnsureBinsBudget` 讀 w-html2png 之清單**資料檔** `bin/manifest.json`,不是匯入其 `src/`、`dist/` 程式,不違本條;測試中取其套件根不得寫 `'w-html2png/<子路徑>'` 字樣(本條之掃描器會判為深層匯入),改自公開入口之主檔位置推得。
- 理由:深層路徑不屬 w-html2png 之公開契約,上游整理即壞。實例:1.0.57 移除 `autoDownloadFiles.mjs` 後,`unit-dist`、`unit-hcResolve`、`api-WHc2pngServerSecurity` 三檔之 `before` hook 全拋 `ERR_MODULE_NOT_FOUND`,三檔之全部案例未執行(修前 0 passing / 3 failing)。
- 盤點:Grep `['"`]w-html2png/` 於 `src/ test/ toolg/` 與根目錄 `*.mjs`(0 筆為已套);已由 `test/unit-publicEntry.test.mjs` 自動盤點。
- 範圍:只含 w-html2png。`wsemi/src/*.mjs`、`w-package-tools/src/*.mjs` 之逐檔匯入(`src/` 10 處、`toolg/` 6 處)為既有慣用法,本輪未改亦未盤點其公開契約。
- 測試:`test/unit-publicEntry.test.mjs`(掃描器以 fixture 驗正反例、實際檔案 0 筆、公開入口提供 `ensureBins`、取得之 chrome.exe 為組內帶版本者);`unit-dist`、`unit-hcResolve`、`api-WHc2pngServerSecurity` 之 `before` 經 `getChromeExe`。

### R18 `whOpt` 整包轉傳至 w-html2png;`timeout`/`onTrace` 為轉傳鍵,`timeout` 不在 Server 請求端白名單(2026-11-03,Gitea #61;w-html2png 1.0.65 起)

- 規則:
  1. `WHc2png` 對 `whOpt` 不挑選、不改寫、不加預設值,除自行擴充之 `execJsHead`/`execJsPost` 外整包傳給 `WHtml2png`(單一呼叫處);故 w-html2png 新增之選項(1.0.65 起 `opt.timeout`〔每次嘗試之允許時長,毫秒〕、`opt.onTrace`〔觀察回調〕)不必改程式即生效。語意以 w-html2png 之說明為準,本套件 JSDoc/README 只轉述並指向之,不另立語意。
  2. 轉傳須有測試守住,且以「值確實到達 w-html2png」為斷言(經 `onTrace` 之 `attempt` 事件的 `timeout` 欄位),不以耗時或出圖結果推斷:`timeout: 60000` 時被轉傳與被丟棄皆正常回圖,單看結果分辨不出。未給時 `attempt.timeout` 為 `null`(`WHc2png` 不得自行加入預設時限)。服務另有規定:`WHc2pngServer` 於伺服器端 `opt.whOpt.timeout` 未給或無效時,對其副本補 60000(R33,2026-12-25 起),補值只在服務。
  3. Server 請求端白名單(R12)**不含** `timeout`:逾時會關閉乃至強制結束該次所用之瀏覽器,服務預設為跨 request 共用之 alive 常駐瀏覽器,關閉時並發中之其他 request 會失敗(w-html2png README〈單次出圖之允許時長〉瀏覽器層),屬行程類設定(同 `retry`、`executablePath`);若開放,請求端可給極大值取消伺服器端之時限,或給極小值使共用瀏覽器反覆被關閉。只能由伺服器端 `opt.whOpt.timeout` 提供;請求端給了被忽略並列入 `ignoredWhOpt`,雙向皆測(不得放寬亦不得收緊伺服器端之值)。`onTrace` 為函數,無法經 JSON/JSON5 傳入,亦不在白名單。
- 站點:`src/WHc2png.mjs:462`(轉傳呼叫處)、`:171-172`(JSDoc);`src/WHc2pngServer.mjs:23`(白名單,上方註解載明 `timeout` 不在列之理由)、JSDoc 兩處。`whOpt` 本身須為一般物件,見 R27。
- 盤點:Grep `await WHtml2png\(` 於 `src/`(1 筆,第 5 參數為整包 `whOpt`);Grep `keysWhOptReq =` 於 `src/WHc2pngServer.mjs`(不含 `timeout`、`onTrace`)。
- 測試:`test/unit-whOptTimeout.test.mjs`(#61 第 2 節兩項、single 模式、未給時 `attempt.timeout===null`)、`test/api-WHc2pngServerSecurity.test.mjs`(請求端 `timeout` 既不能放寬〔伺服器端 1ms、請求端 60000 → 仍逾時〕也不能收緊〔伺服器端 60000、請求端 1 → 仍回圖〕,皆列入 `ignoredWhOpt`)。輔助 `test/tools/trace.mjs`(`makeTrace`:收集 `onTrace` 事件與 `wait(type, n)` 事件同步)。
- 變異(2026-11-03,於副本,全數被擊殺):轉傳前刪 `timeout`、改鍵名、乘 2、刪 `onTrace`、未給時加預設時限、Server 白名單加 `timeout`、Server 丟棄伺服器端 `timeout`。
- 依賴:`package.json` 之 `w-html2png` 須 ≥ 1.0.65(`^1.0.65`)。

### R19 測試取得內附執行檔(w-html2png 自帶 Chrome,檔案組約 402 MB):集中取得、取得處時限對齊下載預算、跨程序只下載一次(2026-11-25,主控排程第 632 項;全域技能 role-coder-for-test §5.3)

- 起因:2026-11-24 依賴升版使 `node_modules/w-html2png/bin-cache` 清空,`mocha --parallel`(9 檔)中 8 檔各自取 Chrome(5 處 `before`、1 處 `it`、3 檔未給 `executablePath` 而於出圖時隱式取得),各自下載、互搶頻寬,7 案逾 180 秒。
- 規則:
  1. **集中**:唯一取得點為 `test/tools/chromeExe.mjs`;其他測試檔與 `test/tools/` 其他檔不得呼叫 `WHtml2png.ensureBins(` 或 `fsEnsureBins(`;`chromeExe.mjs` 自身只有一處 `WHtml2png.ensureBins(`、不匯入不呼叫 `fsEnsureBins`(無 seed;皆由 `unit-chromeAcquire` 守門)。
  2. **逐點接線**:凡使用 Chrome 之測試檔(出圖入口 `WHc2png(`/`WHc2pngServer(`、子行程出圖 `fpChildDraw`/`fpChildDual`,含**未給 `executablePath` 而隱式取得者**)於 `before` hook 內 `await getChromeExe(this)`(或 `getChromeInfo(this)`),先於任何使用;不得在 `it` 內取得。漏傳 `this` 即拋錯(`applyChromeBudget` 斷言 ctx 為 mocha 上下文,所有平台皆驗)。
  3. **取得處時限=下載預算**:`getChromeExe(ctx)` 以 `ctx.timeout(CHROME_BUDGET_MS)` 覆寫該 hook 之時限(不沿用 `--timeout 180000`);`CHROME_BUDGET_MS = fsEnsureBinsBudget(w-html2png 之 bin/manifest.json, { ...CHROME_ACQUIRE_OPT, pkgRoot, concurrent: true })`(`chromeBudgetMs(manifest, opt)`):**不自寫算式**,`fsEnsureBinsBudget`(`concurrent` 須 wsemi ≥ 1.9.78)與跨程序鎖之持有/等候上限同一算式(含下載次數、解壓批數、鏡像與離線之加減,隨 wsemi 內部值與環境變數 `W_BIN_MIRROR`/`W_BIN_OFFLINE` 同步);並行時等候者最壞先等他方一個預算、他方失敗才自行取得,此一加倍由 `concurrent: true` 計入,**不自乘**(規格 E5-3)。實值(無鏡像、預設 `totalMs`)單一預算 6,070,000 ms、兩倍 12,140,000 ms(約 3.4 小時,為最壞上限,正常取得約 30~50 秒)。**預算與取得同一份選項**:`CHROME_ACQUIRE_OPT`(現為空物件)同時展開於預算與 `ensureBins` 之呼叫,取得端不得另加影響預算之鍵(`totalMs`、`stallMs`、`names`、`mirror`、`offline`);**傳給下載之每檔上限不短於 wsemi 預設**(故不給 `totalMs`,以其預設 600000 為準;舊值 300000 較短,已移除)。其餘案只用已備妥之路徑。`unit-chromeAcquire` 以合成清單驗證「函數 × 倍數」與選項傳遞、以實清單(另一輸入形式)獨立求得核對 `CHROME_BUDGET_MS`、以預算比較驗證每檔上限不短於預設;清單變動時預算自動隨之,不需重估常數。
  4. **跨程序只下載一次**:**只經公開入口** `WHtml2png.ensureBins()`(`ensureChromeBins` 即其一行轉呼叫,選項原樣傳入、結果與錯誤原樣回傳;**無 seed 步驟**,`chromeExe.mjs` 不匯入亦不呼叫 `fsEnsureBins`,只匯入預算函數 `fsEnsureBinsBudget`)。鎖來自公開入口所執行之取得函式:w-html2png 之 `dist`(其 `main`)內嵌打包 wsemi 之 `fsEnsureBins`,**1.0.95 起以 wsemi 1.9.76 建置而帶跨程序鎖**(`dist` 內有 `lock-wait`;同一快取資料夾同一取得單位只下載一次,他方等候後讀快取)。**前提由測試守門**:`unit-chromeAcquire` 斷言其 `main` 含 `lock-wait`(1.0.94 之 `dist` 無,該斷言對它轉紅)——升本套件之 wsemi 不會使其內部取得帶鎖,擁有者套件之 `dist` 不帶鎖時平行取得各自下載而全套仍綠(1.0.94 實測:6 個行程各下載 8 檔共 48 次)。`package.json` 宣告 `wsemi ^1.9.76`(預算函數自 1.9.76 起提供)、`w-html2png ^1.0.95`。
  5. **驗收以事件為準,不以耗時**:環境變數 `W_HC2PNG_CHROME_TRACE=<檔>` 時,`chromeExe.mjs` 將取得時之 `onTrace`/`onProgress` 事件逐列(JSON,含 pid)附加於該檔;`node test/tools/chromeTrace.mjs <檔>` 判讀(離開碼 0=只下載一次、1=違反、2=無事件):`download` 事件只出現於單一 pid、同一檔不重複、`publish` placed/replaced 至多 1 次、無 `lock-wait` timeout、無 `settle ok=false`。`unit-chromeAcquire` 之「concurrent acquisition」另以 3 個真實子行程(`test/tools/childAcquire.mjs`,經共用工具之公開入口取得並收集事件)並行取得,以 `judgeTrace` 判讀該 3 行程之事件(快取為空時由其中一方下載一次、其餘等候;已備妥時無下載),其事件亦照常寫入驗收事件檔。
  6. 不靠 `--require` 之全域前置、不改 `scripts.test`(固定寫法)。
- 驗收(重跑):清空 `node_modules/w-html2png/bin-cache`(先確認其下無目錄連結)→ `W_HC2PNG_CHROME_TRACE=./tmp/x.jsonl npm test` 全綠 → `node test/tools/chromeTrace.mjs ./tmp/x.jsonl` 為 ok;另清空後單檔 `npx mocha --no-parallel test/unit-inject.test.mjs --timeout 180000`(隱式取得者)、`test/unit-hcResolve.test.mjs`(明給者)與 `test/unit-chromeAcquire.test.mjs`(3 個並行子行程)各一次。修前紅之重現(第 632 項):舊測試於清空快取後 `npx mocha --parallel "test/*.test.mjs" --timeout 60000`(縮小時限)為 20 passing / 7 failing;同指令於修後(當時 70 passing,新增案至 73)0 failing。第 633 項(移除 seed):新測試對改前之測試端程式碼(以新名稱表達改前行為之墊片)4 案轉紅(無 seed、倍數、實清單預算、每檔上限);鎖之存在與並行只下載一次兩類案對改前不能轉紅(改前由 seed 取得鎖,行為相同),以對 w-html2png 1.0.94 之 `dist` 之變異證明鑑別力(見〈變異〉)。2026-11-25 實測(清空快取後):`npm test` 79 passing,事件檔 1 個行程 `download` 8 次、`publish placed` 1 次、8 個行程 `lock-wait start`/`end hit:true`,判讀離開碼 0;三個單檔皆各 1 行程下載 8 次。
- 站點全集(2026-11-25):`rg` 或 Grep `await getChrome(Exe|Info)\(this\)` 於 `test/*.test.mjs` 命中 8 檔(見 §2.1 R19 列;2026-12-11 起 10 檔,新增 `unit-WHc2pngOpt`、`api-WHc2pngServerOpt`;2026-12-23 起 11 檔,新增 `api-WHc2pngServerStart`;2026-12-30 起 12 檔,新增 `unit-WHc2pngDraw`;以檔案為單位搜尋時另命中 `unit-chromeAcquire`,為其自測用之字串),`unit-buildScript`、`unit-WHc2pngInput`、`api-WHc2pngServerGate`、`api-WHc2pngServerLimit`(以替身代 w-html2png)、`api-WHc2pngServerPath`(只送不出圖之請求)不用 Chrome;全集由 `unit-chromeAcquire` 之「wiring」案自動自檔案系統取得並逐檔斷言。
- 已知限制:①環境變數 `W_BIN_MIRROR` 設定時 `fsEnsureBinsBudget` 隨之放大(每個來源先試鏡像;實清單單一預算 75,070,000 ms、兩倍 150,140,000 ms 約 41.7 小時,仍小於 mocha 計時器上限 2^31-1),此為預算函數之正確行為,hook 時限只是上限;②`lock-skip`(無法建立鎖而不加鎖取得)時判讀器判違反;③`unit-dist`/`unit-hcResolve` 之出圖子行程未給 `executablePath` 時於子行程內隱式取得(快取命中只校驗,不下載;其事件不入記錄);④事件檔只附加不清,驗收前先刪除;⑤接線掃描為正規式(去註解後),不判「是否涵蓋全部 `it`」之執行順序,執行順序由清空快取之實跑驗收;⑥「concurrent acquisition」於快取已備妥時只證明無下載與完整檔案組(無法證明鎖),鎖之實證靠 `main` 含 `lock-wait` 之守門與清空快取之驗收;⑦`unit-chromeAcquire` 之子行程經共用工具取得,該檔不列入接線掃描(掃描器排除本檔),其取得放在該 describe 之 `before` 並以 `CHROME_BUDGET_MS` 為時限。
- 測試:`test/unit-chromeAcquire.test.mjs`(35 案:時限預算 7〔hook 時限、ctx 檢查、先設時限且只傳共用選項、預算 = 函數 × 倍數與選項傳遞、鏡像環境變數於呼叫當下讀取、實清單核對、每檔上限不短於預設且共用選項維持空物件〕、公開入口 6〔無 seed 且恰一處呼叫、選項與結果原樣、預設即真實公開入口且為同一選項物件、失敗原樣拋出〔含同步拋錯〕、`main` 含鎖、wsemi ≥ 1.9.76〕、並行取得 2〔3 個真實子行程之檔案組、事件判讀與 hook 時限〕、逐點接線與集中與掃描器自測 12、事件判讀與判讀 CLI 8);跑 Chrome 之 8 檔之 `before` 為真實接縫(不用替身)。輔助 `test/tools/childAcquire.mjs`(子行程:經共用工具取得並回報事件)。`test/tools/child.mjs` 之 `runNode` 起子行程補 `windowsHide: true`。
- 變異(2026-11-25,27 項全數被擊殺,腳本隨結案清除):移除或誤寫逐點呼叫(隱式與明給各站)、取得移入 `it`、測試檔直呼 `ensureBins`、時限改 180000、下載次數或解壓批數常數過小、不傳 `totalMs`、時限設在取得之後、略過 ctx 檢查、預算公式漏批數、事件 pid 被覆蓋、判讀器漏判多行程下載/無事件/`lock-skip`/未結束之行程、判讀 CLI 恆不輸出、seed 移除/順序顛倒/漏 `pkgRoot`/失敗被吞/清單路徑錯、wsemi 宣告低於 1.9.75、掃描器不去註解/漏匯入式/漏 `it.only` 等。存活之等價變異:判讀 CLI 之主模組判定改用未取 realpath 之 `argv[1]`(只在經目錄連結啟動時有別,本機無法在不建連結下重現,未驗)。
- 變異(2026-11-25,第 633 項,25 項全數被擊殺〔皆為斷言轉紅,非載入錯誤〕、對照組 35 passing,腳本隨結案清除):於副本逐項植入——重加 seed(匯入並呼叫 `fsEnsureBins`)、倍數改 1、預算漏乘倍數、預算漏傳選項(鏡像)、取得端另加 `totalMs`、共用選項設較短之 `totalMs` 或 `stallMs`、預算寫死 3,375,000、預算寫死無鏡像(不讀環境變數)、錯誤被吞、錯誤時重試、取得函數改回同步(同步拋錯逸出)、選項被複製、預設公開入口改傳改過之選項、公開入口多呼叫一次、時限設在取得之後、鎖判定器恆真、**對 w-html2png 1.0.94 之 `dist`(無 `lock-wait`)判鎖**、子行程不傳 trace 事件、子行程不收事件、子行程回報 0 檔、並行子行程數改 1、並行案 `before` 不設預算時限、子行程工具內呼叫 `fsEnsureBins`、不傳 `onProgress`。副本跑法與錨點規則見 `sgud/exp/experience.md`。

## 2. 測試檔對照

| 測試檔 | 層 | 對應規則 |
|---|---|---|
| `test/unit-WHc2png.test.mjs` | unit(原 `WHc2png.test.mjs`) | R6、R10、R11、R19(隱式取得者,`before` 備妥快取) |
| `test/api-WHc2pngServer.test.mjs` | api(原 `WHc2pngServer.test.mjs`,埠 9021) | R6、R10、R19(同上) |
| `test/unit-dist.test.mjs` | unit | R1、R2、R3、R4、R5、R9、R17、R19(`before` 取 chrome 路徑) |
| `test/unit-hcResolve.test.mjs` | unit | R4、R5、R17、R19(同上) |
| `test/unit-buildScript.test.mjs` | unit | R3(不用 Chrome) |
| `test/unit-inject.test.mjs` | unit | R7、R8、R19(隱式取得者) |
| `test/api-WHc2pngServerSecurity.test.mjs` | api(埠 9022–9028;真瀏覽器) | R12、R13、R14、R17、R19(`before` 取 chrome 路徑)、R18(請求端 `timeout` 不放寬亦不收緊,埠 9027、9028)、R33(預設之單次時限)、R34(出圖中停止服務) |
| `test/api-WHc2pngServerGate.test.mjs` | api(埠 9040–9044;src 副本搭配替身 w-html2png,不起瀏覽器,全平台) | R11、R12、R14、R23–R26、R29(`rulebook_input.md`)、R31、R35(`rulebook_server.md`) |
| `test/api-WHc2pngServerLimit.test.mjs` | api(埠 9046–9049;同上) | R32、R33、R34(`rulebook_server.md`) |
| `test/unit-WHc2pngOpt.test.mjs` | unit(真 Chrome,alive;非 Windows `skip`) | R20、R21、R22、R27、R28(`rulebook_input.md`)、R19(`before` 取得) |
| `test/unit-WHc2pngInput.test.mjs` | unit(src 副本搭配替身 w-html2png,不起瀏覽器,全平台) | R8、R11、R18(不代補 `timeout`)、R20、R21、R22、R27、R28(`rulebook_input.md`) |
| `test/unit-WHc2pngDraw.test.mjs` | unit(真 Chrome,alive;非 Windows `skip`) | R11、R19(`before` 取得) |
| `test/api-WHc2pngServerOpt.test.mjs` | api(埠 9029–9034;預設埠 8080 之案於 8080 被占用時略過) | R12、R14、R23、R24、R25、R26(`rulebook_input.md`)、R19(`before` 取得) |
| `test/api-WHc2pngServerStart.test.mjs` | api(埠 9035–9039) | R12、R14、R23、R29(`rulebook_input.md`)、R19(`before` 取得) |
| `test/api-WHc2pngServerPath.test.mjs` | api(埠 9045;伺服器起於子行程,以原始 socket 送請求,不起瀏覽器,全平台) | R30(`rulebook_input.md`)、R31(目標之主機與 Host 標頭不同者) |
| `test/unit-whOptTimeout.test.mjs` | unit(真 Chrome,Windows;非 Windows `skip`) | R18、R19 |
| `test/unit-publicEntry.test.mjs` | unit | R17、R19(巢狀 describe 之 `before` 取得) |
| `test/unit-chromeAcquire.test.mjs` | unit(以替身驗接線;「concurrent acquisition」以 3 個子行程經公開入口取得,快取已備妥時不下載) | R19(時限預算、無 seed 與公開入口、並行只下載一次、逐點接線、集中、事件判讀) |
| `test/tools/trace.mjs` | 輔助(非測試檔) | R18(`makeTrace`:`onTrace` 事件收集與事件同步) |
| `test/tools/chromeExe.mjs` | 輔助(非測試檔) | R17、R19(`getChromeExe(ctx)`/`getChromeInfo(ctx)`、`CHROME_BUDGET_MS`〔`chromeBudgetMs` = `fsEnsureBinsBudget` 以 `concurrent: true` 求得〕、`CHROME_ACQUIRE_OPT`、`ensureChromeBins`〔只經公開入口〕) |
| `test/tools/childAcquire.mjs` | 輔助(非測試檔;子行程) | R19(經共用工具取得並回報 `onTrace`/`onProgress` 事件,供 `unit-chromeAcquire` 並行取得案) |
| `test/tools/serverCopy.mjs` | 輔助(非測試檔) | R31–R35(`makeServerCopy`:src 副本與替身 w-html2png,出圖之開始與結束由測試控制,替身之 `close()` 使進行中之 `alive` 出圖失敗〔R34〕;另有請求、紀錄與主控台輸出之收集) |
| `test/tools/pageOpt.mjs` | 輔助(非測試檔) | R8(執行交給 w-html2png 之程式碼中宣告 `opt` 之部分,取得頁面內之 `opt`) |
| `test/tools/pageWait.mjs` | 輔助(非測試檔) | R11(以最小之假頁面執行交給 w-html2png 之 `funPageWait`;`failWait` 仿 w-html2png 之失敗回報) |
| `test/tools/childServer.mjs` | 輔助(非測試檔;子行程) | R30(以指定設定起動 `WHc2pngServer`,IPC 斷開即結束;只供不出圖之請求) |
| `test/tools/chromeTrace.mjs` | 輔助(非測試檔;CLI) | R19(`judgeTrace`:判讀 `W_HC2PNG_CHROME_TRACE` 事件檔是否只下載一次) |
| `test/tools/buildCopy.mjs` | 輔助(非測試檔) | R1、R2、R3、R5(`makeBuildCopy`/`runToolg`:副本並指定 cwd 執行 toolg 腳本,dspec 規則 4) |
| `test/tools/measureSize.mjs` | 輔助(非測試檔;CLI,只支援 Windows) | R20(尺寸上限之實測:出圖成敗、耗時、新起 chrome 之記憶體峰值;調整上限常數前重測) |

## 2.1 站點與判準(2026-10-14 run02 實作後)

| 規則 | 判準 | 站點 |
|---|---|---|
| R1 | 已套 | `src/WHc2png.mjs:13`(引 `w-html2png` main);`toolg/gDistRollup.mjs:19-23`(globals = fs/module/w-html2png)、`:24-28`(external) |
| R2 | 已套 | `toolg/gDistRollup.mjs:15` |
| R3 | 已套(依 dspec〈自有套件之發布與建置腳本〉規則 4) | `toolg/gDistRollup.mjs:33-36`(失敗 `process.exitCode = 1`);`toolg/cleanFolder.mjs:4-5`(直接呼叫 w-package-tools 之 `cleanFolder`) |
| R4 | 已套 | `src/WHc2png.mjs:18`(`createRequire(import.meta.url)`)、`:61-69`(延遲讀取並快取;讀取失敗之訊息見 R22)、`:362`(首次呼叫時取得);Grep 盤點僅命中 `:17` 之註解 |
| R5、R9 | 已套 | `test/unit-dist.test.mjs` |
| R6、R10 | 已套 | `test/tools/png.mjs`、`test/tools/assertChart.mjs`;各出圖案例首行 `if (!isWindows()) { this.skip() }` |
| R7 | 已套(執行碼 0 處);刻意不套:`src/WHc2png.mjs:188` 為 JSDoc 範例之 `h.replace('{b64}', b64)`(b64 不含 `$`,屬使用者端示範碼) | — |
| R8 | 已套 | `src/WHc2png.mjs:374-392` |
| R11 | 已套(2026-12-30) | `src/WHc2png.mjs` 之 `genPageWait` 與主流程末段(唯一之出圖站點);`src/WHc2pngServer.mjs` 依 `code` 分類 |
| R12 | 已套 | `src/WHc2pngServer.mjs:23`(白名單)、`:132-140`(伺服器端 whOpt,只讀 opt 之自有屬性,嚴格並取副本)、`:27`、`:235-251`(過濾與記錄;紀錄之格式見 R26)、`:253-254`、`:263-265`、`:274`(回應 `ignoredWhOpt`) |
| R13 | 已套 | `src/WHc2pngServer.mjs:129-130`、`:284` |
| R14 | 已套 | `src/WHc2pngServer.mjs:158`、`:161`、`:164-167`(`allowedOrigins`)、`:169-179`(`cors`)、`:194-195`(交給關卡)、`:310` |
| R15 | 已套 | `README.md`〈Server security notes〉;`src/WHc2pngServer.mjs` JSDoc |
| R16 | 已套 | `package.json:16` |
| R17 | 已套(對 w-html2png 之深層匯入 0 處) | `test/tools/chromeExe.mjs`(唯一取 chrome 路徑處,`import WHtml2png from 'w-html2png'`)、`test/unit-dist.test.mjs`、`test/unit-hcResolve.test.mjs`、`test/api-WHc2pngServerSecurity.test.mjs` 之 `before`;`src/WHc2png.mjs:13` |
| R18 | 已套 | `src/WHc2png.mjs:462`(整包轉傳)、`:171-172`(JSDoc);`src/WHc2pngServer.mjs:23`(白名單不含 `timeout`) |
| R31–R35 | 已套 | 見 `rulebook_server.md` 各條之站點 |
| R19 | 已套(使用 Chrome 之測試檔 12 檔皆於 `before` 取得 12/12,2026-12-11 第 1056 項新增 `unit-WHc2pngOpt`、`api-WHc2pngServerOpt` 二檔,2026-12-23 第 1499 項新增 `api-WHc2pngServerStart`,2026-12-30 新增 `unit-WHc2pngDraw`;`ensureBins(`/`fsEnsureBins(` 於 `chromeExe.mjs` 以外 0 處);刻意不套:`unit-buildScript`(不用 Chrome)、`unit-chromeAcquire`(以替身驗證接線;其子行程之取得經共用工具,不列入接線掃描) | 取得點 `test/tools/chromeExe.mjs:28`(`CHROME_ACQUIRE_OPT`)、`:32`(`chromeBudgetMs`)、`:53,:59`(`chromeBudgetNow`、`CHROME_BUDGET_MS`)、`:63`(`applyChromeBudget`)、`:103`(`ensureChromeBins`:只經公開入口)、`:110`(`acquireChrome`)、`:129,:140`(`getChromeInfo`/`getChromeExe`);呼叫點(皆 `before` 內,明給者置於 hook 首句):`test/unit-WHc2png.test.mjs:124`、`unit-inject.test.mjs:75`、`api-WHc2pngServer.test.mjs:85`(隱式者)、`api-WHc2pngServerSecurity.test.mjs:92`、`unit-dist.test.mjs:82`、`unit-hcResolve.test.mjs:46`、`unit-whOptTimeout.test.mjs:39`、`unit-publicEntry.test.mjs:91`、`unit-WHc2pngOpt.test.mjs:96`、`api-WHc2pngServerOpt.test.mjs:116`、`api-WHc2pngServerStart.test.mjs:135`、`unit-WHc2pngDraw.test.mjs:38`(後四者為隱式者)。盤點指令:Grep `await getChrome(Exe\|Info)\(this\)` 於 `test/*.test.mjs`;Grep `WHtml2png\s*\.\s*ensureBins\s*\(\|fsEnsureBins\s*\(` 於 `test/`(僅 `chromeExe.mjs` 與 `unit-chromeAcquire` 之說明字串) |

## 3. 已知限制(文件化)

- 只支援 Windows(w-html2png)。
- 預設 Chrome 之位置:w-html2png 1.0.57 起(未給 `whOpt.executablePath`)經 `WHtml2png.ensureBins()` 取得並快取於 `<w-html2png 套件根>/bin-cache/`(或 `W_BIN_CACHE`),與 cwd 無關;實測(2026-10-31):空 cwd 不給 `executablePath` 以 src 出圖成功、cwd 內未產生任何檔案(`tmp/hc2png/probe-cwd.mjs`,已清)。舊版(≤1.0.56)依 cwd 定位之限制已不存在。仍可明給 `whOpt.executablePath`(Server 則由伺服器端 `opt.whOpt` 提供)。
- R11 只判定有無畫出圖表,不判定圖之內容:圖表畫了一部分才失敗、數據皆無效而只有座標軸者,照常 resolve。要使頁面之任何錯誤皆為失敗者,由使用端給 `whOpt.rejectOnPageError: true`。
- 沒有畫出圖表者依 `whOpt.retry` 重試,w-html2png 於每次失敗後等 5 秒,預設(3 次)約 13 秒才 reject,Server 於其間占用一個出圖名額。要立即得知者給 `retry: 1`。
- w-html2png 1.0.57 README 載明內容逐字填入(含 `$&`、`$'`、`$$`);R8 之 `$` 跳脫(`$`)對頁面行為等價,未動。
- w-html2png 之 `dist` 內嵌打包 wsemi 之 `fsEnsureBins`,本套件升 wsemi 不影響其內部取得;平行測試之「只下載一次」由公開入口所執行之取得函式之鎖提供(w-html2png ≥ 1.0.95,以 wsemi 1.9.76 建置;1.0.94 無鎖,曾以測試端 seed 補足,2026-11-25 第 633 項已移除,R19 規則 4),`unit-chromeAcquire` 守門其 `main` 含 `lock-wait`。
- R2 之探針案有盲點:建置腳本若同時拿掉 `runin` 並把 `path` 列入 `external`,建置類案全綠(2026-12-09 變異實證)。R1 之外部模組集合案看不出多列之 `path`,因現行 src 不引用它。
- `test/tools/child.mjs` 之 `runNode` 於子行程 `exit` 事件即回傳已收之輸出,不等 `close`;依 Node 之事件順序,理論上可能漏收尾段而使「輸出不含某字樣」之斷言漏判。2026-12-09 實測 200 次(1 KB～1 MB,stdout/stderr)0 次漏收,未改。

## 4. 破壞性變更紀錄

- 2026-12-30(R8、R11、R12、R20、R21、R23、R24、R34 改寫;晚於 1.1.90):①沒有畫出圖表者由 resolve 空白圖改為 reject `E_INVALID_OPT`(Server 400 `invalidOpt`);②請求端 `mode` 只收恰為 `'single'`、`'alive'` 者,其餘沿用伺服器端之設定,伺服器端無效者為 `'alive'`(原為非字串與空字串一律 `'alive'`,其他文字為 `'single'`);③`width`、`height` 先取整再計像素總量,圖表容器亦用取整後之值;④`opt.whOpt` 之內層陣列於啟動時一併取副本;⑤同行程有多個服務時,由最後一個停止者關閉常駐瀏覽器;⑥只有型別標籤像陣列之 `execJsHead`、`execJsPost` 視為未給(原拋 `TypeError`)。①～⑤已寫入 README〈Breaking changes〉與 JSDoc。
- 2026-12-25(Gitea #1531,R14、R30 改寫,R12、R15、R18、R22、R23、R25–R29 同改,R31–R35 新增於 `rulebook_server.md`;晚於 1.1.87):Server 之請求一律經關卡(w-serv-gate)驗證、檢查來源與回覆失敗。①`opt.cors` 只收 `origin` 以外之設定,來源改由 `opt.allowedOrigins` 決定(其值為 `undefined` 者同步拋錯),不允許之來源得 403 而不執行,可列之來源須與 `new URL(v).origin` 逐字相同,無效之 `cors` 內容由 reject 改為同步拋錯而 `{}` 改為有效,`opt.cors` 不再及於使用端自加之路由;②失敗由 200 與 `{ err }` 改為 4xx、5xx 與 `{ err, code[, data] }`,出圖失敗之 `err` 固定為 `'can not generate png'`,`ignoredWhOpt` 於失敗時移至 `data`;③成功之內容型別由 `text/html` 改為 `application/json`;④本體上限改為預設 10 MB(`maxBytes`)、本體須為物件;⑤同時出圖數、等候數、等候時間皆有上限(`maxConcurrent`、`maxQueue`、`queueTimeoutMs`),逾者 503;⑥伺服器端未給 `whOpt.timeout` 時補 60000,整個請求 290 秒逾時;⑦`token`、`verify` 生效,皆未給時不驗證並於啟動時提示;⑧直接以 `server.route` 加入之路由得 403,且停止後再啟動時拋錯,改用 `server.app.gate.route`;⑨`server.stop()` 先等執行中之出圖完成才關閉瀏覽器;⑩紀錄之標籤與 `funLog` 之引數改為關卡之格式。`WHc2png` 自身之 reject 由字串改為帶 `code` 之 `Error`(`E_INVALID_WHOPT`、`E_INVALID_OPT`、`E_READ_HIGHCHARTS`;文字不變),無法序列化之 `opt` 改為固定訊息。逐項之前後對照與升級作法見 README〈Breaking changes〉。
- 2026-12-24(R30 新增;晚於 1.1.86):Server 對請求目標不含路徑者改回 400 與固定訊息,於查路由之前即回應;其他請求之處置不變。已寫入 README〈Breaking changes〉與 JSDoc。
- 2026-12-23(主控排程第 1499 項與第 1078 項,R14、R20、R23 改寫,R27–R29 新增;晚於 1.1.85):Server 之 `opt.cors` 給了而無效由「允許任意來源」改為同步拋錯(含 `{}`、`{ origin: undefined }`);`opt.whOpt` 給了而非可讀取之一般物件由靜默取 `{}`(類別實例則照用)改為同步拋錯,並於啟動時取副本;`WHc2png` 之 `whOpt` 給了而非一般物件由展開後忽略改為 reject 固定字串;`opt` 接受 `{}`,訊息由 `'opt is not an effective object or string'` 改為 `'invalid opt: must be an object or a non-empty string of JavaScript code'`;`width`、`height` 之下界由大於 0 改為 1;Server 啟動失敗之訊息改為固定(系統錯誤碼於 `err.code`)。已寫入 README〈Breaking changes〉與 JSDoc。
- 2026-12-11(主控排程第 1056 項,R20–R26 見 `rulebook_input.md`):WHc2png 之 `width`、`height`、`scale` 給了而無效(含不大於 0、超過上限 20000/20000/10)不再 reject(移除 `'width is not a number'`、`'width <= 0'` 等,height、scale 同),改取預設 700/400/3;輸出像素總量超過 64000000 時三者皆取預設;讀 highcharts 失敗之訊息改為固定 `'can not read highcharts'`;`execJsHead`/`execJsPost` 非字串非陣列改視為未給(原拋 `TypeError`)。WHc2pngServer:`opt.port` 給了而非 1～65535 之整數(含 0)改為同步拋錯(原退回 8080、隨機埠或被轉換);`opt` 給了而非一般物件改為同步拋錯,且只讀自有屬性;請求未帶尺寸改以預設出圖(原回 `'width is not a number'`);JSON5 解析失敗改回固定訊息;回應之 `err` 不再帶 `'Error: '` 等前綴。已寫入 README〈Breaking changes〉與 JSDoc。
- 2026-10-31(主控排程第 182 項):相依升至 `w-html2png` ^1.0.57、`wsemi` ^1.9.33(不保留舊版相容)。w-html2png 1.0.57 之變更波及本套件:自帶 Chrome 改經 `ensureBins()` 取得並快取於 `bin-cache/`(與 cwd 無關)、移除 `W_HTML2PNG_CHROME_DIR`/`W_HTML2PNG_SKIP_DOWNLOAD`(改 `W_BIN_CACHE`/`W_BIN_MIRROR`/`W_BIN_OFFLINE`)、取不到 Chrome 時 reject `[錯誤碼] 說明`、移除深層匯入點 `src/autoDownloadFiles.mjs`(R17)。w-hc2png 之公開 API(`WHc2png`、`WHc2pngServer`)未變;已寫入 README〈Breaking changes〉。
- 2026-10-14(run02):Server 請求端 `whOpt` 改白名單(R12);Server 預設只綁本機(R13);highcharts 改用本套件宣告之版本(不再讀 cwd 根目錄之 highcharts,R4);同行程與使用者自引之 w-html2png(main)共用常駐瀏覽器(R1/R9)。
