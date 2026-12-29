import zlib from 'zlib'
import assert from 'assert/strict'
import { makeServerCopy, makeLogs, withConsole, ask, rawAsk } from './tools/serverCopy.mjs'
import pageOpt from './tools/pageOpt.mjs'


//排程第1531項: 轉圖服務之出圖名額、時限與停止(埠9046-9049); 以src副本搭配替身w-html2png, 出圖之開始與完成由測試控制, 不起瀏覽器
//帳本R32: 同時出圖數、等候數與等候時間皆有上限; 請求端於等候中離開即讓出, 出圖中離開者照常跑完才讓出
//帳本R33: 本體時限 < 整個請求之時限 < 連線時限; 每次出圖皆有時限, 未給者由服務補60000
//帳本R34: 停止服務時等候者與新請求得503, 執行中之出圖完成後才關閉常駐瀏覽器; 停止後可再起動; 同行程有多個服務者, 最後一個停止者才關閉常駐瀏覽器
//等候以事件同步: 請求皆帶被忽略之鍵, 其紀錄於取得名額前同步輸出, 故logs.entered(n)即第n個請求已在執行或已進入等候
//例外只有三處以固定時間: 停止逾5秒之案(須超過hapi stop預設之5000毫秒), 逾時後補完本體之案(請求端沒有事件可得知時限已到), 與停止須等瀏覽器關閉之案(觀察「尚未完成」)


let PORT_QUEUE = 9046
let PORT_STOP = 9047
let PORT_TIME = 9048
let PORT_SLOW = 9049
let HOST = '127.0.0.1'

let TEXT_OK_KEY = '{"b64":"data:image/png;base64, STUB","ignoredWhOpt":["zqx"]}'
let TEXT_OK = '{"b64":"data:image/png;base64, STUB"}'
let TEXT_BUSY = '{"err":"too many drawings are waiting","code":"busy"}'
let TEXT_QUEUE_TIMEOUT = '{"err":"the drawing did not start in time","code":"queueTimeout"}'
let TEXT_STOPPING = '{"err":"the server is stopping","code":"stopping"}'
let TEXT_UNAVAILABLE = '{"err":"service unavailable","code":"unavailable"}'
let TEXT_BODY_TIMEOUT = '{"err":"request timeout","code":"bodyTimeout"}'

//LIMITS_SMALL, 縮小之時限, 使逾時之案於數秒內完成; server須容得下「前一個請求到期前, 後一個請求到達並得回覆」, 整機忙碌時亦然
let LIMITS_SMALL = { payload: 400, socket: 8000, server: 3000, draw: 60000 }


describe(`api-WHc2pngServerLimit`, function() {

    let copy = null //時限照原檔
    let copySmall = null //時限縮小

    before(async function() {
        copy = await makeServerCopy('api-WHc2pngServerLimit')
        copySmall = await makeServerCopy('api-WHc2pngServerLimitSmall', LIMITS_SMALL)
    })

    after(function() {
        copy.remove()
        copySmall.remove()
    })

    beforeEach(function() {
        copy.stub.reset()
        copySmall.stub.reset()
    })

    //withServer, 起動副本之服務執行fn(server), 結束後放行全部出圖並停止
    async function withServer(cp, o, fn) {
        let server = await cp.startCopy({ host: HOST, verify: () => true, ...o })
        try {
            return await fn(server)
        }
        finally {
            cp.stub.release()
            await server.stop()
        }
    }

    //send, 送出第id個請求(帶一個被忽略之鍵供同步); resolve為[狀態碼, 本文]
    function send(port, id = 0, more = {}, onReq) {
        return ask(port, { body: { opt: { id }, whOpt: { zqx: 1, ...more } }, onReq }).then((r) => [r.status, r.text])
    }

    //ids, 各次出圖之請求編號, 依開始順序
    function ids(cp) {
        return cp.stub.jobs().map((job) => JSON.parse(pageOpt(job.whOpt).json).id)
    }

    //=== 名額 ===

    //Q1(R32): 同時出圖至多maxConcurrent, 其餘等候, 依到達順序出圖
    it(`should draw at most maxConcurrent at a time in the order of arrival `, async function() {
        copy.stub.hold()
        let logs = makeLogs()
        await withServer(copy, { port: PORT_QUEUE, funLog: logs.funLog, maxConcurrent: 2 }, async () => {
            let pms = []
            for (let i = 0; i < 5; i++) {
                pms.push(send(PORT_QUEUE, i))
                await logs.entered(i + 1)
            }
            assert.deepEqual(ids(copy), [0, 1])
            for (let i = 0; i < 5; i++) {
                await copy.stub.started(i + 1)
                copy.stub.jobs()[i].resolve('STUB')
            }
            assert.deepEqual(await Promise.all(pms), pms.map(() => [200, TEXT_OK_KEY]))
            assert.deepEqual(ids(copy), [0, 1, 2, 3, 4])
            assert.equal(copy.stub.st.peak, 2)
        })
        assert.deepEqual(logs.kinds(), [])
    })

    //Q2(R32): 等候數已滿者立即503 busy; 執行中與等候者照常完成
    it(`should refuse a request at once when maxQueue requests are waiting `, async function() {
        copy.stub.hold()
        let logs = makeLogs()
        await withServer(copy, { port: PORT_QUEUE, funLog: logs.funLog, maxConcurrent: 1, maxQueue: 1 }, async () => {
            let p1 = send(PORT_QUEUE, 1)
            await logs.entered(1)
            let p2 = send(PORT_QUEUE, 2)
            await logs.entered(2)
            assert.deepEqual(await send(PORT_QUEUE, 3), [503, TEXT_BUSY])
            copy.stub.jobs()[0].resolve('STUB')
            await copy.stub.started(2)
            copy.stub.jobs()[1].resolve('STUB')
            assert.deepEqual(await Promise.all([p1, p2]), [[200, TEXT_OK_KEY], [200, TEXT_OK_KEY]])
            assert.deepEqual(ids(copy), [1, 2])
        })
        assert.deepEqual(logs.kinds(), ['busy'])
    })

    //Q3(R32): maxQueue為0者不等候: 沒有名額即503, 有名額即出圖
    it(`should not wait when maxQueue is 0 `, async function() {
        copy.stub.hold()
        let logs = makeLogs()
        await withServer(copy, { port: PORT_QUEUE, funLog: logs.funLog, maxConcurrent: 1, maxQueue: 0 }, async () => {
            let p1 = send(PORT_QUEUE, 1)
            await copy.stub.started(1)
            assert.deepEqual(await send(PORT_QUEUE, 2), [503, TEXT_BUSY])
            copy.stub.jobs()[0].resolve('STUB')
            assert.deepEqual(await p1, [200, TEXT_OK_KEY])
            let p3 = send(PORT_QUEUE, 3)
            await copy.stub.started(2)
            copy.stub.jobs()[1].resolve('STUB')
            assert.deepEqual(await p3, [200, TEXT_OK_KEY])
        })
    })

    //Q4(R32): 等候逾queueTimeoutMs者503且不出圖; 其後之請求照常
    it(`should refuse a request that waits longer than queueTimeoutMs without drawing it `, async function() {
        copy.stub.hold()
        let logs = makeLogs()
        await withServer(copy, { port: PORT_QUEUE, funLog: logs.funLog, maxConcurrent: 1, queueTimeoutMs: 50 }, async () => {
            let p1 = send(PORT_QUEUE, 1)
            await copy.stub.started(1)
            assert.deepEqual(await send(PORT_QUEUE, 2), [503, TEXT_QUEUE_TIMEOUT])
            copy.stub.jobs()[0].resolve('STUB')
            assert.deepEqual(await p1, [200, TEXT_OK_KEY])
            let p3 = send(PORT_QUEUE, 3)
            await copy.stub.started(2)
            copy.stub.jobs()[1].resolve('STUB')
            assert.deepEqual(await p3, [200, TEXT_OK_KEY])
            assert.deepEqual(ids(copy), [1, 3])
        })
        assert.deepEqual(logs.kinds(), ['queueTimeout'])
    })

    //Q5(R32): 等候中請求端離開者讓出等候名額而不出圖; 有funLog者恰一則aborted
    it(`should give up the place of a waiting request when its client leaves `, async function() {
        copy.stub.hold()
        let logs = makeLogs()
        await withServer(copy, { port: PORT_QUEUE, funLog: logs.funLog, maxConcurrent: 1, maxQueue: 1 }, async () => {
            let p1 = send(PORT_QUEUE, 1)
            await logs.entered(1)
            let req = null
            let p2 = send(PORT_QUEUE, 2, {}, (v) => {
                req = v
            })
            await logs.entered(2)
            req.destroy()
            assert.deepEqual(await p2, [0, ''])
            await logs.wait('aborted')
            let p3 = send(PORT_QUEUE, 3)
            await logs.entered(3)
            assert.deepEqual(await send(PORT_QUEUE, 4), [503, TEXT_BUSY], 'the place is taken by the third request')
            copy.stub.jobs()[0].resolve('STUB')
            await copy.stub.started(2)
            copy.stub.jobs()[1].resolve('STUB')
            assert.deepEqual(await Promise.all([p1, p3]), [[200, TEXT_OK_KEY], [200, TEXT_OK_KEY]])
            assert.deepEqual(ids(copy), [1, 3])
        })
        assert.deepEqual(logs.kinds(), ['aborted', 'busy'])
    })

    //Q5(R32): 沒有funLog時, 離開者不使主控台多出任何一行(只有各請求被忽略之鍵之紀錄)
    it(`should not write the console when a waiting client leaves `, async function() {
        copy.stub.hold()
        await withServer(copy, { port: PORT_QUEUE, maxConcurrent: 1, maxQueue: 1 }, async (server) => {
            let c = await withConsole(async (tr) => {
                let p1 = send(PORT_QUEUE, 1)
                await tr.wait('log', 1)
                let req = null
                let p2 = send(PORT_QUEUE, 2, {}, (v) => {
                    req = v
                })
                await tr.wait('log', 2)
                let over = new Promise((resolve) => server.events.once('response', resolve))
                req.destroy()
                await Promise.all([p2, over])
                let p3 = send(PORT_QUEUE, 3)
                await tr.wait('log', 3)
                copy.stub.jobs()[0].resolve('STUB')
                await copy.stub.started(2)
                copy.stub.jobs()[1].resolve('STUB')
                return Promise.all([p1, p3])
            })
            assert.deepEqual(c.r, [[200, TEXT_OK_KEY], [200, TEXT_OK_KEY]])
            let line = 'log: [w-hc2png] ignored whOpt keys from request { count: 1, keys: [ \'zqx\' ] }'
            assert.deepEqual(c.lines, [line, line, line])
            assert.deepEqual(ids(copy), [1, 3])
        })
    })

    //genSendLeft, 送出「進入處理函數之前請求端已離開」之請求; isGzip為true者於解壓縮本體之途中離開, 否則於使用端自加之非同步onPreHandler期間離開
    //回傳{ sendLeft, isLefts }: isLefts為各請求進入處理函數當下其回覆是否已關閉, 供斷言前提成立
    function genSendLeft(server, port, isGzip) {
        let client = null
        let isLefts = []
        let closed = new WeakSet()
        server.ext('onRequest', (req, h) => {
            req.raw.res.once('close', () => closed.add(req))
            if (isGzip && req.headers['x-left']) {
                req.raw.req.once('end', () => client.destroy()) //本體之原文已收完, 其時仍在解壓
            }
            return h.continue
        })
        server.ext('onPreHandler', async (req, h) => {
            if (req.headers['x-left']) {
                if (!isGzip) {
                    let over = new Promise((resolve) => req.raw.res.once('close', resolve))
                    client.destroy()
                    await over
                }
                isLefts.push(closed.has(req))
            }
            return h.continue
        })
        let sendLeft = async (id) => {
            let body = JSON.stringify({ opt: { id, pad: 'a'.repeat(isGzip ? 4000000 : 1) }, whOpt: { zqx: 1 } })
            let r = await ask(port, {
                body: isGzip ? zlib.gzipSync(body) : body,
                headers: { 'x-left': '1', ...(isGzip ? { 'content-encoding': 'gzip' } : {}) },
                onReq: (v) => {
                    client = v
                },
            })
            assert.equal(r.status, 0)
        }
        return { sendLeft, isLefts }
    }

    //R32: 進入佇列之前請求端已離開者, 不論有名額、須等候或等候已滿, 皆不占名額、不占等候、不出圖, 各恰一則aborted(等候已滿者亦不另記busy)
    for (let [label, isGzip] of [['its body is decompressed', true], ['an async onPreHandler is running', false]]) {
        it(`should not draw or keep a place for a request whose client left while ${label} `, async function() {
            copy.stub.hold()
            let logs = makeLogs()
            await withServer(copy, { port: PORT_QUEUE, funLog: logs.funLog, maxConcurrent: 1, maxQueue: 1 }, async (server) => {
                let { sendLeft, isLefts } = genSendLeft(server, PORT_QUEUE, isGzip)
                await sendLeft(11)
                await logs.entered(1)
                let p1 = send(PORT_QUEUE, 1)
                await logs.entered(2)
                await sendLeft(12)
                await logs.entered(3)
                let p2 = send(PORT_QUEUE, 2)
                await logs.entered(4)
                await sendLeft(13)
                await logs.entered(5)
                assert.deepEqual(isLefts, [true, true, true], 'the clients left before the handler')
                assert.deepEqual(await send(PORT_QUEUE, 3), [503, TEXT_BUSY], 'the place is taken by the second request')
                copy.stub.jobs()[0].resolve('STUB')
                await copy.stub.started(2)
                copy.stub.jobs()[1].resolve('STUB')
                assert.deepEqual(await Promise.all([p1, p2]), [[200, TEXT_OK_KEY], [200, TEXT_OK_KEY]])
            })
            assert.deepEqual(ids(copy), [1, 2])
            assert.deepEqual(logs.kinds().sort(), ['aborted', 'aborted', 'aborted', 'busy'])
        })
    }

    //R32、R34: 停止服務期間, 進入佇列之前請求端已離開者亦只記一則aborted, 不另記stopping
    it(`should log only aborted for a client that left before the queue while the server is stopping `, async function() {
        copy.stub.hold()
        let logs = makeLogs()
        let server = await copy.startCopy({ port: PORT_QUEUE, host: HOST, verify: () => true, funLog: logs.funLog, maxConcurrent: 1 })
        let { sendLeft, isLefts } = genSendLeft(server, PORT_QUEUE, false)
        let p1 = send(PORT_QUEUE, 1)
        await logs.entered(1)
        let pmStop = server.stop()
        await sendLeft(11)
        await logs.entered(2)
        copy.stub.release()
        assert.deepEqual(await p1, [200, TEXT_OK_KEY])
        await pmStop
        assert.deepEqual(isLefts, [true])
        assert.deepEqual(ids(copy), [1])
        assert.deepEqual(logs.kinds(), ['aborted'])
    })

    //R32: 出圖中請求端離開者, 出圖照常跑完才讓出名額
    it(`should keep the place of a running drawing until it ends even if its client leaves `, async function() {
        copy.stub.hold()
        let logs = makeLogs()
        await withServer(copy, { port: PORT_QUEUE, funLog: logs.funLog, maxConcurrent: 1, maxQueue: 0 }, async () => {
            let req = null
            let p1 = send(PORT_QUEUE, 1, {}, (v) => {
                req = v
            })
            await copy.stub.started(1)
            req.destroy()
            await p1
            assert.deepEqual(await send(PORT_QUEUE, 2), [503, TEXT_BUSY], 'the drawing is still running')
            copy.stub.jobs()[0].resolve('STUB')
            await logs.wait('aborted')
            let p3 = send(PORT_QUEUE, 3)
            await copy.stub.started(2)
            copy.stub.jobs()[1].resolve('STUB')
            assert.deepEqual(await p3, [200, TEXT_OK_KEY])
        })
    })

    //Q6(R32): 出圖失敗(含同步拋錯)後名額釋出
    it(`should free the place after a drawing fails `, async function() {
        for (let act of [(job) => job.reject('x'), () => {
            throw new Error('x')
        }]) {
            let logs = makeLogs()
            copy.stub.reset()
            copy.stub.act(act)
            await withServer(copy, { port: PORT_QUEUE, funLog: logs.funLog, maxConcurrent: 2, maxQueue: 0 }, async () => {
                for (let i = 0; i < 3; i++) {
                    assert.equal((await send(PORT_QUEUE, i))[0], 500)
                }
                copy.stub.auto()
                assert.deepEqual(await send(PORT_QUEUE, 3), [200, TEXT_OK_KEY])
            })
            assert.deepEqual(logs.kinds(), ['drawFailed', 'drawFailed', 'drawFailed'])
        }
    })

    //R32: 等候者離開佇列時(請求端離開、輪到出圖、停止)其等候之計時器一併清除, 不留到期滿
    it(`should clear the timer of a waiting request when it leaves the queue `, async function() {
        let ms = 54321
        let { setTimeout: oriSet, clearTimeout: oriClear } = globalThis
        let timers = []
        let cleared = new Set()
        copy.stub.hold()
        let logs = makeLogs()
        let server = await copy.startCopy({ port: PORT_QUEUE, host: HOST, verify: () => true, funLog: logs.funLog, maxConcurrent: 1, queueTimeoutMs: ms })
        globalThis.setTimeout = (fun, t, ...args) => {
            let timer = oriSet(fun, t, ...args)
            if (t === ms) {
                timers.push(timer)
            }
            return timer
        }
        globalThis.clearTimeout = (timer) => {
            cleared.add(timer)
            oriClear(timer)
        }
        try {
            let p1 = send(PORT_QUEUE, 1)
            await logs.entered(1)
            let req = null
            let p2 = send(PORT_QUEUE, 2, {}, (v) => {
                req = v
            })
            await logs.entered(2)
            let p3 = send(PORT_QUEUE, 3)
            await logs.entered(3)
            let p4 = send(PORT_QUEUE, 4)
            await logs.entered(4)
            assert.deepEqual([timers.length, timers.filter((timer) => cleared.has(timer)).length], [3, 0], 'three requests are waiting')

            req.destroy()
            await p2
            await logs.wait('aborted')
            assert.deepEqual(timers.map((timer) => cleared.has(timer)), [true, false, false], 'the client left')

            copy.stub.jobs()[0].resolve('STUB')
            await copy.stub.started(2)
            assert.deepEqual(timers.map((timer) => cleared.has(timer)), [true, true, false], 'the drawing started')

            let pmStop = server.stop()
            assert.deepEqual(await p4, [503, TEXT_STOPPING])
            assert.deepEqual(timers.map((timer) => cleared.has(timer)), [true, true, true], 'the server is stopping')
            copy.stub.jobs()[1].resolve('STUB')
            assert.deepEqual(await Promise.all([p1, p3]), [[200, TEXT_OK_KEY], [200, TEXT_OK_KEY]])
            await pmStop
        }
        finally {
            globalThis.setTimeout = oriSet
            globalThis.clearTimeout = oriClear
            copy.stub.release()
            await server.stop()
        }
    })

    //=== 停止 ===

    //Q7(R34): 停止時等候者與新請求立即503, 執行中者完成並回覆後才關閉瀏覽器, 期間不開始新的出圖
    it(`should finish running drawings before closing the browser when the server stops `, async function() {
        copy.stub.hold()
        let logs = makeLogs()
        let server = await copy.startCopy({ port: PORT_STOP, host: HOST, verify: () => true, funLog: logs.funLog, maxConcurrent: 2 })
        let p1 = send(PORT_STOP, 1)
        await logs.entered(1)
        let p2 = send(PORT_STOP, 2)
        await logs.entered(2)
        let p3 = send(PORT_STOP, 3)
        await logs.entered(3)

        let isStopped = false
        let pmStop = server.stop().then(() => {
            isStopped = true
        })
        assert.deepEqual(await p3, [503, TEXT_STOPPING], 'waiting')
        assert.deepEqual(await send(PORT_STOP, 4), [503, TEXT_STOPPING], 'new')
        assert.deepEqual([copy.stub.st.closes, isStopped], [0, false])

        //兩個執行中者只完成一個時, 仍不關閉瀏覽器
        copy.stub.jobs()[0].resolve('STUB')
        assert.deepEqual(await p1, [200, TEXT_OK_KEY])
        assert.deepEqual(await send(PORT_STOP, 5), [503, TEXT_STOPPING], 'new, one drawing left')
        assert.deepEqual([copy.stub.st.closes, isStopped], [0, false])

        copy.stub.jobs()[1].resolve('STUB')
        assert.deepEqual(await p2, [200, TEXT_OK_KEY])
        await pmStop
        assert.equal(copy.stub.st.closes, 1)
        assert.deepEqual(ids(copy), [1, 2])
        assert.deepEqual(logs.kinds(), ['stopping', 'stopping', 'stopping'])
    })

    //Q8(R34): single模式之出圖於停止後逾5秒才完成者, 仍得其回覆(固定等待: 須超過hapi stop預設之5000毫秒)
    it(`should reply a drawing that ends more than 5 seconds after the server is asked to stop `, async function() {
        copy.stub.hold()
        let server = await copy.startCopy({ port: PORT_STOP, host: HOST, verify: () => true })
        let pm = ask(PORT_STOP, { body: { opt: { id: 1 }, whOpt: { mode: 'single' } } })
        await copy.stub.started(1)
        let pmStop = server.stop()
        await new Promise((resolve) => setTimeout(resolve, 5500))
        assert.equal(copy.stub.st.closes, 0)
        copy.stub.jobs()[0].resolve('STUB')
        let r = await pm
        assert.deepEqual([r.status, r.text], [200, TEXT_OK])
        await pmStop
        assert.equal(copy.stub.st.closes, 1)
    })

    //Q9(R34)對照: 同一個server停止後可再起動並照常受理
    it(`should serve again after the same server is stopped and started `, async function() {
        let server = await copy.startCopy({ port: PORT_STOP, host: HOST, verify: () => true, funLog: () => {} })
        await server.stop()
        await server.start()
        try {
            assert.deepEqual(await send(PORT_STOP, 1), [200, TEXT_OK_KEY])
        }
        finally {
            await server.stop()
        }
        assert.equal(copy.stub.st.closes, 2)
    })

    //withServices, 執行fn({ start, stop }): start(port)起動一個服務, stop(server)停止之; 結束後(含斷言失敗時)放行全部出圖, 等進行中之停止完成, 再停止所起之各服務(重複停止者無妨)
    async function withServices(fn) {
        let servers = []
        let pms = []
        let start = async (port) => {
            let server = await copy.startCopy({ port, host: HOST, verify: () => true })
            servers.push(server)
            return server
        }
        let stop = (server) => {
            let pm = server.stop()
            pms.push(pm)
            return pm
        }
        try {
            await fn({ start, stop })
        }
        finally {
            copy.stub.release()
            await Promise.allSettled(pms)
            for (let server of servers) {
                await server.stop()
            }
        }
    }

    //draw, 送出一個以常駐瀏覽器出圖之請求; resolve為[狀態碼, 本文]
    function draw(port) {
        return ask(port, { body: { opt: { id: 1 } } }).then((r) => [r.status, r.text])
    }

    //Q10(R34): 停止其中一個服務不影響另一個進行中之出圖, 最後一個停止時才關閉常駐瀏覽器
    it(`should keep the browser for a service that is still running when another one stops `, async function() {
        await withServices(async ({ start, stop }) => {
            let a = await start(PORT_STOP)
            let b = await start(PORT_SLOW)
            copy.stub.hold()
            let pm = draw(PORT_SLOW)
            await copy.stub.started(1)
            await stop(a)
            assert.equal(copy.stub.st.closes, 0, 'the other service is running')
            copy.stub.jobs()[0].resolve('STUB')
            assert.deepEqual(await pm, [200, TEXT_OK])
            await stop(b)
            assert.equal(copy.stub.st.closes, 1, 'the last service is stopped')
        })
        assert.equal(copy.stub.st.closes, 1, 'stopping again does not close again')
    })

    //Q11(R34): 二個服務同時停止者, 閒置之一方不關閉另一方仍在使用之瀏覽器
    it(`should wait for the drawing of another service when both stop at the same time `, async function() {
        await withServices(async ({ start, stop }) => {
            let a = await start(PORT_STOP)
            let b = await start(PORT_SLOW)
            copy.stub.hold()
            let pm = draw(PORT_SLOW)
            await copy.stub.started(1)
            let pmB = stop(b)
            await stop(a)
            assert.equal(copy.stub.st.closes, 0, 'the drawing is still running')
            copy.stub.jobs()[0].resolve('STUB')
            assert.deepEqual(await pm, [200, TEXT_OK])
            await pmB
            assert.equal(copy.stub.st.closes, 1)
        })
    })

    //Q12(R34): 停止途中(等執行中之出圖)另有服務啟動者, 停止完成時不關閉瀏覽器
    it(`should keep the browser when another service starts while one is stopping `, async function() {
        await withServices(async ({ start, stop }) => {
            let a = await start(PORT_STOP)
            copy.stub.hold()
            let pm = draw(PORT_STOP)
            await copy.stub.started(1)
            let pmA = stop(a)
            let b = await start(PORT_SLOW)
            copy.stub.release()
            assert.deepEqual(await pm, [200, TEXT_OK])
            await pmA
            assert.equal(copy.stub.st.closes, 0)
            assert.deepEqual(await draw(PORT_SLOW), [200, TEXT_OK])
            await stop(b)
            assert.equal(copy.stub.st.closes, 1)
        })
    })

    //Q13(R34): 啟動失敗者不計入執行中之服務, 亦不關閉他服務之瀏覽器; 停止後再啟動而失敗者亦同
    it(`should not count a service that fails to start `, async function() {
        await withServices(async ({ start, stop }) => {
            let a = await start(PORT_STOP)
            let b = await start(PORT_SLOW)
            await assert.rejects(start(PORT_SLOW), { code: 'EADDRINUSE' })
            assert.equal(copy.stub.st.closes, 0)
            await stop(a)
            a.settings.port = PORT_SLOW
            await assert.rejects(a.start(), { code: 'EADDRINUSE' })
            await stop(a)
            assert.equal(copy.stub.st.closes, 0, 'only b is running')
            await stop(b)
            assert.equal(copy.stub.st.closes, 1, 'no other service is counted')
        })
    })

    //Q14(R34): 重複停止只計一次; 停止後再啟動者重新計入
    it(`should count a service once when it is stopped twice and again when it is started again `, async function() {
        await withServices(async ({ start, stop }) => {
            let a = await start(PORT_STOP)
            let b = await start(PORT_SLOW)
            await stop(a)
            await stop(a)
            assert.equal(copy.stub.st.closes, 0, 'stopped twice, the other service is running')
            assert.deepEqual(await draw(PORT_SLOW), [200, TEXT_OK])
            await a.start()
            await stop(b)
            assert.equal(copy.stub.st.closes, 0, 'started again')
            assert.deepEqual(await draw(PORT_STOP), [200, TEXT_OK])
            await stop(a)
            assert.equal(copy.stub.st.closes, 1)
        })
    })

    //Q15(R34): 停止於常駐瀏覽器關閉完成後才完成
    it(`should not finish stopping before the browser is closed `, async function() {
        await withServices(async ({ start, stop }) => {
            let a = await start(PORT_STOP)
            let isStopped = false
            let early = null
            copy.stub.st.onClose = async () => { //關閉期間觀察停止是否已完成: 正確者須等關閉, 故一律等滿觀察時間
                await Promise.race([pm, new Promise((resolve) => setTimeout(resolve, 500))])
                early = isStopped
            }
            let pm = stop(a).then(() => {
                isStopped = true
            })
            await pm
            assert.equal(early, false)
            assert.equal(copy.stub.st.closes, 1)
        })
    })

    //=== 時限 ===

    //T1(R33):三個時限之值, 且整個請求之時限小於連線時限(否則先斷線而沒有回覆)
    it(`should set the time limits of the route `, async function() {
        await withServer(copy, { port: PORT_TIME }, (server) => {
            let { timeout, payload } = server.table()[0].settings
            assert.deepEqual(timeout, { server: 290000, socket: 300000 })
            assert.equal(payload.timeout, 180000)
        })
    })

    //T2(R33、R32): 整個請求到期者503, 等候中者亦同且不出圖; 出圖結束前名額仍占用, 結束後可再出圖
    it(`should reply 503 when the request is over its limit and keep the place until the drawing ends `, async function() {
        copySmall.stub.hold()
        let logs = makeLogs()
        await withServer(copySmall, { port: PORT_TIME, funLog: logs.funLog, maxConcurrent: 1, maxQueue: 1 }, async () => {
            let p1 = send(PORT_TIME, 1)
            await logs.entered(1)
            let p2 = send(PORT_TIME, 2)
            await logs.entered(2)
            assert.deepEqual(await Promise.all([p1, p2]), [[503, TEXT_UNAVAILABLE], [503, TEXT_UNAVAILABLE]])

            let p3 = send(PORT_TIME, 3)
            await logs.entered(3)
            assert.deepEqual(await send(PORT_TIME, 4), [503, TEXT_BUSY], 'the first drawing is still running')
            copySmall.stub.jobs()[0].resolve('STUB')
            await copySmall.stub.started(2)
            copySmall.stub.jobs()[1].resolve('STUB')
            assert.deepEqual(await p3, [200, TEXT_OK_KEY])
            assert.deepEqual(ids(copySmall), [1, 3])
        })
        assert.deepEqual(logs.kinds(), ['unavailable', 'unavailable', 'busy'])
    })

    //R26、R33: 請求到期後出圖才失敗者, 另有一則紀錄
    it(`should log a drawing that fails after its request is over `, async function() {
        copySmall.stub.hold()
        let logs = makeLogs()
        await withServer(copySmall, { port: PORT_TIME, funLog: logs.funLog }, async () => {
            assert.deepEqual(await send(PORT_TIME, 1), [503, TEXT_UNAVAILABLE])
            copySmall.stub.jobs()[0].reject('zqx-secret')
            await logs.wait('drawFailed')
        })
        let { safe, detail } = logs.ofType('drawFailed')[0]
        assert.equal(safe.reason, 'thrown after the request is over')
        assert.ok(!JSON.stringify(safe).includes('zqx-secret'))
        assert.equal(detail, 'zqx-secret')
        assert.deepEqual(logs.kinds(), ['unavailable', 'drawFailed'])
    })

    //T3(R33、R18): 伺服器端未給或無效之whOpt.timeout補為60000, 有效者原樣; 請求端給者不採用
    it(`should give every drawing a time limit `, async function() {
        for (let [label, whOpt, expect] of [
            ['omitted', {}, 60000],
            ['null', { timeout: null }, 60000],
            ['0', { timeout: 0 }, 60000],
            ['text', { timeout: 'x' }, 60000],
            ['over', { timeout: 2147483648 }, 60000],
            ['1', { timeout: 1 }, 1],
            ['max', { timeout: 2147483647 }, 2147483647],
            ['30000', { timeout: 30000 }, 30000],
            ['\'30000\'', { timeout: '30000' }, '30000'],
        ]) {
            copy.stub.reset()
            await withServer(copy, { port: PORT_TIME, whOpt, funLog: () => {} }, async () => {
                assert.equal((await send(PORT_TIME, 1, { timeout: 1 }))[0], 200, label)
                assert.equal(copy.stub.jobs()[0].whOpt.timeout, expect, label)
            })
        }
    })

    //B6(R33, D5): 本體逾時者: 到期後1秒內補完得408, 一直不補完由伺服器中斷連線而沒有回覆且早於連線時限; 其後之請求照常
    it(`should reply 408 or end the connection when the body is not complete in time `, async function() {
        let body = '{"opt":{"id":1}}'
        let head = `POST /api HTTP/1.1\r\nHost: h\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\n\r\n`
        let first = `${head}${body.slice(0, 5)}`
        await withServer(copySmall, { port: PORT_SLOW }, async () => {
            let [late, never] = await Promise.all([
                rawAsk(PORT_SLOW, first, (s) => {
                    setTimeout(() => s.write(body.slice(5)), LIMITS_SMALL.payload + 300) //請求端沒有事件可得知時限已到
                }),
                rawAsk(PORT_SLOW, first),
            ])
            assert.deepEqual([late.status, late.text], [408, TEXT_BODY_TIMEOUT])
            assert.deepEqual([never.status, never.text, never.byServer], [0, '', true])
            assert.ok(never.ms < LIMITS_SMALL.socket, `ended after ${never.ms} ms`)
            assert.equal(copySmall.stub.jobs().length, 0)
            assert.equal((await ask(PORT_SLOW, { body })).status, 200)
        })
    })

})
