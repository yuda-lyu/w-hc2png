import { createRequire } from 'module'
import isenum from 'wsemi/src/isenum.mjs'
import iseobj from 'wsemi/src/iseobj.mjs'
import isPlainObj from 'wsemi/src/isPlainObj.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isstr from 'wsemi/src/isstr.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import cint from 'wsemi/src/cint.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import getDiag from 'wsemi/src/getDiag.mjs'
import genErr from 'wsemi/src/genErr.mjs'
import fsReadText from 'wsemi/src/fsReadText.mjs'
import chkFsResult from 'wsemi/src/chkFsResult.mjs'
import WHtml2png from 'w-html2png' //引用其main(CJS之dist), 打包時外部化而不內嵌, 使同行程只有一份常駐瀏覽器狀態(帳本R1, R9)


//requireSelf, 以本模組所在位置解析相依套件之檔案, 不依賴工作目錄, 也不會讀到呼叫端根目錄之其他版本highcharts(帳本R4)
//注意: 不可於頂層宣告__filename/__dirname, 打包為umd時rollup之import.meta.url墊片會引用CJS之__filename而自我參照(TDZ)
let requireSelf = createRequire(import.meta.url)


//fpsHighcharts, 提供給網頁用的highcharts程式碼(依注入順序)
let fpsHighcharts = [
    'highcharts.js',
    'highcharts-more.js',
    'modules/stock.js',
    'modules/annotations.js',
    'modules/heatmap.js',
    'modules/boost.js',
    'modules/boost-canvas.js',
]


//codesHighcharts, 首次呼叫時才讀取並快取, 載入本模組時不讀檔(帳本R4)
let codesHighcharts = null


//MSG_HC, 讀取highcharts失敗之固定訊息(帳本R22, V20: 不帶路徑與原錯誤之訊息)
let MSG_HC = 'can not read highcharts'


//MSG_WHOPT, whOpt給了而非可讀取之一般物件之固定訊息(帳本R27)
let MSG_WHOPT = 'invalid whOpt: must be a readable object'


//MSG_OPT, opt非物件且非非空字串之固定訊息(帳本R28)
let MSG_OPT = 'invalid opt: must be an object or a non-empty string of JavaScript code'


//MSG_OPT_JSON, opt為物件而無法序列化成JSON(循環參照、含BigInt、存取器拋錯、toJSON回undefined等)之固定訊息(帳本R28, V20: 不帶引擎或存取器之訊息)
let MSG_OPT_JSON = 'invalid opt: must be serializable to JSON'


//MSG_OPT_DRAW, 頁面上沒有畫出圖表之固定訊息(帳本R11)
let MSG_OPT_DRAW = 'invalid opt: must draw a chart'


//MARK_NO_CHART, 頁面內檢查不通過時所拋之文字, 供WHc2png自w-html2png之診斷認出(帳本R11)
let MARK_NO_CHART = 'w-hc2png: no chart is drawn'


//reWaitErr, SEP_PAGE_ERR, w-html2png之訊息中funPageWait失敗者(帳本R11): m[1]為首行, m[2]為以SEP_PAGE_ERR相接之各頁面錯誤(可含換行; 使用端未給rejectOnPageError者沒有), m[3]為其後各項(如關閉頁面失敗)
let reWaitErr = /^(funPageWait failed[^\n]*)(?:\npage error: ([\s\S]*) in pageerror)?(\n[\s\S]*|)$/
let SEP_PAGE_ERR = ' | '


//getCodesHighcharts, 取得highcharts程式碼, 解析或讀取失敗時拋錯(訊息為MSG_HC; 不快取失敗結果, 下次呼叫重讀)
let getCodesHighcharts = () => {
    if (codesHighcharts === null) {
        codesHighcharts = fpsHighcharts.map((fp) => {
            return chkFsResult(fsReadText(requireSelf.resolve(`highcharts/${fp}`)), MSG_HC)
        })
    }
    return codesHighcharts
}


//尺寸之範圍(帳本R20, 上限依實測訂定): width、height為1至20000, scale大於0且至多10, 輸出像素總量(width×scale)×(height×scale)以取整後之width、height計, 至多64000000(恰為8000×8000)
let WIDTH_DEF = 700
let HEIGHT_DEF = 400
let SCALE_DEF = 3
let WIDTH_MAX = 20000
let HEIGHT_MAX = 20000
let SCALE_MAX = 10
let PIXELS_MAX = 64000000


//toSize, 尺寸參數之取值(帳本R20, dspec K2、K3): 有效數字(含數字字串)且在範圍range(isenum之min、max、gt)內者轉為數值, 未給或給了而無效(含超出範圍)取預設
let toSize = (v, def, range) => {
    return isenum(v, range) ? Number(v) : def
}


//toPx, 寬高之取值(帳本R20): 同toSize而四捨五入為整數, 與w-html2png設定頁面尺寸時之取整相同, 使像素總量之檢查、圖表容器與截圖三者之尺寸一致
let toPx = (v, def, max) => {
    return cint(toSize(v, def, { min: 1, max }))
}


//isText, execJsHead、execJsPost陣列之元素種類: 字串與有限數字, 同w-html2png
let isText = (v) => isstr(v) || Number.isFinite(v)


//isLink, scriptsHead陣列之元素種類: 另收URL物件, 同w-html2png
let isLink = (v) => isText(v) || v instanceof URL


//readJsList, execJsHead、execJsPost之取值(帳本R21), 規則同w-html2png: 字串轉單元素陣列, 只有空白者為沒有程式; 陣列任一元素不合, 或只有一個元素而為空字串者, 整個鍵視為未給, debug時提示; 其餘(null、數字、布林、自訂型別標籤為Array之物件等)與無法讀取之陣列亦視為未給
//  須於併入本套件之程式碼之前檢查: 併入後才由w-html2png檢查者, 任一元素不合即連同本套件之程式碼整個不採用
let readJsList = (rd, key) => {
    let desc = 'a string or an array (a lone element must be effective)'
    let v = rd.read(key)
    if (isstr(v)) {
        return v.trim() === '' ? [] : [v]
    }
    let vs = rd.arr(key, [], { check: isText, desc: 'a string or a number' }, desc, '[]')
    if (vs.length === 1 && vs[0] === '') {
        rd.warn(key, desc, '[]')
        return []
    }
    return vs
}


//hasScripts, whOpt.scriptsHead是否有會插入頁面之網址(帳本R11), 判定同w-html2png: 任一元素不合者整個鍵不採用, 空白者略過; 以不帶debug之讀取器判定, 無效之提示由w-html2png輸出
let hasScripts = (rd) => {
    return getOptReader('w-hc2png WHc2png', { scriptsHead: rd.read('scriptsHead') })
        .arr('scriptsHead', [], { check: isLink, desc: 'a string, a number or a URL object' }, 'an array')
        .some((v) => v instanceof URL || `${v}`.trim() !== '')
}


//genPageWait, 交給w-html2png之funPageWait(帳本R11): 頁面完成後檢查有無畫出圖表, 沒有者拋MARK_NO_CHART使該次嘗試失敗; 使用端自給funPageWait者(funUser), 於其回報完成後才檢查
//  圖表容器仍在而其內是空的(或只有未畫任何東西即失敗之圖表, 如未知之圖表種類), 且全頁沒有任何繪製完成之圖表時, 才算沒有畫出: 字串opt自行繪圖、自行填入容器, 或圖表畫了一部分才失敗者, 照常出圖
//  容器之open Shadow DOM視同容器之內容(其子節點與容器之子節點一併判定); mode為closed者自頁面外取不到, 仍算沒有畫出
//  使用端之函數回報未完成(假值)者不檢查而原樣交回, 由w-html2png再次執行; 非同步者(回傳Promise)以解析後之值判定
//  頁面內之程式碼以文字交付(Playwright取函數之toString送入頁面執行), 不受打包時之轉譯改寫; 使用端之函數為方法簡寫者補上function, 同Playwright之作法; 呼叫時不帶接收者, 使其this與直接交給w-html2png者相同
let genPageWait = (funUser) => {
    let codeUser = funUser === null ? 'function () { return true }' : String(funUser).trim()
    let code = `function wait(arg) {
        function check(r) {
            if (!r) {
                return r
            }
            var el = document.getElementById('hc')
            var charts = [].concat((window.Highcharts && window.Highcharts.charts) || []).filter(Boolean)
            var isBlank = function (n) {
                return charts.some(function (c) { return c.container === n }) && !Array.from(n.querySelectorAll('text,path,rect,image')).some(function (m) { return !m.closest('defs') })
            }
            var nodes = el ? Array.from(el.childNodes).concat(el.shadowRoot ? Array.from(el.shadowRoot.childNodes) : []) : []
            if (el && !charts.some(function (c) { return c.hasRendered }) && nodes.every(isBlank)) {
                throw new Error(${JSON.stringify(MARK_NO_CHART)})
            }
            return r
        }
        if (!wait.user) {
            var s = ${JSON.stringify(codeUser)}
            try {
                wait.user = (0, eval)('(' + s + ')')
            }
            catch (err) {
                wait.user = (0, eval)('(' + s.replace(/^(async )?/, '$1function ') + ')')
            }
        }
        var user = wait.user
        var r = user(arg)
        return r && typeof r.then === 'function' ? Promise.resolve(r).then(check) : check(r)
    }`
    let fun = () => {}
    fun.toString = () => code
    return fun
}


/**
 * 開啟瀏覽器依照Highcharts設定檔(含數據)繪圖並儲存成png
 *
 * 底層透過w-html2png以Chromium繪圖，提供兩種瀏覽器使用模式(whOpt.mode)：
 * 'single'為每次呼叫啟動新瀏覽器，出圖後即關閉釋放，Node行程可自然結束，適合排程批次；
 * 'alive'為常駐瀏覽器，第一次呼叫時啟動，同行程後續呼叫重用故出圖較快，閒置超過1小時自動關閉，
 * 批次腳本結束前可呼叫WHc2png.close()主動關閉常駐瀏覽器，使Node行程可立即退出；
 * 常駐瀏覽器與同行程中直接引用之w-html2png(其main)共用
 *
 * 注入網頁之Highcharts程式碼取自本套件相依之highcharts(以本模組所在位置解析，不受工作目錄影響)，於第一次呼叫時讀取並快取
 *
 * @class
 * @param {Number} [width=700] 輸入圖片原始寬度數字，單位px，須為1至20000(數字字串亦可)，小數四捨五入為整數，未給或給了而無效(非有效數字、小於1、超過上限)時取預設，預設700
 * @param {Number} [height=400] 輸入圖片原始高度數字，單位px，須為1至20000(數字字串亦可)，小數四捨五入為整數，未給或給了而無效(非有效數字、小於1、超過上限)時取預設，預設400
 * @param {Number} [scale=3] 輸入欲將圖片放大比例數字，須大於0且至多10(數字字串亦可)，未給或給了而無效(非有效數字、不大於0、超過上限)時取預設，預設3；各自取值後，若輸出像素總量(width×scale)×(height×scale)超過64000000(如8001×8000，恰為上限之8000×8000照用)，則三者皆取預設(輸出2100×1200)
 * @param {Object|String} [opt={}] 輸入Highcharts設定物件或字串：給予物件時依JSON傳入網頁，函數與值為undefined之成員不傳入(陣列內者成為null)，需要函數(如formatter)者改給字串，空物件為有效(以Highcharts之預設繪製無數據之圖)；給予字串時為於網頁內執行之程式碼，須自行宣告opt為設定物件(如let opt = { … }，只寫出或回傳設定物件而未宣告opt者無效)且不得含字面之「&lt;/script&gt;」；未給或null取預設，其餘(空字串、數字、陣列等)即reject；網頁內沒有畫出圖表者(字串之語法錯誤、執行時拋錯、未宣告opt、opt不是物件，或圖表種類未包含於所注入之Highcharts等)即reject而不再重試，惟給了whOpt.scriptsHead者依whOpt.retry重試、給了whOpt.funRetry者由其判定，預設{}
 * @param {Object} [whOpt={}] 輸入設定物件，須為一般物件，給了而非一般物件(字串、陣列、數字、類別實例、只有繼承鍵者等)或其屬性無法讀取即reject，未給或null取預設，不改寫所給之物件，預設{}
 * @param {String} [whOpt.mode='single'] 輸入瀏覽器使用模式字串，'single'代表每次呼叫啟閉瀏覽器，'alive'代表常駐瀏覽器供同行程重用，預設'single'
 * @param {String} [whOpt.executablePath=''] 輸入瀏覽器執行檔路徑字串，未給則使用w-html2png自帶之免安裝chrome(只支援Windows，首次使用時經w-html2png之ensureBins下載並校驗，快取於w-html2png套件根之bin-cache，與工作目錄無關，亦可預先呼叫WHtml2png.ensureBins取得，見w-html2png說明)；注意alive模式之常駐瀏覽器由同行程第一次呼叫決定執行檔，欲切換須先呼叫WHc2png.close()，預設''
 * @param {Array} [whOpt.stylesHead=[]] 輸入引用css程式碼網址陣列，預設[]
 * @param {Array} [whOpt.scriptsHead=[]] 輸入引用js程式碼網址陣列，預設[]
 * @param {String|Array} [whOpt.execJsHead=''] 輸入插入head內執行js程式碼字串或陣列，非字串非陣列(null、數字、物件、布林)、空白字串，或陣列含非字串亦非有限數字之元素(如[null])者整個視為未給，預設''
 * @param {String|Array} [whOpt.execJsPost=''] 輸入於dom末插入執行js程式碼字串或陣列，於繪圖程式碼之前執行，視為未給之情形同whOpt.execJsHead，預設''
 * @param {Function} [whOpt.funPageWait=null] 輸入於網頁內執行以判定是否可截圖之函數，每200毫秒執行一次，回傳真值後才檢查有無畫出圖表並截圖，可為非同步函數(以解析後之值判定)，不可為產生器函數，不可用函數外之變數；須回傳值，拋錯或合計逾60秒視為該次嘗試失敗；供圖表於網頁載入後才畫出者使用，給了而非函數視為未給，預設null
 * @param {Integer} [whOpt.retry=3] 輸入失敗重試次數整數，沒有畫出圖表者預設不重試(見opt)，預設3
 * @param {Function} [whOpt.funRetry=null] 輸入每次嘗試失敗後是否再試之判定函數，格式為(err, { attempt, retry })=>布林值，err為該次之失敗訊息字串，attempt為剛失敗者為第幾次(自1起)，retry為總次數，恰回傳false即以該次之失敗結束，其他值與拋錯皆繼續重試；只於尚有剩餘次數時呼叫，含沒有畫出圖表者，故字串opt於網頁內自行取得外部資料而須重試者給()=>true；給了而非函數視為未給，預設null
 * @param {Number} [whOpt.timeout=null] 輸入單次出圖(每次嘗試)之允許時長毫秒數，整包轉傳至w-html2png之opt.timeout，有效正數(數字或數字字串)且不超過2147483647，預設null；超過視為該次嘗試失敗並依retry重試，訊息開頭為`timeout[Nms] in 步驟`(步驟如funPageWait、context.newPage()、page.goto())，可據以判斷卡在哪一步；逾時後頁面關得掉者不重啟瀏覽器，尚無頁面或關不掉者關閉(必要時確認歸屬後強制結束)本呼叫所用之瀏覽器，alive模式下同用該常駐瀏覽器之並發呼叫會失敗，由各自之retry接住；每次嘗試最長約timeout加25秒，計時不含取得套件自帶chrome與重試前之等待；未給或非預期之輸入視為未給，不限時，行為與未給時相同；詳見w-html2png之opt.timeout
 * @param {Function} [whOpt.onTrace=null] 輸入觀察回調函數，格式為(e)=>{}，整包轉傳至w-html2png之opt.onTrace，e為凍結之事件物件{ type, ... }，於內部事件發生當下同步呼叫(供測試與診斷以事件而非等待時間同步)，其拋錯與回傳值皆忽略，預設null；事件type見w-html2png之opt.onTrace
 * @param {Function} [whOpt.funLog=null] 輸入紀錄輸出函數，出圖各步驟之失敗以(label, safe, detail)=>{}呼叫(safe為步驟、第幾次嘗試與錯誤類型，detail為遮罩憑證後之原錯誤)，whOpt.debug之警告以(msg, info)=>{}呼叫，給了則主控台不輸出這些紀錄；reject只含固定訊息，頁面內之原錯誤由此取得；未給時以console.warn輸出label與safe，預設null
 * @param {Boolean} [whOpt.logDetail=false] 輸入未給whOpt.funLog時，主控台是否以detail取代safe輸出布林值，須恰為true才生效，預設false
 * @param {Boolean} [whOpt.writeError=false] 輸入是否輸出錯誤訊息至檔案布林值，預設false
 * @param {String} [whOpt.fdHtml='./_convertTemp'] 輸入臨時儲存繪圖用html檔之資料夾位置字串，僅給予whOpt.funGetUrl時才產生html暫存檔，預設'./_convertTemp'
 * @param {String} [whOpt.fdErr='./_convertTemp'] 輸入臨時儲存錯誤檔之資料夾位置字串，預設'./_convertTemp'
 * @param {Boolean} [whOpt.debug=false] 輸入是否於whOpt之鍵給了而無效(改用預設或視為未給)時輸出警告布林值，須恰為true才生效，警告為固定詞彙(不含輸入值)，同一鍵每個行程只警告一次，預設false
 * @returns {Promise} 回傳Promise，resolve為回傳base64圖片，reject為本套件之Error(帶code，訊息固定且不含輸入值)或來自w-html2png之錯誤訊息字串(原樣交出)；本套件之Error有五種：whOpt給了而非可讀取之一般物件時code為'E_INVALID_WHOPT'、訊息為'invalid whOpt: must be a readable object'(先於其他檢查)，opt給了而非物件亦非非空字串時code為'E_INVALID_OPT'、訊息為'invalid opt: must be an object or a non-empty string of JavaScript code'，opt為物件而無法序列化成JSON(循環參照、含BigInt等)時code為'E_INVALID_OPT'、訊息為'invalid opt: must be serializable to JSON'，網頁內沒有畫出圖表時code為'E_INVALID_OPT'、訊息為'invalid opt: must draw a chart'，讀取本套件相依之highcharts失敗時code為'E_READ_HIGHCHARTS'、訊息為'can not read highcharts'
 * @example
 *
 * function genPlotHtml(fp, b64) {
 *     let h = `
 * <html>
 *     <head></head>
 *     <body>
 *         <img style="border:1px dashed #ddd;" src="data:image/png;base64, {b64}">
 *     </body>
 * </html>
 *     `
 *     h = h.replace('{b64}', b64)
 *     fs.writeFileSync(fp, h, 'utf8')
 * }
 *
 *
 * async function testa() {
 *
 *     let width = 500
 *     let height = 400
 *     let scale = 3
 *     let opt = {
 *
 *         title: {
 *             text: 'Logarithmic axis demo'
 *         },
 *
 *         xAxis: {
 *             tickInterval: 1,
 *             type: 'logarithmic',
 *             accessibility: {
 *                 rangeDescription: 'Range: 1 to 10'
 *             }
 *         },
 *
 *         yAxis: {
 *             type: 'logarithmic',
 *             minorTickInterval: 0.1,
 *             accessibility: {
 *                 rangeDescription: 'Range: 0.1 to 1000'
 *             }
 *         },
 *
 *         tooltip: {
 *             headerFormat: '<b>{series.name}</b><br />',
 *             pointFormat: 'x = {point.x}, y = {point.y}'
 *         },
 *
 *         series: [{
 *             data: [1, 2, 4, 8, 16, 32, 64, 128, 256, 512],
 *             pointStart: 1
 *         }]
 *
 *     }
 *
 *     let b64 = await WHc2png(width, height, scale, opt)
 *     // console.log('b64', b64)
 *
 *     // fs.writeFileSync('./test-scla.b64', b64)
 *     genPlotHtml('./test-scla.html', b64)
 *
 *     console.log('finish')
 * }
 * testa()
 *     .catch((err) => {
 *         console.log(err)
 *     })
 *
 * async function testb() {
 *
 *     let width = 500
 *     let height = 400
 *     let scale = 3
 *     //opt為字串時, 於網頁內執行而須自行宣告opt, 可含函數
 *     let cOpt = `
 *     let ds = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512]
 *     for (let i = 0; i < ds.length; i++) {
 *         ds[i] = Math.sin(ds[i]/360*Math.PI)
 *     }
 *     let opt = {
 *
 *         title: {
 *             text: 'Logarithmic axis demo'
 *         },
 *
 *         xAxis: {
 *             tickInterval: 1,
 *             type: 'logarithmic',
 *             accessibility: {
 *                 rangeDescription: 'Range: 1 to 10'
 *             }
 *         },
 *
 *         yAxis: {
 *             type: 'logarithmic',
 *             minorTickInterval: 0.1,
 *             accessibility: {
 *                 rangeDescription: 'Range: 0.1 to 1000'
 *             }
 *         },
 *
 *         tooltip: {
 *             headerFormat: '<b>{series.name}</b><br />',
 *             pointFormat: 'x = {point.x}, y = {point.y}'
 *         },
 *
 *         plotOptions: {
 *             series: {
 *                 dataLabels: {
 *                     enabled: true,
 *                     formatter: function() {
 *                         return this.y.toFixed(3)
 *                     }
 *                 }
 *             }
 *         },
 *
 *         series: [{
 *             data: ds,
 *             pointStart: 1
 *         }]
 *
 *     }
 *     `
 *     let whOpt = {}
 *
 *     let b64 = await WHc2png(width, height, scale, cOpt, whOpt)
 *     // console.log('b64', b64)
 *
 *     fs.writeFileSync('./test-sclb.b64', b64)
 *     genPlotHtml('./test-sclb.html', b64)
 *
 *     console.log('finish')
 * }
 * testb()
 *     .catch((err) => {
 *         console.log(err)
 *     })
 *
 */
async function WHc2png(width = 700, height = 400, scale = 3, opt = {}, whOpt = {}) {
    // console.log('WHc2png', width, height, scale, opt, whOpt)

    //whOpt, 未給(undefined、null)視為{}; 給了而非一般物件者拒絕(帳本R27): 若照舊展開, 字串、陣列、類別實例等會變成一般物件, 使w-html2png對executablePath、fdHtml、fdErr之嚴格檢查不生效
    if (whOpt === null) {
        whOpt = {}
    }
    if (!isPlainObj(whOpt)) {
        throw genErr('E_INVALID_WHOPT', MSG_WHOPT)
    }

    //淺拷貝whOpt, 避免後續擴充execJsHead與execJsPost時改寫呼叫端物件, 導致重用同一whOpt時繪圖碼逐次疊加; 屬性讀取拋錯(存取器、Proxy)者同樣拒絕, 不帶原錯誤
    try {
        whOpt = { ...whOpt }
    }
    catch (err) {
        throw genErr('E_INVALID_WHOPT', MSG_WHOPT)
    }

    //rd, 讀whOpt之自有屬性(帳本R21), 不沿原型鏈
    let rd = getOptReader('w-hc2png WHc2png', whOpt)

    //width, height, scale, 未給或給了而無效(含超出範圍)取預設, 不reject(帳本R20)
    width = toPx(width, WIDTH_DEF, WIDTH_MAX)
    height = toPx(height, HEIGHT_DEF, HEIGHT_MAX)
    scale = toSize(scale, SCALE_DEF, { gt: 0, max: SCALE_MAX })

    //輸出像素總量超過上限時三者皆取預設(帳本R20)
    if ((width * scale) * (height * scale) > PIXELS_MAX) {
        width = WIDTH_DEF
        height = HEIGHT_DEF
        scale = SCALE_DEF
    }

    //opt, 未給(undefined、null)視為{}; 一般物件(含空物件)、有自有鍵之其他物件(類別實例等)或非空字串(帳本R28); 無自有鍵之非一般物件(如只有繼承鍵者)仍拒絕, 不靜默繪成空圖
    if (opt === null) {
        opt = {}
    }
    if (!isPlainObj(opt) && !iseobj(opt) && !isestr(opt)) {
        throw genErr('E_INVALID_OPT', MSG_OPT)
    }

    //execJsHead, highcharts程式碼(首次呼叫時讀取並快取)
    let execJsHead = null
    try {
        execJsHead = getCodesHighcharts()
    }
    catch (err) {
        throw genErr('E_READ_HIGHCHARTS', MSG_HC) //固定訊息, 不帶路徑與原錯誤之訊息(帳本R22)
    }

    //cOpt
    let cOpt = ''
    if (isestr(opt)) {
        cOpt = opt //外部給予opt字串時須自行給予let opt=ooo
    }
    else {
        //j, opt之JSON; 無法序列化者(拋錯, 或得undefined而不是文字)以固定訊息拒絕, 不帶原錯誤(帳本R28)
        let j
        try {
            j = JSON.stringify(opt)
        }
        catch (err) {
            throw genErr('E_INVALID_OPT', MSG_OPT_JSON)
        }
        if (!isestr(j)) {
            throw genErr('E_INVALID_OPT', MSG_OPT_JSON)
        }

        //s, 嵌入inline script之字串字面值(帳本R8), 於頁面內以JSON.parse還原: 直接寫成物件字面值者, 部分鍵名於JS內另有語意而與所給者不同
        //字元「<」改為其unicode跳脫序列(反斜線u003c), 避免文字內之</script>提前結束script而中斷繪圖;
        //字元「$」改為其unicode跳脫序列(反斜線u0024), 避免被w-html2png之模板字串替換當成特殊樣式($&、$'等)改寫; 兩者於JS字串內解讀後與原文字相同
        let s = JSON.stringify(j)
            .replace(/</g, '\\u003c')
            .replace(/\$/g, '\\u0024')
        cOpt = `let opt=JSON.parse(${s});`
    }

    //execJsPost
    let execJsPost = `

        ${cOpt}

        if(_.isObject(opt)){

            //強制關閉動畫避免過慢顯示無法截到數據圖
            _.set(opt, 'chart.animation', false)
            _.set(opt, 'plotOptions.series.animation', false)
            // console.log('opt', opt)
        
            //plot
            Highcharts.chart('hc', opt)

        }
        else{
            console.log('invalid opt')
        }

    `
    execJsPost = [execJsPost] //先轉陣列讓後續處理有一致性

    //html
    let html = `

        <div id="hc" style="width:${width}px; height:${height}px;"></div>

    `

    //自動擴充execJsHead, 呼叫端所給者經readJsList取值(帳本R21)
    let _execJsHead = readJsList(rd, 'execJsHead')
    if (true) {
        _execJsHead = [
            ..._execJsHead,
            ...execJsHead,
        ]
    }
    whOpt.execJsHead = _execJsHead

    //自動擴充execJsPost, 呼叫端所給者經readJsList取值(帳本R21)
    let _execJsPost = readJsList(rd, 'execJsPost')
    if (true) {
        _execJsPost = [
            ..._execJsPost,
            ...execJsPost,
        ]
    }
    whOpt.execJsPost = _execJsPost

    //funPageWait, 沒有畫出圖表者使該次嘗試失敗(帳本R11)
    whOpt.funPageWait = genPageWait(rd('funPageWait', null, isfun, 'a function', 'null'))

    //funLog, w-html2png對外只給固定訊息, 頁面內之原錯誤只交funLog, 故由此認出沒有畫出圖表者(noChart為最近一次於funPageWait失敗者是否為此, 同一次嘗試其後之其他紀錄如關閉頁面失敗不影響); 紀錄仍依使用端之funLog與logDetail輸出, 與直接交給w-html2png者相同
    let noChart = false
    let funLog = rd.read('funLog')
    let diag = getDiag({ funLog, logDetail: rd.read('logDetail') }, { safeKeys: ['step', 'attempt'] })
    whOpt.funLog = (label, safe, ...details) => {
        if (details.length === 0) { //opt.debug之警告, 沒有細節
            return isfun(funLog) ? funLog(label, safe) : console.warn(label)
        }
        if (safe.step === 'funPageWait') {
            noChart = `${details[0] && details[0].message}`.includes(MARK_NO_CHART)
        }
        diag(label, safe, () => details[0], 'warn')
    }

    //readNoChart, 該次失敗(err為w-html2png之訊息)於沒有畫出圖表時之{ head, msgs, tail }, 不是者為null: msgs為頁面自己之錯誤(使用端給了rejectOnPageError才有), 已去除本套件之檢查所生之MARK_NO_CHART
    let readNoChart = (err) => {
        let m = noChart && isestr(err) ? reWaitErr.exec(err) : null
        if (m === null) {
            return null
        }
        let msgs = m[2] === undefined ? [] : m[2].split(SEP_PAGE_ERR).filter((v) => v !== MARK_NO_CHART)
        return { head: m[1], msgs, tail: m[3] }
    }

    //isNoChart, 該次失敗是否為沒有畫出圖表: 頁面自己有錯誤而使用端要求視為失敗者(rejectOnPageError), 以頁面之錯誤為準, 不屬此
    let isNoChart = (err) => {
        return readNoChart(err)?.msgs.length === 0
    }

    //toPageErr, 沒有畫出圖表時對外之訊息(帳本R11), 不含本套件之檢查所生之文字: 頁面有錯誤者與直接交給w-html2png者相同(只留頁面自己之錯誤), 沒有者同未給rejectOnPageError時; 其餘失敗原樣
    let toPageErr = (err) => {
        let r = readNoChart(err)
        if (r === null) {
            return err
        }
        return `${r.msgs.length > 0 ? `page error: ${r.msgs.join(SEP_PAGE_ERR)} in fun(page)` : r.head}${r.tail}`
    }

    //funRetry, 使用端給了者由其判定(所收之err同reject者); 未給者, 沒有畫出圖表時不再試(同一opt再試亦同, 帳本R11), 惟給了scriptsHead者照舊重試(外部程式可能只是一時載入失敗)
    //  w-html2png於每次失敗後先交funLog才呼叫funRetry, 故呼叫時noChart已是該次之結果
    let funRetry = rd('funRetry', null, isfun, 'a function', 'null')
    if (funRetry !== null) {
        whOpt.funRetry = (err, ...args) => funRetry(toPageErr(err), ...args)
    }
    else {
        whOpt.funRetry = hasScripts(rd) ? null : (err) => !isNoChart(err)
    }

    //WHtml2png
    try {
        return await WHtml2png(width, height, scale, html, whOpt)
    }
    catch (err) {
        //最後一次嘗試係因沒有畫出圖表而失敗者, 改以帶code之固定訊息, 其餘原樣交出
        if (isNoChart(err)) {
            throw genErr('E_INVALID_OPT', MSG_OPT_DRAW)
        }
        throw toPageErr(err)
    }
}


//close, 主動關閉alive模式之常駐瀏覽器, 轉呼叫WHtml2png.close, 供批次或服務結束前呼叫使Node行程可立即退出
WHc2png.close = async () => {
    await WHtml2png.close()
}


export default WHc2png
