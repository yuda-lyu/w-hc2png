# 規則帳本:測試執行、取得 Chrome、測試檔對照與站點

本檔為 `rulebook.md` 之分冊(2026-12-30 起,只搬移),總說明與索引見該檔.內文之「本檔」「上節」「下表」等為拆分前之說法,所引之條號與節依索引找到所在之檔.

以下各條原在 〈§1 規則〉 之下.

### R6 圖像斷言:語意為主,像素容差為補強;非 Windows 以 skip 呈現(裁示 D-4、D-7、D-8)

- 規則:斷言 PNG 簽章、尺寸(寬高 × scale)、非空白(非白像素數);與基準/參考圖之比對用容差(差異像素數 ≤ 門檻),不用逐位元相等;不重產 `test/*.b64`;比對失敗之 capture/baseline/diff 三聯組落 `./testPending/`(ms 時間戳,不覆蓋、不自動刪);非 Windows 之出圖案例 `this.skip()`,建置/載入/靜態案例全平台跑。
- 單一擁有者:`test/tools/png.mjs`(以 Node `zlib` 自解 8-bit RGB/RGBA 非交錯 PNG,不新增相依)。
- 測試:全部出圖測試。

### R10 測試不得以「非 Windows 恆過」充當綠燈

- 規則:出圖案例於非 Windows `this.skip()`(呈現為 pending),不得以 `1 === 1` 通過。發布流程是否跑測試屬主控(裁示 D-13)。
- 盤點:Grep `rr = 1|rt = 1` 於 `test/`(0 筆為已套)。

### R16 測試執行方式(裁示 D-3)

- 規則:`package.json` 之 test 為 `mocha --parallel "test/*.test.mjs" --timeout 180000`(w-html2png 1.0.54 已修跨行程首次下載撞檔,2026-10-16 改回並連跑 2 次 33 passing)。
- 測試檔一律 `test/*.test.mjs` 並以 `unit-`/`api-` 前綴分層(裁示 D-6);輔助工具放 `test/tools/`;暫存放 `test/_tmp/<案名>/` 並於 `after` 清除;埠沿用 9021,新增 9022–9049(各檔之埠見 §2)。
- 2026-10-31(w-html2png 1.0.57、wsemi 1.9.33 後):全套 `npm test` 37 passing(33 + R17 新增 4)。
- 2026-11-02(toolg 改回 dspec 標準寫法、測試改以副本並指定 cwd 執行 toolg 腳本後):全套 38 passing(`unit-buildScript` 5→4、`unit-dist` 7→9、其餘不變)。
- 2026-11-03(w-html2png 1.0.65、R18 新增 6 案後):全套 44 passing(`unit-whOptTimeout` 4、`api-WHc2pngServerSecurity` +2;埠新增 9027、9028)。
- 2026-11-25(主控排程第 632 項、R19 後):`wsemi` 升 `^1.9.75`;新增 `test/unit-chromeAcquire.test.mjs` 29 案;清空 `bin-cache` 後 `npm test`(平行)73 passing;`scripts.test` 不改(固定寫法,不靠 `--require` 全域前置)。
- 2026-11-25(主控排程第 633 項、R19 修訂後;相依 `w-html2png` 1.0.95、`wsemi` 1.9.76):移除 `test/tools/chromeExe.mjs` 之 seed 步驟,取得只經公開入口;預算改呼叫 `fsEnsureBinsBudget`;`unit-chromeAcquire` 29→35 案(新增 `test/tools/childAcquire.mjs` 子行程工具);清空 `bin-cache` 後 `npm test`(平行)79 passing,1 個行程下載 8 檔、其餘行程 `lock-wait` 皆 `end hit:true`。`src/` 0 行改動、`scripts.test` 不改。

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
| `test/api-WHc2pngServerGate.test.mjs` | api(埠 9040–9044;src 副本搭配替身 w-html2png,不起瀏覽器,全平台) | R11、R12、R14、R23–R26、R29(`rulebook_input.md`)、R31、R35、R37、R38(`rulebook_server.md`) |
| `test/api-WHc2pngServerCwd.test.mjs` | api(埠 9050;子行程,執行檔為不可執行之文字檔而不起瀏覽器;非 Windows `skip`) | R38(`rulebook_server.md`) |
| `test/api-WHc2pngServerLimit.test.mjs` | api(埠 9046–9049;同上) | R32、R33、R34(`rulebook_server.md`) |
| `test/unit-WHc2pngOpt.test.mjs` | unit(真 Chrome,alive;非 Windows `skip`) | R20、R21、R22、R27、R28(`rulebook_input.md`)、R19(`before` 取得) |
| `test/unit-WHc2pngInput.test.mjs` | unit(src 副本搭配替身 w-html2png,不起瀏覽器,全平台) | R8、R11、R18(不代補 `timeout`)、R20、R21、R22、R27、R28(`rulebook_input.md`) |
| `test/unit-WHc2pngDraw.test.mjs` | unit(真 Chrome,alive;非 Windows `skip`) | R11、R21(`rulebook_input.md`)、R36(`rulebook_draw.md`)、R19(`before` 取得) |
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
| `test/tools/pageWait.mjs` | 輔助(非測試檔) | R11(以最小之假頁面執行交給 w-html2png 之 `funPageWait`;`failWait` 仿 w-html2png 之失敗回報,`drawRetry` 仿其重試與詢問 `funRetry` 之次序) |
| `test/tools/childServerCwd.mjs` | 輔助(非測試檔;子行程) | R38(於甲夾建立服務後切換至乙夾,才送一次請求) |
| `test/tools/childServer.mjs` | 輔助(非測試檔;子行程) | R30(以指定設定起動 `WHc2pngServer`,IPC 斷開即結束;只供不出圖之請求) |
| `test/tools/chromeTrace.mjs` | 輔助(非測試檔;CLI) | R19(`judgeTrace`:判讀 `W_HC2PNG_CHROME_TRACE` 事件檔是否只下載一次) |
| `test/tools/buildCopy.mjs` | 輔助(非測試檔) | R1、R2、R3、R5(`makeBuildCopy`/`runToolg`:副本並指定 cwd 執行 toolg 腳本,dspec 規則 4) |
| `test/tools/measureSize.mjs` | 輔助(非測試檔;CLI,只支援 Windows) | R20(尺寸上限之實測:出圖成敗、耗時、新起 chrome 之記憶體峰值;調整上限常數前重測) |

## 2.1 站點與判準(2026-10-14 run02 實作後)

| 規則 | 判準 | 站點 |
|---|---|---|
| R1 | 已套 | `src/WHc2png.mjs:14`(引 `w-html2png` main);`toolg/gDistRollup.mjs:19-23`(globals = fs/module/w-html2png)、`:24-28`(external) |
| R2 | 已套 | `toolg/gDistRollup.mjs:15` |
| R3 | 已套(依 dspec〈自有套件之發布與建置腳本〉規則 4) | `toolg/gDistRollup.mjs:33-36`(失敗 `process.exitCode = 1`);`toolg/cleanFolder.mjs:4-5`(直接呼叫 w-package-tools 之 `cleanFolder`) |
| R4 | 已套 | `src/WHc2png.mjs:19`(`createRequire(import.meta.url)`)、`:62-70`(延遲讀取並快取;讀取失敗之訊息見 R22)、`:388`(首次呼叫時取得);Grep 盤點僅命中 `:18` 之註解 |
| R5、R9 | 已套 | `test/unit-dist.test.mjs` |
| R6、R10 | 已套 | `test/tools/png.mjs`、`test/tools/assertChart.mjs`;各出圖案例首行 `if (!isWindows()) { this.skip() }` |
| R7 | 已套(執行碼 0 處);刻意不套:`src/WHc2png.mjs:214` 為 JSDoc 範例之 `h.replace('{b64}', b64)`(b64 不含 `$`,屬使用者端示範碼) | — |
| R8 | 已套 | `src/WHc2png.mjs:400-418` |
| R11 | 已套(2026-12-30) | `src/WHc2png.mjs` 之 `genPageWait` 與主流程末段(唯一之出圖站點);`src/WHc2pngServer.mjs` 依 `code` 分類 |
| R12 | 已套 | `src/WHc2pngServer.mjs:23`(白名單)、`:132-140`(伺服器端 whOpt,只讀 opt 之自有屬性,嚴格並取副本)、`:27`、`:243-259`(過濾與記錄;紀錄之格式見 R26)、`:261-262`、`:271-273`、`:282`(回應 `ignoredWhOpt`) |
| R13 | 已套 | `src/WHc2pngServer.mjs:129-130`、`:292` |
| R14 | 已套 | `src/WHc2pngServer.mjs:158`、`:161`、`:164-167`(`allowedOrigins`)、`:169-179`(`cors`)、`:202-203`(交給關卡)、`:318` |
| R15 | 已套 | `README.md`〈Server security notes〉;`src/WHc2pngServer.mjs` JSDoc |
| R16 | 已套 | `package.json:16` |
| R17 | 已套(對 w-html2png 之深層匯入 0 處) | `test/tools/chromeExe.mjs`(唯一取 chrome 路徑處,`import WHtml2png from 'w-html2png'`)、`test/unit-dist.test.mjs`、`test/unit-hcResolve.test.mjs`、`test/api-WHc2pngServerSecurity.test.mjs` 之 `before`;`src/WHc2png.mjs:14` |
| R18 | 已套 | `src/WHc2png.mjs:502`(整包轉傳)、`:194-195`(JSDoc);`src/WHc2pngServer.mjs:23`(白名單不含 `timeout`) |
| R31–R35、R37、R38 | 已套 | 見 `rulebook_server.md` 各條之站點 |
| R36 | 已套 | 見 `rulebook_draw.md` |
| R19 | 已套(使用 Chrome 之測試檔 12 檔皆於 `before` 取得 12/12,2026-12-11 第 1056 項新增 `unit-WHc2pngOpt`、`api-WHc2pngServerOpt` 二檔,2026-12-23 第 1499 項新增 `api-WHc2pngServerStart`,2026-12-30 新增 `unit-WHc2pngDraw`;`ensureBins(`/`fsEnsureBins(` 於 `chromeExe.mjs` 以外 0 處);刻意不套:`unit-buildScript`(不用 Chrome)、`unit-chromeAcquire`(以替身驗證接線;其子行程之取得經共用工具,不列入接線掃描) | 取得點 `test/tools/chromeExe.mjs:28`(`CHROME_ACQUIRE_OPT`)、`:32`(`chromeBudgetMs`)、`:53,:59`(`chromeBudgetNow`、`CHROME_BUDGET_MS`)、`:63`(`applyChromeBudget`)、`:103`(`ensureChromeBins`:只經公開入口)、`:110`(`acquireChrome`)、`:129,:140`(`getChromeInfo`/`getChromeExe`);呼叫點(皆 `before` 內,明給者置於 hook 首句):`test/unit-WHc2png.test.mjs:124`、`unit-inject.test.mjs:75`、`api-WHc2pngServer.test.mjs:85`(隱式者)、`api-WHc2pngServerSecurity.test.mjs:92`、`unit-dist.test.mjs:82`、`unit-hcResolve.test.mjs:46`、`unit-whOptTimeout.test.mjs:39`、`unit-publicEntry.test.mjs:91`、`unit-WHc2pngOpt.test.mjs:96`、`api-WHc2pngServerOpt.test.mjs:116`、`api-WHc2pngServerStart.test.mjs:135`、`unit-WHc2pngDraw.test.mjs:38`(後四者為隱式者)。盤點指令:Grep `await getChrome(Exe\|Info)\(this\)` 於 `test/*.test.mjs`;Grep `WHtml2png\s*\.\s*ensureBins\s*\(\|fsEnsureBins\s*\(` 於 `test/`(僅 `chromeExe.mjs` 與 `unit-chromeAcquire` 之說明字串) |
