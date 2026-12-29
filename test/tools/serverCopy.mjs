import fs from 'fs'
import net from 'net'
import http from 'http'
import path from 'path'
import util from 'util'
import { createRequire } from 'module'
import { fileURLToPath, pathToFileURL } from 'url'
import { makeTrace } from './trace.mjs'


//serverCopy: 以src副本搭配替身w-html2png起動轉圖服務, 出圖之開始、完成、失敗皆由測試控制, 不起瀏覽器
//副本置於test/_tmp/<案名>/src, 替身置於其旁之node_modules, 其餘相依照常向上解析至本套件之node_modules
//替身之close()使進行中而mode為'alive'之出圖以錯誤結束, 不影響'single'者(同w-html2png關閉常駐瀏覽器時), 只計次數之替身測不出停止服務時之缺陷(帳本R34)
//副本之出圖名額與關卡各包一層, 記下服務交給它們之設定後照常執行(settings)
//等候一律以事件同步: 出圖開始(stub.draws)、紀錄(makeLogs)、主控台輸出(withConsole)
//  給被忽略之鍵(req之whOpt帶白名單外之鍵)者, 處理函數於取得名額之前同步輸出一則紀錄, 故等到該紀錄即知該請求已在執行或已進入等候


let fdSrc = fileURLToPath(new URL('../../src', import.meta.url))


//LABEL_IGNORED, 被忽略之鍵之紀錄標籤
let LABEL_IGNORED = '[w-hc2png] ignored whOpt keys from request'


//STUB, 替身之程式碼: 每次呼叫建立一個工作交給st.act處置
let STUB = `
let st = { running: new Set(), peak: 0, closes: 0, act: null, onClose: null, onTrace: null }
let fake = (...args) => {
    let job = { args, whOpt: args[4] }
    let pm = new Promise((resolve, reject) => {
        let end = (fun) => (v) => {
            st.running.delete(job)
            fun(v)
        }
        job.resolve = end(resolve)
        job.reject = end(reject)
    })
    st.running.add(job)
    st.peak = Math.max(st.peak, st.running.size)
    st.onTrace({ type: 'draw', job })
    try {
        st.act(job)
    }
    catch (err) {
        st.running.delete(job)
        throw err
    }
    return pm
}
fake.close = async () => {
    st.closes += 1
    for (let job of [...st.running]) {
        if (job.whOpt.mode === 'alive') {
            job.reject('page.screenshot() failed (Error) in fun(page)')
        }
    }
    await st.onClose()
}
fake.st = st
module.exports = fake
`


//wrapCode, 包一層之程式碼: 記下最近一次之第一個引數於seen, 其餘同原函數; url為原函數所在模組
let wrapCode = (url) => `import fun from ${JSON.stringify(url)}
let wrap = (...args) => {
    wrap.seen = args[0]
    return fun(...args)
}
export default wrap
`


//genStub, 替身之控制: draws為出圖開始之事件(makeTrace, type為'draw'); auto為每次出圖立即成功, hold為由測試逐一完成
function genStub(st) {
    let stub = {
        st,
        draws: null,
        jobs: () => stub.draws.ofType('draw').map((e) => e.job),
        started: (n) => stub.draws.wait('draw', n),
        auto: () => {
            st.act = (job) => job.resolve('STUB')
        },
        hold: () => {
            st.act = () => {}
        },
        act: (fun) => {
            st.act = fun
        },
        reset: () => {
            stub.draws = makeTrace()
            st.onTrace = stub.draws.onTrace
            st.running.clear()
            st.peak = 0
            st.closes = 0
            st.onClose = async () => {} //close()於其完成後才完成
            stub.auto()
        },
        release: () => { //完成全部進行中之出圖, 其後開始者亦立即完成
            stub.auto()
            for (let job of [...st.running]) {
                job.resolve('STUB')
            }
        },
    }
    stub.reset()
    return stub
}


//makeServerCopy, 建立副本: name為案名(test/_tmp下之資料夾), limits為取代_serverLimits.mjs內容之物件(未給照原檔); 回傳{ fd, startCopy, drawCopy, stub, settings, remove }
//settings()為最近一次起動之服務交給出圖名額與關卡之數值設定
async function makeServerCopy(name, limits) {
    let fd = path.resolve('./test/_tmp', name)
    let remove = () => fs.rmSync(fd, { recursive: true, force: true })
    remove()
    let fdCopy = path.join(fd, 'src')
    let fdFake = path.join(fd, 'node_modules', 'w-html2png')
    fs.cpSync(fdSrc, fdCopy, { recursive: true })
    fs.mkdirSync(fdFake, { recursive: true })
    fs.writeFileSync(path.join(fdFake, 'package.json'), JSON.stringify({ name: 'w-html2png', version: '0.0.0', main: 'index.cjs' }), 'utf8')
    fs.writeFileSync(path.join(fdFake, 'index.cjs'), STUB, 'utf8')
    if (limits !== undefined) {
        fs.writeFileSync(path.join(fdCopy, '_serverLimits.mjs'), `export default Object.freeze(${JSON.stringify(limits)})\n`, 'utf8')
    }
    let fpQueue = path.join(fdCopy, '_genDrawQueue.mjs')
    fs.renameSync(fpQueue, path.join(fdCopy, '_genDrawQueue0.mjs'))
    fs.writeFileSync(fpQueue, wrapCode('./_genDrawQueue0.mjs'), 'utf8')
    let fpGate = path.join(fd, 'node_modules', 'w-serv-gate', 'src', 'createServGate.mjs')
    fs.mkdirSync(path.dirname(fpGate), { recursive: true })
    fs.writeFileSync(fpGate, wrapCode(pathToFileURL(createRequire(import.meta.url).resolve('w-serv-gate/src/createServGate.mjs')).href), 'utf8')
    let fp = path.join(fdCopy, 'WHc2pngServer.mjs')
    let startCopy = (await import(pathToFileURL(fp).href)).default
    let drawCopy = (await import(pathToFileURL(path.join(fdCopy, 'WHc2png.mjs')).href)).default
    let stub = genStub(createRequire(fp)('w-html2png').st)
    let wrapQueue = (await import(pathToFileURL(fpQueue).href)).default
    let wrapGate = (await import(pathToFileURL(fpGate).href)).default
    let settings = () => {
        let { maxConcurrent, maxQueue, queueTimeoutMs } = wrapQueue.seen
        return { maxConcurrent, maxQueue, queueTimeoutMs, checkTimeoutMs: wrapGate.seen.checkTimeoutMs }
    }
    return { fd, startCopy, drawCopy, stub, settings, remove }
}


//makeLogs, 收集opt.funLog之紀錄: type為失敗之kind, 沒有kind者為標籤; entered(n)為第n個帶被忽略鍵之請求已進入處理函數
function makeLogs() {
    let tr = makeTrace()
    return {
        funLog: (label, safe, detail) => tr.onTrace({ type: (safe && safe.kind) || label, label, safe, detail }),
        events: tr.events,
        ofType: tr.ofType,
        wait: tr.wait,
        entered: (n) => tr.wait(LABEL_IGNORED, n),
        kinds: () => tr.events.filter((e) => e.safe && e.safe.kind).map((e) => e.safe.kind),
    }
}


//withConsole, 執行fn期間收集三種主控台輸出(以util.format格式化), 每則為'<方法>: <文字>'; fn收到事件(makeTrace, type為方法名)供同步
async function withConsole(fn) {
    let tr = makeTrace()
    let orig = {}
    for (let k of ['log', 'warn', 'error']) {
        orig[k] = console[k]
        console[k] = (...args) => tr.onTrace({ type: k, text: util.format(...args) })
    }
    try {
        let r = await fn(tr)
        return { r, lines: tr.events.map((e) => `${e.type}: ${e.text}`) }
    }
    finally {
        Object.assign(console, orig)
    }
}


//ask, 以新連線送出一個請求, resolve為{ status, headers, text }, 連線中斷而沒有回覆者status為0; body為物件者以JSON送出; onReq收到請求物件供測試中斷連線
function ask(port, { method = 'POST', target = '/api', headers = {}, body = '', onReq = () => {} } = {}) {
    let data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)
    return new Promise((resolve) => {
        let req = http.request({
            host: '127.0.0.1',
            port,
            path: target,
            method,
            agent: false,
            headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), ...headers },
        }, (res) => {
            let text = ''
            res.setEncoding('utf8')
            res.on('data', (d) => {
                text += d
            })
            res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }))
            res.on('error', () => resolve({ status: 0, headers: {}, text }))
        })
        req.on('error', () => resolve({ status: 0, headers: {}, text: '' }))
        onReq(req)
        req.end(data)
    })
}


//rawAsk, 以原始socket逐字送出texts[0], 其餘各段由send(i)送出; resolve為{ status, text, ms, byServer }, 沒有回覆者status為0; byServer為連線是否由伺服器結束
function rawAsk(port, first, onSocket = () => {}) {
    return new Promise((resolve) => {
        let out = ''
        let byServer = true
        let t0 = Date.now()
        let s = net.connect({ host: '127.0.0.1', port })
        let timer = setTimeout(() => { //防懸置上限
            byServer = false
            s.destroy()
        }, 20 * 1000)
        s.on('connect', () => {
            s.write(first, 'latin1')
            onSocket(s)
        })
        s.on('data', (d) => {
            out += d
        })
        s.on('error', () => {}) //連線被中斷, 由close收尾
        s.on('close', () => {
            clearTimeout(timer)
            let k = out.indexOf('\r\n\r\n')
            resolve({
                status: Number((out.match(/^HTTP\/1\.1 (\d{3}) /) || [])[1] || 0),
                text: k < 0 ? '' : out.slice(k + 4),
                ms: Date.now() - t0,
                byServer,
            })
        })
    })
}


//connectable, 該埠是否有伺服器監聽
function connectable(port) {
    return new Promise((resolve) => {
        let s = net.connect({ host: '127.0.0.1', port, timeout: 2000 })
        let end = (b) => () => {
            s.destroy()
            resolve(b)
        }
        s.on('connect', end(true))
        s.on('timeout', end(false))
        s.on('error', end(false))
    })
}


export {
    LABEL_IGNORED,
    makeServerCopy,
    makeLogs,
    withConsole,
    ask,
    rawAsk,
    connectable
}
