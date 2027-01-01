# 狀態(現況)

本檔只記現況,不寫過程(過程見 `sgud/exp/experience.md`);規則見 `sgud/rule/rulebook.md`(索引,各條在其分冊)。最近更新:2027-01-01(R11、R38)。

## 最近一次驗證

- 2027-01-01(open Shadow DOM 與 `rejectOnPageError` 之訊息〔R11〕、服務之相對路徑於建立當時定案〔R38〕,晚於 1.1.92),Windows,Node v26.15.1。相依:`wsemi` 1.9.136、`w-serv-gate` 1.0.8、`w-html2png` 1.0.141、`@hapi/hapi` 21.4.15、`w-package-tools` 1.1.51。
- 全套 `npm test`(平行):**269 passing、0 failing、0 pending**。沒有畫出圖表而頁面沒有錯誤者,給了 `rejectOnPageError` 與未給者相同(固定之 `E_INVALID_OPT`,不再試)。
- 新舊與〔直接交給 w-html2png〕三方對照(真瀏覽器,無頭)18 種輸入:應改之 8 種改變,9 種不變,另 1 種為 1 毫秒時限之逾時步驟,隨啟動快慢而變。
- 變異(mutcheck,改動行,不抽樣)46 個,另「沒有畫出圖表」之判定與訊息改寫後該段 63 個:全數被殺。頁面內執行之判定程式為字串,不在機械變異範圍,由 `unit-WHc2pngInput`(假頁面)與 `unit-WHc2pngDraw`(真瀏覽器)驗;修前紅 8 案(R11 之 4 案、R38 之 4 案)。
- 前一次 hc1976(2026-12-31,改用 w-html2png 之新選項與外審發現之修正,晚於 1.1.91),Windows,Node v26.15.1。相依:`wsemi` 1.9.132、`w-serv-gate` 1.0.7、`w-html2png` 1.0.139、`@hapi/hapi` 21.4.15、`w-package-tools` 1.1.49。
- 全套 `npm test`(平行):**261 passing、0 failing、0 pending**。
- 有效輸入新舊對拍(同一個瀏覽器,輸出逐位元組):出圖 65 案、服務 8 個請求,差異 0。同時出 6 張連跑 20 輪(120 張)與單獨出圖相同。
- 變異(mutcheck,改動行,不抽樣)110 個與手寫變異 16 個:補案與重跑後,除 3 個等價外皆被殺;處置見帳本 `rulebook_input.md`、`rulebook_server.md`〈變異〉。
- 未改之 `src/_genDrawQueue.mjs` 等,最近一次變異為 gh1531(2026-12-25):除 9 列等價外皆被殺,`WHc2pngServer.mjs` 前 190 行為抽樣(70/138)。
- 平行取得 Chrome 之事件驗收(清空快取後只下載一次)最近一次為 2026-11-25(帳本 R19),其後未重做。
- 建置之最近一次實跑比對為 2026-11-02;其後由 `unit-dist` 以副本建置驗證。`dist/`、`docs/` 維持已提交內容,由發布流程重建。

## 功能現況

| 功能 | 狀態 | 規則 | 測試檔 |
|---|---|---|---|
| `WHc2png`(src/dist)Highcharts 轉 png,single/alive 模式 | 完成;只支援 Windows(自帶 Chrome),非 Windows 須明給 `whOpt.executablePath`,出圖案例以 skip 呈現;頁面上沒有畫出圖表者(字串 `opt` 之語法錯誤、拋錯、未宣告 `opt`,或未知之圖表種類等)不再重試,隨即 reject `E_INVALID_OPT`(Breaking);畫在容器之 open Shadow DOM 者照常出圖;給了 `rejectOnPageError` 而頁面有錯誤者,訊息同直接交給 w-html2png;給了 `whOpt.scriptsHead` 者依 `whOpt.retry` 重試,給了 `whOpt.funRetry` 者由其判定;使用端之 `whOpt.funPageWait` 可為非同步(以解析後之值判定);同時出多張與單獨出圖之結果相同 | R1、R4、R5、R6、R9、R10、R11、R36 | `unit-WHc2png`、`unit-dist`、`unit-hcResolve`、`unit-WHc2pngDraw`、`unit-WHc2pngInput` |
| 物件 `opt` 傳入頁面(`</script>`、`$`、U+2028、U+2029 與任何鍵名皆照 JSON 還原;函數與 `undefined` 之成員不傳入) | 完成 | R7、R8、R28 | `unit-inject`、`unit-WHc2pngInput` |
| 建置(`toolg/gDistRollup.mjs`、`toolg/cleanFolder.mjs`,依 dspec〈自有套件之發布與建置腳本〉標準寫法) | 完成;測試以副本並指定 cwd 執行 toolg 腳本(`test/tools/buildCopy.mjs`) | R1、R2、R3、R5 | `unit-buildScript`、`unit-dist`、`unit-hcResolve` |
| `WHc2pngServer` 之驗證、來源與失敗回覆 | 完成;一律經關卡(w-serv-gate):`token`、`verify` 皆未給時不驗證並於啟動時提示;來源由 `allowedOrigins` 決定(預設任意來源;可列 http、https 來源與桌面或行動殼層之自訂協定來源,`null` 不可列),`cors` 只收 `origin` 以外之設定且只及於本套件之路由;失敗回 4xx、5xx 與 `{ err, code[, data] }`,出圖失敗之原文只在伺服器端紀錄;出圖過程之紀錄與請求之紀錄同一出口(`opt.funLog`、`opt.logDetail`,`opt.whOpt` 有給者優先);使用端自加之路由須經 `server.app.gate.route` | R14、R25、R26、R30、R31、R35、R37 | `api-WHc2pngServerGate`、`api-WHc2pngServerPath`、`api-WHc2pngServerSecurity`、`api-WHc2pngServerOpt` |
| `WHc2pngServer` 之上限、時限與停止 | 完成;本體 `maxBytes`(預設 10 MB)、同時出圖 `maxConcurrent`(2)、等候 `maxQueue`(50)與 `queueTimeoutMs`(60 秒);請求端於開始出圖前離開(含進入佇列之前)即不占名額、不出圖;收本體 180 秒、整個請求 290 秒、單次出圖未給時限者補 60 秒(四者為常數,不開放);停止時先等執行中之出圖完成才關閉常駐瀏覽器,停止後可再啟動;同行程有多個服務時,由最後一個停止者關閉(直接呼叫 `WHc2png` 者不計) | R32、R33、R34 | `api-WHc2pngServerLimit`、`api-WHc2pngServerGate`、`api-WHc2pngServerSecurity`(真瀏覽器) |
| `WHc2pngServer` 之啟動與設定(白名單 whOpt、只綁本機) | 完成;請求端 `whOpt` 之 `timeout`、`funRetry`、`funLog`、`logDetail` 等不在白名單(被忽略並列入 `ignoredWhOpt`),只能由伺服器端 `opt.whOpt` 提供;伺服器端之相對 `fdHtml`、`fdErr`、`executablePath` 以建立服務當時之工作目錄為準;安全相關之鍵給了而無效同步拋錯而不啟動;啟動失敗以固定訊息 reject(系統錯誤碼於 `err.code`);伺服器端 `whOpt` 於啟動時連同內層陣列取副本;請求端 `mode` 只收 `'single'`、`'alive'`,其餘沿用伺服器端之設定 | R12、R13、R15、R18、R23、R29、R38 | `api-WHc2pngServer`、`api-WHc2pngServerSecurity`、`api-WHc2pngServerStart`、`api-WHc2pngServerOpt`、`api-WHc2pngServerGate`、`api-WHc2pngServerCwd` |
| `whOpt.timeout`(單次出圖允許時長)、`whOpt.onTrace`(觀察回調):整包轉傳至 w-html2png,語意以其說明為準;JSDoc/README 已列 | 完成;`WHc2png` 未給時不限時,`WHc2pngServer` 未給或無效時補 60000 | R18、R33 | `unit-whOptTimeout`、`api-WHc2pngServerSecurity` |
| 對 w-html2png 只走公開入口(取 chrome.exe 路徑經 `ensureBins`) | 完成 | R17 | `unit-publicEntry`(+ `test/tools/chromeExe.mjs`) |
| 輸入參數之檢測:`width`/`height` 以 `isenum({min:1,max})` 轉數值並四捨五入為整數、`scale` 以 `isenum({gt:0,max})` 轉數值、未給或無效或超出範圍取預設 700/400/3(上限 20000/20000/10,取整後之總像素逾 64,000,000 則三者皆取預設,恰為 64,000,000 者照用);`opt` 收一般物件(含 `{}`)、有自有鍵之物件或非空字串,`whOpt` 收一般物件,其餘 reject 帶 `code` 之 `Error`(`E_INVALID_OPT`、`E_INVALID_WHOPT`、`E_READ_HIGHCHARTS`;固定訊息,含無法序列化為 JSON 之 `opt`);`execJsHead`/`execJsPost` 字串→`[s]`、元素皆為字串或有限數字之陣列原樣、其他(含有不合元素之陣列)不給;讀 highcharts 經 `fsReadText`+`chkFsResult`;Server `port`、`cors`、`whOpt` 嚴格(無效同步拋固定訊息;`whOpt` 於啟動時取副本)、`apiName`/`host` 經 `getOptReader` 寬鬆讀取、opt 非純物件同步拋;請求未帶或無效尺寸取 WHc2png 之預設(單一來源);`whOpt` 與請求本體各鍵只讀自有屬性;JSON5 解析失敗與錯誤訊息固定且不帶值 | 完成(Breaking,見 README〈Breaking changes〉) | R14、R20–R29(`rulebook_input.md`) | `unit-WHc2pngOpt`、`unit-WHc2pngInput`、`api-WHc2pngServerOpt`、`api-WHc2pngServerStart`、`api-WHc2pngServerSecurity` |
| 測試取得內附 Chrome:集中於 `test/tools/chromeExe.mjs`(`getChromeExe(this)`/`getChromeInfo(this)`,12 個使用 Chrome 之測試檔於 `before` 呼叫,含隱式取得者)、取得處時限 `CHROME_BUDGET_MS`(`fsEnsureBinsBudget` × 2〔並行〕= 12,140,000 ms,不自寫算式)、跨程序只下載一次(只經公開入口 `WHtml2png.ensureBins`,無 seed;鎖來自 w-html2png 1.0.95 之 `dist`,`unit-chromeAcquire` 守門其含 `lock-wait`)、事件驗收(`W_HC2PNG_CHROME_TRACE` + `test/tools/chromeTrace.mjs`) | 完成;`package.json` 之 `scripts.test` 不改 | R19 | `unit-chromeAcquire`(接線案逐檔一案;含 3 個並行子行程之 `test/tools/childAcquire.mjs`)與 12 個使用 Chrome 之測試檔 |

## 已知缺口與待辦

- 定案(2026-12-30,維持現況):①總像素逾上限時三者皆退回預設,非等比縮小(R20);②`port` 0 拒收(R23)。
- 已裁示(主控 2026-12-23):`opt` 之訊息與實際一致、`null` 取預設 `{}`(R28)。未給 `allowedOrigins` 時允許任意來源(`cors` 不收 `origin`),README 已寫明(R14)。
- 出圖名額自寫於 `src/_genDrawQueue.mjs`;wsemi `pmQueue` 提供移除等候中之工作後可改用(回饋 #14)。
- R19 之 seed 步驟已於第 633 項移除(w-html2png 1.0.95 起公開入口帶鎖,回饋之承接見 `sgud/feedback/feedback.md`);R19 限制見帳本 R19〈已知限制〉(鏡像環境變數使預算放大、並行案於快取已備妥時不證明鎖)。非 Windows(CI 為 Linux)未實跑本輪新測試之全套:`getChromeInfo` 之非 Windows 分支僅驗 ctx 後回傳空值,該分支以單元案覆蓋「漏傳 this 即拋錯」,未於 Linux 實跑。

- R11 只判定有無畫出圖表:畫了一部分才失敗者照常 resolve;畫在 closed 之 Shadow DOM 者判為沒有畫出。沒有畫出而給了 `whOpt.scriptsHead` 者仍重試(預設 3 次,約 13 秒),Server 於其間占用一個出圖名額。
- 字串 `opt` 以 `scriptsHead` 以外之方式取得外部資料而一時失敗者不再重試,須重試者由使用端給 `whOpt.funRetry`(R11)。
- 測試現仍明給 `whOpt.executablePath`(順帶涵蓋傳遞);w-html2png 1.0.57 後預設 Chrome 與 cwd 無關,可選擇改為不明給以直接涵蓋「預設 Chrome + 他處 cwd」,屬可選強化,未做。
- 測試之兩項已知限制(低,未改;見帳本〈已知限制〉):R2 探針案在「拿掉 `runin` 且 `path` 列入 `external`」時看不出;`test/tools/child.mjs` 之 `runNode` 於 `exit` 即回傳輸出。
- 新裝 `node_modules` 後首次出圖須下載 Chrome(約 31 秒,快取於 `node_modules/w-html2png/bin-cache/`)。
- `toolg/gDocsExams.mjs` 存在但 `script.txt` 未列其發布列(`script.txt` 由使用者維護,agent 不改);是否列入待使用者決定。

## 標準圖

- 本套件無 pixel baseline 標準圖(`test/pics/` 不存在);出圖斷言以尺寸、非白像素數與同機 src/dist 互比為主。基準 `test/test-scl{a,b}.b64` 未重產。
