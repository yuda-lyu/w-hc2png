import dns from 'dns'
import net from 'net'
import path from 'path'
import util from 'util'
import assert from 'assert/strict'
import WHc2png from '../src/WHc2png.mjs'
import WHc2pngServer from '../src/WHc2pngServer.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import { pngInfo } from './tools/png.mjs'
import { isWindows } from './tools/child.mjs'
import { getChromeExe } from './tools/chromeExe.mjs'


//排程第1499項(HC-n1、HC-n2)與第1078項③④: WHc2pngServer起動時對cors、whOpt之嚴格讀取, 與起動失敗之固定訊息(埠9035-9039)
//帳本R14: opt.cors屬安全相關之選項(K3例外), 給了而非布林、非非空物件, 或有自有鍵origin而其值為undefined(白名單變數未定義, Hapi會套用預設之任意來源)者, 同步拋錯'invalid opt.cors: must be a boolean or a non-empty object'(不含值), 不起動; 未給、null取true
//帳本R23: opt.whOpt給了而非一般物件, 或讀取其屬性即拋錯者, 同步拋錯'invalid opt.whOpt: must be a readable object'; 空物件有效; 於起動時取一次副本
//帳本R29: 起動失敗(Hapi拒收host或cors之內容、拒收apiName組成之路徑、監聽失敗)以固定訊息之Error reject, 不含輸入值與Hapi之整份設定; 監聽失敗者附系統錯誤碼於訊息與err.code
//帳本R12、R27: 請求之whOpt經白名單過濾後交給WHc2png者恆為一般物件


let fpNotExe = path.resolve('./test/tools/png.mjs') //存在但不可執行之檔案, 若被當成瀏覽器執行檔將啟動失敗
let PORT = 9035
let MSG_CORS = 'invalid opt.cors: must be a boolean or a non-empty object'
let MSG_WHOPT = 'invalid opt.whOpt: must be a readable object'
let MSG_SETTING = 'invalid opt.host or opt.cors: must be valid settings of a Hapi server'
let MSG_PATH = 'invalid opt.apiName: must be a valid Hapi route path'
let MSG_REQ_OPT = 'invalid opt: must be an object or a non-empty string of JavaScript code'
let MSG_REQ_JSON5 = 'invalid whOpt: must be a valid JSON5 text'
let ORIGIN_A = 'http://a.example'
let ORIGIN_EVIL = 'http://evil.example'
let optValid = { series: [{ data: [1, 3, 2, 4] }] }


class WithPath {
    constructor() {
        this.executablePath = fpNotExe
        this.fdErr = 'zqx-err'
    }
}


function revokedProxy() {
    let p = Proxy.revocable({}, {})
    p.revoke()
    return p.proxy
}


function throwing(key) {
    return {
        get [key]() {
            throw new Error('zqx-secret')
        }
    }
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


//tryStart, 呼叫WHc2pngServer: 回傳{ thrown, rejected, started }; 起動成功者即停止之(修前版對無效值會照常起動)
async function tryStart(o) {
    let pm = null
    try {
        pm = WHc2pngServer(o)
    }
    catch (e) {
        return { thrown: e, rejected: null, started: false }
    }
    try {
        let server = await pm
        await server.stop()
        return { thrown: null, rejected: null, started: true }
    }
    catch (e) {
        return { thrown: null, rejected: e, started: false }
    }
}


//withServer, 起動服務執行fn, 結束後停止
async function withServer(o, fn) {
    let server = await WHc2pngServer(o)
    try {
        return await fn()
    }
    finally {
        await server.stop()
    }
}


async function post(port, body, headers = {}) {
    let resp = await fetch(`http://localhost:${port}/api`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify(body),
    })
    return { headers: resp.headers, j: await resp.json() }
}


//assertRejectedFixed, 斷言以固定訊息之Error非同步reject: 訊息恰等; 整個錯誤物件(含堆疊、cause與其他屬性)不含所給之字樣
function assertRejectedFixed(r, message, secrets, label) {
    assert.equal(r.thrown, null, `${label}: expect a rejection, not a synchronous throw`)
    assert.ok(r.rejected instanceof Error, `${label}: expect a rejection, started[${r.started}]`)
    assert.equal(r.rejected.message, message, label)
    let text = util.inspect(r.rejected, { showHidden: true, depth: 5 })
    for (let s of [...secrets, 'Invalid server options']) {
        assert.ok(!text.includes(s), `${label}: the error must not contain the input`)
    }
}


describe(`api-WHc2pngServerStart`, function() {

    before(async function() {
        await getChromeExe(this) //R19: 取得置於hook首句(時限對齊下載預算)
    })

    after(async function() {
        await WHc2png.close()
    })

    //R14: 給了而無效之cors同步拋錯(訊息恰等, 故不含值), 該埠未被監聽
    it(`should throw synchronously when opt.cors is invalid `, async function() {
        let cases = [
            ['\'false\'', 'false'],
            ['\'\'', ''],
            ['\'http://a.example\'', ORIGIN_A],
            ['0', 0],
            ['1', 1],
            ['NaN', NaN],
            ['{}', {}],
            ['[]', []],
            ['[\'http://a.example\']', [ORIGIN_A]],
            ['Object(false)', Object(false)], //Boolean之包裝物件
            ['function', () => {}],
            ['{ origin: undefined }', { origin: undefined }],
            ['{ origin: undefined, credentials: true }', { origin: undefined, credentials: true }],
            ['throwing origin', throwing('origin')],
            ['revoked proxy', revokedProxy()],
        ]
        for (let [label, cors] of cases) {
            let r = await tryStart({ port: PORT, cors })
            assert.ok(r.thrown instanceof Error, `cors=${label}: expect a synchronous throw, started[${r.started}] rejected[${r.rejected !== null}]`)
            assert.equal(r.thrown.message, MSG_CORS, `cors=${label}`)
        }
        //opt.cors本身讀取即拋錯者亦同
        let o = throwing('cors')
        o.port = PORT
        let r = await tryStart(o)
        assert.ok(r.thrown instanceof Error, 'cors accessor: expect a synchronous throw')
        assert.equal(r.thrown.message, MSG_CORS)
        assert.equal(await connectable(PORT), false, 'nothing listens on the port')
    })

    //R14正向對照: 未給、null、true允許任意來源; false不允許; 非空物件照用(只允許所列來源; 未列origin者依Hapi之預設)
    it(`should follow a valid opt.cors `, async function() {
        let cases = [
            ['undefined', undefined, ORIGIN_A, ORIGIN_EVIL],
            ['null', null, ORIGIN_A, ORIGIN_EVIL],
            ['true', true, ORIGIN_A, ORIGIN_EVIL],
            ['false', false, null, null],
            ['{ origin: [a] }', { origin: [ORIGIN_A] }, ORIGIN_A, null],
            ['{ credentials: true }', { credentials: true }, ORIGIN_A, ORIGIN_EVIL],
        ]
        for (let [label, cors, expectA, expectEvil] of cases) {
            await withServer({ port: PORT, cors }, async () => {
                for (let [origin, expect] of [[ORIGIN_A, expectA], [ORIGIN_EVIL, expectEvil]]) {
                    let r = await post(PORT, { opt: 123 }, { origin }) //以無效opt使其不需出圖即回應
                    assert.equal(r.j.err, MSG_REQ_OPT, `cors=${label}`)
                    assert.equal(r.headers.get('access-control-allow-origin'), expect, `cors=${label}, origin=${origin}`)
                }
            })
        }
    })

    //R29: Hapi拒收cors或host之內容時, 固定訊息, 不含整份設定
    it(`should reject a fixed message when Hapi refuses the cors object or the host `, async function() {
        for (let [label, cors] of [['{ origin: null }', { origin: null }], ['{ origin: [] }', { origin: [] }], ['{ origin: text }', { origin: 'http://zqx-secret.example' }], ['{ Origin: [a] }', { Origin: ['http://zqx-secret.example'] }], ['{ zqx: 1 }', { 'zqx-secret': 1 }]]) {
            let r = await tryStart({ port: PORT, cors })
            assertRejectedFixed(r, MSG_SETTING, ['zqx-secret', String(PORT)], `cors=${label}`)
        }
        let r = await tryStart({ port: PORT, host: 'zqx secret' })
        assertRejectedFixed(r, MSG_SETTING, ['zqx secret', String(PORT)], 'host')
        assert.equal(await connectable(PORT), false, 'nothing listens on the port')
    })

    //R29: Hapi拒收apiName組成之路徑時, 固定訊息
    it(`should reject a fixed message when Hapi refuses the path of apiName `, async function() {
        for (let [label, apiName] of [['space', 'zqx secret'], ['unclosed brace', '{zqx'], ['query', 'zqx?a=1']]) {
            let r = await tryStart({ port: PORT, apiName })
            assertRejectedFixed(r, MSG_PATH, ['zqx'], `apiName=${label}`)
        }
    })

    //R29: 埠已被占用時, 固定訊息附系統錯誤碼, err.code同之, 不含位址與埠
    it(`should reject a fixed message with the code when the port is in use `, async function() {
        let port = 9036
        await withServer({ port }, async () => {
            let r = await tryStart({ port })
            assertRejectedFixed(r, 'can not start server (code EADDRINUSE)', [String(port), '127.0.0.1', '::1'], 'port in use')
            assert.equal(r.rejected.code, 'EADDRINUSE')
        })
    })

    //R29: 主機名無法解析時, 固定訊息附系統錯誤碼; 錯誤碼不在允許集合者不附(以替身取代dns.lookup, 不連網; 斷言替身確被呼叫)
    it(`should reject a fixed message when the host can not be resolved `, async function() {
        let orig = dns.lookup
        let hosts = []
        let code = ''
        dns.lookup = (host, ...rest) => {
            hosts.push(host)
            let err = Object.assign(new Error(`getaddrinfo ${code} ${host}`), { code, hostname: host })
            process.nextTick(rest[rest.length - 1], err)
        }
        try {
            code = 'ENOTFOUND'
            let r1 = await tryStart({ port: PORT, host: 'zqx-host.invalid' })
            assertRejectedFixed(r1, 'can not start server (code ENOTFOUND)', ['zqx-host'], 'ENOTFOUND')
            assert.equal(r1.rejected.code, 'ENOTFOUND')
            code = 'zqx-code'
            let r2 = await tryStart({ port: PORT, host: 'zqx-host.invalid' })
            assertRejectedFixed(r2, 'can not start server', ['zqx-host', 'zqx-code'], 'unknown code')
            assert.equal(Object.prototype.hasOwnProperty.call(r2.rejected, 'code'), false)
        }
        finally {
            dns.lookup = orig
        }
        assert.deepEqual(hosts, ['zqx-host.invalid', 'zqx-host.invalid'])
    })

    //R23: 給了而非一般物件或讀取即拋錯之opt.whOpt同步拋錯, 該埠未被監聽
    it(`should throw synchronously when opt.whOpt is not a readable plain object `, async function() {
        let cases = [
            ['\'ab\'', 'ab'],
            ['\'\'', ''],
            ['[1, 2]', [1, 2]],
            ['5', 5],
            ['true', true],
            ['false', false],
            ['Map', new Map([['mode', 'alive']])],
            ['Date', new Date(0)],
            ['class instance', new WithPath()],
            ['function', Object.assign(() => {}, { fdErr: 'zqx-err' })],
            ['inherited keys', Object.create({ fdErr: 'zqx-err' })],
            ['revoked proxy', revokedProxy()],
            ['throwing accessor', throwing('fdErr')],
        ]
        for (let [label, whOpt] of cases) {
            let r = await tryStart({ port: PORT, whOpt })
            assert.ok(r.thrown instanceof Error, `whOpt=${label}: expect a synchronous throw, started[${r.started}]`)
            assert.equal(r.thrown.message, MSG_WHOPT, `whOpt=${label}`)
        }
        assert.equal(await connectable(PORT), false, 'nothing listens on the port')
    })

    //R23正向對照: 未給、null、空物件、一般物件、無原型物件皆可起動; 空物件於debug時不警告
    it(`should start with an omitted, null, empty or plain opt.whOpt without a warning `, async function() {
        getOptReader.resetWarned() //警告每行程每鍵一次, 先重設使本案不受同行程其他案影響
        let msgs = []
        let funLog = (msg) => {
            msgs.push(msg)
        }
        for (let [label, whOpt] of [['undefined', undefined], ['null', null], ['{}', {}], ['{ mode }', { mode: 'alive' }], ['null prototype', Object.assign(Object.create(null), { mode: 'alive' })]]) {
            let r = await tryStart({ port: PORT, whOpt, debug: true, funLog })
            assert.equal(r.thrown, null, `whOpt=${label}`)
            assert.equal(r.started, true, `whOpt=${label}`)
        }
        assert.deepEqual(msgs, [])
    })

    //R23: opt.whOpt於起動時取一次副本: 其後改寫呼叫端之物件不影響服務; 無原型物件之鍵亦採用(retry、timeout為伺服器端設定, 以真瀏覽器出圖)
    it(`should use the settings given at start even if the object is changed later `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        await WHc2png.close() //alive之常駐瀏覽器由第一次呼叫決定執行檔, 先關閉使本案之執行檔設定生效
        let port = 9037
        let whOpt = Object.assign(Object.create(null), { retry: 1, timeout: 60000 })
        await withServer({ port, whOpt }, async () => {
            whOpt.executablePath = fpNotExe
            let r = await post(port, { width: 60, height: 50, scale: 1, opt: optValid })
            assert.equal(r.j.err, undefined)
            let info = pngInfo(Buffer.from(r.j.b64.replace('data:image/png;base64, ', ''), 'base64'))
            assert.deepEqual([info.sig, info.width, info.height], [true, 60, 50])
        })
        assert.deepEqual(Object.keys(whOpt), ['retry', 'timeout', 'executablePath'], 'the given object is not modified by the server')
    })

    //R12、R27: 請求之whOpt各種形狀經過濾後交給WHc2png者恆為一般物件: 續行至opt之檢查而回opt之訊息, 不回whOpt之訊息; 函數、繼承鍵等於JSON序列化後之形狀亦同
    it(`should never hand a non-plain whOpt from a request to the drawing `, async function() {
        let port = 9038
        let cases = [
            ['omitted', undefined, MSG_REQ_OPT, undefined],
            ['null', null, MSG_REQ_OPT, undefined],
            ['{}', {}, MSG_REQ_OPT, undefined],
            ['{ mode }', { mode: 'alive' }, MSG_REQ_OPT, undefined],
            ['null prototype', Object.assign(Object.create(null), { mode: 'alive' }), MSG_REQ_OPT, undefined],
            ['\'\'', '', MSG_REQ_OPT, undefined],
            ['[1, 2]', [1, 2], MSG_REQ_OPT, undefined],
            ['5', 5, MSG_REQ_OPT, undefined],
            ['true', true, MSG_REQ_OPT, undefined],
            ['Map (sent as {})', new Map([['mode', 'alive']]), MSG_REQ_OPT, undefined],
            ['function (not sent)', () => {}, MSG_REQ_OPT, undefined],
            ['inherited keys (sent as {})', Object.create({ fdErr: 'zqx-err' }), MSG_REQ_OPT, undefined],
            ['class instance (sent as an object)', new WithPath(), MSG_REQ_OPT, ['executablePath', 'fdErr']],
            ['JSON5 array text', '[1, 2]', MSG_REQ_OPT, undefined],
            ['\'ab\'', 'ab', MSG_REQ_JSON5, undefined],
            ['Date (sent as text)', new Date(0), MSG_REQ_JSON5, undefined],
        ]
        await withServer({ port }, async () => {
            for (let [label, whOpt, err, ignored] of cases) {
                let r = await post(port, { opt: 123, whOpt })
                assert.equal(r.j.err, err, `whOpt=${label}`)
                assert.deepEqual(r.j.ignoredWhOpt, ignored, `whOpt=${label}`)
            }
        })
    })

    //第1078項④: 已移除之kpPlotfun不再被讀取(原只讀不用)
    it(`should not read the removed kpPlotfun `, async function() {
        let n = 0
        let o = {
            port: 9039,
            get kpPlotfun() {
                n += 1
                return {}
            }
        }
        let r = await tryStart(o)
        assert.equal(r.started, true)
        assert.equal(n, 0)
    })

})
