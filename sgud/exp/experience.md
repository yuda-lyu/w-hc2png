# 累積經驗

本檔為執行工作時特有之累積經驗,留給後續之嘗試、執行與判斷,由agent自行編列、擴充與維護.

## 環境與測試執行(2026-10-14,審計 run01)

- **npm 12 預設封鎖相依套件之 postinstall**:新裝後 `node_modules/w-html2png/chrome/` 不存在,免安裝 Chrome 於第一次出圖時才下載(約 200MB、本機約 24 秒)。此時直接跑 `npm test`(`--parallel`)會因兩個 worker 同時下載而撞檔(`ENOENT ... portable.zip.00N.download`),4 案全敗。對策:先以單一行程出一次圖(或呼叫 `WHtml2png.ensureBins()`;`w-html2png/src/autoDownloadFiles.mjs` 於 1.0.57 已移除)把 Chrome 下載好再跑測試;根因在 w-html2png;**w-html2png 1.0.54 起已修(多行程同時首次使用只下載一份),此段僅適用 ≤1.0.53**。
- **既有測試以 base64 逐位元比對 2025-07-03 之基準**(`test/test-scl{a,b}.b64`):本機穩態 4/4 失敗,差異只在標題文字反鋸齒 9 像素(最大通道差 9);同機重複出圖逐位元一致。未經授權不得重產基準圖;改法見審計回應 R6/T-d。
- 機上常有他方之使用者目錄下 `ms-playwright\chromium_headless_shell-*` 行程,非本套件所啟,勿殺;本套件之 Chrome 路徑(w-html2png ≤1.0.56)為 `node_modules/w-html2png/chrome/portable/App/Chrome-bin/138.0.7204.97/chrome.exe`;**1.0.57 起**改為 `node_modules/w-html2png/bin-cache/<組識別>/portable/App/Chrome-bin/<版本>/chrome.exe`(`WHtml2png.ensureBins()` 取得,與 cwd 無關;組根層之 `Chrome-bin/chrome.exe` 為啟動器,測試明給 `executablePath` 時不取它),見下方〈w-html2png 1.0.57〉。
- 對含 `node_modules` 之 `./tmp` 跑 `du -sh` 會超過 120 秒,勿用。

## 打包(dist)

- playwright-core **不可打包**:其延遲 `require('chromium-bidi/…')` 會被 commonjs 外掛提升為載入即執行;且以 `path.join(__dirname,'..')` 找自身 `package.json`/`browsers.json`(`lib/coreBundle.js:10714-10720`、`:29405`),打包後被改寫為必拋錯之 `commonjsRequire`。只外部化 chromium-bidi 無效。
- 未給 `runin` 時 w-package-tools 預設 browser(`preferBuiltins:false`),Node 內建模組全部印「could not be resolved」;本套件為 Node-only,應給 `runin:'nodejs'`。
- `rollupFiles` 開頭即清空 `fdTar`:在 `./tmp` 建變體時每個變體用專屬資料夾。
- 判斷 dist 是否打包了某套件:讀 `*.umd.js.map` 之 `sources`;判斷外部模組:讀 UMD 頭 `module.exports=t(require(...))` 之清單。

- **不要內嵌有模組層狀態之自有套件(w-html2png)**:內嵌後同行程會有多份常駐瀏覽器與 `pmDownload`(main 與 src 並用時 2 個瀏覽器,dist 之 `close()` 關不到 src 者)。改 `import WHtml2png from 'w-html2png'`(引 main=CJS dist)並列 external(審計 run01 之 S9),外部模組只剩內建與已宣告相依,且三入口共用一個實例。
- 補宣告「自有套件之相依」(例如在本套件 package.json 加 playwright-core)違反全域規範 §7,改從打包策略解決。

## 頁面注入

- w-html2png 以 `g.replace('{cXxx}', 字串)` 填模板:替換值中之 `$&`、`$'`、`$$`、`` $` `` 會被當特殊樣式。Highcharts `modules/annotations.js` 內唯一一處 `"\\$&"` 因此每次被改寫為 `"\\{cExecJsHead}"`;使用者文字 `A$&B` 變 `A{cExecJsPost}B`、`it$'s` 得全白圖。本套件以 `JSON.stringify` 嵌入 opt 時須跳脫 `<`(防 `</script>`)與 `$`(`$`)。
- 頁內探針手法:以字串 opt 在頁面內檢查 `document.scripts[i].text` 並把結果寫進圖表標題,直接在截圖上讀結果。

## 實作與測試(2026-10-14,run02)

- **絕不執行 `toolg/gDistRollup.mjs`、`toolg/cleanFolder.mjs`**(寫死 `./dist`、`./docs`,為受追蹤檔)。建置驗證走 `test/tools/distBuildCli.mjs`(與 gDistRollup 共用 `toolg/distConfig.mjs` 之 `buildDist`,且拒絕 `test/_tmp` 以外之輸出),或於 `./tmp` 之腳本 import `buildDist`。(2026-11-02 依 dspec〈自有套件之發布與建置腳本〉撤,改回標準寫法:`distConfig.mjs`、`distBuildCli.mjs` 已移除,測試改以副本並指定 cwd 執行 toolg 腳本,見下則。)
- **建置腳本之測試用副本並指定 cwd 執行(2026-11-02,dspec 規則 4)**:`toolg/gDistRollup.mjs`、`toolg/cleanFolder.mjs` 寫相對 cwd 之 `./src`、`./dist`、`dist`、`docs`,測試把 `src`、`toolg`、`package.json` 複製到 `test/_tmp/<案名>/`(輔助 `test/tools/buildCopy.mjs` 之 `makeBuildCopy`/`runToolg`),以 `spawn` 指定 cwd=副本執行,產物與清空皆落在副本、不觸及 repo 之 `dist/`、`docs/`。副本位於 repo 內,副本內的 `import 'w-package-tools/...'`、rollup 的模組解析皆經上層資料夾找到 repo 之 `node_modules`,**不需建 junction/symlink**(免去拆連結之風險)。仍禁在 repo 根直接執行 `toolg/gDistRollup.mjs`、`toolg/cleanFolder.mjs` 當測試(會清空受追蹤之 `dist/`、`docs/`);須在 repo 根實跑發布列驗證時,先把 `dist/`、`docs/` 複製到 `./tmp/` 備份,跑完比對(2026-11-02 實跑:`dist/` 兩檔與已提交者逐位元相同,`docs/` 僅 jsdoc 產生時間戳一行之差),再把 `docs/` 時間戳差異檔以備份覆蓋回去,免得工作樹留下無意義變更。
- **`runin: 'nodejs'` 在現行 src 下無可觀察效果(2026-11-02 變異證明所得)**:src 只用已列 external 之 `fs`、`module`,拿掉 `runin` 後產物逐位元不變、建置輸出也無 `could not be resolved`,故單測建置本身無法鑑別 R2。測試改在副本的 entry 頂端加 `import nodePath from 'path'`(未列 external 之內建模組),有 `runin:'nodejs'` 時無警告,拿掉則出現 `"path" is imported by …, but could not be resolved`(`unit-dist` 之 `should resolve unlisted Node builtins when building as nodejs`)。
- **背景指令不要再加 `&`**:Bash 工具 `run_in_background` 已是背景執行,結尾再加 `&` 會讓指令實際繼續跑、而前景殼立即結束,看似「沒跑」而重複啟動;`quiet-run --lock` 會讓第二份排隊,等到你已改檔後才執行,產生與目前程式不符之假紅。
- 修前紅燈證據:以 `git show HEAD:<path>` 把 src/toolg 取到 `./tmp/run02/before/`,再以 shim 重現舊建置設定,並讓 `before/node_modules` 以 junction 指向 repo 之 `node_modules`(HEAD 之 src 以 cwd 讀 highcharts,w-html2png 以 cwd 找 Chrome;不這樣做會因環境而全紅)。拆除時先 `cmd /c rmdir <junction>` 並確認不存在,再刪其餘(`tmp/run02/setup-before.mjs --remove`)。
- 專案 eslint 之 `comma-dangle` 對 `exports` 為 `never`:`export { a, b }` 不可帶尾逗號;lint 指令:`node node_modules/eslint/bin/eslint.js --no-eslintrc -c .eslintrc.js --resolve-plugins-relative-to . <檔>`。`srv.mjs:11` 有既有之 no-unused-vars 錯誤(未改)。
- npm 12 之 `npm pack --json` 回傳以套件名為鍵之物件(非陣列)。
- Server 預設 `host:'localhost'` 在本機綁 `::1`;以 `fetch('http://localhost:…')` 可連,以區網 IPv4 連線被拒(測試以此斷言「只綁本機」)。
- CORS 標頭只在請求帶 `Origin` 時出現;測 `cors` 時以無效 width 讓服務不需出圖即回應。
- 測「請求端 executablePath 被忽略」時用一個存在但不可執行之檔案(如 `package.json`):若未被忽略會 `spawn EFTYPE` 而失敗,且不會開出任何視窗。
- 頁內探針:以使用者 `execJsPost` 掛 `window.addEventListener('load', …)` 讀 `.highcharts-title` 之 `textContent`,結果畫成左上角色塊再取像素判讀;探針原始碼不可含 `$`、`<`(以 `String.fromCharCode` 組字),以免被 w-html2png 之模板替換改寫。
- 自寫之 PNG 解碼(`test/tools/png.mjs`)已與 playwright-core 內建 pngjs 逐位元比對一致;Chromium 截圖為 8-bit RGB 非交錯。

## w-html2png 1.0.57(2026-10-31,主控排程第 182 項)

- **深層匯入是上游整理時第一個壞的東西**:測試曾 `import('w-html2png/src/autoDownloadFiles.mjs')` 取 `fpExe`,1.0.57 移除後三個測試檔之 `before` hook 拋 `ERR_MODULE_NOT_FOUND`,**該檔所有案例都不執行**(不是只壞一案),全套輸出像「3 failing」而非「幾十案全壞」。取 chrome 路徑改走公開入口 `WHtml2png.ensureBins()`(`test/tools/chromeExe.mjs`);盤點由 `test/unit-publicEntry.test.mjs` 自動做(帳本 R17)。
- `ensureBins()` 回傳 `{ chrome: <組資料夾> }`,另有**不可列舉**之 `bundles.chrome.files[組內路徑]`(`Object.keys(bins)` 只見 `chrome`);組內有兩個 `chrome.exe`:`portable/App/Chrome-bin/chrome.exe`(啟動器)與 `portable/App/Chrome-bin/<版本>/chrome.exe`(w-html2png 內部取後者),以 `/^portable\/App\/Chrome-bin\/[^/]+\/chrome\.exe$/` 篩出唯一一筆,版本不寫死。
- 首次 `ensureBins()` 於本機約 31 秒(下載 8 個分割、校驗、解壓 107 檔);之後自快取取得。快取在 `node_modules/w-html2png/bin-cache/`,重裝 `node_modules` 會清掉而須重取。
- 預設 Chrome 與 cwd 無關(實測:空 cwd 不給 `executablePath` 出圖成功,cwd 內無任何新檔);故「測試於他處 cwd 須明給 `executablePath`」之舊理由已失效。現有測試仍明給(順帶涵蓋 `whOpt.executablePath` 之傳遞),不是為了 cwd。
- 掃描「深層匯入」之測試,其 fixture 字串與正規式不得讓測試檔自己被掃到:以 `['w-html2png','src','…'].join('/')` 組字串、正規式以 `\/` 跳脫,否則實際檔案掃描恆有 1 筆自我命中。
- 變異還原不用 git(禁用 checkout/restore/stash):變異前以 `git hash-object <檔>` 記雜湊,以 Edit 還原後再比對雜湊一致。
- `npm i` 之副作用:`package.json` 檔尾補了換行(原無),無其他格式差異。

## w-html2png 1.0.65 / `whOpt.timeout` 轉傳(2026-11-03,Gitea #61)

- **轉傳類測試不能只看出圖結果**:`timeout: 60000` 時「被轉傳」與「被丟棄」皆正常回圖,issue 第 2.2 項單獨成立不了守護;須經 `whOpt.onTrace`(同樣整包轉傳)取 `attempt` 事件的 `timeout` 欄位(給了為該值、未給為 `null`),才能證明值到達 w-html2png。事件同步輔助 `test/tools/trace.mjs`(`makeTrace`)。
- **`timeout: 1` 逾時發生於瀏覽器啟動中**(alive、single 皆然):訊息為 `timeout[1ms] in strategy.acquire (browser will be closed after launch)`,啟動完成後才在背景關閉並發 `browser-close` 事件;測試結束前 `await tr.wait('browser-close')`,免得留下殘留 chrome 與下一案重疊。永不到達時由 mocha 逾時判失敗,不另設固定等待。
- **Server 請求端 `timeout` 的防線要雙向測**:伺服器端 1ms + 請求端 60000(防放寬;白名單誤加則請求端覆蓋而回圖)、伺服器端 60000 + 請求端 1(防收緊;誤加則逾時)。兩個方向的變異各只被其中一案擊殺。
- **升 w-html2png 會洗掉 Chrome 快取**:`npm i w-html2png@x` 重建 `node_modules/w-html2png/`,其下 `bin-cache/`(約 400 MB)隨之消失,首次出圖須重新下載(約 30 秒且需網路)。先把 `bin-cache` 以 `mv` 搬到 `./tmp/`(同磁碟,瞬間完成),`npm i` 後搬回原位;搬回後以 `ls` 回驗。
- **取閱未安裝套件之內容**:`npm pack <名>@<版> --pack-destination ./tmp/…` 後以**相對路徑**解開(`tar -xzf ./tmp/…/x.tgz -C ./tmp/…`);Git Bash 的 `tar` 會把 `C:/…` 當成 `主機:路徑` 而失敗。
- **變異副本的跑法**:把 `src/`、`test/tools/` 與待測的測試檔複製到 `test/_tmp/<案名>/<變異id>/`(gitignore),在副本內以字串替換套用單點變異,以 `node node_modules/mocha/bin/mocha.js --no-parallel <副本測試檔>` 在 repo 根為 cwd 執行;副本在 repo 內,模組解析往上找到 repo 之 `node_modules`,不需 junction。腳本須先跑一個不變異之對照組(確認副本本身全綠),否則「被擊殺」可能只是副本壞了。

## 平行測試取得 Chrome:集中、時限、只下載一次(2026-11-25,主控排程第 632 項;帳本 R19)

- **事故形狀**:依賴升版清空 `node_modules/w-html2png/bin-cache` 後 `mocha --parallel` 各檔各自取 Chrome(約 402 MB),互搶頻寬,hook/案之 180 秒不足而 7 案逾時;3 檔未給 `executablePath`,是出圖時**隱式**取得(只改 `chromeExe.mjs` 涵蓋不到),須各檔 `before` 先備妥。
- **本機網路下載很快(單程序約 30 秒),真 180 秒逾時不易重現**:修前紅以縮小時限重現——清空快取後 `npx mocha --parallel "test/*.test.mjs" --timeout 60000`,舊測試 20 passing / 7 failing(4 處明給 + 3 處隱式),同指令修後 70 passing。修前後都要先清空快取;紅燈那輪結束後快取仍完整(下載行程未被殺),不必另清,但下一輪驗收前仍要清。
- **升級本套件之 wsemi 不會讓 w-html2png 內部取得帶鎖**:w-html2png 1.0.94 之 `dist/w-html2png.umd.js` 內嵌打包舊版 `fsEnsureBins`(`lock-wait` 0 處);只升 wsemi 並集中取得時,實測清空快取後 6 個行程各下載 8 檔(48 次 `download` 事件、0 次 `lock-wait`),全套仍綠(下載夠快)——**全綠不證明只下載一次**,須看事件。對自有套件之依賴,先 Grep 其 `dist` 是否內嵌所需版本之功能,不要只看 `npm ls` 之去重結果。當時因此 `ensureChromeBins` 先以本套件之 wsemi(帶鎖)依 w-html2png 之清單 seed,再經公開入口取路徑(**第 633 項已移除 seed**:w-html2png 1.0.95 起以 wsemi 1.9.76 建置,公開入口即帶鎖,見下一小節〈移除 seed、預算改由函數求得〉)。
- **事件驗收**:`W_HC2PNG_CHROME_TRACE=<檔>` 令 `chromeExe.mjs` 把 `onTrace`/`onProgress` 事件逐列寫檔(含 pid),`test/tools/chromeTrace.mjs` 判讀。實測(清空快取、`npm test`):1 個 pid 下載 8 檔(各 1 次)、`publish placed` 1 次、5 個 pid 出現 `lock-wait start` 且皆 `end hit:true`。事件之 `onProgress` `wait` 帶 `pid`(持有者)會蓋掉本行程 pid,寫檔時另存為 `evPid`。
- **`this.timeout(n)` 於執行中之 hook 會重設計時**(mocha `Runnable#timeout` 有計時器即 `resetTimeout`),故 `getChromeExe(this)` 不必放在 hook 第一行;但仍以呼叫處為準,hook 內其他步驟另受該時限。取得時限用 `ctx.timeout(CHROME_BUDGET_MS)` 覆寫該 hook,不放寬 `--timeout 180000`,其餘案不長。
- **預算常數推導(第 632 項之舊作法,第 633 項已由函數取代)**:wsemi `lockBudget` = 下載次數 × `totalMs` + 解壓批數 × (`totalMs` + 5 秒) + min(`totalMs`, 60 秒);`totalMs` 已含 `maxAttempts` 重試,故不再相乘。chrome 組:1 個壓縮檔 8 分割、107 個成員路徑共 6157 字元(每批至多 6000 字元 ⇒ 2 批)。測試端自寫此算式並多留 1 批餘裕(3 批,3,375,000 ms),且 `totalMs` 明給 300000 短於 wsemi 預設 600000;改用 `fsEnsureBinsBudget` 後兩者皆消失(實值 6,070,000,兩倍 12,140,000)。
- **接線測試**:站點全集不手列,自檔案系統掃 `test/*.test.mjs` 是否用 Chrome(`WHc2png(`、`WHc2pngServer(`、`fpChildDraw`、`fpChildDual`)並逐檔斷言於 `before` 內 `await getChromeExe(this)`;掃描器本身以正反例自測。漏傳 `this` 於所有平台皆拋錯(非 Windows 亦驗)。27 項變異(含接線、預算、seed 順序與失敗不續行、掃描器與判讀器)全擊殺。獨立複審另抓到:掃描器須先去註解(否則註解中之字樣使接線案誤過)、站點全集除呼叫外須含匯入出圖入口者、事件判讀須判 `lock-skip` 與取得中被終止之行程、測試自己不得清掉外部驗收設定之環境變數(存舊值、finally 還原)、取得放 hook 首句使該 hook 時限整段適用。
- **清空快取之作法**:先 `lstat` 逐項確認 `bin-cache` 下無目錄連結再 `fs.rmSync`,刪後回驗不存在;腳本放 `./tmp/`。

### 移除 seed、預算改由函數求得(2026-11-25,主控排程第 633 項;帳本 R19)

- **移除前先確認擁有者套件之 `main` 已帶鎖**:`node_modules/w-html2png/dist/w-html2png.umd.js` 含 `lock-wait` 才能移除 seed;`npm pack w-html2png@<舊版>` 以相對路徑解開其 `dist` 即可對照(1.0.94 無、1.0.95 有)。守門寫成測試(`unit-chromeAcquire`),擁有者日後以舊 wsemi 重建即轉紅。
- **「修前紅」對行為不變之重構有侷限**:seed 與公開入口帶鎖兩條路徑行為相同,「只下載一次」之案對改前之測試端程式碼不會紅;能紅者是結構與預算案(無 seed、倍數、實清單預算、每檔上限)。鎖之存在改以對舊 `dist` 之變異證明鑑別力。對改前程式紅綠對照之作法:把改前檔複製到 `./tmp/<案名>/red/test/tools/`,在檔尾以新名稱補墊片(改前之值,如倍數 1、`totalMs` 300000),新測試檔照樣載入,逐案看哪些轉紅;副本在 repo 內,裸名匯入往上解析到 repo 之 `node_modules`,不需目錄連結。
- **預算與取得須同一份選項**:`CHROME_ACQUIRE_OPT` 同時展開於 `fsEnsureBinsBudget` 與 `ensureBins`,取得端另加 `totalMs` 之變異由「只傳共用選項」案擊殺;「傳給下載之每檔上限不短於預設」以預算比較(取得端選項所得預算 ≥ 未給選項者)而非寫死 600000。
- **變異副本之跑法(第 633 項,25 項)**:一支一次性腳本於 `./tmp/<案名>/mut/<變異id>/` 複製 `test/` 與 `package.json`(排除 `test/_tmp`),以字串替換套用變異(**錨點不存在或不唯一即拋錯**),在副本為 cwd 以 `node <repo>/node_modules/mocha/bin/mocha.js --no-parallel test/<檔>` 執行,先跑不變異之對照組;判定須有摘要行,且**被擊殺者須帶失敗案名**(只有失敗數而無案名多半是載入錯誤,如變異把 `async function` 改成 `async async function`,不算擊殺)。複審者提出之存活變異(`N_CHILD=1`、共用選項改 `stallMs`、預設公開入口改傳他物、取得函數退回同步、`before` 不設時限、預算寫死無鏡像)逐項補案後再跑。
- **R17 掃描器會抓測試內之 `'w-html2png/…'` 字樣**:為求套件根而寫 `requireFrom.resolve('w-html2png/package.json')` 使 `unit-publicEntry` 紅 1 案;改以主檔位置之上一層(`dist` 之上)推套件根。全套首跑之紅燈即由此而來,單跑 `unit-chromeAcquire` 看不出,**改測試後須跑全套**。
- **子行程並行取得案**(`childAcquire.mjs` × 3):快取已備妥時只能證明無下載與完整檔案組;清空快取後單跑該檔實測 3 個行程中 1 個下載 8 次、2 個 `lock-wait` 且 `hit:true`。`runNode` 原未設 `windowsHide`,新案起子行程前補上。
- **清空快取之取證**:全套 `W_HC2PNG_CHROME_TRACE=./tmp/<檔> npm test`(`quiet-run --lock`)後,事件逐 pid 統計(download、lock-wait start/end/hit、publish placed、cache hit、settle)比只看 `judgeTrace` 摘要更能對上「幾個行程各做什麼」;腳本一次性放 `./tmp/`。

## 建置副本之入口改寫與混用匯出(2026-12-09,主控排程第 1026 項;帳本 R2)

- **事故形狀**:`unit-dist` 之探針案在副本入口頂端插入 `export let probePathSep = nodePath.sep`,入口本有 `export default`,w-package-tools 1.1.40 之建置檢查(`WPT_MIXED_EXPORTS`)使建置以非 0 結束。產品碼無誤,只是測試之改寫法改變了入口之匯出形態。改為 `globalThis.probePathSep = nodePath.sep`:不增匯出,賦值與 `nodePath.sep` 皆留在產物。
- **探針案之鑑別力在警告斷言,不在 `require("path")`**:rollup 對外部模組之 import 預設保留(視為有模組副作用),只有裸 import、不使用它,產物仍有 `require("path")`;把探針改成無副作用之區域變數,案例仍綠。拿掉或設錯 `runin` 時使案例轉紅的是「could not be resolved」警告。
- **搜「寫入原始碼字串之 `export`」不能用 `\bexport\b`**:原始碼內之 `\nexport` 是字面之 `n` 緊接 `export`,兩者皆為字元,邊界不成立而漏掉。用 `(\\n|[^A-Za-z0-9_$])export`,並先確認掃描器抓得到一個已知正例。

## 輸入參數之檢測(2026-12-11,主控排程第 1056 項;帳本 R20–R26,`rulebook_input.md`)

- **尺寸上限之量法**:`test/tools/measureSize.mjs` 以 tasklist 每 300 ms 取「新起之 chrome 行程」工作集加總之峰值(共用頁重複計入而偏高),每項以 `whOpt.timeout` 120000、`retry` 1 封頂,4 GB 即中止、總時限 280 秒;alive 與 single 之峰值相近(同一張圖之記憶體主要在截圖)。要量現行上限以外之尺寸,須給放寬常數之 src 副本(工具第 4 引數),否則超過上限者已被改為預設、量到的是預設圖。
- **修前紅之鏡像根須含 `package.json`**:只放 `src/` 與測試時,`createRequire` 與套件自我參照解析失敗,首次修前紅多出 1 項「鏡像所致」之紅;補 `package.json` 後該檔 8/8 綠。
- **`getOptReader` 把 `Object.create(proto)` 之 opt 視為非一般物件**(原型非 `Object.prototype`/`null`),讀嚴格鍵即同步拋 `invalid opt: must be a readable object`;原本「繼承之 whOpt 不被讀取」之測試因此要分成兩案:自訂原型 → 同步拋錯;`Object.prototype` 上之鍵(以不可列舉之 `defineProperty` 加、`finally` 內同步刪除)→ 不被讀取而正常出圖。
- **像素總量之 `>` 與 `>=`、`PIXELS_MAX + 1` 須以「超過上限不足 1」之案區分**:8000 × 8000 × 1 只能分 `>`/`>=`;以 `8000 × 8000.0000625`(乘積落在 64000000 與 64000001 之間,測試內另斷言此前提)才分得出常數加一。
- **只測「讀取失敗」看不出「每個 highcharts 檔皆有注入」**:讀取之 `map` 改成只讀第一檔之變異仍綠;補 arearange 圖(須 `highcharts-more.js`)之非白像素斷言。
- **寬鬆鍵之 `desc`/`defDesc` 只出現在 `opt.debug` 之警告**:不開 debug 時改這些字串之變異全存活;以 `getOptReader.resetWarned()` 加 `funLog` 收集,逐字斷言四鍵之警告。
- **Hapi/Node 之起動錯誤含輸入值**(`Invalid path: /<apiName>`、`getaddrinfo ENOTFOUND <host>`、`Invalid server options {…}`),屬依賴之訊息,本輪未包裝(列待裁示)。
- **預設值與下層同值時,「取預設」之變異(預設改 `undefined`)在一般之無效值案看不出**:w-html2png 之寬高倍數預設亦為 700/400/3,`toSize(v, undefined, max)` 使無效之鍵留為 `undefined`,下層補上同值,圖照樣是 700 寬;只在「取預設後之值參與像素總量」時才分得出(`undefined × scale` 得 NaN,總量檢查不觸發)。變異 M039/M042/M045 因此存活,補「無效之鍵取預設後總量超限」之案。
- **變異檢測執行期間,工作樹之 `src/` 即為當下之變異體**(主控之變異工具就地改檔、結束後還原,原檔備於其輸出夾之 `orig/`):期間讀 `src/` 取行號或當證據會讀到變異(實例:`highcharts/${fp}` 讀成 `highcharts/${''}`);要讀改後之原檔改讀 `orig/` 或外審複本,且期間不改 `src/` 與所選之測試檔(工具以完整性檢查擋,改了即 exit 4)。
- **外審模型之脈絡被自動壓縮後,可能忘記「不得用 shell」而改試 bash**:唯讀之 `bash: ask` 被自動拒絕,整個工作階段即結束(`errorType: 'denied'`),壓縮前之發現只留在壓縮摘要內;派唯讀審查時一開始就給 `continueLoopOnDeny: true`,並把讀檔範圍限縮到本輪改動之檔(不讀 `dist/`、`docs/`)。

## 嚴格之 cors 與 whOpt、啟動失敗訊息(2026-12-23,主控排程第 1499、1078 項;帳本 R14、R27–R29)

- **Hapi 之 cors 有兩種「看似有給、實為全開」之形狀**:`{}` 與 `{ origin: undefined }` 皆套其預設(任意來源);`{ origin: null }`、`{ origin: [] }`、`origin` 為字串、鍵名寫錯者 Hapi 自己會拒。只用「非空物件」判定會漏掉第二種。
- **啟動失敗分三段,各段之訊息洩漏不同之值**:`Hapi.server()`(整份設定;`host` 含空白或底線即在此段拒,不會走到解析)、`server.route()`(`apiName`)、`server.start()`(主機、位址、埠)。只包最後一段會漏掉前兩段。
- **不連網測主機名解析失敗**:以替身取代 `dns.lookup`(`net` 之 `listen` 於呼叫當下讀取它,IP 亦經過),並斷言替身收到之主機名,證明確實攔到。
- **不起瀏覽器測「交給 w-html2png 之值」**:把 `src/WHc2png.mjs` 複製到 `test/_tmp/<案名>/src/`,旁邊放一個只記錄引數之假 `node_modules/w-html2png`,其餘相依照常向上解析到 repo。整檔數秒跑完,變異檢查可大量重跑;真瀏覽器只留少數對應案。
- **以 `isobj` 收 `{}` 會連只有繼承鍵之物件一起收**:`JSON.stringify` 得 `{}`,靜默繪成空圖。改用「一般物件或有自有鍵之物件」並補該反例。
- **改訊息文字會使「修前紅」混入非行為之紅**:以錯誤訊息作為「已通過前一道檢查」之證據者,換字後對舊碼全紅(本次 25 紅中 7 案)。報告須分列,行為差異另以逐值探測對照修前修後。
- **舊 src 在整機負載高時,多次出圖之案會撞到 60 秒之單次時限**(`timeout[60000ms] in waitPageSettled`,當時 CPU 96%);同一份舊 src 於另一次執行即通過。與改動無關時,以未改碼之副本重跑為證,不放寬時限。
- **Git Bash 之 `node -p` 內以 `replace(/\\/g,"/")` 組路徑會被路徑轉換改壞**;預載模組之 URL 以 `require("url").pathToFileURL(…).href` 取得。

## 轉圖服務改走關卡,名額、時限與停止(2026-12-25,Gitea #1531;帳本 R14、R30–R35,`rulebook_server.md`)

- **不起瀏覽器測整個服務**:把 `src/` 複製到 `test/_tmp/<案名>/src/`,旁邊放替身 `node_modules/w-html2png`,出圖之開始與完成由測試控制(`test/tools/serverCopy.mjs` 之 `stub.hold`、`started`、`jobs`)。替身之 `close()` 須使進行中之 `alive` 出圖失敗,與真套件相同,否則「先等出圖完成才關閉瀏覽器」之順序寫反了也不會紅。
- **「請求已進入等候」之同步點**:等候中之請求對外沒有任何訊號。讓每個請求都帶一個會被忽略之 `whOpt` 鍵,其紀錄在取得名額之前同步輸出,`logs.entered(n)` 即第 n 個請求已在執行或已在等候,不需固定等待。
- **`rd.read` 對存取器拋錯者回 `undefined`**:用在 `token`、`allowedOrigins` 即把「讀不到」當成「沒給」,變成不驗證或允許任意來源。安全鍵一律先經 `rd.strict`;`undefined` 與沒有該鍵要分辨時,才在其後以 `rd.read` 加自有鍵判定。
- **Hapi 之設定檢查可借用**:`cors` 之內容是否有效,以不啟動之 `Hapi.server({ routes: { cors } })` 判定,不自寫鍵名清單;Hapi 之拋錯含輸入值,由 `rd.strict` 換成固定訊息。
- **Hapi 之 `timeout.server` 自收到請求起算**,含收本體、等候與出圖;到期後處理函數仍在跑,名額須等它真正結束才讓出,否則逾時愈多同時出圖數愈超過上限。`timeout.socket` 須大於它,否則先斷線而沒有回覆。
- **等候中請求端離開者不可以拋錯結束**:關卡會記成伺服器端之錯誤;改為 resolve `null`,處理函數回 `null`。
- **`onPreStop` 完成後 Hapi 才停止監聽**:停止期間到達之新請求仍會進入處理函數,須由佇列自己拒絕;同一伺服器可再啟動,故另以 `onPreStart` 恢復受理。
- **變異工具判斷預設值之位置須明給**:`rd.int(key, def, …)` 與 `rd.strict(key, def, …)` 之預設在第 2 個引數,未以 `--default-fns rd:1,strict:1,strictInt:1,int:1` 指定者,被變異的是描述文字而非預設值。
- **同一服務內不並用「很短之等候時限」與「等候已滿」**:等候時限 50 毫秒而要求第三個請求得 `busy` 者,第三個請求稍晚到達時第二個已離開等候,於整機忙碌時偶發轉紅。單跑與全套皆綠,是變異檢查中一個不相干之變異被該案判殺才看出;看判殺結果時,案名與變異處不相干者即查該案是否有競態。
- **只掛 `close` 監聽者漏掉「掛上之前就已離開」**:本體收完後仍有解壓縮與使用端之擴充點等非同步階段,請求端於其間離開時 `close` 已發生過,其後才掛之監聽永不觸發,等候名額留到逾時且照樣出圖。凡以 `once('close')` 判離開者,掛上前先查 `res.destroyed`;此判定並須先於其他拋錯之判定,否則關卡除 `aborted` 外另記一則。
- **測「解壓縮途中離開」之同步點**:伺服器端於 `req.raw.req` 之 `end`(原文已收完)當下由同行程之請求端斷線,並斷言進入處理函數時 `close` 已發生;本體須夠大使解壓跨越多次事件迴圈(實測:連線關閉約 1 毫秒內,解壓完成約 19 毫秒後)。以固定毫秒數斷線或固定等待後數紀錄者,機器忙碌時會讀到尚未解壓完之中間狀態。
- **只有真瀏覽器檔守著之行為,替身檔亦須有一案**:尺寸、白名單鍵、`mode` 之預設原只在真瀏覽器檔斷言,以替身檔跑變異時全數存活。

## 沒有畫出圖表之判定與多個服務之停止(2026-12-30;帳本 R11、R34)

- **Playwright 之 `waitForFunction` 不等待非同步函數之值**:每次輪詢只看回傳值是否為真,而 Promise 恆為真,故非同步之 `funPageWait` 只呼叫一次,結束即截圖,回報 `false` 亦同。凡包一層使用端之 `funPageWait` 者,非同步之結束即為截圖之時點。自寫之假頁面以 `await` 取值,看不出此差別,由真瀏覽器案檢出。
- **w-html2png 對外只給固定訊息**(`funPageWait failed (Error) in fun(page)`),原錯誤只交 `funLog`;要分辨失敗之原因,只能包一層 `funLog`,並保留使用端之 `funLog`、`logDetail`、`debug` 之輸出。
- **由字串 `opt` 自行繪圖者,本套件不會關閉其動畫**:畫完即截圖得到動畫之中途,非白像素數較少而不固定。測試須自行給 `plotOptions.series.animation: false`。
- **頁面內執行之程式碼為模板字串,機械變異工具改不到**:判定之各條件須手寫變異。
- **測試汙染 `Object.prototype` 時,Hapi 亦會讀到**(路由設定之 `timeout`、伺服器設定之 `mode`):須於建立 Hapi 之前移除,或只於處理請求之期間加上。
- **紅案留下未關閉之服務時 mocha 不會結束**:對改前之 `src` 跑新測試即遇到。起服務之案一律由共用函數於 `finally` 停止,執行時另加 `--exit`。

## 驗證手法

- **頁面實際載入哪一版 Highcharts**:以字串 opt `let opt = { title: { text: 'Highcharts.version=' + Highcharts.version }, series: [{ data: [1,3,2,4] }] }` 出圖,版本直接畫在標題。
- **外部使用者模擬**:`npm pack` 暫存之套件副本 → 在 `./tmp/consumer/<名>/` 安裝 → 把探測腳本複製進 consumer 目錄執行(模組解析以檔案位置為準)。注意:consumer 位於 repo 內時,找不到的模組會往上解析到 **repo 自己的 `node_modules`**(pnpm `hoist=false` 之測試即因此失真);凡測「解析不到」之情境,先印出 `createRequire(...).resolve()` 之落點,並於出圖後稽核 `Object.keys(require.cache)` 是否全在 consumer 目錄內(`tmp/probe/consumer-audit.cjs`)。pnpm 可用 `npx --yes pnpm@9.15.9 --dir <dir> add <spec> --ignore-scripts --store-dir <./tmp 內> --config.hoist=false`。
- 頁面端沒有畫出圖表者自 2026-12-30 起 reject(帳本 R11);圖表畫了一部分才失敗者仍 resolve,故驗收出圖仍須斷言非白像素數,不能只看有無 base64。
- PNG 逐像素比對可暫用 `playwright-core/lib/utilsBundle` 之 `PNG`(僅探測用;正式測試不宜依賴他套件內部 API)。
