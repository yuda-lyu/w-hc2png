# 規則帳本:轉圖服務之白名單、來源、驗證、名額、時限、停止與紀錄(R12–R15、R31–R35、R37、R38)

本檔為 `rulebook.md` 之分檔(2026-12-25 起,Gitea #1531),載 `WHc2pngServer` 之服務行為類規則;`opt` 各鍵與請求各欄之檢測見 `rulebook_input.md`;白名單、綁定位址、允許來源與 README 之安全前提(R12–R15)原在 `rulebook.md`,2026-12-31 搬入。判準用語同 `rulebook.md` §0(已套/未套/刻意不套)。

依據:主控之跨套件規格〈服務端之檢測原則〉(對外服務須能驗證、每個服務只有一個錯誤出口、不使請求懸置、上限不可關閉)與〈輸入參數之檢測機制〉。

### R12 Server 請求端 `whOpt` 白名單(裁示 D-11①)

- 規則:請求端 `whOpt` 只採白名單鍵 `mode`、`scriptsHead`、`stylesHead`、`execJsHead`、`execJsPost`;其餘(含 `executablePath`、`modeHeadless`、`retry`、`timeout`〔R18〕、`writeError`、`fdHtml`、`fdErr`、`fdPng`、`fdProfile`、`funGetUrl`、`funPageWait`、`funRetry`〔R11〕、`funLog`、`logDetail`〔R37〕)一律忽略,於 log 與回應之 `ignoredWhOpt` 註明(成功者於最外層;失敗者於 `data`,2026-12-25 起;紀錄之格式與上限見 R26)。涉及路徑、行程、寫檔之設定只能由伺服器端建構參數 `opt.whOpt` 提供;請求端白名單鍵覆蓋伺服器端同名鍵。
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
  4. `allowedOrigins` 所列者須為下列兩種之一,格式由關卡判定(w-serv-gate 1.0.7),本套件不另判;`null` 不可列入,改用 `'*'` 並設 `token` 或 `verify`。
     - 與 `new URL(v).origin` 逐字相同者(http、https 來源即小寫主機、不寫預設埠、無結尾斜線)。
     - 桌面或行動殼層之自訂協定來源(如 `app://main`、`capacitor://localhost`,2026-12-31 核對):小寫之協定與主機,可帶埠,不含路徑與結尾斜線;請求所帶之 Origin 逐字相符才通過。
     - 不可列入而啟動即拋錯者:`null`、`file://`、大寫、帶路徑或結尾斜線、http 與 https 寫出預設埠、含 `*` 者。
  5. `opt.cors` 之設定只作用於本套件之路由;使用端以 `server.app.gate.route` 自加之路由只受 `allowedOrigins` 約束,其餘 cors 設定須於該路由自寫 `options.cors`。
- 已廢(1.1.87 以前):`opt.cors` 收布林或含 `origin` 之物件、`cors: false` 不允許跨來源、Hapi 拒收其內容時非同步 reject。原「刻意不套」(未列 `origin` 而有其他鍵之物件允許任意來源)隨之消滅:來源一律由 `allowedOrigins` 決定。
- 測試:`test/api-WHc2pngServerStart.test.mjs`(無效之 `cors` 逐一同步拋錯且埠未被監聽、`allowedOrigins` 為 `undefined`、有效值之狀態碼與回應標頭正反對照);`test/api-WHc2pngServerGate.test.mjs`(`allowedOrigins` 之各無效值、`null` 與沒有該鍵、清單外 403 且不出圖、自訂協定之來源、預檢、`cors` 之各標頭全文);`test/api-WHc2pngServerOpt.test.mjs`、`test/api-WHc2pngServerSecurity.test.mjs`(預設允許、空清單 403 且不帶 `access-control-allow-origin`;以無效之 `opt` 使其不需出圖即回應)。

### R15 README 載明 Server 之安全前提(裁示 D-11④)

- 規則:README 載明字串 opt 於 `--no-sandbox` 之 Chrome 執行任意 JS 屬功能固有、Server 應只綁本機或設驗證並置於閘道之後、未設驗證時任何能連線者皆可使用、允許之來源、請求端 `whOpt` 白名單、各上限(本體大小、同時出圖數、等候數、等候時間)及其作用。
- 站點:`README.md`、`src/WHc2pngServer.mjs` JSDoc。

### R31 請求一律經關卡,失敗只由關卡回覆與記錄

- 規則:
  1. `WHc2pngServer` 以 `createServGate` 建立關卡,於註冊任何路由之前 `gate.attach(server)`;路由一律以 `gate.route` 註冊並宣告 `gate` 種類(出圖之路由為 `'login'`),不得以 `server.route` 註冊。使用端自加之路由經 `server.app.gate.route`,直接以 `server.route` 加入者由關卡回 403(`undeclared`),且停止後再次 `server.start()` 由關卡拋錯。
  2. 使用端以 `server.app.gate.route` 一次給多條而中途失敗者,失敗之前各條已可使用(關卡之行為,README 載明重送時只送其餘各條)。匯入寫 `w-serv-gate/src/createServGate.mjs`(同 wsemi 之逐檔匯入慣例),不自寫驗證、來源檢查、主機檢查、狀態碼對照與錯誤本文。
  3. 處理函數成功時回傳物件,失敗一律 `throw gate.genFail(code, 狀態碼, 固定訊息, { data, cause })`;不自行組失敗回覆,不自行輸出失敗紀錄。例外之原文只放 `cause`,由關卡依 `opt.logDetail`、`opt.funLog` 決定是否輸出;回覆之 `err` 恆為固定訊息。
  4. 出圖失敗之分類只看 `Error` 自有之 `code`:`E_INVALID_OPT` 為 400 `invalidOpt`(訊息為本套件之固定訊息;含沒有畫出圖表者,R11),其餘為 500 `drawFailed`。不得以訊息文字判斷(w-html2png 之訊息可能以 `invalid opt` 起首)。
  5. `token`、`verify` 皆未給時以 `usePublic: true` 建立關卡(不驗證),由關卡於啟動時輸出提示;驗證與來源檢查先於讀取請求本體,未通過者不出圖。
  6. 固定形狀之失敗只及於進到服務之請求:HTTP 語法不合、HTTP/1.1 而沒有 Host 標頭、標頭過長、Expect 標頭之值不認得者,由 Node 直接回 400 或 417,沒有 JSON 本文,也沒有紀錄。README 與 JSDoc 載明此範圍,不寫成每個失敗皆為 `{ err, code }`。
- 錯誤鍵全集與狀態碼:見 `src/WHc2pngServer.mjs` 之 JSDoc 與 README〈Example for Server〉之對照表,兩處須一致。
- 站點:`src/WHc2pngServer.mjs:198-210`(建立)、`:300-325`(接上與註冊)、`:328`(`server.app.gate`)、`:221`、`:234`、`:271`、`:273`(`genFail` 四處)。
- 盤點:Grep `server\.route\(` 於 `src/`(0 筆);Grep `gate\.route\(` 於 `src/WHc2pngServer.mjs`(程式碼 1 筆);Grep `return \{ err` 於 `src/`(0 筆);Grep `console\.` 於 `src/WHc2pngServer.mjs`(1 筆,啟動位址)。
- 測試:`test/api-WHc2pngServerGate.test.mjs`(提示與其輸出處、無效之安全鍵、路由對照表與 `server.table()` 全等、逐路由未帶權杖者 401、`verify` 之各種結果、未宣告之路由、來源與主機、壞本體與未知路徑之全文、出圖失敗之回覆與紀錄皆不含原文);`test/api-WHc2pngServerPath.test.mjs`(R30)。

### R32 出圖名額:同時出圖數、等候數、等候時間皆有上限

- 規則:每個請求經 `queue.run(req, fun)` 取得名額後才出圖;`maxConcurrent`(預設 2)為同時出圖數,`maxQueue`(預設 50)為等候數,已滿即 503 `busy`,`queueTimeoutMs`(預設 60000)內未開始者 503 `queueTimeout` 且不出圖。等候者依到達順序開始。給了而無效者取預設(R23),不會變成沒有上限。每個服務實例各自計數。
- 名額於出圖**結束**時才釋出(成功、失敗、同步拋錯皆同);請求端於出圖中離開或請求已逾時(R33)者,出圖照常跑完才釋出,否則實際同時出圖數會超過上限。
- 請求端於進入 `queue.run` 之前已離開者(本體收完而仍在解壓縮,或使用端自加之非同步擴充點期間),不占名額、不進等候、不出圖:其 `close` 事件已發生過而不會再觸發,故於 `run` 之開頭以 `res.destroyed` 判定,先於停止、名額與等候數之判定(在其後判定者會照樣出圖,或多記一則 `stopping`、`busy`)。HTTP/1.1 之回應物件於關閉當下同步設定 `destroyed` 與 `closed`,且前者不晚於後者,故只判前者。
- 請求端於等候中離開(回應物件之 `close` 事件)即讓出等候位置。兩種離開皆以 `null` 結束而**不拋錯**:已沒有可回覆之對象,拋錯者會被關卡記成伺服器端錯誤;離開之紀錄由關卡以 `aborted` 記一則。
- 不用 wsemi `pmQueue`:它無法移除等候中之工作,已離開者之請求內容會留在記憶體到輪到它為止。`pmQueue` 提供移除後可改用(見 `sgud/feedback/feedback.md`)。
- 預設之依據:同時 2 張依單張之記憶體用量訂定(R20 之實測表);50 個等候以每張約 2 秒、兩張並行推算約 50 秒消化完,落在 60 秒之等候時限內。
- 站點:`src/_genDrawQueue.mjs`(全檔;進入前已離開者 `:42-44`,等候中離開者 `:51`);`src/WHc2pngServer.mjs:213`(建立)、`:265`(`queue.run`)、`:277-280`(離開者不回覆)。
- 盤點:Grep `WHc2png\(` 於 `src/WHc2pngServer.mjs` 之程式碼(1 筆,在 `queue.run` 之工作函數內)。
- 測試:`test/api-WHc2pngServerLimit.test.mjs`(同時數之最大值與順序、已滿、`maxQueue: 0`、等候逾時、等候中離開、進入佇列前已離開〔解壓縮途中與非同步 `onPreHandler` 期間,各於有名額、須等候、等候已滿三種情形;停止中者以後者驗〕、離開佇列時計時器一併清除、連續失敗後仍可出圖、出圖中離開者名額仍占用);`test/api-WHc2pngServerGate.test.mjs`(各數值鍵之上下界、無效者取預設且預設確實生效)。

### R33 時限:收本體 < 整個請求 < 連線閒置,且每次出圖有時限

- 規則:四個時限為常數,集中於 `src/_serverLimits.mjs`,不開放為選項:`payload` 180000(收完本體,到期 408 `bodyTimeout`)、`server` 290000(整個請求,自收到請求起算,到期 503 `unavailable`)、`socket` 300000(連線閒置)、`draw` 60000(單次出圖)。
- 大小關係:`payload` < `server` < `socket`。`server` 不小於 `socket` 時,連線先被中斷而請求端得不到回覆;`payload` 不小於 `server` 時,收本體逾時者得到的是 503 而不是 408。
- 單次出圖須有時限:`opt.whOpt.timeout` 未給或無效(非大於 0 之有限數字)時補 `draw`,只補於服務所用之副本;`WHc2png` 本身不補(R18)。沒有它,永不結束之出圖會一直占著名額(R32),停止服務亦等不完(R34)。請求端之 `timeout` 仍不在白名單(R12)。
- 請求逾時只結束回覆,不中止出圖:名額於出圖結束後才釋出;等候中者逾時即離開等候。
- 站點:`src/_serverLimits.mjs:6-11`;`src/WHc2pngServer.mjs:145-148`(補值)、`:309-317`(路由設定)。
- 盤點:Grep `[=:] serverLimits\.` 於 `src/`(4 筆,四個鍵各 1)。
- 測試:`test/api-WHc2pngServerLimit.test.mjs`(路由之實際設定值、以縮小時限之副本驗到期之回覆與名額、交給出圖之 `timeout`、收本體逾時);`test/api-WHc2pngServerSecurity.test.mjs`(真瀏覽器:未給時 `attempt` 事件之 `timeout` 為 60000 且照常出圖)。改常數者須同改 README 與 JSDoc 所載之數字。

### R34 停止服務:先等執行中之出圖完成,才關閉常駐瀏覽器;多個服務時由最後一個停止者關閉

- 多個服務(2026-12-30 起):同行程之各服務共用一個常駐瀏覽器,故以模組層之 `servers`(執行中之服務)登記,最後一個停止者才關閉。
  1. 登記於 `onPostStart`:監聽成功之後、處理任何請求之前。啟動失敗者(含停止後再啟動而失敗者)不會到此,故不登記,亦不關閉他服務之瀏覽器。
  2. 取消登記於 `onPreStop` 之 `await queue.stop()` **之後**,並於當下以 `servers.delete(server) && servers.size === 0` 判定,兩者之間沒有 `await`。不得移到等候之前:二個服務同時停止時,先取消者會使閒置之一方成為「最後一個」而關閉另一方仍在等出圖之瀏覽器。
  3. 重複停止者已不在登記內,不再關閉;停止後再啟動者重新登記。
  4. 同行程直接以 `WHc2png`(`alive`)出圖者不在登記範圍,README 與 JSDoc 載明須先等其完成。登記屬模組實例:同行程以不同路徑載入本模組二份者各自計數。
- 規則:`onPreStop` 先 `await queue.stop()`(不再開始新出圖,等候者與其後到達者得 503 `stopping`,執行中歸零才完成),再 `await WHc2png.close()`;順序不得對調:`WHc2png.close()` 不等使用中之出圖,先關閉者執行中之 `alive` 出圖失敗。`onPreStop` 完成前 Hapi 不停止監聽,故停止期間到達之請求仍得回覆。
- 等待有上限:每次出圖皆有時限(R33),最長約 `retry × (timeout + 25 秒) + 5 秒 × (retry - 1)`,預設約 265 秒;首次出圖正在下載瀏覽器時更久(下載不受 `whOpt.timeout` 限制)。`server.stop({ timeout })` 不縮短此等待。README 與 JSDoc 載明。
- 停止後可以同一 `server` 再 `start()`:`onPreStart` 呼叫 `queue.open()` 恢復受理。有以 `server.route` 直接加入之路由者除外(R31)。
- **測試替身之 `close()` 須使進行中而 `mode` 為 `'alive'` 之出圖以錯誤結束、不影響 `'single'` 者**(真 w-html2png 關閉常駐瀏覽器時即如此);只計次數之替身,對調順序照樣全綠。
- 站點:`src/WHc2pngServer.mjs:330-347`;`src/_genDrawQueue.mjs:54-67`。
- 測試:`test/api-WHc2pngServerLimit.test.mjs`(執行中、等候中、停止中新到達者之回覆與 `close` 之次數與先後;`single` 模式超過 Hapi 預設 5 秒之停止時限;停止後再啟動;二個服務之一停止、同時停止、停止途中另一個啟動、啟動失敗、重複停止、停止後再啟動;停止於瀏覽器關閉完成後才完成);`test/api-WHc2pngServerSecurity.test.mjs`(真瀏覽器:第二張載入頁面時停止,仍得圖)。

### R35 安全相關之鍵不得以 `rd.read` 或寬鬆讀法取值

- 規則:`token`、`verify`、`allowedOrigins`、`allowedHosts`、`cors`、`whOpt` 一律以 `rd.strict` 取值。`rd.read` 與 `rd()` 對存取器拋錯者回 `undefined` 或預設,會被當成未給:`token` 變成不驗證、`allowedOrigins` 變成允許任意來源,而且沒有任何錯誤。
- 值是否有效由關卡判定(訊息以 `createServGate:` 起首),故 `rd.strict` 之檢查函數一律通過;本套件不重寫關卡之規則。
- `undefined` 之處置依鍵而異:`token`、`verify`、`allowedHosts` 為 `undefined` 者視為未給(未設之環境變數屬此,啟動時有未驗證之提示);`allowedOrigins` 有自有鍵而值為 `undefined` 者同步拋錯(R14),因其預設為允許任意來源而沒有提示。
- 新增安全相關之鍵時:先定[未給][`undefined`][`null`][存取器拋錯][無效]五格之結果,任一格不得比明給有效值更寬而沒有提示。
- 站點:`src/WHc2pngServer.mjs:155-167`、`:169-179`、`:132-140`。
- 盤點:Grep `rd\.read\(` 於 `src/WHc2pngServer.mjs`(1 筆,只用於分辨 `allowedOrigins` 之 `undefined` 與 `null`,在 `rd.strict` 之後)。`rdWh.read`、`rdBody.read` 讀的是繪圖設定與請求本體,不是安全相關之鍵,不在此限。
- 測試:`test/api-WHc2pngServerGate.test.mjs`(四鍵之存取器拋錯各同步拋固定訊息而不啟動、`allowedOrigins` 之五格、`cors` 之各無效形狀)。

### R37 出圖過程之紀錄與請求之紀錄同一出口(2026-12-31)

- 規則:伺服器端 `opt.whOpt.funLog` 未給(或非函數)時沿用服務之 `opt.funLog`,`opt.whOpt.logDetail` 未給(或非布林)時沿用服務之 `opt.logDetail`;`opt.whOpt` 有給者優先。故出圖過程之紀錄(w-html2png 之標籤,格式同為 `(label, safe, detail)`)與請求之紀錄依同一組設定輸出:給了 `opt.funLog` 者只交給它,皆未給者照舊寫主控台(只含標籤與安全摘要)。
- 請求端不得給 `funLog`、`logDetail`(R12)。`funLog` 拋錯或回傳被拒絕之 Promise 時,回覆與服務照常(由 w-html2png 與本套件所用之 wsemi `getDiag` 處置)。
- 理由:原只轉傳 `opt.whOpt` 所給者,給了 `opt.funLog` 之服務仍於主控台輸出出圖之警告,而 `opt.funLog` 收不到失敗之原因。
- 站點:`src/WHc2pngServer.mjs`(`queueTimeoutMs` 之後、建立關卡之前,寫入 `whOptServer` 副本)。
- 測試:`test/api-WHc2pngServerGate.test.mjs`(各種組合之輸出處、`opt.whOpt` 優先、無效者視為未給、`funLog` 失敗後服務照常、請求端所給者列入 `ignoredWhOpt`)。

### R38 伺服器端 `whOpt` 之相對路徑,以建立服務當時之工作目錄為準(2027-01-01;dspec V25)

- 規則:`opt.whOpt` 之 `fdHtml`、`fdErr`、`executablePath` 於 `WHc2pngServer(opt)` 當下轉為絕對路徑,寫入 `whOptServer` 副本;`fdHtml`、`fdErr` 未給者之預設(`./_convertTemp`,同 w-html2png)亦於當下轉換。使用端所給之物件不改寫。是否有效仍由 w-html2png 判定:非字串與空白者原樣轉傳,照舊於出圖時拒絕或視為未給。
- why:服務於每次請求才把 `whOpt` 交給 w-html2png,由它於當下解析;建立後行程切換工作目錄者,html 暫存夾與錯誤圖即寫到他處,相對之執行檔路徑則找不到或找到他處之同名檔。
- 站點全集(會收路徑之對外入口與鍵;本套件無命令列與設定檔):

  | 入口 | 鍵 | 判準 |
  |---|---|---|
  | `WHc2pngServer` | `opt.whOpt.fdHtml`、`fdErr`、`executablePath` | 已套,`src/WHc2pngServer.mjs`(`whOptServer.mode` 之後、建立關卡之前) |
  | `WHc2pngServer` 之請求端 | 同上三鍵 | 不適用:不在白名單(R12) |
  | `WHc2png` | `whOpt.fdHtml`、`fdErr`、`executablePath` | 不套:原樣轉傳(R18);w-html2png 於其入口、任何等待之前即轉絕對(1.0.141 查證),而 `WHc2png` 於呼叫它之前沒有等待 |
  | `WHc2png` 讀取內附之 Highcharts | — | 不適用:以模組解析取得,與工作目錄無關(R4) |

- 盤點:Grep `fsGetAbsPath\(` 於 `src/`(1 筆);Grep `fdHtml|fdErr|executablePath` 於 `src/`,程式碼(非註解)只有上列一處。
- 測試:`test/api-WHc2pngServerCwd.test.mjs`(子行程在甲夾建立服務後切換至放有同名項目之乙夾才送請求;暫存夾、錯誤檔與執行檔皆取自甲夾,乙夾逐位不變;含未給與絕對路徑)、`test/api-WHc2pngServerGate.test.mjs`(轉傳至 w-html2png 之值,8 種輸入含無效值)。

### 變異(2026-12-31,R37 之改動行,主控之變異工具 mutcheck)

指令:`--files src/WHc2pngServer.mjs --test-files test/api-WHc2pngServerGate.test.mjs --default-fns rd:1,strict:1,strictInt:1,int:1 --test-timeout 15000 --bail`(不抽樣,斷網守門攔下 0 次)。摘要:`killed 6/6 survived 0 timeout 0 invalid 0 base-reds 0`。手寫變異 5 個(改為一律覆寫、各拿掉一鍵、請求端可給 `funRetry`)皆被殺,見 `rulebook_input.md`〈變異〉。

### 變異(2026-12-30,R12、R23、R24、R34 之改動行,主控之變異工具 mutcheck)

指令:`--files src/WHc2pngServer.mjs --test-files test/api-WHc2pngServerGate.test.mjs,test/api-WHc2pngServerLimit.test.mjs --default-fns rd:1,strict:1,strictInt:1,int:1 --test-timeout 12000 --bail`(不抽樣,斷網守門攔下 0 次)。首輪摘要:`killed 72/83 survived 11 timeout 0 invalid 0 base-reds 0`。手寫變異見 `rulebook_input.md`〈變異〉。

| 變異 | 處置 |
|---|---|
| 複製伺服器端 `whOpt` 時不給 `keepInstance`(2 個) | 補案:`api-WHc2pngServerGate`#should use the whOpt given at start even if it or its arrays are changed later(值存於私有欄位之類別實例);`URL` 物件兩種作法結果相同,驗不出 |
| 停止時不等瀏覽器關閉完成 | 補案:`api-WHc2pngServerLimit`#should not finish stopping before the browser is closed |
| 手寫:伺服器端 `timeout` 沿原型鏈讀 | 補案:`api-WHc2pngServerGate`#should read only own fields of a request and of whOpt |
| 讀取器(`rdWh`、`rdBody`)之標籤與第 3 引數(8 個) | 等價:只以 `read` 取值,對沒有存取器之副本與 JSON 還原之資料不輸出診斷,標籤無從觀察 |

### 變異(2026-12-25,Gitea #1531 之改動行,主控之變異工具 mutcheck)

指令共通:`--base HEAD --default-fns rd:1,strict:1,strictInt:1,int:1 --test-timeout 30000 --bail --cpu-max 0`,以斷網守門預載執行(攔下 0 次)。`src/WHc2png.mjs` 之變異見 `rulebook_input.md`。

| 組 | 範圍 | 測試檔 | 首輪摘要 | 重跑後 |
|---|---|---|---|---|
| queue | `_genDrawQueue.mjs`、`_serverLimits.mjs` | `api-WHc2pngServerLimit` | `killed 101/120 survived 5 timeout 14` | 14 列逾時以 `--test-timeout 12000` 重跑皆被殺;5 列等價 |
| server2 | `WHc2pngServer.mjs:191-` | `api-WHc2pngServerGate`、`api-WHc2pngServerLimit` | `killed 111/129 survived 15 timeout 3` | 補案與重跑後 15 列被殺;3 列等價 |
| server1 | `WHc2pngServer.mjs:1-190` | 同上 | `killed 68/70 survived 2 timeout 0 sampled 70/138` | 1 列補案;1 列等價 |

等價者:

| 站點 | 變異 | 理由 |
|---|---|---|
| `_genDrawQueue.mjs:15`、`:44` | `resolve(null)` 改 `undefined` | 只在請求端已離開時產生,回覆不送出,關卡之紀錄不看內容 |
| `_genDrawQueue.mjs:29` | `splice(0)` 之 0 改 `undefined` 或 -1 | `undefined` 轉為 0;`idles` 至多一個元素(Hapi 於停止中再呼叫 `stop` 即拋錯) |
| `_genDrawQueue.mjs:34` | `>=` 改 `>` | `next()` 只在執行中數減 1 之後呼叫,其值必小於上限 |
| `_genDrawQueue.mjs:44` | `res.destroyed` 改 `res.closed` | HTTP/1.1 之回應物件於關閉當下同步設定兩者(以監看兩個屬性之探測證實) |
| `_genDrawQueue.mjs:46` | 刪 `timer: null` | 加入等候與設計時器在同一同步段,其間沒有讀取 |
| `WHc2pngServer.mjs:148` | `opt \|\| {}` 之 `{}` 取反 | 對 `false` 查自有鍵同樣得 `false` |
| `WHc2pngServer.mjs:200`、`:244` | `get(…, null)` 之 `null` 改 `undefined` | 兩者其後同樣改為 `{}` |
| `WHc2pngServer.mjs:229` | `slice(0, 20)` 之 0 改 `undefined` | `undefined` 轉為 0 |

補案:尺寸、合法 JSON5 之 `whOpt`、白名單鍵與 `mode` 之預設,原只有真瀏覽器檔守著,於 `api-WHc2pngServerGate` 以替身釘住;伺服器端 `timeout` 恰為 1 者於 `api-WHc2pngServerLimit` 加一列。

其後改動之手寫變異(2026-12-25):「進入前已離開」之判定共 10 個(刪除、移到停止之後、移到有名額即開始之後、移到等候已滿之後、改為拋錯、改為不結束、取反、刪除 `close` 之監聽、上表兩列等價者),8 個被 `api-WHc2pngServerLimit` 殺死,2 個等價;本體判定之 `isPlainObj` 改 `iseobj` 被 `api-WHc2pngServerGate` 殺死(空物件 `{}` 之列)。

改佇列之碼後重跑變異時,單案時限取約 12 秒:多數改法使請求懸置,單案時限接近工具每個變異之總時限者會記成逾時而不是被殺。
