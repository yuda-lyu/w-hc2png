# 規則帳本:出圖(R11、R18、R36)

本檔為 `rulebook.md` 之分冊(2026-12-31 起),總說明與索引見該檔.內文之「本檔」「上節」「下表」等為拆分前之說法,所引之條號與節依 `rulebook.md` 之索引找到所在之檔.

### R11 繪圖失敗不得以空白圖 resolve(裁示 D-1:待 w-html2png 第 29 項)

- 規則(2026-12-30 起已套於 API;此前刻意不套):頁面上沒有畫出圖表者使該次嘗試失敗,不再試而隨即 reject(例外見下〈重試〉)固定之 Error(`code` 為 `'E_INVALID_OPT'`,訊息為 `'invalid opt: must draw a chart'`,不附 `cause`);Server 依既有分類(R31)回 400 `invalidOpt`。字串與物件之 `opt` 相同。
- 判定[沒有畫出]:頁面完成後,圖表容器(`#hc`)仍在、全頁沒有任何繪製完成之圖表,且容器之子節點為零個,或皆屬未畫任何可見圖形即失敗之圖表。容器帶有 open Shadow DOM 者(`attachShadow({ mode: 'open' })`),其子節點與容器之子節點一併判定(2027-01-01 起;原只看容器之子節點,畫在 Shadow DOM 者被判為沒有畫出):內有子節點即同自行填入容器,Shadow DOM 存在而內無任何子節點者仍為沒有畫出。`mode: 'closed'` 者自頁面外取不到(`shadowRoot` 為 `null`),容器無其他子節點時仍為沒有畫出(已知限制)。下列照常出圖:字串 `opt` 自行繪圖或自行填入容器、圖表畫了一部分才失敗(如 `formatter` 拋錯)、容器已被移除。只在容器之外放內容而沒有圖表者視為沒有畫出。
- 作法:由 `genPageWait` 產生交給 w-html2png 之 `funPageWait`(以文字交付,不受打包改寫);使用端自給 `whOpt.funPageWait` 者於其回報完成後才檢查。w-html2png 對外只給固定訊息,原錯誤只交 `funLog`,故另包一層 `funLog` 認出該錯誤(只看步驟為 `funPageWait` 之紀錄,同一次嘗試其後關閉頁面亦失敗者不影響);使用端之 `funLog`、`logDetail`、`debug` 之輸出照舊。只有最後一次嘗試因此而失敗者才改以固定之 Error,其餘失敗(啟動瀏覽器失敗、逾時、截圖失敗、`rejectOnPageError` 之頁面錯誤)原樣交出。
- 使用端給了 `rejectOnPageError` 者(2027-01-01 起):是否沒有畫出圖表與訊息之解析只在 `readNoChart` 一處。頁面沒有錯誤者與未給時相同,即固定之 `E_INVALID_OPT` 且不再試。頁面有錯誤者之訊息:沒有畫出圖表時,w-html2png 之訊息有兩處出自本套件之檢查(首行 `funPageWait failed (Error) in fun(page)`,與頁面錯誤內之 `MARK_NO_CHART`),由 `toPageErr` 去除,只留頁面自己之錯誤(`page error: <錯誤> in fun(page)`,多個以 ` | ` 相接),與直接交給 w-html2png 者相同;交給使用端 `funRetry` 之 `err` 同此。頁面有錯誤者之重試與否不變。下列訊息逐字不變:未給 `rejectOnPageError`、圖表已畫出、使用端之 `funPageWait` 自行拋錯,以及逾時、截圖失敗等其他原因。
- 使用端之 `funPageWait`(2026-12-31 起):回報未完成(假值)者不檢查而原樣交回,由 w-html2png 於 200 毫秒後再執行;非同步者(回傳 Promise)以解析後之值判定,同 w-html2png 1.0.138 起之語意。呼叫時不帶接收者,`this`、引數、所拋之錯誤與跨次之狀態皆與直接交給 w-html2png 者相同(一般函數、箭頭函數、方法與靜態方法,及其非同步者)。
- 重試(2026-12-31 起;原一律依 `whOpt.retry`):

  | 使用端所給 | 沒有畫出圖表 | 其他失敗 |
  |---|---|---|
  | `funRetry`、`scriptsHead` 皆未給 | 不再試(同一 `opt` 再試亦同) | 依 `retry` |
  | 給了 `scriptsHead` | 依 `retry`(外部程式可能只是一時載入失敗) | 依 `retry` |
  | 給了 `funRetry` | 由其判定 | 由其判定 |

  作法為交給 w-html2png 之 `funRetry`:w-html2png 於每次失敗後先交 `funLog` 才呼叫 `funRetry`,故呼叫時已知該次是否為沒有畫出圖表。`scriptsHead` 是否給了,以 w-html2png 會插入頁面者為準(任一元素不合者整個鍵不採用,空白者略過);`funRetry` 給了而非函數者視為未給。使用端給了 `rejectOnPageError` 而頁面有錯誤者不屬沒有畫出圖表,照舊重試。以其他方式取得外部資料之字串 `opt` 不另判別,README 寫明須重試者給 `funRetry`。
- 刻意不採 `rejectOnPageError`:頁面有錯誤而圖已畫出者(使用端之附加腳本拋錯等)會由成功變成失敗。
- 站點:`src/WHc2png.mjs` 之 `genPageWait`、`hasScripts`、`MARK_NO_CHART`、`MSG_OPT_DRAW`、`reWaitErr` 與主流程末段(`readNoChart` 為唯一之解析,`isNoChart` 為唯一判定、`toPageErr` 為唯一之訊息轉換,`funRetry` 與最後之 reject 共用)。
- 測試:`test/unit-WHc2pngInput.test.mjs`(以假頁面驗判定之各種形狀、各次嘗試之先後、重試與否、使用端之 `funPageWait`、`funRetry` 與紀錄)、`test/unit-WHc2pngDraw.test.mjs`(真瀏覽器;嘗試次數、Shadow DOM 三種、`rejectOnPageError` 之訊息與使用端之 `funPageWait` 皆與直接交給 w-html2png 者逐案比對)、`test/api-WHc2pngServerGate.test.mjs`(Server 之回覆);成功路徑一律斷言非空白(R6)。

### R18 `whOpt` 整包轉傳至 w-html2png;`timeout`/`onTrace` 為轉傳鍵,`timeout` 不在 Server 請求端白名單(2026-11-03,Gitea #61;w-html2png 1.0.65 起)

- 規則:
  1. `WHc2png` 對 `whOpt` 不挑選、不改寫、不加預設值,除 `execJsHead`/`execJsPost`(附加本套件之程式碼,R21)與 `funPageWait`、`funLog`、`funRetry`(R11)外整包傳給 `WHtml2png`(單一呼叫處);故 w-html2png 新增之選項(1.0.65 起 `opt.timeout`〔每次嘗試之允許時長,毫秒〕、`opt.onTrace`〔觀察回調〕)不必改程式即生效。語意以 w-html2png 之說明為準,本套件 JSDoc/README 只轉述並指向之,不另立語意。
  2. 轉傳須有測試守住,且以「值確實到達 w-html2png」為斷言(經 `onTrace` 之 `attempt` 事件的 `timeout` 欄位),不以耗時或出圖結果推斷:`timeout: 60000` 時被轉傳與被丟棄皆正常回圖,單看結果分辨不出。未給時 `attempt.timeout` 為 `null`(`WHc2png` 不得自行加入預設時限)。服務之路徑類鍵於建立當下轉絕對者見 R38。服務另有規定:`WHc2pngServer` 於伺服器端 `opt.whOpt.timeout` 未給或無效時,對其副本補 60000(R33,2026-12-25 起),補值只在服務。
  3. Server 請求端白名單(R12)**不含** `timeout`:逾時會關閉乃至強制結束該次所用之瀏覽器,服務預設為跨 request 共用之 alive 常駐瀏覽器,關閉時並發中之其他 request 會失敗(w-html2png README〈單次出圖之允許時長〉瀏覽器層),屬行程類設定(同 `retry`、`executablePath`);若開放,請求端可給極大值取消伺服器端之時限,或給極小值使共用瀏覽器反覆被關閉。只能由伺服器端 `opt.whOpt.timeout` 提供;請求端給了被忽略並列入 `ignoredWhOpt`,雙向皆測(不得放寬亦不得收緊伺服器端之值)。`onTrace`、`funRetry`、`funPageWait`、`funLog` 為函數,無法經 JSON/JSON5 傳入,亦不在白名單;`logDetail` 同(R12)。
- 站點:`src/WHc2png.mjs:502`(轉傳呼叫處)、`:194-195`(JSDoc);`src/WHc2pngServer.mjs:23`(白名單,上方註解載明 `timeout` 不在列之理由)、JSDoc 兩處。`whOpt` 本身須為一般物件,見 R27。
- 盤點:Grep `await WHtml2png\(` 於 `src/`(1 筆,第 5 參數為整包 `whOpt`);Grep `keysWhOptReq =` 於 `src/WHc2pngServer.mjs`(不含 `timeout`、`onTrace`)。
- 測試:`test/unit-whOptTimeout.test.mjs`(#61 第 2 節兩項、single 模式、未給時 `attempt.timeout===null`)、`test/api-WHc2pngServerSecurity.test.mjs`(請求端 `timeout` 既不能放寬〔伺服器端 1ms、請求端 60000 → 仍逾時〕也不能收緊〔伺服器端 60000、請求端 1 → 仍回圖〕,皆列入 `ignoredWhOpt`)。輔助 `test/tools/trace.mjs`(`makeTrace`:收集 `onTrace` 事件與 `wait(type, n)` 事件同步)。
- 變異(2026-11-03,於副本,全數被擊殺):轉傳前刪 `timeout`、改鍵名、乘 2、刪 `onTrace`、未給時加預設時限、Server 白名單加 `timeout`、Server 丟棄伺服器端 `timeout`。
- 依賴:`package.json` 之 `w-html2png` 須 ≥ 1.0.138(`funRetry`、非同步之 `funPageWait` 以解析後之值判定、同時出圖之修正;`timeout`、`onTrace` 為 1.0.65 起)。

### R36 同時出圖之結果與單獨出圖相同(2026-12-31)

- 規則:同一行程同時出多張圖(寬高、倍率、資料各不相同,`alive` 模式共用同一個瀏覽器)時,每張與單獨出圖者逐位元組相同。
- 理由:w-html2png 1.0.137 以前同時出圖偶爾得到重複拼貼之圖,1.0.138 修正;本套件之服務預設同時出 2 張,故於本套件亦釘住。
- 站點:本套件無自有之共用狀態(每次呼叫各自建立頁面內容與選項;Highcharts 之程式碼為唯讀快取)。
- 測試:`test/unit-WHc2pngDraw.test.mjs`(6 張,各尺寸與資料皆不同)。
