# 規則帳本:輸入參數之檢測(R20–R26)

本檔為 `rulebook.md` 之分檔(2026-12-11,主控排程第 1056 項起),載輸入參數之檢測類規則;各檔之索引見 `rulebook.md`〈分檔索引〉,判準用語同 `rulebook.md` §0(已套/未套/刻意不套)。

依據:主控之跨套件規格〈輸入參數之檢測機制〉——K2(帶預設之位置參數視同 opt 鍵)、K3(給了而無效取預設,超出範圍亦同;安全、寫入目標等例外鍵以嚴格讀取拒收)、§4(讀嚴格鍵之函數拒收非一般物件之 opt)、V19(訊息格式 `invalid <名稱>: must be <描述>`)、V20(訊息與 console 輸出不含輸入值)。

### R20 WHc2png 之 `width`、`height`、`scale`:未給或無效取預設,並有上限

- 規則:三者為帶預設之位置參數(K2)。各自以 `isenum(v, { gt: 0, max })` 判定(有效數字,數字字串亦可,去頭尾空白;拒 `'Infinity'`、`'0x10'`、`'1e400'`、包裝物件、陣列),通過者以 `Number` 轉值;`undefined`、`null` 與給了而無效(含不大於 0、超過上限)者取預設 700、400、3,**不 reject**(K3,超出範圍亦同)。各自取值後,若輸出像素總量 `(width × scale) × (height × scale)` 超過 `PIXELS_MAX`,三者皆取預設(輸出 2100 × 1200)。舊之 `'width is not a number'`、`'width <= 0'`(height、scale 同)已移除(破壞性變更,§4 與 README〈Breaking changes〉)。
- 常數(`src/WHc2png.mjs:49-55`):`WIDTH_MAX = 20000`、`HEIGHT_MAX = 20000`、`SCALE_MAX = 10`、`PIXELS_MAX = 64000000`(8000 × 8000)。
- 上限之依據(2026-12-11 實測;Windows、w-html2png 1.0.122 之自帶 Chrome、Node v24.22.1;每項 `whOpt.timeout` 120000、`retry` 1;記憶體為新起之 chrome 行程工作集加總之峰值,共用頁重複計入而偏高;量法即 `test/tools/measureSize.mjs`):

| 輸入 w × h × s | 輸出(px) | 模式 | 結果 | 耗時(ms) | Chrome 記憶體峰值(MB) |
|---|---|---|---|---|---|
| 700 × 400 × 3(預設) | 2100 × 1200 | alive / single | 成功 | 3230 / 3914 | 345 / 348 |
| 2000 × 1500 × 3 | 6000 × 4500 | alive | 成功 | 2182 | 778 |
| 700 × 400 × 10 | 7000 × 4000 | alive | 成功 | 2204 | 769 |
| 7071 × 7071 × 1 | 7071 × 7071(約 50 MP) | alive | 成功 | 6778 | 1525 |
| 8000 × 8000 × 1 | 8000 × 8000(64 MP,上限) | alive / single | 成功 | 5268 / 5624 | 1851 / 1851 |
| 2000 × 2000 × 4 | 8000 × 8000(64 MP) | alive / single | 成功 | 4864 / 6115 | 1409 / 1383 |
| 800 × 800 × 10 | 8000 × 8000(64 MP,scale 上限) | alive / single | 成功 | 4872 / 5610 | 1302 / 1280 |
| 20000 × 3200 × 1 | 20000 × 3200(64 MP,width 上限) | alive / single | 成功 | 5108 / 6184 | 1875 / 1868 |
| 20000 × 10 × 10 | 200000 × 100(width 上限 × scale 上限) | alive / single | 成功 | 7053 / 5911 | 747 / 711 |
| 10 × 20000 × 10 | 100 × 200000(height 上限 × scale 上限) | alive / single | 成功 | 2298 / 3329 | 682 / 438 |
| 10000 × 10000 × 1 | 10000 × 10000(100 MP) | alive / single | 成功 | 7211 / 7392 | 2721 / 2700 |
| 700 × 400 × 20 | 14000 × 8000(112 MP) | alive | 成功 | 7062 | 1838 |
| 5000 × 5000 × 3 | 15000 × 15000(225 MP) | alive | 成功 | 10207 | 3949 |
| 10000 × 1000 × 10 | 100000 × 10000(1e9 px) | alive / single | 失敗(`Unable to capture screenshot`) | 6038 / 5040 | 955 / 580 |
| 修前之無效值:`'Infinity'` 寬或高、1e9 寬或高、`'Infinity'`/1e9/`'1e400'` 之 scale | — | alive | 失敗(`Invalid parameters`、CDP 之寬度上限 10,000,000、`Unable to capture screenshot`) | — | — |
| 修前之 `'0x10'` 寬 | 16 × 50 | alive | 「成功」但寬被讀為 16 | — | — |

  取捨:64 MP 時瀏覽器峰值約 1.3～1.9 GB(alive 與 single 相近),225 MP 已近 4 GB;服務為跨請求共用之常駐瀏覽器,上限取 64 MP 使單張出圖之記憶體不超過約 2 GB。width、height 之 20000 與 scale 之 10 使長條圖(200000 × 100)與高倍率(8000 × 8000 由 800 × 800 × 10)仍可繪製;更大之總量由 `PIXELS_MAX` 擋。
- 調整上限常數前,須以 `node test/tools/measureSize.mjs <single|alive> <configs.json> <out.json> [src副本]` 對新上限之端點於 single 與 alive 各量至少一次(每次量測不逾 5 分鐘;工具自帶 120 秒之單次時限、4 GB 之中止門檻與 280 秒之總時限),更新上表;要量現行上限以外之尺寸,須另給放寬常數之 src 副本(置於 `test/_tmp/<案名>/`,用畢刪除)。
- 刻意不套:下界依主控指定為 `gt: 0`;0 < 寬或高 < 0.5 者經 w-html2png 取整為 0 而 reject `'width <= 0'`(或 height,固定訊息、不含值),`scale` 極小時(如 0.01)得近乎空白之小圖(7 × 4)。是否改設下界(如 ≥ 1)列待主控裁示(state.md)。
- 站點:`src/WHc2png.mjs:58-62`(`toSize`)、`:240-250`(取值與像素總量)。
- 測試:`test/unit-WHc2pngOpt.test.mjs`(有效值與數字字串照用、上限端點照用、16 種無效值 × 三鍵取預設、超過上限取預設、像素總量恰為上限照用與超過時三者取預設,含超過上限不足 1 之案 `8000 × 8000.0000625 × 1`,區分 `>` 與 `>=`、`PIXELS_MAX + 1`;無效之鍵取預設後使總量超過上限〔`'x' × 20000 × 2.2`、`20000 × null × 3`、`4000 × 2000 × 'x'`〕亦三者取預設——w-html2png 之預設與本套件同值,無效之鍵若留為 `undefined` 交下層,出圖尺寸不變而總量檢查失效,只有此類案看得出);`test/api-WHc2pngServerOpt.test.mjs`(R24)。

### R21 `whOpt.execJsHead`、`whOpt.execJsPost`:非字串非陣列視為未給

- 規則:非空字串轉單元素陣列,陣列照用,其餘(未給、空字串、`null`、數字、物件、布林)視為未給(空陣列),不得因展開而拋 `TypeError`;本套件之 highcharts 程式碼與繪圖程式碼照常附加於其後。陣列之元素不另檢測(整包轉給 w-html2png,R18)。
- 站點:`src/WHc2png.mjs:64-73`(`toJsList`)、`:310-311`、`:320-321`。
- 測試:`test/unit-WHc2pngOpt.test.mjs`(字串與陣列以頁面上之色塊驗採用;`''` 視為未給;`null`、`123`、`{a:1}`、`true` 視為未給而照常出圖)。

### R22 讀取 highcharts 失敗:reject 固定訊息

- 規則:以 `requireSelf.resolve` 解析、`fsReadText` 讀取,`chkFsResult(r, MSG_HC)` 檢查;解析或讀取失敗皆 reject 字串 `'can not read highcharts'`(V20:不帶路徑與原錯誤之訊息);不快取失敗結果(R4)。
- 站點:`src/WHc2png.mjs:33-45`、`:259-264`。
- 測試:`test/unit-WHc2pngOpt.test.mjs`(src 副本搭配只匯出 `highcharts.js` 之假 highcharts 套件,斷言 reject 恰為固定字串且不含路徑;正向對照:arearange 圖須 `highcharts-more.js` 方能繪出,斷言出圖之非白像素數,驗附帶之各檔皆有注入)。

### R23 Server 之 `opt` 與 `opt.port`:port 為 K3 例外,opt 須為一般物件

- 規則:以 `getOptReader('w-hc2png WHc2pngServer', opt)` 讀取,只讀自有屬性。`port` 以 `rd.strictInt('port', 8080, { use: 'port' }, 'an integer from 1 to 65535')` 讀取(主控裁示):給了而非 1～65535 之整數(含 `Infinity`、`'0x10'`、`'1e400'`、0、負數、小數、超過 65535、包裝物件)即**同步**拋 `Error('invalid opt.port: must be an integer from 1 to 65535')`(不含值),`undefined`、`null` 取 8080。`opt` 本身給了而非一般物件(字串、陣列、數字、類別實例、原型非 `Object.prototype` 者)即同步拋 `Error('invalid opt: must be a readable object')`(§4)。`apiName`、`host`、`cors`、`whOpt` 以寬鬆之 `rd` 讀取(無效取預設,行為同前)。
- 破壞性:修前之埠 0 與負數會聽隨機埠、`'0x10'` 被讀為 16、超過 65535 者於起動時非同步失敗、非一般物件之 opt 照常以 8080 起動、繼承之鍵會被讀取;今皆改為同步拋錯或不讀(§4)。埠 0 依 `use: 'port'` 拒收,是否改收 0(`{ min: 0, max: 65535 }`)列待主控裁示。
- 站點:`src/WHc2pngServer.mjs:57-75`。
- 寬鬆鍵之警告:`opt.debug === true` 時,`apiName`、`host`、`cors`、`whOpt` 給了而無效即經 `opt.funLog`(未給則 `console.warn`)輸出固定詞彙 `'[w-hc2png WHc2pngServer] invalid opt.<鍵>: must be <描述>, using default <預設>'`(不含輸入值,同一鍵每個行程一次;getOptReader 之既有機制,JSDoc 已載)。
- 測試:`test/api-WHc2pngServerOpt.test.mjs`(17 種無效埠同步拋錯、有效之數字與數字字串照用、未給取 8080〔8080 被占用時略過並註明〕、非一般物件之 opt 同步拋錯、自訂原型之 opt 同步拋錯、`Object.prototype` 上之 `whOpt` 不被讀取、`apiName` 之給定值為路由而 `/api` 為 404、`opt.debug` 時四鍵之警告逐字)。

### R24 Server 請求未帶或帶了無效之尺寸:以 WHc2png 之預設出圖

- 規則:請求之 `width`、`height`、`scale` 原樣轉給 WHc2png(不另給 `null` 等預設),未給、`null` 或無效者由 WHc2png 取其預設(R20);預設之單一來源為 WHc2png。
- 站點:`src/WHc2pngServer.mjs:109-112`、`:152`。
- 測試:`test/api-WHc2pngServerOpt.test.mjs`(有效之數字與數字字串、省略、`null`、`'x'`、1e9、scale 11)。

### R25 Server 之錯誤回應與 log:固定訊息、只取訊息

- 規則:請求之 `whOpt` 為無法解析之 JSON5 字串時拋 `Error('invalid whOpt: must be a valid JSON5 text')`(不含輸入片段);`catch` 以 `getErrorMessage` 取訊息(不帶 `'Error: '` 等前綴),回應 `{ err: 訊息 }`,console 只輸出 `'w-hc2png catch'` 與經 `maskDiagCtrl` 之訊息(不輸出錯誤物件,堆疊含本機路徑)。字串之 reject(如 `'opt is not an effective object or string'`)原樣為訊息。只有**非空字串**交 JSON5 解析(`isestr`);空字串 `''` 與其他非物件之 `whOpt` 同依 K3 視為未給(`{}`),照常出圖,與修前相同(2026-12-11 外審提出,判定不改)。
- 站點:`src/WHc2pngServer.mjs:117-125`、`:172-181`。
- 測試:`test/api-WHc2pngServerOpt.test.mjs`(JSON5 固定訊息、log 不含輸入與本機路徑與堆疊;可解析之 JSON5 字串照常解析〔被忽略之鍵列於 `ignoredWhOpt`〕;字串 reject 原樣為 err 與 log)。
- 已知限制:來自 w-html2png 之 reject 訊息原樣轉回(其訊息由 w-html2png 負責,見 `sgud/feedback/feedback.md`)。

### R26 Server 被忽略之請求鍵:log 前去控制字元

- 規則:請求 `whOpt` 被忽略之鍵名(R12)於 console 輸出前逐一經 `maskDiagCtrl`(控制字元與格式字元改為 `?`);回應之 `ignoredWhOpt` 照列原鍵名(契約不變)。
- 站點:`src/WHc2pngServer.mjs:142-144`。
- 測試:`test/api-WHc2pngServerOpt.test.mjs`(鍵名含 `\r\n` 與 U+202E 時 log 為 `a??b, c?d`,回應照列原鍵名)。

### 同類站點全集(2026-12-11,主控排程第 1056 項)

盤點範圍:WHc2png 之全部參數與 `whOpt` 之各鍵、WHc2pngServer 之 `opt` 各鍵、請求之各欄。盤點指令:Grep `get\(|rd\(|rd\.strict` 於 `src/`,與 JSDoc 之 `@param` 對照。

| 入口 | 鍵 | 處置 | 理由 |
|---|---|---|---|
| WHc2png | `width`、`height`、`scale` | 已改(R20) | — |
| WHc2png | `opt` | 不改 | 非物件非字串即 reject 固定訊息(不含值);惟 `iseobj({})` 為 false,JSDoc 之預設 `{}` 實際會被拒,列待裁示 |
| WHc2png | `whOpt` 本身 | 不改 | 以展開複製;非物件時之效果等同未給(數字、`null` 得 `{}`;字串得以索引為鍵之物件,w-html2png 不讀這些鍵) |
| WHc2png | `whOpt.execJsHead`、`execJsPost` | 已改(R21) | WHc2png 須與自身之程式碼合併,屬本套件之取值 |
| WHc2png | `whOpt` 之其餘鍵(`mode`、`executablePath`、`stylesHead`、`scriptsHead`、`retry`、`timeout`、`onTrace`、`writeError`、`fdHtml`、`fdErr` 等) | 不改 | 整包轉傳 w-html2png 由其檢測(R18,單一擁有者);w-html2png 之問題記於 feedback |
| Server | `opt` 本身、`port` | 已改(R23) | — |
| Server | `apiName` | 已改(HC4:改 `rd`,移除多餘之 `cstr`) | 非字串或空字串取 `'api'`(同前;給定值之路由由測試驗);含 Hapi 路徑不允許之字元(如空白)時,回傳之 Promise 以 Hapi 之訊息 reject,實測含該值(`Invalid path: /<apiName>`),不改,列待裁示 |
| Server | `host` | 已改(改 `rd`,行為同前) | 無法解析之主機名於起動時由 Node 失敗,實測訊息含該值(`getaddrinfo ENOTFOUND <host>`),屬呼叫端自身之設定,不改,列待裁示 |
| Server | `cors` | 已改(HC5:`isbol`／`iseobj`,行為等價) | 物件內容由 Hapi 驗證,不合時實測訊息含整份伺服器設定(`Invalid server options {…}`),不改,列待裁示 |
| Server | `whOpt` | 已改(HC6:`rd('whOpt', {}, iseobj)`,只讀自有屬性) | — |
| Server | `kpPlotfun`(`src/WHc2pngServer.mjs:77-81`) | 不改(只報) | 疑死碼:唯一使用處(請求之 `plotFun`)已於 2022-04-20 之提交移除,其後只讀不用;帳本無此規則;待主控裁示是否刪除 |
| 請求 | `width`、`height`、`scale` | 已改(R24) | — |
| 請求 | `opt` | 不改 | 由 WHc2png 檢測(固定訊息) |
| 請求 | `whOpt`(字串) | 已改(R25) | — |
| 請求 | `whOpt` 之鍵 | 已改 log(R26);白名單不變(R12) | — |
| 請求 | `whOpt` 白名單鍵之值 | 不改 | `execJs*` 經 R21,其餘由 w-html2png 檢測 |

### 變異(2026-12-11,主控之變異工具 mutcheck)

範圍與指令:兩組,各以 `--test-files` 限本輪之測試(R20–R26 之測試檔),`--default-fns rd:1,get,getOr,getOpt,getVal --bail`。

| 組 | `--files` | `--test-files` | 首跑摘要 | 重跑後 |
|---|---|---|---|---|
| WHc2png | `src/WHc2png.mjs` | `test/unit-WHc2pngOpt.test.mjs`、`test/api-WHc2pngServerOpt.test.mjs` | `killed 54/57 survived 3 timeout 0 invalid 0 base-reds 0 time 51m19s crash-only 0 lingered 0` | 補案後 `--rerun … --ids M039,M042,M045`:`killed 3/3 survived 0 timeout 0 invalid 0 base-reds 0 time 6m51s crash-only 0 lingered 0 gone 0` |
| Server | `src/WHc2pngServer.mjs` | `test/api-WHc2pngServerOpt.test.mjs`、`test/api-WHc2pngServerSecurity.test.mjs` | `killed 55/57 survived 1 timeout 1 invalid 0 base-reds 0 time 14m24s crash-only 0 lingered 0` | M053 以 `--test-timeout 60000 --timeout-min 240` 重跑:`killed 1/1 survived 0 timeout 0 invalid 0 base-reds 0 time 1m38s crash-only 0 lingered 1 gone 0` |

處置:

| id | 變異 | 處置 | 證據 |
|---|---|---|---|
| M039、M042、M045 | `toSize(…, WIDTH_DEF/HEIGHT_DEF/SCALE_DEF, …)` 之預設改 `undefined` | 補案:`test/unit-WHc2pngOpt.test.mjs`#should count a defaulted value in the pixel cap | 預設與 w-html2png 同值(700/400/3),一般之無效值案看不出;只有「取預設後之值參與像素總量」能分辨(`undefined × scale` 為 NaN,總量檢查不觸發)。重跑三者皆由此案擊殺 |
| M035 | Server `rd('whOpt', {}, …)` 之預設改 `undefined` | 等價 | `whOptServer` 只於 `src/WHc2pngServer.mjs` 以 `{ ...whOptServer }` 展開(Grep `whOptServer` 只得宣告與該處);`{ ...undefined }` 與 `{ ...{} }` 皆得 `{}`;rd 之預設只作回傳值,警告用 `defDesc` |
| M053 | 刪除 `core()…finally(pm.resolve)` 之呼叫(請求永不回應) | 重跑(`--test-timeout 60000 --timeout-min 240`) | 首跑逾時(單案時限 180 秒大於每個變異之逾時);以 60 秒單案時限重跑,由 `api-WHc2pngServerOpt`#should draw with the defaults of WHc2png when the request omits or gives invalid sizes 擊殺;`lingered` 為報告寫出後殘留之連線,經寬限後由工具終止 |
