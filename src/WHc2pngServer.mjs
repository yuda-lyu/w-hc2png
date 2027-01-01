import Hapi from '@hapi/hapi'
import JSON5 from 'json5'
import isbol from 'wsemi/src/isbol.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import iseobj from 'wsemi/src/iseobj.mjs'
import isenum from 'wsemi/src/isenum.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import isPlainObj from 'wsemi/src/isPlainObj.mjs'
import cloneData from 'wsemi/src/cloneData.mjs'
import fsGetAbsPath from 'wsemi/src/fsGetAbsPath.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import getDiag from 'wsemi/src/getDiag.mjs'
import getDiagBriefErr from 'wsemi/src/getDiagBriefErr.mjs'
import maskDiagCtrl from 'wsemi/src/maskDiagCtrl.mjs'
import createServGate from 'w-serv-gate/src/createServGate.mjs'
import WHc2png from './WHc2png.mjs'
import genDrawQueue from './_genDrawQueue.mjs'
import serverLimits from './_serverLimits.mjs'


//keysWhOptReq, request之whOpt可給之鍵(白名單, 帳本R12): 只含繪圖用之設定, 不含涉及路徑、行程、寫檔之設定
//timeout(帳本R18)不在此列: 逾時會關閉乃至強制結束該次所用之瀏覽器(服務預設為跨request共用之alive常駐瀏覽器, 並發中之其他request會失敗), 屬行程類設定, 只能由伺服器端opt.whOpt提供;
//若開放, 請求端可給極大值取消伺服器端之時限, 或給極小值使共用瀏覽器反覆被關閉; onTrace為函數, 本就無法經JSON/JSON5傳入, 亦不在此列
let keysWhOptReq = ['mode', 'scriptsHead', 'stylesHead', 'execJsHead', 'execJsPost']


//FD_DEF, whOpt.fdHtml、whOpt.fdErr未給時之資料夾(帳本R38), 同w-html2png之預設
let FD_DEF = './_convertTemp'


//isMode, 是否為有效之瀏覽器使用模式(帳本R12): 恰為'single'或'alive', 其餘(空字串、null、大小寫不符、帶空白等)視為未給
let isMode = (v) => v === 'single' || v === 'alive'


//servers, 本行程執行中之服務(帳本R34): alive模式之常駐瀏覽器由同行程之各服務共用, 最後一個停止者才關閉; 監聽成功後才加入, 故啟動失敗者不在其內
let servers = new Set()


//MSG_SETTING, MSG_PATH, 起動時Hapi拒收設定、拒收路徑之固定訊息(帳本R29, V20: 不帶輸入值與Hapi之訊息)
let MSG_SETTING = 'invalid opt.host: must be a valid host of a Hapi server'
let MSG_PATH = 'invalid opt.apiName: must be a valid Hapi route path'


//genStartError, 監聽失敗(埠被占用、主機名無法解析等)之固定錯誤(帳本R29): Node之訊息含主機、位址與埠, 只取允許集合內之系統錯誤碼, 附於訊息與code
let genStartError = (err) => {
    let code = getDiagBriefErr(err).errCode
    if (code === undefined) {
        return new Error('can not start server')
    }
    return Object.assign(new Error(`can not start server (code ${code})`), { code })
}


/**
 * 提供Highcharts設定檔(含數據)轉png圖服務
 *
 * 服務內部繪圖預設採alive常駐瀏覽器模式跨request重用，省去每次啟閉瀏覽器開銷；
 * 呼叫端於request之whOpt自帶mode為'single'或'alive'者則尊重其設定，其餘之值視為未給而沿用伺服器端之opt.whOpt.mode
 *
 * 停止：server.stop()先令等候出圖者與其後到達之請求得503(code為stopping)，等執行中之出圖全部完成並回覆後，才關閉常駐瀏覽器釋放資源；
 * 同行程有多個服務時共用同一常駐瀏覽器，由最後一個停止者關閉，停止其中之一不影響其他服務之出圖(同行程另以WHc2png之alive模式直接出圖者不計入，最後一個服務停止時其進行中之出圖會失敗)；
 * 故可能等到單一出圖之執行上限，約為retry×(timeout+25秒)+5秒×(retry-1)，預設約265秒，首次出圖正在下載瀏覽器時更久(下載不受whOpt.timeout限制)，且不受server.stop({ timeout })之timeout限制；
 * 要縮短者調低opt.whOpt.timeout或opt.whOpt.retry，並於啟動服務前先以w-html2png之ensureBins()取得瀏覽器；停止後可再以同一server呼叫server.start()，但有以server.route直接加入之路由者會拋錯(見回傳值之說明)
 *
 * 安全(詳見README)：request之whOpt只採白名單鍵(mode、scriptsHead、stylesHead、execJsHead、execJsPost)，
 * 其餘(例如executablePath、modeHeadless、retry、funRetry、timeout、funPageWait、funLog、logDetail、writeError、fdHtml、fdErr)一律忽略，記錄於log並於回應之ignoredWhOpt列出；
 * 涉及路徑、行程、寫檔之設定只能由伺服器端之opt.whOpt提供。字串opt與execJs類設定會在以--no-sandbox啟動之Chrome內執行任意JS，
 * 屬功能固有，故服務預設只綁本機(opt.host='localhost')，對外提供時應設opt.token或opt.verify，並置於閘道之後
 *
 * 驗證：opt.token與opt.verify皆未給(含其值為undefined，例如取自未設之環境變數)時不驗證，任何能連線者皆可使用，啟動時輸出提示；
 * 驗證與來源檢查皆先於讀取請求本體，未通過者不出圖
 *
 * 同時出圖數、等候數、等候時間與請求本體大小皆有上限(opt.maxConcurrent、opt.maxQueue、opt.queueTimeoutMs、opt.maxBytes)，各服務實例各自計算；
 * 請求端於開始出圖前離開者(含本體解壓縮期間與等候中)不出圖，並立即讓出位置；出圖中才離開或整個請求已逾時(290秒，自收到請求起算)者，出圖照常跑完才讓出名額
 *
 * 請求之本體須為物件{ width, height, scale, opt, whOpt }；width、height、scale原樣轉給WHc2png，未給、null或無效(含超過上限)時以WHc2png之預設出圖(見WHc2png之width、height、scale)
 *
 * 成功回200與{ b64: 'data:image/png;base64, …' }，whOpt有被忽略之鍵時另有ignoredWhOpt；
 * 請求進到服務後之失敗回4xx或5xx與{ err, code }(以chunked送出超過maxBytes之本體，與本體逾時未送完者除外，兩者直接關閉連線而沒有回覆)，err為固定訊息(不含例外原文與輸入值)，whOpt有被忽略之鍵而於檢查opt或出圖時失敗者另有data.ignoredWhOpt；code為：
 * 400 badRequest(本體、Cookie標頭或請求目標之格式不合)、invalidBody(本體不是物件)、invalidWhOpt(whOpt為無法解析之JSON5字串)、invalidOpt(opt無效，或網頁內沒有畫出圖表)；
 * 401 unauthorized(未通過驗證)；403 badHost(Host標頭不合)、badOrigin(來源不允許)、undeclared(路由未經server.app.gate.route加入)；404 notFound(未知路徑或方法)；
 * 408 bodyTimeout(本體未於180秒內收完)；413 bodyTooLarge(本體超過opt.maxBytes)；415 badMediaType(不支援之內容型別)；
 * 500 drawFailed(出圖失敗，原因只在伺服器端紀錄)、handlerError(其他未預期之錯誤)；503 busy(等候數已滿)、queueTimeout(等候逾時)、stopping(服務停止中)、unavailable(整個請求逾時)。HTTP語法不合、HTTP/1.1而沒有Host標頭、標頭過長、Expect標頭之值不認得者，由Node直接回400或417，沒有JSON本文，也沒有紀錄
 *
 * @class
 * @param {Object} [opt={}] 輸入設定物件，須為一般物件(只讀其自有屬性)，給了而非一般物件(字串、陣列、數字、類別實例等)時同步拋出Error('invalid opt: must be a readable object')，預設{}
 * @param {Integer} [opt.port=8080] 輸入Hapi伺服器所在port，須為1~65535之整數(數字字串亦可)，給了而無效(含0、負數、小數、超過65535、Infinity、'0x10')時同步拋出Error('invalid opt.port: must be an integer from 1 to 65535')，未給或null取預設，預設8080
 * @param {String} [opt.apiName='api'] 輸入http API伺服器網址的api名稱，預設'api'
 * @param {String} [opt.host='localhost'] 輸入Hapi伺服器綁定之主機字串，預設'localhost'只接受本機連線，給予'0.0.0.0'等則對外開放，預設'localhost'
 * @param {String} [opt.token=undefined] 輸入權杖字串，須為1至4096個可見ASCII字元且無空白，請求須帶標頭Authorization: Bearer <權杖>且相符才可使用，給了而無效(含空字串)或與opt.verify同給時同步拋錯，未給、undefined或null視為未給，取自環境變數者須先確認有值再傳入，預設undefined
 * @param {Function} [opt.verify=undefined] 輸入驗證函數，格式為({ token, method, path, req })=>布林值或Promise，結果恰為true才通過，拋錯、reject、逾時或其他任何值一律拒絕；token為請求所帶之權杖(沒有為空字串)，呼叫時請求本體尚未讀取；給了而非函數或與opt.token同給時同步拋錯，未給、undefined或null視為未給，預設undefined
 * @param {Integer} [opt.checkTimeoutMs=10000] 輸入opt.verify之時限毫秒整數，須為1至2147483647，同步函數執行中無法中斷故時限對其無效，給了而無效取預設，預設10000
 * @param {String|Array} [opt.allowedOrigins='*'] 輸入允許之網頁來源，'*'為任意來源，陣列則只允許所列者(如['https://example.com']，須與瀏覽器送出之Origin逐字相同且為new URL(v).origin之形，http與https來源即小寫主機、不寫預設埠、無結尾斜線，不支援萬用字元；桌面或行動殼層之自訂協定來源亦可列入，如'app://main'，須為小寫、可帶埠、不含路徑與結尾斜線；'null'不可列入，須改用'*'並設opt.token或opt.verify)，[]為不允許任何帶Origin之請求，含'self'者另允許與本服務同源者(須同時給opt.allowedHosts)；不允許者回403且不出圖，沒有Origin標頭之請求不受限；給了而無效時同步拋錯，有此鍵而其值為undefined者(如清單之變數未定義)亦同步拋錯，沒有此鍵或為null時取預設，預設'*'
 * @param {Array} [opt.allowedHosts=undefined] 輸入允許之Host標頭主機名稱陣列(不比對埠)，給了而無效(含空陣列)時同步拋錯，未給、undefined或null時不比對，預設undefined
 * @param {Object} [opt.cors=undefined] 輸入origin以外之Hapi cors設定物件(如credentials、maxAge、additionalHeaders、additionalExposedHeaders)，只作用於本套件之路由，使用端自加之路由須於該路由自寫options.cors，來源一律由opt.allowedOrigins決定，給了而非一般物件(含布林)、含origin鍵或Hapi不接受時同步拋出Error('invalid opt.cors: must be Hapi cors settings without origin, use opt.allowedOrigins')，未給或null取Hapi之預設，預設undefined
 * @param {Integer} [opt.maxBytes=10485760] 輸入請求本體之位元組上限整數，解壓縮後亦計，超過回413，須為1至2147483647，等候中之請求其本體留在記憶體(至多maxConcurrent+maxQueue份)，故調高時應一併調低opt.maxQueue，給了而無效取預設，預設10485760(10MB)
 * @param {Integer} [opt.maxConcurrent=2] 輸入同時出圖數上限整數，須為1至4294967295，依主機記憶體設定，給了而無效取預設，預設2
 * @param {Integer} [opt.maxQueue=50] 輸入等候出圖之請求數上限整數，須為0至4294967295，0為不等候，已滿時回503(code為busy)，給了而無效取預設，預設50
 * @param {Integer} [opt.queueTimeoutMs=60000] 輸入等候開始出圖之最長時間毫秒整數，須為1至2147483647，逾時回503(code為queueTimeout)且不出圖，給了而無效取預設，預設60000
 * @param {Object} [opt.whOpt={}] 輸入伺服器端之繪圖設定物件(同WHc2png之whOpt)，須為一般物件，給了而非一般物件或其屬性無法讀取時同步拋出Error('invalid opt.whOpt: must be a readable object')，於起動時取一次副本，其後改寫所給之物件與其內之陣列不影響服務，可含executablePath、retry、funRetry、timeout、writeError、fdErr等，其中fdHtml、fdErr(未給時之預設'./_convertTemp'亦同)與executablePath之相對路徑以呼叫WHc2pngServer當時之工作目錄為準，未給funLog、logDetail者(或給了而無效)沿用opt.funLog、opt.logDetail，request之白名單鍵會覆蓋同名鍵，預設{}
 * @param {Number} [opt.whOpt.timeout=60000] 輸入單次出圖(每次嘗試)之允許時長毫秒數，見WHc2png之whOpt.timeout，於本服務未給或無效時取60000(WHc2png本身未給時為不限時)，須更久才能出圖者(如等候外部資源)由此調高，請求端給了會被忽略，預設60000
 * @param {Boolean} [opt.debug=false] 輸入是否於給了而無效改用預設之鍵(apiName、host、checkTimeoutMs、logDetail、funLog、maxBytes、maxConcurrent、maxQueue、queueTimeoutMs)輸出警告布林值，須恰為true才生效，警告為固定詞彙(不含輸入值)，同一鍵每個行程只警告一次，預設false
 * @param {Boolean} [opt.logDetail=false] 輸入伺服器端紀錄(含出圖過程者)是否輸出例外本身布林值，預設只輸出不含例外文字之摘要，給了而無效取預設，預設false
 * @param {Function} [opt.funLog=undefined] 輸入紀錄輸出函數，未驗證之提示、全部失敗(含4xx)、被忽略之whOpt鍵與出圖過程之紀錄(標籤以w-html2png:起首)以(label, safe, detail)=>{}呼叫(detail為遮罩後之例外，沒有例外者無)，opt.debug之警告以(msg, info)=>{}呼叫，給了則主控台不輸出這些紀錄；未給時寫主控台，且4xx之失敗不輸出(出圖過程之紀錄照常輸出)，給了而無效取預設，預設undefined
 * @returns {Promise} 回傳Promise，resolve為已啟動之Hapi server實例，可於需要時呼叫server.stop()關閉服務(先等執行中之出圖完成，見上)；server.app.gate為{ route, table }：要在此server自加路由者須以server.app.gate.route({ method, path, gate, handler, options })加入，gate為'public'(不驗證)或'login'(同出圖之驗證)，直接以server.route加入者一律回403，且停止後再呼叫server.start()會拋錯，server.app.gate.table()回傳實際註冊之全部路由陣列，各項為{ method, path, vhost, gate }；reject為起動失敗之Error(固定訊息，不含輸入值)：Hapi不接受host時為'invalid opt.host: must be a valid host of a Hapi server'，不接受apiName組成之路徑時為'invalid opt.apiName: must be a valid Hapi route path'，監聽失敗時為'can not start server (code X)'並以err.code提供系統錯誤碼(如EADDRINUSE為埠被占用、ENOTFOUND為主機名無法解析)，無可辨識之錯誤碼時為'can not start server'
 * @example
 *
 * import WHc2pngServer from 'w-hc2png/src/WHc2pngServer.mjs'
 *
 * let token = process.env.HC2PNG_TOKEN
 * if (!token) {
 *     throw new Error('HC2PNG_TOKEN is not set')
 * }
 *
 * let opt = {
 *     port: 9020,
 *     apiName: 'api',
 *     token,
 * }
 * WHc2pngServer(opt)
 *
 */
function WHc2pngServer(opt) {

    //rd, 讀opt之自有屬性(帳本R23): opt非一般物件時讀嚴格鍵port即同步拋錯
    let rd = getOptReader('w-hc2png WHc2pngServer', opt)

    //port, K3例外之鍵(帳本R23): 給了而非1~65535之整數即同步拋錯(訊息不含值), 未給取8080
    let port = rd.strictInt('port', 8080, { use: 'port' }, 'an integer from 1 to 65535')

    //apiName
    let apiName = rd('apiName', 'api', isestr, 'a non-empty string', '\'api\'')

    //host, 預設只綁本機(帳本R13)
    let host = rd('host', 'localhost', isestr, 'a non-empty string', '\'localhost\'')

    //whOptServer, 伺服器端之繪圖設定, 涉及路徑、行程、寫檔之設定只能由此提供(帳本R12); 給了而非可讀取之一般物件即同步拋錯(帳本R23), 於檢測當下取副本, 使檢測之值即使用之值
    let whOptServer = {}
    rd.strict('whOpt', {}, (v) => {
        if (!isPlainObj(v)) {
            return false
        }
        whOptServer = cloneData(v, { keepInstance: true }) //連同內層陣列複製, 函數與類別實例(如URL)沿用原物件; 存取器拋錯時由rd.strict視為無效
        return true
    }, 'a readable object')

    //rdWh, 讀whOptServer之自有屬性(帳本R23), 不沿原型鏈
    let rdWh = getOptReader('w-hc2png WHc2pngServer', whOptServer, { name: 'opt.whOpt', nested: true })

    //timeout, 服務之每次出圖須有時限(帳本R33), 未給或無效者補上; WHc2png本身不補(帳本R18)
    if (!isenum(rdWh.read('timeout'), { gt: 0, max: 2147483647 })) {
        whOptServer.timeout = serverLimits.draw
    }

    //mode, 服務長駐預設alive重用常駐瀏覽器省去每次啟閉開銷, 未給或無效者補上(帳本R12)
    if (!isMode(rdWh.read('mode'))) {
        whOptServer.mode = 'alive'
    }

    //fdHtml, fdErr, executablePath, 相對路徑於建立當下定案(帳本R38): 每次請求才交給w-html2png, 其間行程之工作目錄可能已切換; 兩個資料夾未給者之預設亦同
    //  是否有效仍由w-html2png判定: 非字串與空白等無效者fsGetAbsPath原樣交回, 照舊於出圖時拒絕或視為未給
    for (let [key, def] of [['fdHtml', FD_DEF], ['fdErr', FD_DEF], ['executablePath', undefined]]) {
        let fp = rdWh.read(key) ?? def
        if (isestr(fp)) {
            whOptServer[key] = fsGetAbsPath(fp)
        }
    }

    //token, verify, allowedOrigins, allowedHosts, 安全相關之鍵(帳本R14, R35): 值是否有效由關卡判定, 故一律通過;
    //須以rd.strict取值: rd.read對存取器拋錯者回undefined, 會被當成未給而變成不驗證或允許任意來源
    let pass = () => true
    let descOrigins = '\'*\' or an array of \'self\' and origins like https://a.b:8080'
    let token = rd.strict('token', undefined, pass, 'a string of 1 to 4096 visible ASCII characters without spaces')
    let verify = rd.strict('verify', undefined, pass, 'a function')
    let allowedOrigins = rd.strict('allowedOrigins', '*', pass, descOrigins)
    let allowedHosts = rd.strict('allowedHosts', undefined, pass, 'a non-empty array of host names')

    //allowedOrigins, 有自有鍵而其值為undefined者(如來源清單之變數未定義)拒絕, 不可變成允許任意來源; 已通過rd.strict故rd.read在此只用來分辨undefined與null
    if (rd.read('allowedOrigins') === undefined && Object.prototype.hasOwnProperty.call(opt || {}, 'allowedOrigins')) {
        throw new Error(`invalid opt.allowedOrigins: must be ${descOrigins}`)
    }

    //cors, 只收origin以外之設定(帳本R14); 以不啟動之Hapi伺服器檢查內容, 不接受時其拋錯由rd.strict視為無效; 於檢測當下取副本, 使檢測之值即使用之值
    let optCors = {}
    rd.strict('cors', undefined, (v) => {
        if (!isPlainObj(v) || Object.prototype.hasOwnProperty.call(v, 'origin')) {
            return false
        }
        let cors = { ...v }
        Hapi.server({ routes: { cors } })
        optCors = { cors }
        return true
    }, 'Hapi cors settings without origin, use opt.allowedOrigins')

    //一般之鍵, 給了而無效取預設, 故不會變成沒有上限
    let checkTimeoutMs = rd.int('checkTimeoutMs', 10000, { use: 'timer', min: 1 }, 'an integer from 1 to 2147483647')
    let logDetail = rd('logDetail', false, isbol, 'a boolean', 'false')
    let funLog = rd('funLog', undefined, isfun, 'a function', 'console')
    let maxBytes = rd.int('maxBytes', 10485760, { min: 1, max: 2147483647 }, 'an integer from 1 to 2147483647')
    let maxConcurrent = rd.int('maxConcurrent', 2, { use: 'count', min: 1 }, 'an integer from 1 to 4294967295')
    let maxQueue = rd.int('maxQueue', 50, { use: 'count' }, 'an integer from 0 to 4294967295')
    let queueTimeoutMs = rd.int('queueTimeoutMs', 60000, { use: 'timer', min: 1 }, 'an integer from 1 to 2147483647')

    //出圖過程之紀錄(帳本R37): opt.whOpt之funLog、logDetail未給或無效者, 沿用服務之設定, 使出圖與請求之紀錄同一出口
    if (!isfun(rdWh.read('funLog'))) {
        whOptServer.funLog = funLog
    }
    if (!isbol(rdWh.read('logDetail'))) {
        whOptServer.logDetail = logDetail
    }

    //gate, 請求之驗證、來源檢查與失敗回覆之單一出口(帳本R31); token與verify皆未給時不驗證, 由關卡於啟動時提示
    let gate = createServGate({
        ...(token === undefined && verify === undefined ? { usePublic: true } : { token, verify }),
        checkTimeoutMs,
        allowedOrigins,
        allowedHosts,
        tag: 'w-hc2png',
        funLog,
        logDetail,
    })

    //diag, 失敗以外之紀錄(帳本R26)
    let diag = getDiag({ funLog, logDetail }, { safeKeys: ['count', 'keys'] })

    //queue, 出圖名額(帳本R32)
    let queue = genDrawQueue({ maxConcurrent, maxQueue, queueTimeoutMs, genFail: gate.genFail })

    //handler, 成功回傳物件; 失敗一律拋gate.genFail, 由關卡回覆與記錄, 不自行回覆
    let handler = async (req) => {

        //data
        let data = req.payload
        if (!isPlainObj(data)) {
            throw gate.genFail('invalidBody', 400, 'invalid body: must be an object')
        }

        //rdBody, 讀請求本體之自有欄位(帳本R24), 不沿原型鏈
        let rdBody = getOptReader('w-hc2png WHc2pngServer', data, { name: 'body', nested: true })

        //若傳入whOpt是string得轉回object, 無法解析時拋固定訊息(帳本R25, V20: 不帶輸入片段)
        let whOpt = rdBody.read('whOpt')
        if (isestr(whOpt)) {
            try {
                whOpt = JSON5.parse(whOpt)
            }
            catch (err) {
                throw gate.genFail('invalidWhOpt', 400, 'invalid whOpt: must be a valid JSON5 text')
            }
        }

        //whOpt, 預設物件
        if (!iseobj(whOpt)) {
            whOpt = {}
        }

        //whOptUse, 以伺服器端設定為底, request只採白名單鍵, 其餘忽略並記錄(帳本R12); mode無效者視為未給, 沿用伺服器端之設定
        let whOptUse = { ...whOptServer }
        let ignoredWhOpt = []
        for (let k of Object.keys(whOpt)) {
            if (!keysWhOptReq.includes(k)) {
                ignoredWhOpt.push(k)
            }
            else if (k !== 'mode' || isMode(whOpt[k])) {
                whOptUse[k] = whOpt[k]
            }
        }
        if (ignoredWhOpt.length > 0) {
            diag('[w-hc2png] ignored whOpt keys from request', {
                count: ignoredWhOpt.length,
                keys: ignoredWhOpt.slice(0, 20).map(maskDiagCtrl), //鍵名來自請求, 輸出前去控制字元(帳本R26); 各鍵名至多200字由getDiag截斷
            })
        }

        //extra, 有被忽略之鍵才列出: 成功者於最外層, 失敗者於data
        let extra = ignoredWhOpt.length > 0 ? { ignoredWhOpt } : {}

        //WHc2png, 取得名額後才出圖; width、height、scale原樣轉給WHc2png, 未給、null或無效者由WHc2png取其預設(帳本R24, 預設之單一來源為WHc2png)
        let b64 = await queue.run(req, async () => {
            try {
                return await WHc2png(rdBody.read('width'), rdBody.read('height'), rdBody.read('scale'), rdBody.read('opt'), whOptUse)
            }
            catch (err) {
                if (err instanceof Error && Object.prototype.hasOwnProperty.call(err, 'code') && err.code === 'E_INVALID_OPT') { //只看code, 不看訊息文字; 其訊息為本套件之固定訊息
                    throw gate.genFail('invalidOpt', 400, err.message, { data: extra })
                }
                throw gate.genFail('drawFailed', 500, 'can not generate png', { data: extra, cause: err })
            }
        })

        //取得名額前請求端已離開, 沒有可回覆之對象
        if (b64 === null) {
            return null
        }

        return { b64: `data:image/png;base64, ${b64}`, ...extra }
    }

    async function startServer() {

        //server, Hapi拒收設定之訊息含整份設定, 改拋固定訊息(帳本R29); port已檢測, 可能不合者為host
        let server = null
        try {
            server = Hapi.server({
                port,
                host, //預設'localhost'只綁本機(帳本R13)
            })
        }
        catch (err) {
            throw new Error(MSG_SETTING)
        }

        //attach, 須於註冊路由與啟動之前
        gate.attach(server)

        //route api, 須經gate.route註冊(帳本R31); Hapi拒收路徑之訊息含apiName, 改拋固定訊息(帳本R29)
        try {
            gate.route({
                method: 'POST',
                path: '/' + apiName,
                gate: 'login',
                options: {
                    payload: {
                        maxBytes,
                        timeout: serverLimits.payload,
                        multipart: true, //hapi 19之後修改multipart預設值為false
                    },
                    timeout: {
                        socket: serverLimits.socket,
                        server: serverLimits.server,
                    },
                    ...optCors,
                },
                handler,
            })
        }
        catch (err) {
            throw new Error(MSG_PATH)
        }

        //gate, 供使用端自加路由與對照實際路由
        server.app.gate = { route: gate.route, table: gate.table }

        //onPreStart, 同一伺服器停止後再啟動時恢復受理
        server.ext('onPreStart', () => {
            queue.open()
        })

        //onPostStart, 監聽成功後、處理任何請求之前登記為執行中(帳本R34); 啟動失敗者不會到此
        server.ext('onPostStart', () => {
            servers.add(server)
        })

        //onPreStop, 先等執行中之出圖完成才關閉alive模式之常駐瀏覽器(帳本R34): WHc2png.close()不等使用中之出圖, 先關閉會使其失敗
        //等候期間仍登記為執行中, 等到後才取消並當下判定是否為最後一個: 其間他服務停止者不會關閉本服務仍在使用之瀏覽器, 其間啟動者亦計入; 未登記者(重複停止)不關閉
        server.ext('onPreStop', async () => {
            await queue.stop()
            if (servers.delete(server) && servers.size === 0) {
                await WHc2png.close()
            }
        })

        //start
        try {
            await server.start()
        }
        catch (err) {
            throw genStartError(err)
        }

        console.log(`Server running at: ${server.info.uri}`)

        return server
    }

    //startServer, 回傳Promise<server>供呼叫端於需要時server.stop()關閉服務(會觸發onPreStop釋放常駐瀏覽器)
    return startServer()

}


export default WHc2pngServer
