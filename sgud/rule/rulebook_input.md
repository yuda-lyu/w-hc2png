# 規則帳本:輸入參數之檢測(R20–R30)

本檔為 `rulebook.md` 之分檔(2026-12-11,主控排程第 1056 項起),載輸入參數之檢測類規則;各檔之索引見 `rulebook.md`〈分檔索引〉,判準用語同 `rulebook.md` §0(已套/未套/刻意不套)。

依據:主控之跨套件規格〈輸入參數之檢測機制〉——K2(帶預設之位置參數視同 opt 鍵)、K3(給了而無效取預設,超出範圍亦同;安全、寫入目標等例外鍵以嚴格讀取拒收)、§4(讀嚴格鍵之函數拒收非一般物件之 opt)、V19(訊息格式 `invalid <名稱>: must be <描述>`)、V20(訊息與 console 輸出不含輸入值)。

### R20 WHc2png 之 `width`、`height`、`scale`:未給或無效取預設,並有上限

- 規則:三者為帶預設之位置參數(K2)。`width`、`height` 以 `isenum(v, { min: 1, max })`、`scale` 以 `isenum(v, { gt: 0, max })` 判定(有效數字,數字字串亦可,去頭尾空白;拒 `'Infinity'`、`'0x10'`、`'1e400'`、包裝物件、陣列),通過者以 `Number` 轉值,`width`、`height` 再以 wsemi `cint` 四捨五入為整數(2026-12-30 起;與 w-html2png 設定頁面尺寸時之取整相同,使總量檢查、頁面容器、截圖三者之尺寸一致);`undefined`、`null` 與給了而無效(含低於下界、超過上限)者取預設 700、400、3,**不 reject**(K3,超出範圍亦同)。各自取值後,若輸出像素總量 `(width × scale) × (height × scale)`(以取整後之寬高計)超過 `PIXELS_MAX`,三者皆取預設(輸出 2100 × 1200);恰為上限(8000 × 8000)者照用。文件舉「超過」之例一律寫 8001 × 8000。舊之 `'width is not a number'`、`'width <= 0'`(height、scale 同)已移除(破壞性變更,§4 與 README〈Breaking changes〉)。
- 常數(`src/WHc2png.mjs:73-80`):`WIDTH_MAX = 20000`、`HEIGHT_MAX = 20000`、`SCALE_MAX = 10`、`PIXELS_MAX = 64000000`(8000 × 8000)。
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
- 下界(2026-12-23,主控排程第 1078 項①):`width`、`height` 由 `gt: 0` 改為 `min: 1`——w-html2png 以取整後之值判定,(0, 0.5) 會 reject `'width <= 0'`、[0.5, 1) 會被繪成 1 px,兩者皆非給定之值,依 K3 取預設。`scale` 維持 `gt: 0`(極小時如 0.01 得近乎空白之小圖 7 × 4,刻意不套)。
- 站點:`src/WHc2png.mjs:83-86`(`toSize`)、`:89-92`(`toPx`)、`:365-375`(取值與像素總量)。
- 測試:`test/unit-WHc2pngOpt.test.mjs`(有效值與數字字串照用、上限端點照用、16 種無效值 × 三鍵取預設、超過上限取預設、像素總量恰為上限照用與超過時三者取預設,含超過上限不足 1 之案 `8000 × 8000 × 1.000000001`,區分 `>` 與 `>=`、`PIXELS_MAX + 1`;小數寬高取整後才超過者〔`799.5 × 800.5 × 10`、`32.6 × 19631.6 × 10`〕取預設,未超過者〔`799.4 × 800.4 × 10`〕照用;無效之鍵取預設後使總量超過上限〔`'x' × 20000 × 2.2`、`20000 × null × 3`、`4000 × 2000 × 'x'`〕亦三者取預設——w-html2png 之預設與本套件同值,無效之鍵若留為 `undefined` 交下層,出圖尺寸不變而總量檢查失效,只有此類案看得出;寬或高小於 1 取預設);`test/unit-WHc2pngInput.test.mjs`(以替身驗交給 w-html2png 之尺寸:下界 1 照用、小於 1 取預設、`scale` 小於 1 照用);`test/api-WHc2pngServerOpt.test.mjs`(R24)。

### R21 `whOpt.execJsHead`、`whOpt.execJsPost`:非字串非陣列,或陣列含不合之元素者視為未給

- 規則(2026-12-31 改寫;原「陣列之元素不另檢測」已廢):非空白之字串轉單元素陣列;陣列(以 `Array.isArray` 判定)之元素皆為字串或有限數字者取其副本,任一元素不合(`null`、`undefined`、空位、物件、布林、`NaN`),或只有一個元素而為空字串者,整個鍵視為未給;其餘(未給、空白字串、`null`、數字、物件、布林、只有型別標籤像陣列之物件)與無法讀取之陣列亦視為未給(空陣列),不得因展開而拋 `TypeError`。給了而不採用者(空白字串除外)於 `debug` 為 `true` 時提示一次,不含所給之值。本套件之 highcharts 程式碼與繪圖程式碼照常附加於其後。
- 理由:規則與 w-html2png 對該鍵者相同,但須於附加本套件之程式碼**之前**檢查。併入後才由 w-html2png 檢查者,一個不合之元素即使整個陣列(含本套件之程式碼)不採用,圖畫不出而回報 `opt` 無效。
- 其他合併處:`stylesHead`、`scriptsHead` 本套件不附加內容,原樣轉傳,由 w-html2png 檢查即可;Server 請求端之白名單鍵以整個鍵覆蓋伺服器端者,不合併陣列。
- 站點:`src/WHc2png.mjs:95-117`(`isText`、`readJsList`)、`:451-459`、`:461-469`。
- 不用 wsemi `isarr`:它看型別標籤,自訂標籤之物件亦為 `true`,其後展開即拋錯。盤點:Grep `isarr` 於 `src/`(0 筆)。
- 只讀 `whOpt` 之自有鍵(`rd.read`),不沿原型鏈。盤點:Grep `lodash` 於 `src/`(0 筆)。
- 測試:`test/unit-WHc2pngInput.test.mjs`(以替身驗交給下層之陣列:各種形狀與自有鍵);`test/unit-WHc2pngOpt.test.mjs`(字串與陣列以頁面上之色塊驗採用;`''` 視為未給;`null`、`123`、`{a:1}`、`true` 視為未給而照常出圖)。

### R22 讀取 highcharts 失敗:reject 固定訊息

- 規則:以 `requireSelf.resolve` 解析、`fsReadText` 讀取,`chkFsResult(r, MSG_HC)` 檢查;解析或讀取失敗皆 reject 固定之 Error,以 `genErr('E_READ_HIGHCHARTS', 'can not read highcharts')` 建立(V20:不帶路徑與原錯誤之訊息,亦不附 `cause`);不快取失敗結果(R4)。
- 本套件自行產生之 reject 只有五種 Error(R11、R22、R27、R28 二種),呼叫端以 `code` 分辨;來自 w-html2png 之 reject 為字串,原樣交出,不改包成 Error(R31 規則 4 靠此分辨輸入錯誤與出圖失敗)。
- 站點:`src/WHc2png.mjs:38-39`、`:62-70`、`:385-392`。
- 測試:`test/unit-WHc2pngInput.test.mjs`、`test/unit-WHc2pngOpt.test.mjs`(src 副本搭配只匯出 `highcharts.js` 之假 highcharts 套件,斷言 `code`、訊息恰等且沒有 `cause`;w-html2png 之字串失敗原樣交出;正向對照:arearange 圖須 `highcharts-more.js` 方能繪出,斷言出圖之非白像素數,驗附帶之各檔皆有注入)。

### R23 Server 之 `opt` 各鍵:`port`、`whOpt` 與安全相關之鍵為 K3 例外(嚴格),opt 須為一般物件

- 規則:以 `getOptReader('w-hc2png WHc2pngServer', opt)` 讀取,只讀自有屬性。`port` 以 `rd.strictInt('port', 8080, { use: 'port' }, 'an integer from 1 to 65535')` 讀取(主控裁示):給了而非 1～65535 之整數(含 `Infinity`、`'0x10'`、`'1e400'`、0、負數、小數、超過 65535、包裝物件)即**同步**拋 `Error('invalid opt.port: must be an integer from 1 to 65535')`(不含值),`undefined`、`null` 取 8080。`opt` 本身給了而非一般物件(字串、陣列、數字、類別實例、原型非 `Object.prototype` 者)即同步拋 `Error('invalid opt: must be a readable object')`(§4)。各鍵之讀法(2026-12-25 起,Gitea #1531):

| 鍵 | 讀法 | 給了而無效 |
|---|---|---|
| `port` | `rd.strictInt`(埠) | 同步拋錯 |
| `whOpt` | `rd.strict`(一般物件,取副本) | 同步拋錯 |
| `token`、`verify`、`allowedOrigins`、`allowedHosts` | `rd.strict` 取值,有效與否由關卡判定(R35) | 同步拋錯(訊息以 `createServGate:` 起首;存取器拋錯與 `allowedOrigins` 為 `undefined` 者由本套件拋) |
| `cors` | `rd.strict`(origin 以外之 Hapi cors 設定,以不啟動之 Hapi 伺服器檢查,取副本;R14) | 同步拋錯 |
| `maxBytes`、`maxConcurrent`、`maxQueue`、`queueTimeoutMs`、`checkTimeoutMs` | `rd.int` | 取預設,不會變成沒有上限 |
| `apiName`、`host`、`logDetail`、`funLog` | `rd` | 取預設 |
| `debug` | 由 `getOptReader` 讀取,須恰為 `true` | 視為 `false` |

- `whOpt`(2026-12-23,主控排程第 1499 項):伺服器端之 `executablePath`、`fdErr`、`timeout` 由此提供,整組失效而服務照常啟動不易察覺,故嚴格:以 `rd.strict('whOpt', {}, …, 'a readable object')` 讀取,給了而非一般物件(`isPlainObj`)或其屬性讀取拋錯即同步拋 `Error('invalid opt.whOpt: must be a readable object')`;`{}` 與無原型物件有效。判定當下取一次副本(檢測之值即使用之值),連同內層之陣列以 wsemi `cloneData(v, { keepInstance: true })` 複製(2026-12-30 起;函數與類別實例如 `URL` 沿用原物件),啟動後改寫所給之物件或其陣列(改值、增刪、補上原本沒有之鍵)不影響服務。副本之各鍵亦只讀自有者。
- 破壞性:修前之埠 0 與負數會聽隨機埠、`'0x10'` 被讀為 16、超過 65535 者於起動時非同步失敗、非一般物件之 opt 照常以 8080 起動、繼承之鍵會被讀取;今皆改為同步拋錯或不讀(§4)。埠 0 依 `use: 'port'` 拒收,是否改收 0(`{ min: 0, max: 65535 }`)列待主控裁示。
- 站點:`src/WHc2pngServer.mjs:120-188`。
- 寬鬆鍵之警告:`opt.debug === true` 時,上表取預設之各鍵給了而無效即經 `opt.funLog`(未給則 `console.warn`)輸出固定詞彙 `'[w-hc2png WHc2pngServer] invalid opt.<鍵>: must be <描述>, using default <預設>'`(不含輸入值,同一鍵每個行程一次;getOptReader 之既有機制,JSDoc 已載)。
- 測試:`test/api-WHc2pngServerOpt.test.mjs`(17 種無效埠同步拋錯、有效之數字與數字字串照用、未給取 8080〔8080 被占用時略過並註明〕、非一般物件之 opt 同步拋錯、自訂原型之 opt 同步拋錯、`Object.prototype` 上之 `whOpt` 不被讀取、`apiName` 之給定值為路由而 `/api` 為 404、`opt.debug` 時兩鍵之警告逐字);`test/api-WHc2pngServerStart.test.mjs`(`opt.whOpt` 之無效形狀逐一同步拋錯且埠未被監聽、`{}` 於 `debug` 時不警告、啟動後改寫所給之物件不影響服務);`test/api-WHc2pngServerGate.test.mjs`(數量與時間類五鍵之無效值取預設、`debug` 時各警告一次、數字字串照用;每一鍵皆斷言**該鍵**實際生效之值;四個陣列鍵於啟動後之改寫)。

### R24 Server 請求未帶或帶了無效之尺寸:以 WHc2png 之預設出圖

- 規則:請求本體之各欄(`whOpt`、`width`、`height`、`scale`、`opt`)以 `getOptReader` 之 `rd.read` 讀取,只讀自有者(2026-12-30 起)。`width`、`height`、`scale` 原樣轉給 WHc2png(不另給 `null` 等預設),未給、`null` 或無效者由 WHc2png 取其預設(R20);預設之單一來源為 WHc2png。
- 請求之本體須為一般物件(2026-12-25 起,Gitea #1531):沒有本體、陣列、`null`、`text/plain` 等一律 400 `invalidBody`,不視為未給而繪出空圖(同 R28 之精神);空物件 `{}` 有效,全部採預設出圖;表單與 multipart 解析後為物件者照常受理。
- 站點:`src/WHc2pngServer.mjs:218-225`(本體與 `rdBody`)、`:228`、`:267`。
- 測試:`test/api-WHc2pngServerOpt.test.mjs`(有效之數字與數字字串、省略、`null`、`'x'`、1e9、scale 11);`test/api-WHc2pngServerGate.test.mjs`(本體之各種形狀)。

### R25 Server 之錯誤回應與 log:固定訊息,由關卡輸出

- 規則(2026-12-25 改寫,Gitea #1531;原「以 200 回覆 `{ err: 訊息 }`、於 console 輸出 `'w-hc2png catch'` 與訊息、w-html2png 之訊息原樣轉回」已廢):請求之 `whOpt` 為無法解析之 JSON5 字串時以 `gate.genFail('invalidWhOpt', 400, 'invalid whOpt: must be a valid JSON5 text')` 失敗(不含輸入片段);`opt` 無效者 400 `invalidOpt` 與 WHc2png 之固定訊息;出圖失敗者 500 `drawFailed` 與固定訊息 `'can not generate png'`,其原文只在伺服器端(R31)。回覆與紀錄之形狀一律由關卡決定。只有**非空字串**交 JSON5 解析(`isestr`);空字串 `''` 與其他非物件之 `whOpt` 同依 K3 視為未給(`{}`),照常出圖,與修前相同(2026-12-11 外審提出,判定不改)。
- 站點:`src/WHc2pngServer.mjs:227-241`、`:268-274`。
- 測試:`test/api-WHc2pngServerOpt.test.mjs`(JSON5 與 `opt` 之固定訊息,沒有 `funLog` 時 4xx 不輸出任何紀錄;可解析之 JSON5 字串照常解析〔被忽略之鍵列於 `data.ignoredWhOpt`〕);`test/api-WHc2pngServerGate.test.mjs`(出圖以含路徑字樣之字串、`Error`、`null` 失敗者,回覆與預設紀錄皆不含原文;`logDetail` 與 `funLog` 之輸出)。

### R26 Server 被忽略之請求鍵:log 前去控制字元

- 規則:請求 `whOpt` 被忽略之鍵名(R12)經 wsemi `getDiag` 輸出一則 `'[w-hc2png] ignored whOpt keys from request'` 與 `{ count, keys }`(有 `opt.funLog` 者只交給它):`count` 為總數,`keys` 至多 20 個,逐一經 `maskDiagCtrl`(控制字元與格式字元改為 `?`),單一鍵名至多 200 字(由 `getDiag` 截斷)。`getDiag` 不遮控制字元,且陣列超過 20 項者另附 `'[Truncated]'`,故先 `slice(0, 20)` 再 `map(maskDiagCtrl)`。回應之 `ignoredWhOpt` 照列全部原鍵名(契約不變):成功者於最外層,失敗者於 `data`。
- 站點:`src/WHc2pngServer.mjs:209-210`、`:254-259`、`:261-262`。
- 測試:`test/api-WHc2pngServerOpt.test.mjs`(鍵名含 `\r\n` 與 U+202E 時紀錄恰一行全文相等,回應照列原鍵名);`test/api-WHc2pngServerGate.test.mjs`(25 個鍵、過長之鍵名)。

### R27 WHc2png 之 `whOpt` 本身:給了而非可讀取之一般物件即 reject(2026-12-23,主控排程第 1499 項)

- 規則:於函數開頭、任何其他檢查之前判定:`undefined`、`null` 取 `{}`;否則以 wsemi `isPlainObj` 判定,不合者 reject 固定之 Error,以 `genErr('E_INVALID_WHOPT', 'invalid whOpt: must be a readable object')` 建立(不含值,不附 `cause`;2026-12-25 前為同文之字串);合者淺拷貝,拷貝時屬性讀取拋錯者同樣以該 Error reject。`{}` 與無原型物件有效。不改寫呼叫端之物件(重用同一物件時繪圖碼不疊加)。
- 理由:w-html2png 之 `executablePath`、`fdHtml`、`fdErr` 為嚴格鍵,`opt` 非一般物件即拒;本套件若先展開成一般物件,該檢查永不生效(字串、陣列被當成未給,類別實例之屬性照用)。
- 請求端不受影響:請求之 `whOpt` 經白名單過濾(R12)後交給 WHc2png 者恆為一般物件。
- 站點:`src/WHc2png.mjs:42-43`、`:346-360`。
- 測試:`test/unit-WHc2pngInput.test.mjs`(無效形狀逐一 reject 且未呼叫 w-html2png;先於 `opt` 之檢查;有效形狀;重用不改寫);`test/unit-WHc2pngOpt.test.mjs`(真 Chrome 之正反例)。

### R28 WHc2png 之 `opt`:一般物件(含 `{}`)、有自有鍵之其他物件或非空字串,其餘 reject(2026-12-23,主控排程第 1078 項②)

- 規則:未給或 `null` 取 `{}`(dspec K2:帶預設之位置參數);其後以 `isPlainObj(opt) || iseobj(opt) || isestr(opt)` 判定;其餘(空字串、數字、布林、陣列、函數、只有繼承鍵之物件等)reject 固定之 Error,`code` 為 `'E_INVALID_OPT'`,訊息為 `'invalid opt: must be an object or a non-empty string of JavaScript code'`(2026-12-25 前為同文之字串)。`{}` 為 JSDoc 所載之預設,繪出無數據之圖。只有繼承鍵者 `JSON.stringify` 得 `{}`,放行會靜默繪成空圖,故拒收。
- 訊息之文字與實際檢測一致:字串 `opt` 為頁面內執行之程式碼(須自行宣告 `opt`),不是 JSON5(主控 2026-12-23 改定,原裁定之「JSON5 text」不符事實)。只寫出或回傳設定物件而未宣告 `opt` 者畫不出圖表(R11),文件不得寫成「可直接回傳設定物件」。
- 物件 `opt` 依 JSON 傳入頁面(R8):函數與值為 `undefined` 之成員不傳入,陣列內者成為 `null`;需要函數者改給字串。不拒絕亦不警告:多數設定物件帶有不影響繪圖之函數成員,拒絕會使原本成功者失敗,而 `WHc2png` 沒有排錯輸出之選項(2026-12-30 裁定,只以 JSDoc 與 README 寫明)。
- 無法序列化之物件(2026-12-25,Gitea #1531):`JSON.stringify` 拋錯(循環參照、含 BigInt、存取器或 `toJSON` 拋錯)或回 `undefined`(`toJSON` 回 `undefined`)者,reject 之 `code` 亦為 `'E_INVALID_OPT'`,訊息為 `'invalid opt: must be serializable to JSON'`,不帶引擎或存取器之文字,不附 `cause`。
- 站點:`src/WHc2png.mjs:46-51`、`:377-383`、`:400-410`。
- 測試:`test/unit-WHc2pngInput.test.mjs`(含無法序列化之五種)、`test/unit-WHc2pngOpt.test.mjs`(`{}` 以真 Chrome 出圖且非空白)、`test/api-WHc2pngServerOpt.test.mjs`(訊息原樣為回應之 `err`)。

### R29 Server 啟動失敗:固定訊息,不轉出 Hapi 與 Node 之原訊息(2026-12-23,主控排程第 1078 項③)

- 規則:啟動分三段,各自攔截並改拋固定訊息之 `Error`(皆為回傳之 Promise reject,維持非同步):①`Hapi.server()` 拒收設定(`host` 之格式不合;原訊息含整份設定)→ `'invalid opt.host: must be a valid host of a Hapi server'`(`cors` 之內容自 2026-12-25 起於讀取時即以同步拋錯檢出,R14);②`gate.route()` 拒收路徑(原訊息含 `apiName`)→ `'invalid opt.apiName: must be a valid Hapi route path'`;③`server.start()` 失敗(原訊息含主機、位址與埠)→ `'can not start server (code X)'` 並附 `err.code`,`X` 取自 `getDiagBriefErr(err).errCode`(只回允許集合內之系統錯誤碼,如 `EADDRINUSE`、`ENOTFOUND`),無可辨識者為 `'can not start server'` 且不附 `code`。
- 新錯誤不帶 `cause`、`address`、`port`、`hostname` 等原錯誤之欄位。
- 站點:`src/WHc2pngServer.mjs:34-36`、`:39-46`、`:288-297`、`:302-325`、`:349-355`。
- 測試:`test/api-WHc2pngServerStart.test.mjs`(host 不合、apiName 不合、埠被占用、以替身 `dns.lookup` 造成之 `ENOTFOUND` 與允許集合外之錯誤碼)。

### R30 Server 之請求目標不含路徑:查路由之前回 400(2026-12-24)

- 規則(2026-12-25 起由關卡承擔,Gitea #1531;原自寫之 `onRequest` 擴充 `extNoPath` 已移除):請求目標不含路徑(`request.path` 為空字串)者,於 Hapi 查路由之前回 400 `badRequest`(固定本文,不含輸入值);不分方法、有無本體。含路徑之目標(含絕對形式)照常查路由,無法解析之目標同為 400 `badRequest`。目標為絕對形式而其主機與 Host 標頭不同者 403 `badHost`。
- 每一處**啟動並監聽**之伺服器皆須於註冊路由之前接上關卡(R31),且不依任何 `opt` 之值決定是否接上。本套件只有一處,不收使用端之伺服器。
- 站點:`src/WHc2pngServer.mjs:300`(`gate.attach`)。
- 盤點:Grep `server = Hapi\.server\(` 於 `src/`(1 筆)與 Grep `gate\.attach\(server\)` 於 `src/`(1 筆),兩者筆數須相同;另一處 `Hapi.server(` 只用於檢查 `cors` 之內容,不啟動、不監聽(R14)。
- 測試:`test/api-WHc2pngServerPath.test.mjs`(GET、HEAD、POST、PUT、OPTIONS × 有無查詢字串,各斷言狀態碼、內容類型、長度與本體,並斷言其後之正常請求由同一伺服器照常受理;帶本體者;對照:含路徑、http 網址無路徑、無法解析之目標;目標之主機與 Host 標頭不同者)。測試照舊保留:關卡升版而改變此行為時由本套件之測試看出。

### 同類站點全集(2026-12-11,主控排程第 1056 項;2026-12-23 依第 1499、1078 項更新;2026-12-25 依 Gitea #1531 更新)

盤點範圍:WHc2png 之全部參數與 `whOpt` 之各鍵、WHc2pngServer 之 `opt` 各鍵、請求之各欄。盤點指令:Grep `rd\w*(\.\w+)?\(` 於 `src/`,與 JSDoc 之 `@param` 對照。

| 入口 | 鍵 | 處置 | 理由 |
|---|---|---|---|
| WHc2png | `width`、`height`、`scale` | 已改(R20) | — |
| WHc2png | `opt` | 已改(R28,第 1078 項②) | `{}` 有效;`null` 視為未給,取預設 `{}`(R28) |
| WHc2png | `whOpt` 本身 | 已改(R27,第 1499 項) | 原「效果等同未給而不改」之判斷未考慮類別實例(屬性照用)與 w-html2png 之嚴格鍵 |
| WHc2png | `whOpt.execJsHead`、`execJsPost` | 已改(R21) | WHc2png 須與自身之程式碼合併,屬本套件之取值 |
| WHc2png | `whOpt.funPageWait`、`funLog`、`logDetail` | 已改(R11,2026-12-30) | WHc2png 須於頁面完成後檢查有無圖表,並由紀錄認出該失敗;給了而非函數之 `funPageWait` 視為未給(`debug` 時由本套件提示) |
| WHc2png | `whOpt` 之其餘鍵(`mode`、`executablePath`、`stylesHead`、`scriptsHead`、`retry`、`timeout`、`onTrace`、`writeError`、`fdHtml`、`fdErr` 等) | 不改 | 整包轉傳 w-html2png 由其檢測(R18,單一擁有者);w-html2png 之問題記於 feedback。Server 於建立當下將三個路徑類鍵轉為絕對(R38),是否有效仍由 w-html2png 判定 |
| Server | `opt` 本身、`port` | 已改(R23) | — |
| Server | `apiName` | 已改(HC4:改 `rd`,移除多餘之 `cstr`) | 非字串或空字串取 `'api'`(同前;給定值之路由由測試驗);含 Hapi 路徑不允許之字元(如空白)時以固定訊息 reject(R29) |
| Server | `host` | 已改(改 `rd`,行為同前) | 格式不合或無法解析之主機名以固定訊息 reject(R29) |
| Server | `cors` | 已改(嚴格並取副本,R14,Gitea #1531) | 只收 origin 以外之設定;內容以不啟動之 Hapi 伺服器檢查,不合者同步拋錯 |
| Server | `token`、`verify`、`allowedOrigins`、`allowedHosts` | 新增(嚴格取值,由關卡判定,R14、R35) | — |
| Server | `maxBytes`、`maxConcurrent`、`maxQueue`、`queueTimeoutMs`、`checkTimeoutMs` | 新增(`rd.int`,無效取預設,R23、R32) | 取預設即為有上限,不致變成不限 |
| Server | `logDetail`、`funLog` | 新增(`rd`,R31) | 無效取預設:不輸出例外原文、寫主控台 |
| Server | `whOpt.timeout`、`whOpt.mode` | 已改(未給或無效補 60000、`'alive'`,R33、R12) | 補值只在服務;其餘鍵仍由 w-html2png 檢測 |
| Server | `whOpt` | 已改(嚴格並取副本,R23,第 1499 項;只讀自有屬性) | — |
| Server | `kpPlotfun` | 已刪(第 1078 項④) | 死碼:唯一使用處(請求之 `plotFun`)已於 2022-04-20 之提交移除,其後只讀不用;給了亦不讀取、不影響啟動(`api-WHc2pngServerStart` 釘住) |
| 請求 | 請求目標之路徑 | 已改(R30;2026-12-25 起由關卡承擔) | — |
| 請求 | 權杖、來源、Host、內容型別、本體大小 | 新增(由關卡與 Hapi 檢測,R31) | — |
| 請求 | 本體本身 | 已改(非一般物件者 400,R24) | — |
| 請求 | `width`、`height`、`scale` | 已改(R24) | — |
| 請求 | `opt` | 不改 | 由 WHc2png 檢測(固定之 Error,服務以 `code` 分類,R31) |
| 請求 | `whOpt`(字串) | 已改(R25) | — |
| 請求 | `whOpt` 之鍵 | 已改 log(R26);白名單不變(R12) | — |
| 請求 | `whOpt` 白名單鍵之值 | `mode` 已改(R12,2026-12-30),其餘不改 | `execJs*` 經 R21,`scriptsHead`、`stylesHead` 由 w-html2png 檢測 |

### 變異(2026-12-31,R11、R21 之改動行,`src/WHc2png.mjs`,主控之變異工具 mutcheck)

指令:`--files src/WHc2png.mjs --test-files test/unit-WHc2pngInput.test.mjs --default-fns rd:1,strict:1,strictInt:1,int:1 --test-timeout 5000 --bail`(不抽樣,斷網守門攔下 0 次)。首輪摘要:`killed 101/104 survived 3 timeout 0 invalid 0 base-reds 0`。頁面內執行之程式碼為模板字串,工具改不到,另以手寫變異 16 個(`--custom`,本檔 11 個、`src/WHc2pngServer.mjs` 5 個)補足:首輪 `killed 15/16 survived 1`,補案後整份重跑 16/16。

| 變異 | 處置 |
|---|---|
| `hasScripts` 所建讀取器之名稱與說明文字(3 個) | 等價:該讀取器不帶 `debug`,名稱與說明只用於提示而恆不輸出(無效之提示由 w-html2png 輸出);41 種輸入之回傳與輸出則數與原版相同 |
| 手寫:使用端函數之文字不去前後空白 | 補案:`test/unit-WHc2pngInput.test.mjs`#should check the page after the given funPageWait is done(文字前後有空白之非同步方法簡寫);真瀏覽器之對應列在 `test/unit-WHc2pngDraw.test.mjs`#should call the given funPageWait as w-html2png does |

### 變異(2026-12-30,R8、R11、R20、R21 之改動行,`src/WHc2png.mjs`,主控之變異工具 mutcheck)

指令:`--files src/WHc2png.mjs --test-files test/unit-WHc2pngInput.test.mjs --default-fns rd:1,strict:1,strictInt:1,int:1 --test-timeout 30000 --bail`(不抽樣,以斷網守門預載執行,攔下 0 次)。首輪摘要:`killed 110/110 survived 0 timeout 0 invalid 0 base-reds 0`。

另有手寫變異 50 個(`--custom`,本檔與 `src/WHc2pngServer.mjs` 合計):首輪 `killed 46/50 survived 4 timeout 0`,四個皆補案。屬本檔者三個:

| 變異 | 處置 |
|---|---|
| `execJs*` 之陣列判定改看型別標籤 | 補案:`test/unit-WHc2pngInput.test.mjs`#should use execJsHead and execJsPost only when they are texts or arrays(可迭代而標籤像陣列之物件、標籤被改寫之陣列) |
| 非同步之 `funPageWait` 不等其結束即檢查 | 補案:同檔#should check the page after the given funPageWait is done(於結束之前才畫出者) |
| 使用端之 `funPageWait` 每次輪詢重新建立 | 補案:同上(把次數記於函數自身者) |

### 變異(2026-12-25,Gitea #1531 之改動行,`src/WHc2png.mjs`,主控之變異工具 mutcheck)

指令:`--files src/WHc2png.mjs --test-files test/unit-WHc2pngInput.test.mjs --test-timeout 30000 --bail`(不抽樣)。首跑摘要:`killed 19/23 survived 4 timeout 0 invalid 0 base-reds 0 time 0m15s crash-only 0 lingered 0`。服務端各檔之變異見 `rulebook_server.md`〈變異〉。

| id | 變異 | 處置 | 證據 |
|---|---|---|---|
| M016～M019 | R8 之兩個字元跳脫(`<`、`$`)之樣式或取代文字改 `undefined` | 補案:`test/unit-WHc2pngInput.test.mjs`#should escape every less-than and dollar sign of an object opt | 既有守門在真瀏覽器檔 `unit-inject`,不在本次所選之測試檔。重跑:`killed 4/4 survived 0 timeout 0 invalid 0 base-reds 0 time 0m03s crash-only 0 lingered 0 gone 0` |

### 變異(2026-12-23,第 1499、1078 項之改動行,主控之變異工具 mutcheck)

指令:`--test-files test/unit-WHc2pngInput.test.mjs,test/api-WHc2pngServerStart.test.mjs --default-fns rd:1,strict:1,get,getOr,getOpt,getVal --test-timeout 90000 --timeout-min 400 --bail`(兩個 `src` 檔之全部改動行,不抽樣;以斷網守門預載執行,攔下 0 次)。摘要:`killed 103/104 survived 1 timeout 0 invalid 1 base-reds 0 time 20m40s crash-only 0 lingered 0`。

| id | 變異 | 處置 | 證據 |
|---|---|---|---|
| M080 | `rd.strict('whOpt', {}, …)` 之預設改 `undefined` | 等價 | `strictRead` 之 `def` 只作未給時之回傳值,該敘述不使用回傳值;伺服器實際使用之 `whOptServer` 另以 `{}` 起始,只由檢查函數改寫(Grep `whOptServer` 於 `src/WHc2pngServer.mjs`:宣告、檢查函數內、展開處) |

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
