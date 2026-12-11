# 狀態(現況)

本檔只記現況,不寫過程(過程見 `sgud/exp/experience.md`);規則見 `sgud/rule/rulebook.md`。最近更新:2026-12-11(主控排程第 1056 項:輸入參數之檢測——尺寸上限與無效取預設、埠號嚴格、請求未帶尺寸取預設、訊息不帶值,帳本 R20–R26,`sgud/rule/rulebook_input.md`)。

## 最近一次驗證

- 日期:2026-12-11,Windows,Node v24.22.1。相依:`wsemi` 1.9.112、`w-html2png` 1.0.122、`w-package-tools` 1.1.40(`package.json` 之 `version` 1.1.75 未動)。改 `src/WHc2png.mjs`、`src/WHc2pngServer.mjs`、`test/api-WHc2pngServerSecurity.test.mjs`,新增 `test/unit-WHc2pngOpt.test.mjs`(13 案)、`test/api-WHc2pngServerOpt.test.mjs`(14 案)、`test/tools/measureSize.mjs`(上限量測)。
- 全套 `npm test`(平行)連跑兩次:**108 passing**、0 failing、0 pending(2m24s、2m23s);上一輪全套 79 passing(本輪新增 27 案:`unit-WHc2pngOpt` 13、`api-WHc2pngServerOpt` 14;另 `unit-chromeAcquire` 35 → 37,其接線案逐檔一案)。本輪新測試對修前 `src`(`git archive HEAD src` 之鏡像)17 案紅、正對照 10 案綠;eslint(改動檔)0 問題;private-guard CLEAN。
- 變異(mutcheck,`--test-files` 限本輪之測試):兩組 114 個變異,補案與重跑後全數擊殺,1 個等價(M035);摘要與處置見帳本 `rulebook_input.md`〈變異〉。
- 前一輪(2026-12-09)只改 `test/unit-dist.test.mjs`。相依:`w-package-tools` 1.1.40、`w-html2png` 1.0.119。跑 `unit-dist` 9 passing;`unit-publicEntry`、`unit-chromeAcquire`、`unit-buildScript` 共 43 passing;eslint(改動檔)0 問題。**全套未跑**(由主控於凍結碼跑)。
- 全套之上次實跑:2026-11-25,Windows。相依:`w-html2png` 1.0.95(`package.json` 為 `^1.0.95`;其 `dist` 以 wsemi 1.9.76 建置,公開入口帶跨程序鎖)、`wsemi` 1.9.76(`package.json` 為 `^1.9.76`,node_modules 內單一提升之副本)、`w-package-tools` ^1.1.30(`package.json` 之 `version` 1.1.46 未動)。
- 全套 `npm test`(`mocha --parallel "test/*.test.mjs" --timeout 180000`):**79 passing**、0 failing、0 pending(清空 `node_modules/w-html2png/bin-cache` 後約 54 秒、快取命中約 28 秒;`unit-chromeAcquire` 35 案,其餘 44);第 632 項後基準 73 passing。發布包解開之目錄(`npm pack`、於該目錄自行安裝相依、`NODE_OPTIONS` 解析守門)同樣 79 passing,該目錄自己之快取亦只下載一次。
- 清空快取後平行全套之事件驗收(`test/tools/chromeTrace.mjs`,第 633 項):1 個行程下載 8 檔(`download` 8 次,各分割 1 次)、`publish` placed 1 次、8 個行程 `lock-wait` 皆 `start`/`end hit:true`、`lock-skip` 0、`settle` 失敗 0,判讀離開碼 0;單檔清空快取後 `unit-inject`(隱式取得)、`unit-hcResolve`(明給)、`unit-chromeAcquire`(3 個並行子行程)各只下載一次(各 `download` 8 次、1 行程)。
- 新測試之變異 25 項全數被擊殺(含對 w-html2png 1.0.94 之 `dist` 判鎖,帳本 R19);eslint(`test`、`src`、`toolg`)0 問題;private-guard CLEAN。
- 上一輪(2026-11-03)驗證:全套 44 passing;R18 新測試修前紅(w-html2png 1.0.64)、7 個變異全數被擊殺。
- 建置實跑(2026-11-02):`dist/w-hc2png.umd.js`(8897 B)與 `.map`(15008 B)和已提交者逐位元相同;`docs/` 僅 jsdoc 產生時間戳差異。本輪未重跑(只改 JSDoc 註解與 Server 註解;`unit-dist` 以副本實跑建置通過)。
- 發布:未發布(發布由主控進行);`dist/`、`docs/` 於工作樹維持已提交內容(JSDoc 新增之 `whOpt.timeout`/`whOpt.onTrace` 待發布時重建 `dist/`、`docs/`)。

## 功能現況

| 功能 | 狀態 | 規則 | 測試檔 |
|---|---|---|---|
| `WHc2png`(src/dist)Highcharts 轉 png,single/alive 模式 | 完成;只支援 Windows(自帶 Chrome),非 Windows 須明給 `whOpt.executablePath`,出圖案例以 skip 呈現 | R1、R4、R5、R6、R9、R10 | `unit-WHc2png`、`unit-dist`、`unit-hcResolve` |
| 注入防護(`</script>`、`$`) | 完成 | R7、R8 | `unit-inject` |
| 建置(`toolg/gDistRollup.mjs`、`toolg/cleanFolder.mjs`,依 dspec〈自有套件之發布與建置腳本〉標準寫法) | 完成;測試以副本並指定 cwd 執行 toolg 腳本(`test/tools/buildCopy.mjs`) | R1、R2、R3、R5 | `unit-buildScript`、`unit-dist`、`unit-hcResolve` |
| `WHc2pngServer`(白名單 whOpt、只綁本機、cors 可設) | 完成;請求端 `whOpt.timeout` 不在白名單(被忽略並列入 `ignoredWhOpt`),只能由伺服器端 `opt.whOpt.timeout` 提供 | R12–R15、R18 | `api-WHc2pngServer`、`api-WHc2pngServerSecurity` |
| `whOpt.timeout`(單次出圖允許時長)、`whOpt.onTrace`(觀察回調):整包轉傳至 w-html2png,語意以其說明為準;JSDoc/README 已列 | 完成;未給時行為不變(不加預設時限) | R18 | `unit-whOptTimeout`、`api-WHc2pngServerSecurity` |
| 對 w-html2png 只走公開入口(取 chrome.exe 路徑經 `ensureBins`) | 完成 | R17 | `unit-publicEntry`(+ `test/tools/chromeExe.mjs`) |
| 輸入參數之檢測:`width`/`height`/`scale` 以 `isenum({gt:0,max})` 轉數值、未給或無效或逾上限取預設 700/400/3(上限 20000/20000/10,總像素逾 64,000,000 則三者皆取預設);`execJsHead`/`execJsPost` 字串→`[s]`、陣列原樣、其他不給;讀 highcharts 經 `fsReadText`+`chkFsResult`;Server `port` 嚴格(無效同步拋固定訊息,未給 8080)、`apiName`/`host`/`cors`/`whOpt` 經 `getOptReader` 寬鬆讀取、opt 非純物件同步拋;請求未帶或無效尺寸取 WHc2png 之預設(單一來源);JSON5 解析失敗與錯誤訊息固定且不帶值(`getErrorMessage`、`maskDiagCtrl`) | 完成(Breaking:舊版對無效尺寸之 reject 已移除,README〈Breaking changes〉) | R20–R26(`rulebook_input.md`) | `unit-WHc2pngOpt`、`api-WHc2pngServerOpt`、`api-WHc2pngServerSecurity` |
| 測試取得內附 Chrome:集中於 `test/tools/chromeExe.mjs`(`getChromeExe(this)`/`getChromeInfo(this)`,10 個使用 Chrome 之測試檔於 `before` 呼叫,含隱式取得者)、取得處時限 `CHROME_BUDGET_MS`(`fsEnsureBinsBudget` × 2〔並行〕= 12,140,000 ms,不自寫算式)、跨程序只下載一次(只經公開入口 `WHtml2png.ensureBins`,無 seed;鎖來自 w-html2png 1.0.95 之 `dist`,`unit-chromeAcquire` 守門其含 `lock-wait`)、事件驗收(`W_HC2PNG_CHROME_TRACE` + `test/tools/chromeTrace.mjs`) | 完成;`package.json` 之 `scripts.test` 不改 | R19 | `unit-chromeAcquire`(35 案,含 3 個並行子行程之 `test/tools/childAcquire.mjs`)與 10 個使用 Chrome 之測試檔 |

## 已知缺口與待辦

- 第 1056 項之待裁示(已交主控,未裁):①寬高之下界 `gt:0` 使 (0, 0.5) 之值交 w-html2png 以其 `cint` 後之 `<= 0` 拒收(未取預設;建議寬高改 `{min:1,max}`);②`WHc2png` 之 opt 給 `{}` 為 reject(`iseobj({})` 為 false,與 JSDoc 之預設 `{}` 不符),且訊息非 V19 格式;③Hapi/Node 之啟動錯誤含值(`apiName` 含不允許之字元、`host` 無法解析、`cors` 物件不合),屬他方主責,可否於本層改固定訊息;④`kpPlotfun`(`src/WHc2pngServer.mjs`)疑為死碼,只報告未刪;⑤總像素逾上限時三者皆退回預設(非等比縮小);⑥`port` 0 拒收(`use:'port'` 為 1~65535;修前 0 由作業系統配發);⑦JSDoc 新列 `opt.debug`/`opt.funLog`(getOptReader 之既有行為,可否決)。另 w-html2png 之頁面快取以 `deviceScaleFactor` 為鍵而無上限,已記回饋。

- R19 之 seed 步驟已於第 633 項移除(w-html2png 1.0.95 起公開入口帶鎖,回饋之承接見 `sgud/feedback/feedback.md`);R19 限制見帳本 R19〈已知限制〉(鏡像環境變數使預算放大、並行案於快取已備妥時不證明鎖)。非 Windows(CI 為 Linux)未實跑本輪新測試之全套:`getChromeInfo` 之非 Windows 分支僅驗 ctx 後回傳空值,該分支以單元案覆蓋「漏傳 this 即拋錯」,未於 Linux 實跑。

- R11(繪圖失敗不得以空白圖 resolve):仍刻意不套於 API。w-html2png 1.0.57 README 載有 `opt.rejectOnPageError`,可評估啟用;**待主控裁示**,本輪未做、未實測。
- 測試現仍明給 `whOpt.executablePath`(順帶涵蓋傳遞);w-html2png 1.0.57 後預設 Chrome 與 cwd 無關,可選擇改為不明給以直接涵蓋「預設 Chrome + 他處 cwd」,屬可選強化,未做。
- `src` 引用 `lodash-es` 而未宣告(生態系慣例),嚴格版面(pnpm `hoist=false`)下 src 用法可能失敗;dist 不受影響(見帳本〈已知限制〉)。
- 測試之兩項已知限制(低,未改;見帳本〈已知限制〉):R2 探針案在「拿掉 `runin` 且 `path` 列入 `external`」時看不出;`test/tools/child.mjs` 之 `runNode` 於 `exit` 即回傳輸出。
- 新裝 `node_modules` 後首次出圖須下載 Chrome(約 31 秒,快取於 `node_modules/w-html2png/bin-cache/`)。
- `toolg/gDocsExams.mjs` 存在但 `script.txt` 未列其發布列(`script.txt` 由使用者維護,agent 不改);是否列入待使用者決定。

## 標準圖

- 本套件無 pixel baseline 標準圖(`test/pics/` 不存在);出圖斷言以尺寸、非白像素數與同機 src/dist 互比為主。本輪 0 張改變。
