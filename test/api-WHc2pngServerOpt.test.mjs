import fs from 'fs'
import net from 'net'
import path from 'path'
import util from 'util'
import assert from 'assert'
import WHc2png from '../src/WHc2png.mjs'
import WHc2pngServer from '../src/WHc2pngServer.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import { pngInfo } from './tools/png.mjs'
import { isWindows } from './tools/child.mjs'
import { getChromeExe } from './tools/chromeExe.mjs'


//排程第1056項: WHc2pngServer之opt與請求之參數(埠9029-9034; 預設埠8080之案於8080被占用時略過並註明)
//帳本R23: opt.port為K3例外(主控裁示): 以getOptReader之rd.strictInt('port', 8080, { use: 'port' })讀取, 給了而無效(非1~65535之整數, 含Infinity、'0x10'、0、負數、小數)即同步拋錯'invalid opt.port: must be an integer from 1 to 65535'(不含值); undefined、null取8080;
//  opt本身非一般物件(字串、陣列、數字)即同步拋錯'invalid opt: must be a readable object'(dspec §4: 讀嚴格鍵之函數拒非一般物件之opt); opt只讀自有屬性(不讀繼承鍵)
//帳本R24: 請求未帶width、height、scale(或為null、無效)時以WHc2png之預設(R20)出圖, 伺服端不另寫預設
//帳本R25、R31: 請求之whOpt為無法解析之JSON5字串時, 由關卡回400與固定訊息'invalid whOpt: must be a valid JSON5 text'(V20, 不含輸入片段); 沒有funLog時, 4xx之失敗不輸出任何紀錄
//帳本R26: 請求之whOpt被忽略之鍵於console輸出前經maskDiagCtrl去控制字元; 回應之ignoredWhOpt照列原鍵名(契約; 成功者於最外層, 失敗者於data)
//帳本R14: cors只收origin以外之Hapi cors設定, 給了而無效即同步拋錯; 允許之來源由allowedOrigins決定, 清單外者403(全部無效值與回應標頭之對照見api-WHc2pngServerStart.test.mjs與api-WHc2pngServerGate.test.mjs)


let fdCase = path.resolve('./test/_tmp/api-WHc2pngServerOpt')
let fpNotExe = path.resolve('./test/tools/png.mjs') //存在但不可執行之檔案, 若被當成瀏覽器執行檔將啟動失敗
let opt = { series: [{ data: [1, 3, 2, 4] }] }
let MSG_PORT = 'invalid opt.port: must be an integer from 1 to 65535'
let MSG_OPT = 'invalid opt: must be a readable object'
let MSG_REQ_OPT = 'invalid opt: must be an object or a non-empty string of JavaScript code'


async function post(port, body, headers = {}, apiName = 'api') {
    let resp = await fetch(`http://localhost:${port}/${apiName}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify(body),
    })
    let j = await resp.json() //任何狀態碼之本文皆為JSON(帳本R31)
    return { status: resp.status, headers: resp.headers, j }
}


//withLogs, 執行fn期間收集console.log、console.warn、console.error之輸出(以util.format格式化, 同console): 失敗之紀錄由關卡寫console.error, 只攔console.log者測不出多印之紀錄
async function withLogs(fn) {
    let logs = []
    let orig = { log: console.log, warn: console.warn, error: console.error }
    for (let k of Object.keys(orig)) {
        console[k] = (...args) => {
            logs.push(util.format(...args))
        }
    }
    try {
        let r = await fn()
        return { r, logs }
    }
    finally {
        Object.assign(console, orig)
    }
}


//tryStart, 呼叫WHc2pngServer: 回傳{ thrown, rejected, port }; 有起動成功之服務即停止之(修前版對無效埠可能以8080、隨機埠或埠16起動)
async function tryStart(o) {
    let thrown = null
    let rejected = null
    let port = null
    let server = null
    try {
        let pm = WHc2pngServer(o)
        try {
            server = await pm
            port = server.info.port
        }
        catch (e) {
            rejected = e
        }
    }
    catch (e) {
        thrown = e
    }
    if (server !== null) {
        await server.stop()
    }
    return { thrown, rejected, port }
}


function connectable(port) {
    return new Promise((resolve) => {
        let s = net.connect({ host: 'localhost', port, timeout: 2000 })
        s.on('connect', () => {
            s.destroy()
            resolve(true)
        })
        s.on('timeout', () => {
            s.destroy()
            resolve(false)
        })
        s.on('error', () => {
            resolve(false)
        })
    })
}


function b64Dims(j, label) {
    assert.ok(typeof j.b64 === 'string' && j.b64.startsWith('data:image/png;base64, '), `${label}: no b64, err[${typeof j.err === 'string' ? j.err.slice(0, 200) : 'none'}]`)
    let info = pngInfo(Buffer.from(j.b64.replace('data:image/png;base64, ', ''), 'base64'))
    assert.ok(info.sig, `${label}: not a png`)
    return [info.width, info.height]
}


describe(`api-WHc2pngServerOpt`, function() {

    before(async function() {
        await getChromeExe(this) //R19: 取得置於hook首句(時限對齊下載預算), 本檔之服務未給executablePath而於出圖時使用快取之自帶chrome
        fs.rmSync(fdCase, { recursive: true, force: true })
        fs.mkdirSync(fdCase, { recursive: true })
    })

    after(async function() {
        await WHc2png.close()
        fs.rmSync(fdCase, { recursive: true, force: true })
    })

    //R23: 給了而無效之埠即同步拋錯(固定訊息、不含值), 不起動服務
    it(`should throw synchronously when opt.port is invalid `, async function() {
        let cases = [
            ['Infinity', Infinity],
            ['-Infinity', -Infinity],
            ['NaN', NaN],
            ['\'0x10\'', '0x10'],
            ['\'1e400\'', '1e400'],
            ['70000', 70000],
            ['65536', 65536],
            ['-5', -5],
            ['0', 0],
            ['1.5', 1.5],
            ['\'9029.5\'', '9029.5'],
            ['\'abc\'', 'abc'],
            ['\'\'', ''],
            ['true', true],
            ['{}', {}],
            ['[]', []],
            ['Object(9029)', Object(9029)], //Number之包裝物件
        ]
        for (let [label, v] of cases) {
            let r = await tryStart({ port: v })
            assert.ok(r.thrown instanceof Error, `port=${label}: expect a synchronous throw, got port[${r.port}] rejected[${r.rejected !== null}]`)
            assert.strict.equal(r.thrown.message, MSG_PORT, `port=${label}`)
        }
    })

    //R23正向對照(修前修後皆綠): 有效之埠(數字、數字字串)照用
    it(`should listen on a valid port given as a number or a numeric string `, async function() {
        let r1 = await tryStart({ port: 9029 })
        assert.strict.equal(r1.thrown, null)
        assert.strict.equal(r1.port, 9029)
        let r2 = await tryStart({ port: '9030' })
        assert.strict.equal(r2.thrown, null)
        assert.strict.equal(r2.port, 9030)
        //範圍之端點(1、65535)不被檢測拒收(不同步拋錯); 起動成功即聽該埠, 埠被系統保留或占用時之非同步失敗不屬本檢測
        for (let v of [1, 65535]) {
            let r = await tryStart({ port: v })
            assert.strict.equal(r.thrown, null, `port=${v}`)
            assert.ok(r.rejected !== null || r.port === v, `port=${v}: expect listening on it, got port[${r.port}]`)
        }
    })

    //R23: opt.port為undefined、null及opt為undefined、null時取8080(8080被占用時略過)
    it(`should listen on 8080 when opt.port is not given `, async function() {
        if (await connectable(8080)) {
            console.log('port 8080 is in use on this machine, case skipped')
            this.skip()
        }
        for (let [label, o] of [['{ port: null }', { port: null }], ['{}', {}], ['undefined', undefined], ['null', null]]) {
            let r = await tryStart(o)
            assert.strict.equal(r.thrown, null, `opt=${label}`)
            assert.strict.equal(r.port, 8080, `opt=${label}`)
        }
    })

    //R23: opt本身非一般物件即同步拋錯(port為嚴格鍵); opt只讀自有屬性(繼承之port不採用)
    it(`should throw synchronously when opt is not a plain object `, async function() {
        for (let [label, o] of [['\'abc\'', 'abc'], ['[]', []], ['123', 123]]) {
            let r = await tryStart(o)
            assert.ok(r.thrown instanceof Error, `opt=${label}: expect a synchronous throw, got port[${r.port}]`)
            assert.strict.equal(r.thrown.message, MSG_OPT, `opt=${label}`)
        }
    })

    //R24: 請求未帶或帶了無效之width、height、scale時以WHc2png之預設出圖; 有效者照用(正向對照)
    it(`should draw with the defaults of WHc2png when the request omits or gives invalid sizes `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        let port = 9031
        let server = await WHc2pngServer({ port, whOpt: { retry: 1, timeout: 60000 } })
        try {
            assert.deepStrictEqual(b64Dims((await post(port, { width: 60, height: 50, scale: 2, opt })).j, 'valid numbers'), [120, 100])
            assert.deepStrictEqual(b64Dims((await post(port, { width: '60', height: '50', scale: '2', opt })).j, 'numeric strings'), [120, 100])
            assert.deepStrictEqual(b64Dims((await post(port, { opt })).j, 'omitted'), [2100, 1200])
            assert.deepStrictEqual(b64Dims((await post(port, { width: null, height: null, scale: null, opt })).j, 'null'), [2100, 1200])
            assert.deepStrictEqual(b64Dims((await post(port, { width: 'x', height: 50, scale: 1, opt })).j, 'width=\'x\''), [700, 50])
            assert.deepStrictEqual(b64Dims((await post(port, { width: 50, height: 1e9, scale: 1, opt })).j, 'height=1e9'), [50, 400])
            assert.deepStrictEqual(b64Dims((await post(port, { width: 50, height: 40, scale: 11, opt })).j, 'scale=11'), [150, 120])
        }
        finally {
            await server.stop()
        }
    })

    //R25: 無法解析之JSON5字串whOpt回400與固定訊息(不含輸入片段); 不輸出任何紀錄(4xx, 沒有funLog)
    it(`should reply a fixed message for an unparsable JSON5 whOpt `, async function() {
        let port = 9032
        let server = await WHc2pngServer({ port })
        try {
            let { r, logs } = await withLogs(() => post(port, { width: 60, height: 50, scale: 1, opt, whOpt: '{ zqxTOKEN' }))
            assert.strict.equal(r.status, 400)
            assert.deepStrictEqual(r.j, { err: 'invalid whOpt: must be a valid JSON5 text', code: 'invalidWhOpt' })
            assert.deepStrictEqual(logs, [])
        }
        finally {
            await server.stop()
        }
    })

    //R25正向對照: 可解析之JSON5字串whOpt照常解析(白名單外之鍵列入data.ignoredWhOpt; 以無效opt使其不需出圖即回應)
    it(`should parse a valid JSON5 whOpt string `, async function() {
        let port = 9032
        let server = await WHc2pngServer({ port })
        try {
            let { r } = await withLogs(() => post(port, { width: 60, height: 50, scale: 1, opt: 123, whOpt: '{ zqxKey: 1, mode: \'alive\' }' }))
            assert.strict.equal(r.status, 400)
            assert.deepStrictEqual(r.j, { err: MSG_REQ_OPT, code: 'invalidOpt', data: { ignoredWhOpt: ['zqxKey'] } })
            //空字串不交JSON5解析, 依K3視為未給(同修前): 不回JSON5之固定訊息而續行至WHc2png
            let { r: r2 } = await withLogs(() => post(port, { width: 60, height: 50, scale: 1, opt: 123, whOpt: '' }))
            assert.strict.equal(r2.status, 400)
            assert.deepStrictEqual(r2.j, { err: MSG_REQ_OPT, code: 'invalidOpt' })
        }
        finally {
            await server.stop()
        }
    })

    //R31: 無效之opt回400與WHc2png之固定訊息, 不輸出任何紀錄(4xx, 沒有funLog)
    it(`should reply an invalid opt with 400 and log nothing `, async function() {
        let port = 9032
        let server = await WHc2pngServer({ port })
        try {
            let { r, logs } = await withLogs(() => post(port, { width: 60, height: 50, scale: 1, opt: 123 }))
            assert.strict.equal(r.status, 400)
            assert.deepStrictEqual(r.j, { err: MSG_REQ_OPT, code: 'invalidOpt' })
            assert.deepStrictEqual(logs, [])
        }
        finally {
            await server.stop()
        }
    })

    //R26: 被忽略之鍵名於console輸出前去控制字元(換行、雙向覆寫); 回應之ignoredWhOpt照列原鍵名
    it(`should mask control characters of ignored keys in the log `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        let port = 9033
        let server = await WHc2pngServer({ port })
        try {
            let whOpt = { 'a\r\nb': 1, 'c‮d': 2 }
            let { r, logs } = await withLogs(() => post(port, { width: 60, height: 50, scale: 1, opt, whOpt }))
            assert.deepStrictEqual(b64Dims(r.j, 'ignored keys'), [60, 50])
            assert.deepStrictEqual(r.j.ignoredWhOpt, ['a\r\nb', 'c‮d'])
            assert.deepStrictEqual(logs, ['[w-hc2png] ignored whOpt keys from request { count: 2, keys: [ \'a??b\', \'c?d\' ] }'])
        }
        finally {
            await server.stop()
        }
    })

    //R14: cors為布林、非物件或含origin時同步拋錯, 不起動; 空物件等同未給
    it(`should throw synchronously for a cors that is not an object without origin `, async function() {
        for (let [label, cors] of [['true', true], ['false', false], ['\'x\'', 'x'], ['{ origin }', { origin: ['http://allowed.example'] }]]) {
            let r = await tryStart({ port: 9034, cors })
            assert.ok(r.thrown instanceof Error, `cors=${label}: expect a synchronous throw, got port[${r.port}]`)
            assert.strict.equal(r.thrown.message, 'invalid opt.cors: must be Hapi cors settings without origin, use opt.allowedOrigins', `cors=${label}`)
        }
        let r = await tryStart({ port: 9034, cors: {} })
        assert.strict.equal(r.thrown, null)
        assert.strict.equal(r.port, 9034)
    })

    //R14: allowedOrigins之清單照用, 所列之來源照常受理, 未列之來源403(以無效opt使其不需出圖即回應)
    it(`should follow the list of allowedOrigins `, async function() {
        let port = 9034
        let server = await WHc2pngServer({ port, allowedOrigins: ['http://allowed.example'] })
        try {
            let ra = await post(port, { width: 60, height: 50, scale: 1, opt: 123 }, { origin: 'http://allowed.example' })
            assert.strict.equal(ra.status, 400)
            assert.deepStrictEqual(ra.j, { err: MSG_REQ_OPT, code: 'invalidOpt' })
            assert.strict.equal(ra.headers.get('access-control-allow-origin'), 'http://allowed.example')
            let r = await post(port, { width: 60, height: 50, scale: 1, opt: 123 }, { origin: 'http://other.example' })
            assert.strict.equal(r.status, 403)
            assert.deepStrictEqual(r.j, { err: 'forbidden origin', code: 'badOrigin' })
            assert.strict.equal(r.headers.get('access-control-allow-origin'), null)
        }
        finally {
            await server.stop()
        }
    })

    //R23正向對照: 有效之apiName照用(路徑改為/<apiName>, 原/api不存在)
    it(`should serve on the given apiName `, async function() {
        let port = 9034
        let server = await WHc2pngServer({ port, apiName: 'zqxApi' })
        try {
            let r1 = await post(port, { width: 60, height: 50, scale: 1, opt: 123 }, {}, 'zqxApi')
            assert.strict.equal(r1.status, 400)
            assert.strict.equal(r1.j.err, MSG_REQ_OPT)
            let r2 = await post(port, { width: 60, height: 50, scale: 1, opt: 123 })
            assert.strict.equal(r2.status, 404)
            assert.deepStrictEqual(r2.j, { err: 'not found', code: 'notFound' })
        }
        finally {
            await server.stop()
        }
    })

    //R23: opt.debug為true時, 寬鬆讀取之鍵(本案為apiName、host; 數量與時間類之鍵見api-WHc2pngServerGate.test.mjs)給了而無效即取預設並經opt.funLog各警告一次, 訊息只含程式常數(不含值)
    //funLog另會收到失敗之紀錄, 故只比對本套件之警告前綴; 設token使其不另有未驗證之提示
    it(`should warn with fixed messages for invalid lenient keys when opt.debug is true `, async function() {
        getOptReader.resetWarned() //警告每行程每鍵一次, 先重設使本案不受同行程其他案影響
        let msgs = []
        let funLog = (msg) => {
            msgs.push(msg)
        }
        let port = 9034
        let server = await WHc2pngServer({ port, debug: true, funLog, apiName: 123, host: 456, token: 'zqx-token' })
        try {
            let r = await post(port, { width: 60, height: 50, scale: 1, opt: 123 }, { authorization: 'Bearer zqx-token' })
            assert.strict.equal(r.status, 400)
            assert.strict.equal(r.j.err, MSG_REQ_OPT)
        }
        finally {
            await server.stop()
        }
        assert.deepStrictEqual(msgs.filter((msg) => msg.startsWith('[w-hc2png WHc2pngServer]')), [
            '[w-hc2png WHc2pngServer] invalid opt.apiName: must be a non-empty string, using default \'api\'',
            '[w-hc2png WHc2pngServer] invalid opt.host: must be a non-empty string, using default \'localhost\'',
        ])
    })

    //R23: 原型非Object.prototype之opt(其whOpt來自原型)非一般物件, 同步拋錯而不起動服務(修前讀到繼承之whOpt並起動)
    it(`should throw synchronously when opt inherits its keys from a custom prototype `, async function() {
        let o = Object.create({ whOpt: { executablePath: fpNotExe, retry: 1 } })
        o.port = 9034
        let r = await tryStart(o)
        assert.ok(r.thrown instanceof Error, `expect a synchronous throw, got port[${r.port}]`)
        assert.strict.equal(r.thrown.message, MSG_OPT)
    })

    //R12/HC6: 伺服器端whOpt只讀opt之自有屬性: Object.prototype帶whOpt(不可列舉, 僅於同步呼叫WHc2pngServer期間存在)且其executablePath不可執行時, 仍以預設瀏覽器出圖
    it(`should not read a whOpt inherited from Object.prototype `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        await WHc2png.close() //alive之常駐瀏覽器由第一次呼叫決定執行檔, 先關閉使本案之執行檔設定生效
        let port = 9034
        let pm = null
        Object.defineProperty(Object.prototype, 'whOpt', { value: { executablePath: fpNotExe, retry: 1 }, configurable: true, writable: true }) // eslint-disable-line no-extend-native
        try {
            pm = WHc2pngServer({ port }) //WHc2pngServer於同步階段讀完opt, 其後即移除原型上之鍵
        }
        finally {
            delete Object.prototype.whOpt
        }
        assert.strict.equal(Object.prototype.whOpt, undefined)
        let server = await pm
        try {
            let r = await post(port, { width: 60, height: 50, scale: 1, opt })
            assert.deepStrictEqual(b64Dims(r.j, 'inherited whOpt'), [60, 50])
        }
        finally {
            await server.stop()
        }
    })

})
