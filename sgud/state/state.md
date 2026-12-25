# 狀態(現況)

本檔只記現況,不寫過程(過程見 `sgud/exp/experience.md`);規則見 `sgud/rule/rulebook.md`。最近更新:2026-12-25(R31–R35)。

## 最近一次驗證

- 2026-12-26(升級 `w-serv-gate` 至 1.0.2、`wsemi` 至 1.9.127;`src/` 未改):全套 `npm test`(平行)**219 passing、0 failing、0 pending**。`api-WHc2pngServerGate` 新增一案(請求本體之後還有不合語法之內容者,回 400 而服務照常),配 1.0.1 之關卡為紅。
- gh1531(2026-12-25,Gitea #1531,晚於 1.1.87),Windows,Node v26.15.1。相依:`wsemi` 1.9.126、`w-serv-gate` 1.0.1、`w-html2png` 1.0.133、`@hapi/hapi` 21.4.14、`w-package-tools` 1.1.42。
- 全套 `npm test`(平行):**215 passing、0 failing、0 pending**;不起瀏覽器之四檔(`Gate`、`Limit`、`Path`、`unit-WHc2pngInput`)單獨跑 88 passing(改前 149 passing、1 failing〔整機滿載下單次出圖逾 60 秒,單獨重跑即通過〕、1 pending)。其後只改 `src/_genDrawQueue.mjs`(進入佇列前已離開者不出圖)、測試與文件,單獨重跑 `Limit` 20 passing(新增 3 案)、`Gate` 36 passing,全套未重跑。新增 `test/api-WHc2pngServerGate.test.mjs`、`test/api-WHc2pngServerLimit.test.mjs` 與共用工具 `test/tools/serverCopy.mjs`。
- 變異(mutcheck,改動行):全集 410 個,執行 342 個(`WHc2pngServer.mjs` 前 190 行抽樣 70/138,其餘全跑);補案與重跑後,除 9 列等價外皆被殺;處置見帳本 `rulebook_server.md`、`rulebook_input.md`〈變異〉。
- 平行取得 Chrome 之事件驗收(清空快取後只下載一次)最近一次為 2026-11-25(帳本 R19),其後未重做。
- 建置之最近一次實跑比對為 2026-11-02;其後由 `unit-dist` 以副本建置驗證。`dist/`、`docs/` 維持已提交內容,由發布流程重建。

## 功能現況

| 功能 | 狀態 | 規則 | 測試檔 |
|---|---|---|---|
| `WHc2png`(src/dist)Highcharts 轉 png,single/alive 模式 | 完成;只支援 Windows(自帶 Chrome),非 Windows 須明給 `whOpt.executablePath`,出圖案例以 skip 呈現 | R1、R4、R5、R6、R9、R10 | `unit-WHc2png`、`unit-dist`、`unit-hcResolve` |
| 注入防護(`</script>`、`$`) | 完成 | R7、R8 | `unit-inject` |
| 建置(`toolg/gDistRollup.mjs`、`toolg/cleanFolder.mjs`,依 dspec〈自有套件之發布與建置腳本〉標準寫法) | 完成;測試以副本並指定 cwd 執行 toolg 腳本(`test/tools/buildCopy.mjs`) | R1、R2、R3、R5 | `unit-buildScript`、`unit-dist`、`unit-hcResolve` |
| `WHc2pngServer` 之驗證、來源與失敗回覆 | 完成;一律經關卡(w-serv-gate):`token`、`verify` 皆未給時不驗證並於啟動時提示;來源由 `allowedOrigins` 決定(預設任意來源;只能列 http、https 來源,自訂協定與 `null` 不可列),`cors` 只收 `origin` 以外之設定且只及於本套件之路由;失敗回 4xx、5xx 與 `{ err, code[, data] }`,出圖失敗之原文只在伺服器端紀錄;使用端自加之路由須經 `server.app.gate.route` | R14、R25、R26、R30、R31、R35 | `api-WHc2pngServerGate`、`api-WHc2pngServerPath`、`api-WHc2pngServerSecurity`、`api-WHc2pngServerOpt` |
| `WHc2pngServer` 之上限、時限與停止 | 完成;本體 `maxBytes`(預設 10 MB)、同時出圖 `maxConcurrent`(2)、等候 `maxQueue`(50)與 `queueTimeoutMs`(60 秒);請求端於開始出圖前離開(含進入佇列之前)即不占名額、不出圖;收本體 180 秒、整個請求 290 秒、單次出圖未給時限者補 60 秒(四者為常數,不開放);停止時先等執行中之出圖完成才關閉常駐瀏覽器,停止後可再啟動 | R32、R33、R34 | `api-WHc2pngServerLimit`、`api-WHc2pngServerGate`、`api-WHc2pngServerSecurity`(真瀏覽器) |
| `WHc2pngServer` 之啟動與設定(白名單 whOpt、只綁本機) | 完成;請求端 `whOpt.timeout` 不在白名單(被忽略並列入 `ignoredWhOpt`),只能由伺服器端 `opt.whOpt.timeout` 提供;安全相關之鍵給了而無效同步拋錯而不啟動;啟動失敗以固定訊息 reject(系統錯誤碼於 `err.code`) | R12、R13、R15、R18、R23、R29 | `api-WHc2pngServer`、`api-WHc2pngServerSecurity`、`api-WHc2pngServerStart`、`api-WHc2pngServerOpt` |
| `whOpt.timeout`(單次出圖允許時長)、`whOpt.onTrace`(觀察回調):整包轉傳至 w-html2png,語意以其說明為準;JSDoc/README 已列 | 完成;`WHc2png` 未給時不限時,`WHc2pngServer` 未給或無效時補 60000 | R18、R33 | `unit-whOptTimeout`、`api-WHc2pngServerSecurity` |
| 對 w-html2png 只走公開入口(取 chrome.exe 路徑經 `ensureBins`) | 完成 | R17 | `unit-publicEntry`(+ `test/tools/chromeExe.mjs`) |
| 輸入參數之檢測:`width`/`height` 以 `isenum({min:1,max})`、`scale` 以 `isenum({gt:0,max})` 轉數值、未給或無效或超出範圍取預設 700/400/3(上限 20000/20000/10,總像素逾 64,000,000 則三者皆取預設);`opt` 收一般物件(含 `{}`)、有自有鍵之物件或非空字串,`whOpt` 收一般物件,其餘 reject 帶 `code` 之 `Error`(`E_INVALID_OPT`、`E_INVALID_WHOPT`、`E_READ_HIGHCHARTS`;固定訊息,含無法序列化為 JSON 之 `opt`);`execJsHead`/`execJsPost` 字串→`[s]`、陣列原樣、其他不給;讀 highcharts 經 `fsReadText`+`chkFsResult`;Server `port`、`cors`、`whOpt` 嚴格(無效同步拋固定訊息;`whOpt` 於啟動時取副本)、`apiName`/`host` 經 `getOptReader` 寬鬆讀取、opt 非純物件同步拋;請求未帶或無效尺寸取 WHc2png 之預設(單一來源);JSON5 解析失敗與錯誤訊息固定且不帶值 | 完成(Breaking,見 README〈Breaking changes〉) | R14、R20–R29(`rulebook_input.md`) | `unit-WHc2pngOpt`、`unit-WHc2pngInput`、`api-WHc2pngServerOpt`、`api-WHc2pngServerStart`、`api-WHc2pngServerSecurity` |
| 測試取得內附 Chrome:集中於 `test/tools/chromeExe.mjs`(`getChromeExe(this)`/`getChromeInfo(this)`,11 個使用 Chrome 之測試檔於 `before` 呼叫,含隱式取得者)、取得處時限 `CHROME_BUDGET_MS`(`fsEnsureBinsBudget` × 2〔並行〕= 12,140,000 ms,不自寫算式)、跨程序只下載一次(只經公開入口 `WHtml2png.ensureBins`,無 seed;鎖來自 w-html2png 1.0.95 之 `dist`,`unit-chromeAcquire` 守門其含 `lock-wait`)、事件驗收(`W_HC2PNG_CHROME_TRACE` + `test/tools/chromeTrace.mjs`) | 完成;`package.json` 之 `scripts.test` 不改 | R19 | `unit-chromeAcquire`(接線案逐檔一案;含 3 個並行子行程之 `test/tools/childAcquire.mjs`)與 11 個使用 Chrome 之測試檔 |

## 已知缺口與待辦

- 待主控裁示:①總像素逾上限時三者皆退回預設,非等比縮小(R20);②`port` 0 拒收(R23)。
- 已裁示(主控 2026-12-23):`opt` 之訊息與實際一致、`null` 取預設 `{}`(R28)。未給 `allowedOrigins` 時允許任意來源(`cors` 不收 `origin`),README 已寫明(R14)。
- 出圖名額自寫於 `src/_genDrawQueue.mjs`;wsemi `pmQueue` 提供移除等候中之工作後可改用(回饋 #14)。
- R19 之 seed 步驟已於第 633 項移除(w-html2png 1.0.95 起公開入口帶鎖,回饋之承接見 `sgud/feedback/feedback.md`);R19 限制見帳本 R19〈已知限制〉(鏡像環境變數使預算放大、並行案於快取已備妥時不證明鎖)。非 Windows(CI 為 Linux)未實跑本輪新測試之全套:`getChromeInfo` 之非 Windows 分支僅驗 ctx 後回傳空值,該分支以單元案覆蓋「漏傳 this 即拋錯」,未於 Linux 實跑。

- R11(繪圖失敗不得以空白圖 resolve):仍刻意不套於 API。w-html2png 1.0.57 README 載有 `opt.rejectOnPageError`,可評估啟用;**待主控裁示**,未做、未實測。
- 測試現仍明給 `whOpt.executablePath`(順帶涵蓋傳遞);w-html2png 1.0.57 後預設 Chrome 與 cwd 無關,可選擇改為不明給以直接涵蓋「預設 Chrome + 他處 cwd」,屬可選強化,未做。
- `src` 引用 `lodash-es` 而未宣告(生態系慣例),嚴格版面(pnpm `hoist=false`)下 src 用法可能失敗;dist 不受影響(見帳本〈已知限制〉)。
- 測試之兩項已知限制(低,未改;見帳本〈已知限制〉):R2 探針案在「拿掉 `runin` 且 `path` 列入 `external`」時看不出;`test/tools/child.mjs` 之 `runNode` 於 `exit` 即回傳輸出。
- 新裝 `node_modules` 後首次出圖須下載 Chrome(約 31 秒,快取於 `node_modules/w-html2png/bin-cache/`)。
- `toolg/gDocsExams.mjs` 存在但 `script.txt` 未列其發布列(`script.txt` 由使用者維護,agent 不改);是否列入待使用者決定。

## 標準圖

- 本套件無 pixel baseline 標準圖(`test/pics/` 不存在);出圖斷言以尺寸、非白像素數與同機 src/dist 互比為主。基準 `test/test-scl{a,b}.b64` 未重產。
