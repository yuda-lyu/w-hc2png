# 規則帳本:已知限制與破壞性變更紀錄(§3、§4)

本檔為 `rulebook.md` 之分冊(2026-12-31 起),總說明與索引見該檔.內文之「本檔」「上節」「下表」等為拆分前之說法,所引之條號與節依 `rulebook.md` 之索引找到所在之檔.

## 3. 已知限制(文件化)

- 只支援 Windows(w-html2png)。
- 預設 Chrome 之位置:w-html2png 1.0.57 起(未給 `whOpt.executablePath`)經 `WHtml2png.ensureBins()` 取得並快取於 `<w-html2png 套件根>/bin-cache/`(或 `W_BIN_CACHE`),與 cwd 無關;實測(2026-10-31):空 cwd 不給 `executablePath` 以 src 出圖成功、cwd 內未產生任何檔案(`tmp/hc2png/probe-cwd.mjs`,已清)。舊版(≤1.0.56)依 cwd 定位之限制已不存在。仍可明給 `whOpt.executablePath`(Server 則由伺服器端 `opt.whOpt` 提供)。
- R11 只判定有無畫出圖表,不判定圖之內容:圖表畫了一部分才失敗、數據皆無效而只有座標軸者,照常 resolve。要使頁面之任何錯誤皆為失敗者,由使用端給 `whOpt.rejectOnPageError: true`。
- 沒有畫出圖表者,使用端給了 `whOpt.scriptsHead` 時仍依 `whOpt.retry` 重試(R11),w-html2png 於每次失敗後等 5 秒,預設(3 次)約 13 秒才 reject,Server 於其間占用一個出圖名額。要立即得知者給 `retry: 1` 或 `funRetry`。
- 字串 `opt` 以 `scriptsHead` 以外之方式(如頁面內之請求)取得外部資料而一時失敗者,與 `opt` 本身有誤者無從分辨,一律不再試;須重試者由使用端給 `whOpt.funRetry`(R11)。
- `whOpt.funPageWait` 為產生器函數(`function* () {}`)者,直接交給 w-html2png 時該次嘗試失敗,交給本套件者則視為立即完成:其回傳值恆為真之物件,兩者皆無等待之作用,README 寫明不可使用。以計算之屬性名、getter、私有方法、`bind` 取得之函數、內建函數、類別、`async` 與名稱之間換行之方法、文字以行註解結尾者,兩者皆失敗(其文字無法於頁面內執行),只有頁面內原錯誤之文字不同。
- w-html2png 1.0.57 README 載明內容逐字填入(含 `$&`、`$'`、`$$`);R8 之 `$` 跳脫(`$`)對頁面行為等價,未動。
- w-html2png 之 `dist` 內嵌打包 wsemi 之 `fsEnsureBins`,本套件升 wsemi 不影響其內部取得;平行測試之「只下載一次」由公開入口所執行之取得函式之鎖提供(w-html2png ≥ 1.0.95,以 wsemi 1.9.76 建置;1.0.94 無鎖,曾以測試端 seed 補足,2026-11-25 第 633 項已移除,R19 規則 4),`unit-chromeAcquire` 守門其 `main` 含 `lock-wait`。
- R2 之探針案有盲點:建置腳本若同時拿掉 `runin` 並把 `path` 列入 `external`,建置類案全綠(2026-12-09 變異實證)。R1 之外部模組集合案看不出多列之 `path`,因現行 src 不引用它。
- `test/tools/child.mjs` 之 `runNode` 於子行程 `exit` 事件即回傳已收之輸出,不等 `close`;依 Node 之事件順序,理論上可能漏收尾段而使「輸出不含某字樣」之斷言漏判。2026-12-09 實測 200 次(1 KB～1 MB,stdout/stderr)0 次漏收,未改。

## 4. 破壞性變更紀錄

- 2026-12-31(R11、R21 改寫,R36、R37 新增;晚於 1.1.91,`w-html2png` 1.0.138 起):①沒有畫出圖表者未給 `scriptsHead`、`funRetry` 時不再重試,隨即 reject(原重試 `retry` 次,約 13 秒);要維持原行為者給 `funRetry: () => true`;②非同步之 `funPageWait` 以解析後之值判定(原結束即截圖,不看其值);③`funPageWait` 為一般函數者,其 `this` 為 `window`(原為函數);④`execJsHead`、`execJsPost` 之陣列含不合之元素者整個鍵視為未給而照常出圖(原誤報 `E_INVALID_OPT`);⑤Server 出圖過程之紀錄改依 `opt.funLog`、`opt.logDetail` 輸出(原一律於主控台)。已寫入 README〈Breaking changes〉與 JSDoc。
- 2026-12-30(R8、R11、R12、R20、R21、R23、R24、R34 改寫;晚於 1.1.90):①沒有畫出圖表者由 resolve 空白圖改為 reject `E_INVALID_OPT`(Server 400 `invalidOpt`);②請求端 `mode` 只收恰為 `'single'`、`'alive'` 者,其餘沿用伺服器端之設定,伺服器端無效者為 `'alive'`(原為非字串與空字串一律 `'alive'`,其他文字為 `'single'`);③`width`、`height` 先取整再計像素總量,圖表容器亦用取整後之值;④`opt.whOpt` 之內層陣列於啟動時一併取副本;⑤同行程有多個服務時,由最後一個停止者關閉常駐瀏覽器;⑥只有型別標籤像陣列之 `execJsHead`、`execJsPost` 視為未給(原拋 `TypeError`)。①～⑤已寫入 README〈Breaking changes〉與 JSDoc。
- 2026-12-25(Gitea #1531,R14、R30 改寫,R12、R15、R18、R22、R23、R25–R29 同改,R31–R35 新增於 `rulebook_server.md`;晚於 1.1.87):Server 之請求一律經關卡(w-serv-gate)驗證、檢查來源與回覆失敗。①`opt.cors` 只收 `origin` 以外之設定,來源改由 `opt.allowedOrigins` 決定(其值為 `undefined` 者同步拋錯),不允許之來源得 403 而不執行,可列之來源須與 `new URL(v).origin` 逐字相同,無效之 `cors` 內容由 reject 改為同步拋錯而 `{}` 改為有效,`opt.cors` 不再及於使用端自加之路由;②失敗由 200 與 `{ err }` 改為 4xx、5xx 與 `{ err, code[, data] }`,出圖失敗之 `err` 固定為 `'can not generate png'`,`ignoredWhOpt` 於失敗時移至 `data`;③成功之內容型別由 `text/html` 改為 `application/json`;④本體上限改為預設 10 MB(`maxBytes`)、本體須為物件;⑤同時出圖數、等候數、等候時間皆有上限(`maxConcurrent`、`maxQueue`、`queueTimeoutMs`),逾者 503;⑥伺服器端未給 `whOpt.timeout` 時補 60000,整個請求 290 秒逾時;⑦`token`、`verify` 生效,皆未給時不驗證並於啟動時提示;⑧直接以 `server.route` 加入之路由得 403,且停止後再啟動時拋錯,改用 `server.app.gate.route`;⑨`server.stop()` 先等執行中之出圖完成才關閉瀏覽器;⑩紀錄之標籤與 `funLog` 之引數改為關卡之格式。`WHc2png` 自身之 reject 由字串改為帶 `code` 之 `Error`(`E_INVALID_WHOPT`、`E_INVALID_OPT`、`E_READ_HIGHCHARTS`;文字不變),無法序列化之 `opt` 改為固定訊息。逐項之前後對照與升級作法見 README〈Breaking changes〉。
- 2026-12-24(R30 新增;晚於 1.1.86):Server 對請求目標不含路徑者改回 400 與固定訊息,於查路由之前即回應;其他請求之處置不變。已寫入 README〈Breaking changes〉與 JSDoc。
- 2026-12-23(主控排程第 1499 項與第 1078 項,R14、R20、R23 改寫,R27–R29 新增;晚於 1.1.85):Server 之 `opt.cors` 給了而無效由「允許任意來源」改為同步拋錯(含 `{}`、`{ origin: undefined }`);`opt.whOpt` 給了而非可讀取之一般物件由靜默取 `{}`(類別實例則照用)改為同步拋錯,並於啟動時取副本;`WHc2png` 之 `whOpt` 給了而非一般物件由展開後忽略改為 reject 固定字串;`opt` 接受 `{}`,訊息由 `'opt is not an effective object or string'` 改為 `'invalid opt: must be an object or a non-empty string of JavaScript code'`;`width`、`height` 之下界由大於 0 改為 1;Server 啟動失敗之訊息改為固定(系統錯誤碼於 `err.code`)。已寫入 README〈Breaking changes〉與 JSDoc。
- 2026-12-11(主控排程第 1056 項,R20–R26 見 `rulebook_input.md`):WHc2png 之 `width`、`height`、`scale` 給了而無效(含不大於 0、超過上限 20000/20000/10)不再 reject(移除 `'width is not a number'`、`'width <= 0'` 等,height、scale 同),改取預設 700/400/3;輸出像素總量超過 64000000 時三者皆取預設;讀 highcharts 失敗之訊息改為固定 `'can not read highcharts'`;`execJsHead`/`execJsPost` 非字串非陣列改視為未給(原拋 `TypeError`)。WHc2pngServer:`opt.port` 給了而非 1～65535 之整數(含 0)改為同步拋錯(原退回 8080、隨機埠或被轉換);`opt` 給了而非一般物件改為同步拋錯,且只讀自有屬性;請求未帶尺寸改以預設出圖(原回 `'width is not a number'`);JSON5 解析失敗改回固定訊息;回應之 `err` 不再帶 `'Error: '` 等前綴。已寫入 README〈Breaking changes〉與 JSDoc。
- 2026-10-31(主控排程第 182 項):相依升至 `w-html2png` ^1.0.57、`wsemi` ^1.9.33(不保留舊版相容)。w-html2png 1.0.57 之變更波及本套件:自帶 Chrome 改經 `ensureBins()` 取得並快取於 `bin-cache/`(與 cwd 無關)、移除 `W_HTML2PNG_CHROME_DIR`/`W_HTML2PNG_SKIP_DOWNLOAD`(改 `W_BIN_CACHE`/`W_BIN_MIRROR`/`W_BIN_OFFLINE`)、取不到 Chrome 時 reject `[錯誤碼] 說明`、移除深層匯入點 `src/autoDownloadFiles.mjs`(R17)。w-hc2png 之公開 API(`WHc2png`、`WHc2pngServer`)未變;已寫入 README〈Breaking changes〉。
- 2026-10-14(run02):Server 請求端 `whOpt` 改白名單(R12);Server 預設只綁本機(R13);highcharts 改用本套件宣告之版本(不再讀 cwd 根目錄之 highcharts,R4);同行程與使用者自引之 w-html2png(main)共用常駐瀏覽器(R1/R9)。
