import net from 'net'
import path from 'path'
import { spawn } from 'child_process'
import assert from 'assert/strict'


//帳本R30、R31: 請求目標不含路徑者, 於查路由之前即由關卡回400, 本體為固定訊息與錯誤鍵(不含輸入值), 其後之請求照常受理; 目標含路徑者照常查路由, 無法解析者同為400
//帳本R31: 絕對形式之請求目標, 其主機須與Host標頭相同, 不同者403 badHost
//伺服器起於子行程(test/tools/childServer.mjs, 埠9045), 以原始socket送出請求, 使請求目標逐字寫入請求列
//本檔之請求皆不出圖(以無效之opt取得固定訊息), 不使用瀏覽器


let PORT = 9045
let fpServer = path.resolve('./test/tools/childServer.mjs')
let BODY_NO_PATH = '{"err":"bad request","code":"badRequest"}'
let BODY_REQ_OPT = '{"err":"invalid opt: must be an object or a non-empty string of JavaScript code","code":"invalidOpt"}'
let BODY_NOT_FOUND = '{"err":"not found","code":"notFound"}'
let BODY_INVALID_URL = '{"err":"bad request","code":"badRequest"}'
let BODY_BAD_HOST = '{"err":"forbidden host","code":"badHost"}'


//startChild, 起動子行程之伺服器, 於其送出ready後resolve; 未就緒即結束者reject並附其輸出
function startChild() {
    return new Promise((resolve, reject) => {
        let cp = spawn(process.execPath, [fpServer, JSON.stringify({ port: PORT })], { stdio: ['ignore', 'pipe', 'pipe', 'ipc'], windowsHide: true })
        let out = ''
        for (let s of [cp.stdout, cp.stderr]) {
            s.on('data', (d) => {
                out += d
            })
        }
        cp.once('message', () => {
            resolve(cp)
        })
        cp.once('error', reject)
        cp.once('exit', (code) => {
            reject(new Error(`child server exited before ready, code[${code}]: ${out}`))
        })
    })
}


function isRunning(cp) {
    return cp !== null && cp.exitCode === null && cp.signalCode === null
}


//stopChild, 斷開IPC使子行程自行結束, 等到其exit事件(已在結束中者IPC可能已斷開, 只等)
async function stopChild(cp) {
    if (!isRunning(cp)) {
        return
    }
    await new Promise((resolve) => {
        cp.once('exit', resolve)
        if (cp.connected) {
            cp.disconnect()
        }
    })
}


//send, 以原始socket送出一個請求, 請求目標逐字寫入請求列; 連線結束時resolve{ status, type, length, body }, 未得回應者status為0
//  host為Host標頭之值, 預設與本檔所用之絕對形式目標之主機相同
function send(method, target, json = '', host = 'h.test') {
    return new Promise((resolve) => {
        let out = ''
        let s = net.connect({ host: 'localhost', port: PORT })
        s.setTimeout(20 * 1000, () => { //防懸置上限
            s.destroy()
        })
        s.on('connect', () => {
            s.write([
                `${method} ${target} HTTP/1.1`,
                `Host: ${host}`, //Node對缺Host者自行回400, 須帶
                'Connection: close',
                'Content-Type: application/json',
                `Content-Length: ${Buffer.byteLength(json)}`,
                '',
                json,
            ].join('\r\n'))
        })
        s.on('data', (d) => {
            out += d
        })
        s.on('error', () => {}) //連線被中斷或拒絕, 由close收尾
        s.on('close', () => {
            let k = out.indexOf('\r\n\r\n')
            let head = out.slice(0, Math.max(k, 0))
            let header = (name) => {
                let m = head.match(new RegExp(`^${name}: (.*)$`, 'im'))
                return m ? m[1] : null
            }
            resolve({
                status: Number((head.match(/^HTTP\/1\.1 (\d{3}) /) || [])[1] || 0),
                type: header('content-type'),
                length: header('content-length'),
                body: k < 0 ? '' : out.slice(k + 4),
            })
        })
    })
}


describe(`api-WHc2pngServerPath`, function() {

    let cp = null

    //伺服器未在執行時才起動: 正常時全檔共用一個子行程; 某案失敗時其伺服器即停止, 下一案另起, 各案之結果互不影響
    beforeEach(async function() {
        if (!isRunning(cp)) {
            cp = await startChild()
        }
    })

    afterEach(async function() {
        if (this.currentTest.state === 'failed') {
            await stopChild(cp)
        }
    })

    after(async function() {
        await stopChild(cp)
    })

    for (let method of ['GET', 'HEAD', 'POST', 'PUT', 'OPTIONS']) {
        for (let target of ['x://h.test', 'x://h.test?a=1']) {
            it(`should reply 400 and keep serving when the request target has no path: ${method} ${target} `, async function() {
                let pid = cp.pid

                //R30: 回400與固定訊息; HEAD依HTTP不帶本體, 以標頭之長度對照
                let r = await send(method, target)
                assert.deepEqual(r, {
                    status: 400,
                    type: 'application/json; charset=utf-8',
                    length: String(Buffer.byteLength(BODY_NO_PATH)),
                    body: method === 'HEAD' ? '' : BODY_NO_PATH,
                })

                //R30: 其後之正常請求由同一伺服器照常受理
                let rn = await send('POST', '/api', JSON.stringify({ opt: 123 }))
                assert.deepEqual([rn.status, rn.body], [400, BODY_REQ_OPT])
                assert.deepEqual([cp.pid, isRunning(cp)], [pid, true])
            })
        }
    }

    //R30: 帶本體者亦同, 不因有本體而進入轉圖
    it(`should reply 400 when a request without a path has a body `, async function() {
        let r = await send('POST', 'x://h.test', JSON.stringify({ opt: 123 }))
        assert.deepEqual([r.status, r.body], [400, BODY_NO_PATH])
    })

    //R30對照: 只處置不含路徑者。目標為絕對形式而含路徑者照常查路由(api照常受理而回opt之訊息、其他路徑照常404); 無法解析之目標為400
    for (let [method, target, status, body] of [
        ['POST', '/api', 400, BODY_REQ_OPT],
        ['POST', 'x://h.test/api', 400, BODY_REQ_OPT],
        ['POST', 'http://h.test/api?a=1', 400, BODY_REQ_OPT],
        ['GET', '/', 404, BODY_NOT_FOUND],
        ['GET', 'x://h.test/', 404, BODY_NOT_FOUND],
        ['POST', 'http://h.test', 404, BODY_NOT_FOUND], //http之網址無路徑時路徑為/
        ['OPTIONS', '*', 400, BODY_INVALID_URL],
    ]) {
        it(`should not change the reply to other request targets: ${method} ${target} `, async function() {
            let r = await send(method, target, JSON.stringify({ opt: 123 }))
            assert.deepEqual([r.status, r.body], [status, body])
        })
    }

    //R31: 目標之主機與Host標頭不同者(不論目標有無路徑)皆403 badHost, 其後之請求由同一伺服器照常受理
    for (let target of ['x://h.test', 'x://h.test/api', 'http://h.test/api?a=1']) {
        it(`should reply 403 when the host of the target differs from the Host header: ${target} `, async function() {
            let pid = cp.pid
            let r = await send('POST', target, JSON.stringify({ opt: 123 }), 'other.test')
            assert.deepEqual([r.status, r.type, r.body], [403, 'application/json; charset=utf-8', BODY_BAD_HOST])
            let rn = await send('POST', '/api', JSON.stringify({ opt: 123 }), 'other.test')
            assert.deepEqual([rn.status, rn.body], [400, BODY_REQ_OPT])
            assert.deepEqual([cp.pid, isRunning(cp)], [pid, true])
        })
    }

})
