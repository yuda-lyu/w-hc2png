import zlib from 'zlib'
import path from 'path'
import util from 'util'
import assert from 'assert/strict'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import { LABEL_IGNORED, makeServerCopy, makeLogs, withConsole, ask, rawAsk, connectable } from './tools/serverCopy.mjs'
import pageOpt from './tools/pageOpt.mjs'
import { failWait } from './tools/pageWait.mjs'


//排程第1531、1538項: 轉圖服務之驗證、來源、本體上限與失敗回覆(埠9040-9044); 以src副本搭配替身w-html2png, 不起瀏覽器
//帳本R31: 請求一律經關卡(w-serv-gate): token、verify於讀本體前驗證, 都未給者放行並於啟動時提示; 失敗回覆一律為{ err, code[, data] }
//帳本R14: 來源由allowedOrigins決定, 不允許者403且不出圖; opt.cors只收origin以外之設定
//帳本R35: 安全相關之鍵給了而無效、存取器拋錯者同步拋錯, 不可變成不驗證或允許任意來源
//帳本R12、R23、R24: 伺服器端之opt.whOpt於起動時取副本(含內層陣列); 請求欄位只讀自有者; 請求之mode無效者視為未給
//帳本R25、R26: 出圖失敗之原文只在伺服器端紀錄; 被忽略之鍵之紀錄有數量與長度上限
//名額、時限與停止見api-WHc2pngServerLimit.test.mjs


let PORT_OPT = 9040
let PORT_GATE = 9041
let PORT_CORS = 9042
let PORT_BODY = 9043
let PORT_FAIL = 9044
let HOST = '127.0.0.1'
let TOKEN = 'zqx-token'
let ORIGIN_A = 'https://a.example'
let ORIGIN_B = 'https://b.example'
let BODY = { opt: { a: 1 } }

let MSG_PUBLIC = '[w-hc2png] no verification is set, anyone who can connect can use this service; set opt.token or opt.verify to require it'
let MSG_TOKEN = 'invalid opt.token: must be a string of 1 to 4096 visible ASCII characters without spaces'
let MSG_VERIFY = 'invalid opt.verify: must be a function'
let MSG_VERIFY_BOTH = 'invalid opt.verify: must not be used together with opt.token'
let MSG_ORIGINS = 'invalid opt.allowedOrigins: must be \'*\' or an array of \'self\' and origins like https://a.b:8080'
let MSG_HOSTS = 'invalid opt.allowedHosts: must be a non-empty array of host names'
let MSG_HOSTS_SELF = 'invalid opt.allowedHosts: must be given when opt.allowedOrigins has \'self\''
let MSG_CORS = 'invalid opt.cors: must be Hapi cors settings without origin, use opt.allowedOrigins'
let MSG_HOST = 'invalid opt.host: must be a valid host of a Hapi server'

let TEXT_OK = '{"b64":"data:image/png;base64, STUB"}'
let TEXT_UNAUTHORIZED = '{"err":"unauthorized","code":"unauthorized"}'
let TEXT_UNDECLARED = '{"err":"forbidden","code":"undeclared"}'
let TEXT_BAD_ORIGIN = '{"err":"forbidden origin","code":"badOrigin"}'
let TEXT_BAD_HOST = '{"err":"forbidden host","code":"badHost"}'
let TEXT_BAD_REQUEST = '{"err":"bad request","code":"badRequest"}'
let TEXT_NOT_FOUND = '{"err":"not found","code":"notFound"}'
let TEXT_TOO_LARGE = '{"err":"payload too large","code":"bodyTooLarge"}'
let TEXT_MEDIA_TYPE = '{"err":"unsupported media type","code":"badMediaType"}'
let TEXT_INVALID_BODY = '{"err":"invalid body: must be an object","code":"invalidBody"}'
let TEXT_INVALID_WHOPT = '{"err":"invalid whOpt: must be a valid JSON5 text","code":"invalidWhOpt"}'
let TEXT_INVALID_OPT = '{"err":"invalid opt: must be an object or a non-empty string of JavaScript code","code":"invalidOpt"}'
let TEXT_NO_CHART = '{"err":"invalid opt: must draw a chart","code":"invalidOpt"}'
let TEXT_DRAW_FAILED = '{"err":"can not generate png","code":"drawFailed"}'


//throwing, 指定鍵之存取器拋錯之物件
function throwing(key, o = {}) {
    return Object.defineProperty(o, key, {
        enumerable: true,
        get() {
            throw new Error('zqx-secret')
        },
    })
}


//withInherited, 於Object.prototype暫時加上keys(不可列舉)執行fn, 使各物件皆有這些繼承而來之屬性; 結束即移除
async function withInherited(keys, fn) {
    for (let k of Object.keys(keys)) {
        Reflect.defineProperty(Object.prototype, k, { value: keys[k], configurable: true, writable: true, enumerable: false })
    }
    try {
        return await fn()
    }
    finally {
        for (let k of Object.keys(keys)) {
            delete Object.prototype[k]
        }
    }
}


//bearer, 帶權杖之標頭
function bearer(token) {
    return { authorization: `Bearer ${token}` }
}


//corsOf, 回覆之CORS標頭
function corsOf(r) {
    return Object.fromEntries(Object.entries(r.headers).filter(([k]) => k.startsWith('access-control-')))
}


//preflight, 預檢請求
function preflight(origin) {
    return {
        method: 'OPTIONS',
        headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,content-type,x-a' },
    }
}


describe(`api-WHc2pngServerGate`, function() {

    let copy = null

    before(async function() {
        copy = await makeServerCopy('api-WHc2pngServerGate')
    })

    after(function() {
        copy.remove()
    })

    beforeEach(function() {
        copy.stub.reset()
        getOptReader.resetWarned() //警告每行程每鍵一次, 使各案互不影響
    })

    //withServer, 起動副本之服務執行fn(server), 結束後放行全部出圖並停止
    async function withServer(o, fn) {
        let server = await copy.startCopy({ host: HOST, ...o })
        try {
            return await fn(server)
        }
        finally {
            copy.stub.release()
            await server.stop()
        }
    }

    //nDraw, 出圖次數
    function nDraw() {
        return copy.stub.jobs().length
    }

    //settingOf, 數值鍵實際生效之值: maxBytes取自路由, 其餘取自服務交給出圖名額與關卡之設定
    function settingOf(server, key) {
        return key === 'maxBytes' ? server.table()[0].settings.payload.maxBytes : copy.settings()[key]
    }

    //gatesOf, 服務宣告之權限表, 如{ 'POST /api': 'login' }
    function gatesOf(server) {
        return Object.fromEntries(server.app.gate.table().map((row) => [`${row.method} ${row.path}`, row.gate]))
    }

    //assertThrows, 斷言起動時同步拋錯且訊息全文相等, 錯誤不含存取器之文字; 誤起動者即停止之
    async function assertThrows(o, message, label) {
        let pm = null
        let thrown = null
        try {
            pm = copy.startCopy({ port: PORT_OPT, host: HOST, ...o })
        }
        catch (err) {
            thrown = err
        }
        if (pm !== null) {
            let s = await pm.catch(() => null)
            if (s !== null) {
                await s.stop()
            }
        }
        assert.ok(thrown instanceof Error, `${label}: expect a synchronous throw`)
        assert.equal(thrown.message, message, label)
        assert.ok(!util.inspect(thrown, { showHidden: true, depth: 5 }).includes('zqx-secret'), `${label}: the error must not contain the text of the accessor`)
    }

    //=== 選項 ===

    //O1(R31): 都未給(含undefined、null)時恰提示一次, 不帶權杖者200; 有funLog者只交給它
    it(`should serve everyone and warn once when neither token nor verify is given `, async function() {
        for (let [label, o] of [['omitted', {}], ['undefined', { token: undefined, verify: undefined }], ['null', { token: null, verify: null }]]) {
            let c1 = await withConsole(() => withServer({ port: PORT_OPT, ...o }, () => ask(PORT_OPT, { body: BODY })))
            assert.deepEqual([c1.r.status, c1.r.text], [200, TEXT_OK], label)
            assert.deepEqual(c1.lines, [`warn: ${MSG_PUBLIC}`, `log: Server running at: http://${HOST}:${PORT_OPT}`], label)

            let logs = makeLogs()
            let c2 = await withConsole(() => withServer({ port: PORT_OPT, ...o, funLog: logs.funLog }, () => ask(PORT_OPT, { body: BODY })))
            assert.equal(c2.r.status, 200, label)
            assert.deepEqual(c2.lines, [`log: Server running at: http://${HOST}:${PORT_OPT}`], label)
            assert.deepEqual(logs.events.map((e) => [e.label, e.safe]), [[MSG_PUBLIC, { reasonCode: 'noVerification' }]], label)
        }
    })

    //O1(R31): 給了token或verify者沒有提示
    it(`should not warn when token or verify is given `, async function() {
        for (let o of [{ token: TOKEN }, { verify: () => true }]) {
            let c = await withConsole(() => withServer({ port: PORT_OPT, ...o }, () => ask(PORT_OPT, { body: BODY, headers: bearer(TOKEN) })))
            assert.equal(c.r.status, 200)
            assert.deepEqual(c.lines, [`log: Server running at: http://${HOST}:${PORT_OPT}`])
        }
    })

    //O2(R35): 給了而無效之安全鍵同步拋錯, 埠未被監聽
    it(`should throw synchronously for invalid token, verify, allowedOrigins and allowedHosts `, async function() {
        let f = () => true
        for (let [label, o, message] of [
            ['token \'\'', { token: '' }, MSG_TOKEN],
            ['token with a space', { token: 'a b' }, MSG_TOKEN],
            ['token 123', { token: 123 }, MSG_TOKEN],
            ['verify text', { verify: 'x' }, MSG_VERIFY],
            ['both', { token: TOKEN, verify: f }, MSG_VERIFY_BOTH],
            ['origins false', { allowedOrigins: false }, MSG_ORIGINS],
            ['origins pattern', { allowedOrigins: ['https://*.a.com'] }, MSG_ORIGINS],
            ['origins [*]', { allowedOrigins: ['*'] }, MSG_ORIGINS],
            ['origins ignore', { allowedOrigins: 'ignore' }, MSG_ORIGINS],
            ['origins null text', { allowedOrigins: ['null'] }, MSG_ORIGINS],
            ['origins file', { allowedOrigins: ['file://x'] }, MSG_ORIGINS],
            ['origins custom scheme, upper case', { allowedOrigins: ['app://X'] }, MSG_ORIGINS],
            ['origins custom scheme with a slash', { allowedOrigins: ['app://x/'] }, MSG_ORIGINS],
            ['origins upper case', { allowedOrigins: ['https://A.example'] }, MSG_ORIGINS],
            ['origins with a path', { allowedOrigins: ['https://a.example/p'] }, MSG_ORIGINS],
            ['origins with a default port', { allowedOrigins: ['https://a.example:443'] }, MSG_ORIGINS],
            ['self without hosts', { allowedOrigins: ['self'] }, MSG_HOSTS_SELF],
            ['hosts []', { allowedHosts: [] }, MSG_HOSTS],
        ]) {
            await assertThrows(o, `createServGate: ${message}`, label)
        }
        assert.equal(await connectable(PORT_OPT), false, 'nothing listens on the port')
    })

    //O2之對照: allowedHosts為所列主機者200, 其餘403; 'self'與allowedHosts並用可起動
    it(`should follow allowedHosts `, async function() {
        await withServer({ port: PORT_OPT, token: TOKEN, allowedHosts: ['h.test'], allowedOrigins: ['self'] }, async () => {
            let r1 = await ask(PORT_OPT, { body: BODY, headers: { ...bearer(TOKEN), host: 'h.test' } })
            assert.deepEqual([r1.status, r1.text], [200, TEXT_OK])
            let r2 = await ask(PORT_OPT, { body: BODY, headers: { ...bearer(TOKEN), host: 'other.test' } })
            assert.deepEqual([r2.status, r2.text], [403, TEXT_BAD_HOST])
            assert.equal(nDraw(), 1)
        })
    })

    //O3(R14): cors只收origin以外之hapi設定, 其餘同步拋錯
    it(`should throw synchronously for a cors that is not hapi cors settings without origin `, async function() {
        for (let [label, cors] of [
            ['true', true],
            ['false', false],
            ['text', 'x'],
            ['[]', []],
            ['{ origin }', { origin: [ORIGIN_A] }],
            ['{ origin: undefined }', { origin: undefined }],
            ['unknown key', { zqx: 1 }],
            ['invalid maxAge', { maxAge: 'x' }],
            ['throwing accessor', throwing('maxAge')],
        ]) {
            await assertThrows({ cors }, MSG_CORS, `cors=${label}`)
        }
        assert.equal(await connectable(PORT_OPT), false, 'nothing listens on the port')
    })

    //O3之對照: 未給、null、空物件與有效之設定照常起動, 並允許任意來源
    it(`should start with an omitted, null, empty or valid cors `, async function() {
        for (let [label, cors, credentials] of [['undefined', undefined, undefined], ['null', null, undefined], ['{}', {}, undefined], ['{ credentials }', { credentials: true }, 'true']]) {
            await withServer({ port: PORT_OPT, token: TOKEN, cors }, async () => {
                let r = await ask(PORT_OPT, { body: BODY, headers: { ...bearer(TOKEN), origin: ORIGIN_A } })
                assert.equal(r.status, 200, `cors=${label}`)
                assert.equal(r.headers['access-control-allow-origin'], ORIGIN_A, `cors=${label}`)
                assert.equal(r.headers['access-control-allow-credentials'], credentials, `cors=${label}`)
            })
        }
    })

    //O3: cors於起動時取副本, 其後改寫所給之物件不影響服務
    it(`should use the cors settings given at start even if the object is changed later `, async function() {
        let cors = { credentials: true }
        let pm = copy.startCopy({ port: PORT_OPT, host: HOST, token: TOKEN, cors })
        cors.credentials = false
        let server = await pm
        try {
            let r = await ask(PORT_OPT, { body: BODY, headers: { ...bearer(TOKEN), origin: ORIGIN_A } })
            assert.equal(r.headers['access-control-allow-credentials'], 'true')
        }
        finally {
            await server.stop()
        }
        assert.deepEqual(cors, { credentials: false }, 'the given object is not modified')
    })

    //O4(R35): 安全鍵之存取器拋錯者同步拋錯, 不當成未給
    it(`should throw synchronously when the accessor of a security option throws `, async function() {
        for (let [key, message] of [['token', MSG_TOKEN], ['verify', MSG_VERIFY], ['allowedOrigins', MSG_ORIGINS], ['allowedHosts', MSG_HOSTS], ['cors', MSG_CORS]]) {
            let o = throwing(key, { port: PORT_OPT, host: HOST })
            let thrown = null
            let pm = null
            try {
                pm = copy.startCopy(o)
            }
            catch (err) {
                thrown = err
            }
            if (pm !== null) {
                await (await pm).stop()
            }
            assert.ok(thrown instanceof Error, `${key}: expect a synchronous throw`)
            assert.equal(thrown.message, message, key)
            assert.ok(!util.inspect(thrown, { showHidden: true, depth: 5 }).includes('zqx-secret'), key)
        }
        assert.equal(await connectable(PORT_OPT), false, 'nothing listens on the port')
    })

    //O5(R23、R32): 數值鍵給了而無效取預設, debug時各提示一次且只含固定文字
    it(`should use the default of a numeric option that is invalid and warn once when debug is true `, async function() {
        let INT31 = 'an integer from 1 to 2147483647'
        for (let [key, zero, desc, def] of [
            ['maxBytes', 0, INT31, 10485760],
            ['maxConcurrent', 0, 'an integer from 1 to 4294967295', 2],
            ['maxQueue', -1, 'an integer from 0 to 4294967295', 50],
            ['queueTimeoutMs', 0, INT31, 60000],
            ['checkTimeoutMs', 0, INT31, 10000],
        ]) {
            for (let v of [zero, 1.5, 'x', {}, Infinity]) {
                getOptReader.resetWarned()
                let logs = makeLogs()
                await withServer({ port: PORT_OPT, token: TOKEN, debug: true, funLog: logs.funLog, [key]: v }, (server) => {
                    assert.equal(settingOf(server, key), def, `${key}=${util.inspect(v)}`)
                })
                assert.deepEqual(logs.events.map((e) => e.label), [`[w-hc2png WHc2pngServer] invalid opt.${key}: must be ${desc}, using default ${def}`], `${key}=${util.inspect(v)}`)
            }
        }
    })

    //O5(R23): 數值鍵之上下界: 恰為界者照用而沒有提示, 超過上界者取預設並提示
    it(`should accept the bounds of a numeric option and refuse what is above `, async function() {
        let INT31 = 2147483647
        let UINT32 = 4294967295
        for (let [key, min, max, def] of [
            ['maxBytes', 1, INT31, 10485760],
            ['maxConcurrent', 1, UINT32, 2],
            ['maxQueue', 0, UINT32, 50],
            ['queueTimeoutMs', 1, INT31, 60000],
            ['checkTimeoutMs', 1, INT31, 10000],
        ]) {
            for (let [v, n] of [[min, 0], [max, 0], [max + 1, 1]]) {
                getOptReader.resetWarned()
                let logs = makeLogs()
                await withServer({ port: PORT_OPT, token: TOKEN, debug: true, funLog: logs.funLog, [key]: v }, (server) => {
                    assert.equal(settingOf(server, key), n === 0 ? v : def, `${key}=${v}`)
                })
                assert.equal(logs.events.length, n, `${key}=${v}`)
            }
        }
    })

    //O5(R23): 非數值之寬鬆鍵無效時同樣取預設並提示
    it(`should use the default of logDetail and funLog when they are invalid `, async function() {
        let logs = makeLogs()
        await withServer({ port: PORT_OPT, token: TOKEN, debug: true, funLog: logs.funLog, logDetail: 'x' }, () => {})
        assert.deepEqual(logs.events.map((e) => e.label), ['[w-hc2png WHc2pngServer] invalid opt.logDetail: must be a boolean, using default false'])
        let c = await withConsole(() => withServer({ port: PORT_OPT, token: TOKEN, debug: true, funLog: 'x' }, () => {}))
        assert.deepEqual(c.lines, [
            'warn: [w-hc2png WHc2pngServer] invalid opt.funLog: must be a function, using default console',
            `log: Server running at: http://${HOST}:${PORT_OPT}`,
        ])
    })

    //O5(R32): 無效之名額設定實際生效者為預設2與50: 53個請求中2個出圖、50個等候、1個立即503
    it(`should run 2 drawings and keep 50 waiting when the limits are invalid `, async function() {
        copy.stub.hold()
        let logs = makeLogs()
        await withServer({ port: PORT_OPT, token: TOKEN, funLog: logs.funLog, maxConcurrent: 'x', maxQueue: 'x', queueTimeoutMs: 'x' }, async () => {
            let pms = []
            for (let i = 0; i < 53; i++) {
                pms.push(ask(PORT_OPT, { body: { ...BODY, whOpt: { zqx: i } }, headers: bearer(TOKEN) }))
            }
            await logs.entered(53)
            await logs.wait('busy')
            assert.equal(nDraw(), 2)
            copy.stub.release()
            let rs = await Promise.all(pms)
            assert.equal(rs.filter((r) => r.status === 200).length, 52)
            assert.equal(rs.filter((r) => r.status === 503).length, 1)
            assert.equal(copy.stub.st.peak, 2)
        })
        assert.deepEqual(logs.kinds(), ['busy'])
    })

    //O5之對照(R23): 數字字串照用
    it(`should accept numeric strings `, async function() {
        await withServer({ port: PORT_OPT, token: TOKEN, maxBytes: '1000' }, (server) => {
            assert.equal(server.table()[0].settings.payload.maxBytes, 1000)
        })
        let body = { ...BODY, whOpt: { zqx: 1 } }
        let send = () => ask(PORT_OPT, { body, headers: bearer(TOKEN) })
        let codeOf = (r) => [r.status, JSON.parse(r.text).code]

        //名額與等候數: 等候時限用預設, 使第三個請求何時到達皆不影響結果
        copy.stub.hold()
        let logs = makeLogs()
        await withServer({ port: PORT_OPT, token: TOKEN, funLog: logs.funLog, maxConcurrent: '1', maxQueue: '1' }, async () => {
            let p1 = send()
            await logs.entered(1)
            let p2 = send()
            await logs.entered(2)
            assert.deepEqual(codeOf(await send()), [503, 'busy'])
            assert.equal(nDraw(), 1)
            copy.stub.release()
            assert.deepEqual([(await p1).status, (await p2).status], [200, 200])
        })

        //等候時限
        copy.stub.reset()
        copy.stub.hold()
        await withServer({ port: PORT_OPT, token: TOKEN, funLog: () => {}, maxConcurrent: '1', queueTimeoutMs: '50' }, async () => {
            let p1 = send()
            await copy.stub.started(1)
            assert.deepEqual(codeOf(await send()), [503, 'queueTimeout'])
            assert.equal(nDraw(), 1)
            copy.stub.release()
            assert.equal((await p1).status, 200)
        })
    })

    //O6(R14、R35): 清單變數未定義者拒絕起動, 不可變成允許任意來源; null與沒有該鍵者取'*'
    it(`should throw synchronously when allowedOrigins is given as undefined `, async function() {
        await assertThrows({ allowedOrigins: undefined }, MSG_ORIGINS, 'own undefined')
        let o = Object.defineProperty({}, 'allowedOrigins', { enumerable: true, get: () => undefined })
        let thrown = null
        try {
            await (await copy.startCopy(Object.defineProperties({ port: PORT_OPT, host: HOST }, Object.getOwnPropertyDescriptors(o)))).stop()
        }
        catch (err) {
            thrown = err
        }
        assert.ok(thrown instanceof Error, 'accessor returning undefined: expect a throw')
        assert.equal(thrown.message, MSG_ORIGINS)
        assert.equal(await connectable(PORT_OPT), false, 'nothing listens on the port')
        for (let more of [{}, { allowedOrigins: null }]) {
            await withServer({ port: PORT_OPT, token: TOKEN, ...more }, async () => {
                let r = await ask(PORT_OPT, { body: BODY, headers: { ...bearer(TOKEN), origin: ORIGIN_A } })
                assert.deepEqual([r.status, r.headers['access-control-allow-origin']], [200, ORIGIN_A])
            })
        }
    })

    //S1(R29): host不合者以固定訊息reject, 只提opt.host, 不含所給之值
    it(`should reject a fixed message that only names opt.host when the host is invalid `, async function() {
        let err = await copy.startCopy({ port: PORT_OPT, host: 'zqx secret', token: TOKEN }).then(() => null, (e) => e)
        assert.ok(err instanceof Error)
        assert.equal(err.message, MSG_HOST)
        assert.ok(!util.inspect(err, { showHidden: true, depth: 5 }).includes('zqx secret'))
    })

    //=== 驗證 ===

    //G1(R31, D6): 實際路由與宣告之權限表逐條相同
    it(`should declare every route in the table of the gate `, async function() {
        await withServer({ port: PORT_GATE, token: TOKEN }, (server) => {
            assert.deepEqual(gatesOf(server), { 'POST /api': 'login' })
            assert.deepEqual(server.table().map((r) => `${r.method.toUpperCase()} ${r.path}`), ['POST /api'])
            assert.deepEqual(Object.keys(server.app.gate), ['route', 'table'])
        })
    })

    //G2(R31, D3、D6): 表內每條非公開路由沒有權杖者401且不出圖; 不等本體送完
    it(`should refuse every non-public route without a token before reading the body `, async function() {
        await withServer({ port: PORT_GATE, token: TOKEN, maxBytes: 1000 }, async (server) => {
            let rows = Object.entries(gatesOf(server)).filter(([, gate]) => gate !== 'public')
            assert.equal(rows.length, 1)
            for (let [name] of rows) {
                let [method, target] = name.split(' ')
                let r = await ask(PORT_GATE, { method, target, body: BODY })
                assert.deepEqual([r.status, r.text], [401, TEXT_UNAUTHORIZED], name)

                //宣告之長度大於上限而不送本體: 仍為401(不是413), 且不等本體
                let r2 = await rawAsk(PORT_GATE, `${method} ${target} HTTP/1.1\r\nHost: h\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: 5000\r\n\r\n`)
                assert.deepEqual([r2.status, r2.text, r2.byServer], [401, TEXT_UNAUTHORIZED, true], name)
            }
            assert.equal(nDraw(), 0)
        })
    })

    //G3(R31, D1): verify恰為true才通過; 主控台紀錄不含例外文字
    it(`should pass only when verify gives exactly true `, async function() {
        for (let [label, verify] of [['true', () => true], ['resolve true', async () => true]]) {
            await withServer({ port: PORT_GATE, verify }, async () => {
                let r = await ask(PORT_GATE, { body: BODY })
                assert.deepEqual([r.status, r.text], [200, TEXT_OK], label)
            })
        }
        copy.stub.reset()
        for (let [label, verify, nLine] of [
            ['false', () => false, 0],
            ['1', () => 1, 1],
            ['\'true\'', () => 'true', 1],
            ['object', () => ({ err: 'x' }), 1],
            ['undefined', () => undefined, 1],
            ['throw', () => {
                throw new Error('zqx-secret')
            }, 1],
            ['reject', () => Promise.reject(new Error('zqx-secret')), 1],
            ['never', () => new Promise(() => {}), 1],
        ]) {
            let c = await withConsole(() => withServer({ port: PORT_GATE, verify, checkTimeoutMs: 50 }, () => ask(PORT_GATE, { body: BODY })))
            assert.deepEqual([c.r.status, c.r.text], [401, TEXT_UNAUTHORIZED], label)
            let errs = c.lines.filter((s) => s.startsWith('error: '))
            assert.equal(errs.length, nLine, label)
            assert.ok(errs.every((s) => s.includes('kind: \'unauthorized\'')), label)
            assert.ok(!c.lines.join('\n').includes('zqx-secret'), label)
        }
        assert.equal(nDraw(), 0)
    })

    //G3: verify所收之引數: 權杖、方法、路徑與請求物件, 此時本體尚未讀取
    it(`should call verify with the token, method and path before the body is read `, async function() {
        let args = []
        let verify = (arg) => {
            args.push({ keys: Object.keys(arg), token: arg.token, method: arg.method, path: arg.path, payload: arg.req.payload })
            return arg.token === TOKEN
        }
        await withServer({ port: PORT_GATE, verify }, async () => {
            assert.equal((await ask(PORT_GATE, { body: BODY, headers: bearer(TOKEN) })).status, 200)
            assert.equal((await ask(PORT_GATE, { body: BODY })).status, 401)
        })
        let same = { keys: ['token', 'method', 'path', 'req'], method: 'POST', path: '/api', payload: undefined }
        assert.deepEqual(args, [{ ...same, token: TOKEN }, { ...same, token: '' }])
    })

    //G4(R31): 權杖錯401, 權杖對200; 成功之本文與內容型別; 有被忽略之鍵者於最外層列出
    it(`should serve a request with the right token `, async function() {
        await withServer({ port: PORT_GATE, token: TOKEN }, async () => {
            let r1 = await ask(PORT_GATE, { body: BODY, headers: bearer('zqx-other') })
            assert.deepEqual([r1.status, r1.text], [401, TEXT_UNAUTHORIZED])
            assert.equal(nDraw(), 0)
            let r2 = await ask(PORT_GATE, { body: BODY, headers: bearer(TOKEN) })
            assert.deepEqual([r2.status, r2.headers['content-type'], r2.text], [200, 'application/json; charset=utf-8', TEXT_OK])
            let { r: r3 } = await withConsole(() => ask(PORT_GATE, { body: { ...BODY, whOpt: { retry: 1 } }, headers: bearer(TOKEN) }))
            assert.deepEqual([r3.status, r3.text], [200, '{"b64":"data:image/png;base64, STUB","ignoredWhOpt":["retry"]}'])
        })
    })

    //G5(R31, D2): 啟動後直接加入之路由一律403, 經server.app.gate.route加入者可用
    it(`should refuse a route that is not added by the gate `, async function() {
        await withServer({ port: PORT_GATE, token: TOKEN }, async (server) => {
            server.route({ method: 'GET', path: '/raw', handler: () => 'zqx' })
            server.app.gate.route({ method: 'GET', path: '/open', gate: 'public', handler: () => 'zqx-open' })
            let r1 = await ask(PORT_GATE, { method: 'GET', target: '/raw' })
            assert.deepEqual([r1.status, r1.text], [403, TEXT_UNDECLARED])
            let r2 = await ask(PORT_GATE, { method: 'GET', target: '/open' })
            assert.deepEqual([r2.status, r2.text], [200, 'zqx-open'])
        })
    })

    //=== 來源 ===

    //C1(R14): 預設允許任意來源; []不允許任何帶Origin者; 清單只允許所列者; 不允許者不出圖; 預檢同此
    it(`should refuse an origin that is not allowed without drawing `, async function() {
        for (let [label, o, okA, okB] of [
            ['default', {}, true, true],
            ['*', { allowedOrigins: '*' }, true, true],
            ['[]', { allowedOrigins: [] }, false, false],
            ['list', { allowedOrigins: [ORIGIN_A] }, true, false],
        ]) {
            await withServer({ port: PORT_CORS, token: TOKEN, ...o }, async () => {
                for (let [origin, ok] of [[ORIGIN_A, okA], [ORIGIN_B, okB]]) {
                    copy.stub.reset()
                    let r = await ask(PORT_CORS, { body: BODY, headers: { ...bearer(TOKEN), origin } })
                    assert.deepEqual([r.status, r.text], ok ? [200, TEXT_OK] : [403, TEXT_BAD_ORIGIN], `${label}, ${origin}`)
                    assert.equal(r.headers['access-control-allow-origin'], ok ? origin : undefined, `${label}, ${origin}`)
                    assert.equal(nDraw(), ok ? 1 : 0, `${label}, ${origin}`)
                    let p = await ask(PORT_CORS, preflight(origin))
                    assert.equal(p.status, ok ? 200 : 403, `${label}, preflight of ${origin}`)
                }
                let r = await ask(PORT_CORS, { body: BODY, headers: bearer(TOKEN) })
                assert.equal(r.status, 200, `${label}, no origin`)
            })
        }
    })

    //C1(R14): 桌面或行動殼層之自訂協定來源可列入, 只允許逐字相同者; 沒有來源之頁面(Origin為null)與未列者403
    it(`should allow a listed origin of a custom scheme `, async function() {
        for (let v of ['app://x', 'capacitor://localhost', 'app://x:8080']) {
            await withServer({ port: PORT_CORS, token: TOKEN, allowedOrigins: [ORIGIN_A, v] }, async () => {
                for (let [origin, ok] of [[v, true], [ORIGIN_A, true], ['app://y', false], ['null', false]]) {
                    let r = await ask(PORT_CORS, { body: BODY, headers: { ...bearer(TOKEN), origin } })
                    assert.deepEqual([r.status, r.text], ok ? [200, TEXT_OK] : [403, TEXT_BAD_ORIGIN], `${v}, ${origin}`)
                    assert.equal(r.headers['access-control-allow-origin'], ok ? origin : undefined, `${v}, ${origin}`)
                }
            })
        }
    })

    //C2(R14): origin以外之設定之效果與改前相同(預檢與出圖回覆)
    it(`should keep the effect of the other cors settings `, async function() {
        let cors = { credentials: true, maxAge: 600, additionalHeaders: ['x-a'], additionalExposedHeaders: ['x-b'] }
        for (let more of [{}, { allowedOrigins: [ORIGIN_A] }]) {
            await withServer({ port: PORT_CORS, token: TOKEN, cors, ...more }, async () => {
                let p = await ask(PORT_CORS, preflight(ORIGIN_A))
                assert.equal(p.status, 200)
                assert.deepEqual(corsOf(p), {
                    'access-control-allow-origin': ORIGIN_A,
                    'access-control-allow-methods': 'POST',
                    'access-control-allow-headers': 'Accept,Authorization,Content-Type,If-None-Match,x-a',
                    'access-control-max-age': '600',
                    'access-control-allow-credentials': 'true',
                    'access-control-expose-headers': 'WWW-Authenticate,Server-Authorization,x-b',
                })
                let r = await ask(PORT_CORS, { body: BODY, headers: { ...bearer(TOKEN), origin: ORIGIN_A } })
                assert.equal(r.status, 200)
                assert.deepEqual(corsOf(r), {
                    'access-control-allow-origin': ORIGIN_A,
                    'access-control-allow-credentials': 'true',
                    'access-control-expose-headers': 'WWW-Authenticate,Server-Authorization,x-b',
                })
            })
        }
    })

    //=== 本體 ===

    //B1(R31, D3): 恰為上限者200, 多1位元組者413; 壓縮後很小而解壓後超過者亦413
    it(`should refuse a body larger than maxBytes `, async function() {
        let bodyOf = (n) => {
            let text = JSON.stringify({ opt: { a: '' } })
            return JSON.stringify({ opt: { a: 'x'.repeat(n - text.length) } })
        }
        await withServer({ port: PORT_BODY, token: TOKEN, maxBytes: 1000 }, async () => {
            assert.equal(bodyOf(1000).length, 1000, 'premise')
            let r1 = await ask(PORT_BODY, { body: bodyOf(1000), headers: bearer(TOKEN) })
            assert.deepEqual([r1.status, r1.text], [200, TEXT_OK])
            let r2 = await ask(PORT_BODY, { body: bodyOf(1001), headers: bearer(TOKEN) })
            assert.deepEqual([r2.status, r2.text], [413, TEXT_TOO_LARGE])
            let gz = zlib.gzipSync(bodyOf(3000))
            assert.ok(gz.length < 1000, 'premise: the compressed body is small')
            let r3 = await ask(PORT_BODY, { body: gz, headers: { ...bearer(TOKEN), 'content-encoding': 'gzip' } })
            assert.deepEqual([r3.status, r3.text], [413, TEXT_TOO_LARGE])
            assert.equal(nDraw(), 1)
        })
    })

    //B1b(由w-serv-gate 1.0.2提供): 請求本體之後還有不合語法之內容者, 回400而服務照常
    it(`should reply 400 and go on serving when the body is followed by content that is not legal `, async function() {
        let errs = []
        let onErr = (e) => errs.push(String(e))
        process.on('unhandledRejection', onErr)
        try {
            await withServer({ port: PORT_BODY, token: TOKEN, funLog: () => {} }, async () => {
                //字元數少於位元組數, 即本體之後還有內容
                for (let body of ['{"opt":"中文內容"', '{"opt":{"a":"中文"}}']) {
                    for (let i = 0; i < 5; i++) {
                        let r = await rawAsk(PORT_BODY, `POST /api HTTP/1.1\r\nHost: h\r\nConnection: close\r\nAuthorization: Bearer ${TOKEN}\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\n\r\n${Buffer.from(body).toString('latin1')}\r\n\r\n`)
                        assert.deepEqual([r.status, r.text], [400, TEXT_BAD_REQUEST], body)
                    }
                }
                let r = await ask(PORT_BODY, { body: BODY, headers: bearer(TOKEN) })
                assert.deepEqual([r.status, r.text], [200, TEXT_OK])
            })
            await new Promise((resolve) => setImmediate(resolve)) //未處理之拒絕於該輪結束時才通知
        }
        finally {
            process.off('unhandledRejection', onErr)
        }
        assert.deepEqual(errs, [])
    })

    //B2: maxBytes未給時為10485760
    it(`should limit the body to 10485760 bytes by default `, async function() {
        await withServer({ port: PORT_BODY, token: TOKEN }, (server) => {
            assert.equal(server.table()[0].settings.payload.maxBytes, 10485760)
        })
    })

    //B3(R31, D5): 由hapi產生之失敗同為固定形狀
    it(`should reply the same shape for failures found by hapi `, async function() {
        await withServer({ port: PORT_BODY, token: TOKEN }, async () => {
            for (let [label, q, status, text] of [
                ['bad JSON', { body: '{"zqx' }, 400, TEXT_BAD_REQUEST],
                ['media type', { body: '<a/>', headers: { 'content-type': 'application/xml' } }, 415, TEXT_MEDIA_TYPE],
                ['unknown path', { target: '/zqx', body: BODY }, 404, TEXT_NOT_FOUND],
                ['GET', { method: 'GET' }, 404, TEXT_NOT_FOUND],
            ]) {
                let r = await ask(PORT_BODY, { ...q, headers: { ...bearer(TOKEN), ...q.headers } })
                assert.deepEqual([r.status, r.text], [status, text], label)
            }
            assert.equal(nDraw(), 0)
        })
    })

    //B4(R28之精神): 本體不是物件者400, 不繪成空白圖; 空物件(全部採預設出圖)、表單與multipart之物件照用
    it(`should refuse a body that is not an object `, async function() {
        await withServer({ port: PORT_BODY, token: TOKEN }, async () => {
            for (let [label, q] of [
                ['array', { body: '[1]' }],
                ['null', { body: 'null' }],
                ['text', { body: 'zqx', headers: { 'content-type': 'text/plain' } }],
                ['no body', {}],
            ]) {
                let r = await ask(PORT_BODY, { ...q, headers: { ...bearer(TOKEN), ...q.headers } })
                assert.deepEqual([r.status, r.text], [400, TEXT_INVALID_BODY], label)
            }
            assert.equal(nDraw(), 0)
            for (let [label, type, body] of [
                ['form', 'application/x-www-form-urlencoded', 'opt=zqx'],
                ['multipart', 'multipart/form-data; boundary=B', '--B\r\ncontent-disposition: form-data; name="opt"\r\n\r\nzqx\r\n--B--\r\n'],
            ]) {
                let r = await ask(PORT_BODY, { body, headers: { ...bearer(TOKEN), 'content-type': type } })
                assert.deepEqual([r.status, r.text], [200, TEXT_OK], label)
            }
            assert.deepEqual(copy.stub.jobs().map((job) => job.whOpt.execJsPost[0].includes('zqx')), [true, true])
            let r = await ask(PORT_BODY, { body: '{}', headers: bearer(TOKEN) })
            assert.deepEqual([r.status, r.text], [200, TEXT_OK], 'empty object')
            assert.equal(pageOpt(copy.stub.jobs()[2].whOpt).json, '{}')
        })
    })

    //B5(D3、D5): 損壞之壓縮本體、以chunked送出過大之本體; 其後之請求照常
    it(`should handle a broken or oversized body sent by a raw socket and keep serving `, async function() {
        let head = `POST /api HTTP/1.1\r\nHost: h\r\nConnection: close\r\nAuthorization: Bearer ${TOKEN}\r\n`
        let chunked = (type, body) => `${head}Content-Type: ${type}\r\nTransfer-Encoding: chunked\r\n\r\n${body.length.toString(16)}\r\n${body}\r\n0\r\n\r\n`
        let big = 'a'.repeat(3000)
        await withServer({ port: PORT_BODY, token: TOKEN, maxBytes: 1000 }, async () => {
            for (let [label, text, status, reply] of [
                ['broken gzip', `${head}Content-Type: application/json\r\nContent-Encoding: gzip\r\nContent-Length: 15\r\n\r\n{"opt":{"a":1}}`, 400, TEXT_BAD_REQUEST],
                ['chunked multipart', chunked('multipart/form-data; boundary=B', `--B\r\ncontent-disposition: form-data; name="opt"\r\n\r\n${big}\r\n--B--\r\n`), 400, TEXT_BAD_REQUEST],
                ['chunked JSON', chunked('application/json', `{"opt":"${big}"}`), 0, ''],
                ['chunked form', chunked('application/x-www-form-urlencoded', `opt=${big}`), 0, ''],
            ]) {
                let r = await rawAsk(PORT_BODY, text)
                assert.deepEqual([r.status, r.text, r.byServer], [status, reply, true], label)
                assert.equal(nDraw(), 0, label)
            }
            assert.equal((await ask(PORT_BODY, { body: BODY, headers: bearer(TOKEN) })).status, 200)
        })
    })

    //B7(R31): Cookie標頭不合先於驗證; Host標頭不合者403
    it(`should refuse a malformed cookie or host header before verifying `, async function() {
        let body = JSON.stringify(BODY)
        let text = (host, more) => `POST /api HTTP/1.1\r\nHost: ${host}\r\n${more}Connection: close\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\n\r\n${body}`
        let auth = `Authorization: Bearer ${TOKEN}\r\n`
        for (let [label, o, host, more, status, reply] of [
            ['cookie, public', {}, 'h', 'Cookie: a="x\r\n', 400, TEXT_BAD_REQUEST],
            ['cookie, right token', { token: TOKEN }, 'h', `${auth}Cookie: a="x\r\n`, 400, TEXT_BAD_REQUEST],
            ['cookie, no token', { token: TOKEN }, 'h', 'Cookie: a="x\r\n', 400, TEXT_BAD_REQUEST],
            ['host a/b', { token: TOKEN }, 'a/b', auth, 403, TEXT_BAD_HOST],
            ['two hosts', { token: TOKEN }, 'h', `${auth}Host: h2\r\n`, 403, TEXT_BAD_HOST],
        ]) {
            let { r } = await withConsole(() => withServer({ port: PORT_BODY, ...o }, () => rawAsk(PORT_BODY, text(host, more))))
            assert.deepEqual([r.status, r.text], [status, reply], label)
            assert.equal(nDraw(), 0, label)
        }
    })

    //=== 轉交出圖 ===

    //R12、R24、R25(對照): 請求之尺寸、opt與白名單鍵原樣交給出圖, whOpt以物件或JSON5文字給予皆同; 以伺服器端之設定為底, 未給mode者為alive
    it(`should give the sizes, the opt and the allowed whOpt keys of a request to the drawing `, async function() {
        let last = () => copy.stub.jobs().at(-1).args
        await withServer({ port: PORT_FAIL, token: TOKEN, whOpt: { fdErr: 'zqx-err', stylesHead: ['base'] } }, async () => {
            for (let [label, whOpt, mode] of [
                ['object', { mode: 'single', scriptsHead: ['req'] }, 'single'],
                ['JSON5 text', '{ mode: \'single\', scriptsHead: [\'req\'], }', 'single'],
                ['no mode', { scriptsHead: ['req'] }, 'alive'],
            ]) {
                let r = await ask(PORT_FAIL, { body: { width: 60, height: 50, scale: 2, opt: { zqx: 1 }, whOpt }, headers: bearer(TOKEN) })
                assert.deepEqual([r.status, r.text], [200, TEXT_OK], label)
                let [width, height, scale, , o] = last()
                assert.deepEqual([width, height, scale], [60, 50, 2], label)
                assert.deepEqual([o.mode, o.scriptsHead, o.stylesHead, o.fdErr], [mode, ['req'], ['base'], path.resolve('zqx-err')], label)
                assert.equal(pageOpt(o).json, '{"zqx":1}', label)
            }
            assert.equal((await ask(PORT_FAIL, { body: BODY, headers: bearer(TOKEN) })).status, 200)
            assert.deepEqual(last().slice(0, 3), [700, 400, 3], 'the defaults of WHc2png')
        })
    })

    //R38: whOpt之fdHtml、fdErr、executablePath為相對路徑者於建立當下轉為絕對, 未給之兩個資料夾亦然; 絕對路徑與無效之值原樣交給出圖; 使用端之物件不變
    //  建立後切換工作目錄之實際落點見api-WHc2pngServerCwd.test.mjs
    it(`should give absolute paths of the server-side whOpt to the drawing `, async function() {
        let def = path.resolve('_convertTemp')
        let abs = `${path.resolve('test').replaceAll('\\', '/')}/x/../y`
        for (let [label, whOpt, expect] of [
            ['whOpt not given', undefined, [def, def, undefined]],
            ['not given', {}, [def, def, undefined]],
            ['null', { fdHtml: null, fdErr: null, executablePath: null }, [def, def, null]],
            ['relative', { fdHtml: './zqx-a', fdErr: 'zqx-b/../zqx-c', executablePath: 'zqx.exe' }, ['zqx-a', 'zqx-c', 'zqx.exe'].map((v) => path.resolve(v))],
            ['absolute', { fdHtml: abs, fdErr: abs, executablePath: abs }, [abs, abs, abs]],
            ['not a text', { fdHtml: 5, fdErr: {}, executablePath: [] }, [5, {}, []]],
            ['\'\'', { fdHtml: '', fdErr: '', executablePath: '' }, ['', '', '']],
            ['blank', { fdHtml: ' ', fdErr: ' ', executablePath: ' ' }, [' ', ' ', ' ']],
        ]) {
            let given = structuredClone(whOpt)
            await withServer({ port: PORT_FAIL, token: TOKEN, whOpt }, async () => {
                assert.equal((await ask(PORT_FAIL, { body: BODY, headers: bearer(TOKEN) })).status, 200, label)
            })
            let o = copy.stub.jobs().at(-1).args[4]
            assert.deepEqual([o.fdHtml, o.fdErr, o.executablePath], expect, label)
            assert.deepEqual(whOpt, given, `${label}: the given object is not modified`)
        }
    })

    //R12: 請求之mode恰為'single'或'alive'才採用, 其餘視為未給而用伺服器端之設定; 伺服器端未給或無效者為'alive'
    it(`should use the mode of a request only when it is single or alive `, async function() {
        for (let [label, whOpt, def] of [
            ['omitted', undefined, 'alive'],
            ['alive', { mode: 'alive' }, 'alive'],
            ['single', { mode: 'single' }, 'single'],
            ['null', { mode: null }, 'alive'],
            ['\'\'', { mode: '' }, 'alive'],
            ['text', { mode: 'zqx' }, 'alive'],
        ]) {
            await withServer({ port: PORT_FAIL, token: TOKEN, whOpt }, async () => {
                for (let [mode, expect] of [
                    [undefined, def],
                    ['single', 'single'],
                    ['alive', 'alive'],
                    ['', def],
                    [null, def],
                    [5, def],
                    [true, def],
                    [['single'], def],
                    [' alive ', def],
                    ['ALIVE', def],
                    ['Single', def],
                    ['zqx', def],
                ]) {
                    let r = await ask(PORT_FAIL, { body: { ...BODY, whOpt: { mode } }, headers: bearer(TOKEN) })
                    assert.deepEqual([r.status, r.text], [200, TEXT_OK], label)
                    assert.equal(copy.stub.jobs().at(-1).whOpt.mode, expect, `server ${label}, request ${util.inspect(mode)}`)
                }
            })
        }
    })

    //R23: 伺服器端之whOpt於起動時取副本: 起動後改寫所給之物件與其內層陣列(改值、增刪元素、刪除鍵、補上原本沒有之鍵)皆不影響服務, 亦不改寫所給之物件
    it(`should use the whOpt given at start even if it or its arrays are changed later `, async function() {
        let keys = ['stylesHead', 'scriptsHead', 'execJsHead', 'execJsPost']
        let url = new URL('https://a.example/a.css')
        let onTrace = () => {}
        for (let key of keys) {
            let last = async () => {
                assert.equal((await ask(PORT_FAIL, { body: BODY, headers: bearer(TOKEN) })).status, 200)
                let o = copy.stub.jobs().at(-1).whOpt
                return Object.fromEntries(keys.map((k) => [k, (o[k] || []).filter((v) => `${v}`.startsWith('zqx'))]))
            }
            let none = Object.fromEntries(keys.map((k) => [k, []]))
            let whOpt = { [key]: ['zqx1', 'zqx2'], fdErr: 'zqx-err' }
            await withServer({ port: PORT_FAIL, token: TOKEN, whOpt }, async () => {
                assert.deepEqual(await last(), { ...none, [key]: ['zqx1', 'zqx2'] }, key)
                whOpt[key][0] = 'zqx3'
                assert.deepEqual(await last(), { ...none, [key]: ['zqx1', 'zqx2'] }, `${key}: an item is changed`)
                whOpt[key].push('zqx4')
                assert.deepEqual(await last(), { ...none, [key]: ['zqx1', 'zqx2'] }, `${key}: an item is added`)
                whOpt[key].length = 0
                assert.deepEqual(await last(), { ...none, [key]: ['zqx1', 'zqx2'] }, `${key}: the items are removed`)
                delete whOpt[key]
                assert.deepEqual(await last(), { ...none, [key]: ['zqx1', 'zqx2'] }, `${key}: the key is removed`)
                for (let k of keys) {
                    whOpt[k] = ['zqx5']
                }
                assert.deepEqual(await last(), { ...none, [key]: ['zqx1', 'zqx2'] }, `${key}: all keys are given later`)
                assert.deepEqual(Object.keys(whOpt).sort(), [...keys, 'fdErr'].sort(), 'the given object has only what the user gave')
            })
        }
        class Link { //值存於私有欄位者, 複製後即無法讀取
            #url = 'https://a.example/b.css'
            toString() {
                return this.#url
            }
        }
        let link = new Link()
        await withServer({ port: PORT_FAIL, token: TOKEN, whOpt: { stylesHead: [url, link], onTrace } }, async () => {
            assert.equal((await ask(PORT_FAIL, { body: BODY, headers: bearer(TOKEN) })).status, 200)
            let o = copy.stub.jobs().at(-1).whOpt
            assert.ok(o.stylesHead[0] === url && o.stylesHead[1] === link && o.onTrace === onTrace, 'an instance of a class and a function are used as given')
        })
    })

    //R24、R23: 請求本體與伺服器端whOpt只讀自有之欄位, 繼承而來者視為未給
    it(`should read only own fields of a request and of whOpt `, async function() {
        await withServer({ port: PORT_FAIL, token: TOKEN }, async () => {
            let r = await withInherited({ width: 60, height: 50, scale: 2, opt: { zqx: 1 }, whOpt: { mode: 'single' } }, () => ask(PORT_FAIL, { body: '{}', headers: bearer(TOKEN) }))
            assert.deepEqual([r.status, r.text], [200, TEXT_OK])
            let [width, height, scale, , o] = copy.stub.jobs().at(-1).args
            assert.deepEqual([width, height, scale, o.mode, pageOpt(o).json], [700, 400, 3, 'alive', '{}'])
        })
        let pm = null
        await withInherited({ mode: 'single', timeout: 1234 }, () => {
            pm = copy.startCopy({
                port: PORT_FAIL,
                host: HOST,
                whOpt: {},
                get token() { //於讀完whOpt之後、建立Hapi伺服器之前讀取: 在此移除, 使Hapi不受影響
                    assert.deepEqual([{}.mode, {}.timeout], ['single', 1234], 'premise: both are inherited while whOpt is read')
                    delete Object.prototype.mode
                    delete Object.prototype.timeout
                    return TOKEN
                },
            })
        })
        let server = await pm
        try {
            assert.equal((await ask(PORT_FAIL, { body: BODY, headers: bearer(TOKEN) })).status, 200)
            let { mode, timeout } = copy.stub.jobs().at(-1).whOpt
            assert.deepEqual([mode, timeout], ['alive', 60000])
        }
        finally {
            await server.stop()
        }
    })

    //=== 失敗 ===

    //F1(R25、R28): opt無效者400; 被忽略之鍵放data, 不在最外層; 沒有funLog時主控台沒有失敗之紀錄
    it(`should reply 400 for an invalid opt and put ignored keys in data `, async function() {
        await withServer({ port: PORT_FAIL, token: TOKEN }, async () => {
            let c1 = await withConsole(() => ask(PORT_FAIL, { body: { opt: 123 }, headers: bearer(TOKEN) }))
            assert.deepEqual([c1.r.status, c1.r.text], [400, TEXT_INVALID_OPT])
            assert.deepEqual(c1.lines, [])
            let c2 = await withConsole(() => ask(PORT_FAIL, { body: { opt: 123, whOpt: { retry: 1 } }, headers: bearer(TOKEN) }))
            assert.deepEqual([c2.r.status, c2.r.text], [400, '{"err":"invalid opt: must be an object or a non-empty string of JavaScript code","code":"invalidOpt","data":{"ignoredWhOpt":["retry"]}}'])
            assert.equal(nDraw(), 0)
        })
    })

    //F1(R11、R25): 沒有畫出圖表者為輸入錯誤而400, 訊息固定; 被忽略之鍵放data
    it(`should reply 400 when no chart is drawn `, async function() {
        copy.stub.act((job) => {
            let msg = failWait(job.whOpt)
            return msg === null ? job.resolve('STUB') : job.reject(msg)
        })
        await withServer({ port: PORT_FAIL, token: TOKEN, whOpt: { funLog: () => {} } }, async () => {
            let r1 = await ask(PORT_FAIL, { body: { opt: '(function () { return {} })()' }, headers: bearer(TOKEN) })
            assert.deepEqual([r1.status, r1.text], [400, TEXT_NO_CHART])
            let r2 = await ask(PORT_FAIL, { body: { opt: { chart: { type: 'zqx' } }, whOpt: { retry: 1 } }, headers: bearer(TOKEN) })
            assert.deepEqual([r2.status, r2.text], [400, '{"err":"invalid opt: must draw a chart","code":"invalidOpt","data":{"ignoredWhOpt":["retry"]}}'])
        })
    })

    //F1(R37): 出圖過程之紀錄與請求之紀錄同一出口: 給了opt.funLog者交給它而主控台沒有, 未給者依opt.logDetail寫主控台; opt.whOpt自給之funLog、logDetail優先, 無效者視為未給
    it(`should give the logs of the drawing to the same place as the logs of the request `, async function() {
        let act = (job) => {
            let msg = failWait(job.whOpt)
            return msg === null ? job.resolve('STUB') : job.reject(msg)
        }
        let label = 'w-html2png: funPageWait failed'
        let safe = { step: 'funPageWait', attempt: 1, errType: 'Error' }
        let line = `warn: ${util.format(label, safe)}`
        let detail = 'w-hc2png: no chart is drawn'
        let ask1 = async (o) => {
            let c = null
            copy.stub.act(act)
            await withServer({ port: PORT_FAIL, token: TOKEN, ...o }, async () => {
                c = await withConsole(() => ask(PORT_FAIL, { body: { opt: 'let opt = {' }, headers: bearer(TOKEN) }))
            })
            assert.deepEqual([c.r.status, c.r.text], [400, TEXT_NO_CHART])
            return c.lines
        }
        for (let [name, whOpt] of [['no whOpt', undefined], ['invalid funLog', { funLog: 'x' }]]) {
            let logs = makeLogs()
            assert.deepEqual(await ask1({ funLog: logs.funLog, whOpt }), [], name)
            assert.deepEqual(logs.events.map((e) => e.label), [label, '[w-hc2png] request failed'], name)
            assert.deepEqual(logs.events[0].safe, safe, name)
            assert.equal(logs.events[0].detail.message, detail, name)
        }
        let logs = makeLogs()
        let logsDraw = makeLogs()
        assert.deepEqual(await ask1({ funLog: logs.funLog, whOpt: { funLog: logsDraw.funLog } }), [])
        assert.deepEqual([logs.events.map((e) => e.label), logsDraw.events.map((e) => e.label)], [['[w-hc2png] request failed'], [label]], 'opt.whOpt.funLog comes first')

        assert.deepEqual(await ask1({}), [line], 'the console has only the label and the summary')
        assert.deepEqual(await ask1({ logDetail: true, whOpt: { logDetail: false } }), [line], 'opt.whOpt.logDetail comes first, false')
        for (let o of [{ logDetail: true }, { logDetail: true, whOpt: { logDetail: 'x' } }, { whOpt: { logDetail: true } }]) {
            let lines = await ask1(o)
            assert.equal(lines.filter((s) => s.startsWith(`warn: ${label}`) && s.includes(detail)).length, 1, `${JSON.stringify(o)}: ${lines}`)
        }
    })

    //F1(R37): funLog拋錯或回傳被拒絕之Promise時, 回覆與其後之請求照常
    it(`should reply and go on serving when funLog fails `, async function() {
        let rejections = []
        let onRejection = (err) => rejections.push(err)
        process.on('unhandledRejection', onRejection)
        try {
            for (let [label, fail] of [
                ['throws', () => {
                    throw new Error('zqx')
                }],
                ['rejects', () => Promise.reject(new Error('zqx'))],
            ]) {
                let n = 0
                let funLog = () => {
                    n += 1
                    return fail()
                }
                copy.stub.act((job) => {
                    let msg = job.args[4].execJsPost.join('').includes('zqx-bad') ? failWait(job.whOpt) : null
                    return msg === null ? job.resolve('STUB') : job.reject(msg)
                })
                await withServer({ port: PORT_FAIL, token: TOKEN, funLog }, async () => {
                    let r1 = await ask(PORT_FAIL, { body: { opt: 'zqx-bad' }, headers: bearer(TOKEN) })
                    assert.deepEqual([r1.status, r1.text], [400, TEXT_NO_CHART], label)
                    assert.equal(n, 2, `${label}: one log of the drawing and one of the request`)
                    let r2 = await ask(PORT_FAIL, { body: BODY, headers: bearer(TOKEN) })
                    assert.deepEqual([r2.status, r2.text], [200, TEXT_OK], label)
                })
            }
            await new Promise((resolve) => setImmediate(resolve)) //未處理之拒絕於微任務清空後才通知
            assert.equal(rejections.length, 0)
        }
        finally {
            process.off('unhandledRejection', onRejection)
        }
    })

    //R12、R11、R37: funRetry、funLog、logDetail只能由伺服器端提供; 請求端所給者忽略並列出, 伺服器端者照常生效
    it(`should take funRetry and the settings of logs only from the server side `, async function() {
        let calls = []
        let funRetry = (...args) => {
            calls.push(args)
            return 'zqx-ret'
        }
        await withServer({ port: PORT_FAIL, token: TOKEN, whOpt: { funRetry } }, async () => {
            let c = await withConsole(() => ask(PORT_FAIL, { body: { ...BODY, whOpt: { funRetry: 'x', funLog: 'x', logDetail: true } }, headers: bearer(TOKEN) }))
            assert.equal(c.r.status, 200)
            assert.deepEqual(JSON.parse(c.r.text).ignoredWhOpt, ['funRetry', 'funLog', 'logDetail'])
            let { whOpt } = copy.stub.jobs().at(-1)
            assert.deepEqual(calls, [], 'premise: the drawing did not fail')
            assert.equal(whOpt.funRetry('zqx-err', { attempt: 1, retry: 2 }), 'zqx-ret', 'the function of the server side is used') //交給w-html2png者另經R11之訊息轉換, 故以呼叫驗證
            assert.deepEqual(calls, [['zqx-err', { attempt: 1, retry: 2 }]])
            assert.equal(whOpt.logDetail, false)
        })
    })

    //F2(R25, V20): 無法解析之whOpt回固定訊息, 回覆與紀錄皆不含所送之文字
    it(`should reply a fixed message for a whOpt that can not be parsed `, async function() {
        let logs = makeLogs()
        await withServer({ port: PORT_FAIL, token: TOKEN, funLog: logs.funLog }, async () => {
            let c = await withConsole(() => ask(PORT_FAIL, { body: { ...BODY, whOpt: '{ zqxTOKEN' }, headers: bearer(TOKEN) }))
            assert.deepEqual([c.r.status, c.r.text], [400, TEXT_INVALID_WHOPT])
            assert.deepEqual(c.lines, [])
        })
        assert.deepEqual(logs.kinds(), ['invalidWhOpt'])
        assert.ok(!util.inspect(logs.events, { depth: 8, showHidden: true }).includes('zqxTOKEN'))
        assert.equal(nDraw(), 0)
    })

    //F3、F4(R25, D5): 出圖失敗回500與固定訊息, 回覆與預設紀錄皆不含原文; 文字像輸入錯誤而沒有code者亦同
    it(`should reply 500 with a fixed message when the drawing fails `, async function() {
        for (let [label, err] of [
            ['string', 'can not open C:/zqx-secret/a.png'],
            ['Error', new Error('can not open C:/zqx-secret/a.png')],
            ['null', null],
            ['text of an input error', 'invalid opt: zqx-secret'],
            ['object with a code', { code: 'E_INVALID_OPT', message: 'zqx-secret' }],
            ['inherited code', Object.create(Object.assign(new Error('zqx-secret'), { code: 'E_INVALID_OPT' }))],
            ['other code', Object.assign(new Error('zqx-secret'), { code: 'E_ZQX' })],
        ]) {
            copy.stub.act((job) => job.reject(err))
            await withServer({ port: PORT_FAIL, token: TOKEN }, async () => {
                let c = await withConsole(() => ask(PORT_FAIL, { body: BODY, headers: bearer(TOKEN) }))
                assert.deepEqual([c.r.status, c.r.text], [500, TEXT_DRAW_FAILED], label)
                assert.equal(c.lines.length, 1, label)
                assert.ok(c.lines[0].startsWith('error: [w-hc2png] request failed ') && c.lines[0].includes('kind: \'drawFailed\''), `${label}: ${c.lines[0]}`)
                assert.ok(!c.lines[0].includes('zqx-secret'), label)
            })
        }
    })

    //F3(R12): 出圖失敗而有被忽略之鍵者, 於data列出
    it(`should put ignored keys in data when the drawing fails `, async function() {
        copy.stub.act((job) => job.reject('x'))
        await withServer({ port: PORT_FAIL, token: TOKEN }, async () => {
            let { r } = await withConsole(() => ask(PORT_FAIL, { body: { ...BODY, whOpt: { retry: 1 } }, headers: bearer(TOKEN) }))
            assert.deepEqual([r.status, r.text], [500, '{"err":"can not generate png","code":"drawFailed","data":{"ignoredWhOpt":["retry"]}}'])
        })
    })

    //F5(R26): 原文只在logDetail為true之主控台, 或交給funLog之第3個引數
    it(`should give the original error only to logDetail or funLog `, async function() {
        let secret = 'can not open zqx-secret'
        copy.stub.act((job) => job.reject(new Error(secret)))

        await withServer({ port: PORT_FAIL, token: TOKEN, logDetail: true }, async () => {
            let c = await withConsole(() => ask(PORT_FAIL, { body: BODY, headers: bearer(TOKEN) }))
            assert.equal(c.r.text, TEXT_DRAW_FAILED)
            assert.equal(c.lines.length, 1)
            assert.ok(c.lines[0].startsWith('error: ') && c.lines[0].includes(secret), c.lines[0])
        })

        let logs = makeLogs()
        copy.stub.act((job) => job.reject(new Error(secret))) //前一個服務停止時已放行, 須重設
        await withServer({ port: PORT_FAIL, token: TOKEN, funLog: logs.funLog }, async () => {
            let c = await withConsole(() => ask(PORT_FAIL, { body: BODY, headers: bearer(TOKEN) }))
            assert.equal(c.r.text, TEXT_DRAW_FAILED)
            assert.deepEqual(c.lines, [])
        })
        assert.equal(logs.events.length, 1)
        let [e] = logs.events
        assert.equal(e.label, '[w-hc2png] request failed')
        assert.ok(!util.inspect(e.safe).includes('zqx-secret'))
        assert.ok(util.inspect(e.detail).includes(secret))
    })

    //F6(R26): 被忽略之鍵之紀錄至多20個鍵、各至多200字、去控制字元; 回覆列出全部原鍵名
    it(`should limit and mask the ignored keys in the log and list all of them in the reply `, async function() {
        let keys = ['a\r\nb', 'k'.repeat(300)]
        for (let i = 2; i < 25; i++) {
            keys.push(`zqx${i}`)
        }
        let whOpt = Object.fromEntries(keys.map((k) => [k, 1]))
        let expect = ['a??b', 'k'.repeat(200), ...keys.slice(2, 20)]

        let logs = makeLogs()
        await withServer({ port: PORT_FAIL, token: TOKEN, funLog: logs.funLog }, async () => {
            let c = await withConsole(() => ask(PORT_FAIL, { body: { ...BODY, whOpt }, headers: bearer(TOKEN) }))
            assert.deepEqual(JSON.parse(c.r.text).ignoredWhOpt, keys)
            assert.deepEqual(c.lines, [])
        })
        assert.deepEqual(logs.events.map((e) => [e.label, e.safe]), [[LABEL_IGNORED, { count: 25, keys: expect }]])

        await withServer({ port: PORT_FAIL, token: TOKEN }, async () => {
            let c = await withConsole(() => ask(PORT_FAIL, { body: { ...BODY, whOpt: { 'a\r\nb': 1, 'c\u202Ed': 2 } }, headers: bearer(TOKEN) }))
            assert.deepEqual(c.lines, [`log: ${LABEL_IGNORED} { count: 2, keys: [ 'a??b', 'c?d' ] }`])
        })
    })

})
