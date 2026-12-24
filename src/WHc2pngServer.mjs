import Hapi from '@hapi/hapi'
import JSON5 from 'json5'
import get from 'lodash-es/get.js'
import isbol from 'wsemi/src/isbol.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import iseobj from 'wsemi/src/iseobj.mjs'
import isPlainObj from 'wsemi/src/isPlainObj.mjs'
// import ispm from 'wsemi/src/ispm.mjs'
// import haskey from 'wsemi/src/haskey.mjs'
import genPm from 'wsemi/src/genPm.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import getDiagBriefErr from 'wsemi/src/getDiagBriefErr.mjs'
import getErrorMessage from 'wsemi/src/getErrorMessage.mjs'
import maskDiagCtrl from 'wsemi/src/maskDiagCtrl.mjs'
import WHc2png from './WHc2png.mjs'


//keysWhOptReq, request之whOpt可給之鍵(白名單, 帳本R12): 只含繪圖用之設定, 不含涉及路徑、行程、寫檔之設定
//timeout(帳本R18)不在此列: 逾時會關閉乃至強制結束該次所用之瀏覽器(服務預設為跨request共用之alive常駐瀏覽器, 並發中之其他request會失敗), 屬行程類設定, 只能由伺服器端opt.whOpt提供;
//若開放, 請求端可給極大值取消伺服器端之時限, 或給極小值使共用瀏覽器反覆被關閉; onTrace為函數, 本就無法經JSON/JSON5傳入, 亦不在此列
let keysWhOptReq = ['mode', 'scriptsHead', 'stylesHead', 'execJsHead', 'execJsPost']


//MSG_SETTING, MSG_PATH, 起動時Hapi拒收設定、拒收路徑之固定訊息(帳本R29, V20: 不帶輸入值與Hapi之訊息)
let MSG_SETTING = 'invalid opt.host or opt.cors: must be valid settings of a Hapi server'
let MSG_PATH = 'invalid opt.apiName: must be a valid Hapi route path'


//MSG_REQ_PATH, 請求目標不含路徑時回應之固定訊息(帳本R30, V20: 不帶輸入值)
let MSG_REQ_PATH = 'invalid request path: must be a non-empty string'


//extNoPath, onRequest擴充(帳本R30): 請求目標不含路徑者(path為空字串)於查路由之前即回400, 其餘一律放行
let extNoPath = (req, res) => {
    if (isestr(req.path)) {
        return res.continue
    }
    return res.response({ err: MSG_REQ_PATH }).code(400).takeover()
}


//genStartError, 監聽失敗(埠被占用、主機名無法解析等)之固定錯誤(帳本R29): Node之訊息含主機、位址與埠, 只取允許集合內之系統錯誤碼, 附於訊息與code
let genStartError = (err) => {
    let code = getDiagBriefErr(err).errCode
    if (code === undefined) {
        return new Error('can not start server')
    }
    return Object.assign(new Error(`can not start server (code ${code})`), { code })
}


//isCors, opt.cors是否有效(帳本R14): 布林, 或非空物件; 有自有鍵origin而其值為undefined者(如來源白名單之變數未定義)無效, Hapi會對其套用預設之任意來源
let isCors = (v) => {
    if (isbol(v)) {
        return true
    }
    if (!iseobj(v)) {
        return false
    }
    return !(Object.prototype.hasOwnProperty.call(v, 'origin') && v.origin === undefined)
}


/**
 * 提供Highcharts設定檔(含數據)轉png圖服務
 *
 * 服務內部繪圖預設採alive常駐瀏覽器模式跨request重用，省去每次啟閉瀏覽器開銷；
 * 呼叫端於request之whOpt自帶mode則尊重其設定。服務停止(server.stop())時會自動關閉常駐瀏覽器釋放資源
 *
 * 安全(詳見README)：request之whOpt只採白名單鍵(mode、scriptsHead、stylesHead、execJsHead、execJsPost)，
 * 其餘(例如executablePath、modeHeadless、retry、timeout、writeError、fdHtml、fdErr)一律忽略，記錄於log並於回應之ignoredWhOpt列出；
 * 涉及路徑、行程、寫檔之設定只能由伺服器端之opt.whOpt提供。字串opt與execJs類設定會在以--no-sandbox啟動之Chrome內執行任意JS，
 * 屬功能固有，故服務預設只綁本機(opt.host='localhost')，對外提供時應置於閘道之後並限制來源
 *
 * 請求之width、height、scale原樣轉給WHc2png，未給、null或無效(含超過上限)時以WHc2png之預設出圖(見WHc2png之width、height、scale)；
 * 請求之whOpt為無法解析之JSON5字串時回應err為'invalid whOpt: must be a valid JSON5 text'；回應之err只含錯誤訊息(不帶'Error: '等前綴)；
 * 請求目標不含路徑者回400，回應err為'invalid request path: must be a non-empty string'
 *
 * @class
 * @param {Object} [opt={}] 輸入設定物件，須為一般物件(只讀其自有屬性)，給了而非一般物件(字串、陣列、數字、類別實例等)時同步拋出Error('invalid opt: must be a readable object')，預設{}
 * @param {Integer} [opt.port=8080] 輸入Hapi伺服器所在port，須為1~65535之整數(數字字串亦可)，給了而無效(含0、負數、小數、超過65535、Infinity、'0x10')時同步拋出Error('invalid opt.port: must be an integer from 1 to 65535')，未給或null取預設，預設8080
 * @param {String} [opt.apiName='api'] 輸入http API伺服器網址的api名稱，預設'api'
 * @param {String} [opt.host='localhost'] 輸入Hapi伺服器綁定之主機字串，預設'localhost'只接受本機連線，給予'0.0.0.0'等則對外開放，預設'localhost'
 * @param {Boolean|Object} [opt.cors=true] 輸入Hapi之routes.cors設定，true為允許任意來源之網頁跨域呼叫，false為不允許，亦可給予Hapi之cors設定物件(只允許特定來源時給{ origin: ['https://…'] })，給了而非布林、非非空物件，或其origin為undefined時同步拋出Error('invalid opt.cors: must be a boolean or a non-empty object')(如'false'、0、{}、來源字串或陣列)，未給或null取預設，預設true
 * @param {Object} [opt.whOpt={}] 輸入伺服器端之繪圖設定物件(同WHc2png之whOpt)，須為一般物件，給了而非一般物件或其屬性無法讀取時同步拋出Error('invalid opt.whOpt: must be a readable object')，於起動時取一次副本，其後改寫所給之物件不影響服務，可含executablePath、retry、timeout(單次出圖之允許時長毫秒，見WHc2png之whOpt.timeout)、writeError、fdErr等，request之白名單鍵會覆蓋同名鍵(timeout不在白名單，請求端給了會被忽略)，預設{}
 * @param {Boolean} [opt.debug=false] 輸入是否於apiName、host給了而無效(改用預設)時輸出警告布林值，須恰為true才生效，警告為固定詞彙(不含輸入值)，同一鍵每個行程只警告一次，預設false
 * @param {Function} [opt.funLog=null] 輸入警告之輸出函數，格式為(msg)=>{}，僅opt.debug為true時使用，未給則用console.warn，預設null
 * @returns {Promise} 回傳Promise，resolve為已啟動之Hapi server實例，可於需要時呼叫server.stop()關閉服務，reject為起動失敗之Error(固定訊息，不含輸入值)：Hapi不接受host或cors之內容時為'invalid opt.host or opt.cors: must be valid settings of a Hapi server'，不接受apiName組成之路徑時為'invalid opt.apiName: must be a valid Hapi route path'，監聽失敗時為'can not start server (code X)'並以err.code提供系統錯誤碼(如EADDRINUSE為埠被占用、ENOTFOUND為主機名無法解析)，無可辨識之錯誤碼時為'can not start server'
 * @example
 *
 * import WHc2pngServer from 'w-hc2png/src/WHc2pngServer.mjs'
 *
 * let opt = {
 *     port: 9020,
 *     apiName: 'api',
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

    //cors, 安全相關之鍵(帳本R14): 未給時允許跨域(維持既有行為), 可給false或Hapi之cors設定物件, 給了而無效即同步拋錯, 不改用最寬之預設
    let cors = rd.strict('cors', true, isCors, 'a boolean or a non-empty object')

    //whOptServer, 伺服器端之繪圖設定, 涉及路徑、行程、寫檔之設定只能由此提供(帳本R12); 給了而非可讀取之一般物件即同步拋錯(帳本R23), 於檢測當下取副本, 使檢測之值即使用之值
    let whOptServer = {}
    rd.strict('whOpt', {}, (v) => {
        if (!isPlainObj(v)) {
            return false
        }
        whOptServer = { ...v } //存取器拋錯時由rd.strict視為無效
        return true
    }, 'a readable object')

    //api
    let api = {
        path: '/' + apiName,
        method: 'POST',
        options: {
            payload: {
                maxBytes: 1000 * 1024 * 1024, //1g
                timeout: 3 * 60 * 1000, //3分鐘, 注意payload timeout必須小於socket timeout
                multipart: true, //hapi 19之後修改multipart預設值為false
            },
            timeout: {
                socket: 5 * 60 * 1000, //5分鐘
            },
        },
        handler: function (req, res) {
            let pm = genPm()
            let r = null
            let ignoredWhOpt = []

            async function core() {

                //data
                let data = req.payload
                // console.log('req', req)
                // console.log('data', data)

                //width, height, scale, 原樣轉給WHc2png, 未給、null或無效者由WHc2png取其預設(帳本R24, 預設之單一來源為WHc2png)
                let width = get(data, 'width')
                let height = get(data, 'height')
                let scale = get(data, 'scale')
                let opt = get(data, 'opt', null)
                let whOpt = get(data, 'whOpt', null)
                // console.log('opt', opt)

                //若傳入whOpt是string得轉回object, 無法解析時拋固定訊息(帳本R25, V20: 不帶輸入片段)
                if (isestr(whOpt)) {
                    try {
                        whOpt = JSON5.parse(whOpt)
                    }
                    catch (err) {
                        throw new Error('invalid whOpt: must be a valid JSON5 text')
                    }
                }

                //whOpt, 預設物件
                if (!iseobj(whOpt)) {
                    whOpt = {}
                }

                //whOptUse, 以伺服器端設定為底, request只採白名單鍵, 其餘忽略並記錄(帳本R12)
                let whOptUse = { ...whOptServer }
                for (let k of Object.keys(whOpt)) {
                    if (keysWhOptReq.includes(k)) {
                        whOptUse[k] = whOpt[k]
                    }
                    else {
                        ignoredWhOpt.push(k)
                    }
                }
                if (ignoredWhOpt.length > 0) {
                    console.log(`w-hc2png ignored whOpt keys from request: ${ignoredWhOpt.map(maskDiagCtrl).join(', ')}`) //鍵名來自請求, 輸出前去控制字元(帳本R26)
                }

                //mode, 服務長駐預設alive重用常駐瀏覽器省去每次啟閉開銷, 呼叫端有指定則尊重其設定
                if (!isestr(get(whOptUse, 'mode'))) {
                    whOptUse.mode = 'alive'
                }

                //WHc2png
                let b64 = await WHc2png(width, height, scale, opt, whOptUse)

                //r
                b64 = `data:image/png;base64, ${b64}`
                // b64 = `<img src="${b64}">`
                // r = b64
                let ro = { b64 }
                if (ignoredWhOpt.length > 0) {
                    ro.ignoredWhOpt = ignoredWhOpt
                }
                let o = JSON.stringify(ro)

                return o
            }

            //core
            core()
                .then((res) => {
                    r = res
                })
                .catch((err) => {
                    //msg, 只取訊息(不帶'Error: '等前綴), console不輸出錯誤物件(堆疊含本機路徑)(帳本R25)
                    let msg = getErrorMessage(err)
                    console.log('w-hc2png catch', maskDiagCtrl(msg))
                    let ro = { err: msg }
                    if (ignoredWhOpt.length > 0) {
                        ro.ignoredWhOpt = ignoredWhOpt
                    }
                    r = JSON.stringify(ro)
                })
                .finally(() => {
                    pm.resolve(r)
                })

            return pm
        },
    }

    async function startServer() {

        //server, Hapi拒收設定之訊息含整份設定, 改拋固定訊息(帳本R29); port已檢測, 可能不合者為host與cors之內容
        let server = null
        try {
            server = Hapi.server({
                port,
                host, //預設'localhost'只綁本機(帳本R13)
                routes: {
                    cors, //預設true(帳本R14)
                },
            })
        }
        catch (err) {
            throw new Error(MSG_SETTING)
        }

        //route api, Hapi拒收路徑之訊息含apiName, 改拋固定訊息(帳本R29)
        try {
            server.route(api)
        }
        catch (err) {
            throw new Error(MSG_PATH)
        }

        //onRequest, 查路由之前擋下不含路徑之請求目標(帳本R30)
        server.ext('onRequest', extNoPath)

        //onPreStop, 服務停止前關閉alive模式之常駐瀏覽器, 釋放資源
        server.ext('onPreStop', async () => {
            await WHc2png.close()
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
