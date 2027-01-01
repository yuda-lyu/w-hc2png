import vm from 'vm'
import assert from 'assert/strict'
import { createHash } from 'crypto'
import WHtml2png from 'w-html2png'
import WHc2png from '../src/WHc2png.mjs'
import { assertChartPng } from './tools/assertChart.mjs'
import { isWindows } from './tools/child.mjs'
import { getChromeExe } from './tools/chromeExe.mjs'
import { makeTrace } from './tools/trace.mjs'


//帳本R11: 頁面上沒有畫出圖表者(字串opt之語法錯誤、執行時拋錯、未宣告opt、opt不是物件, 或圖表種類未包含於所注入之Highcharts等)reject固定之Error, 不以空白圖resolve
//  code為'E_INVALID_OPT', 訊息為'invalid opt: must draw a chart'; 字串opt自行繪圖、自行填入圖表容器, 或圖表畫了一部分才失敗者照常出圖
//  沒有畫出圖表者不再重試(給了scriptsHead或funRetry者除外); 使用端之funPageWait以解析後之值判定是否完成, 其行為與直接交給w-html2png者相同
//帳本R21: execJsHead、execJsPost之陣列含無效元素者, 只有呼叫端所給者不採用; 帳本R36: 同時出圖與單獨出圖之結果相同
//本檔以真瀏覽器(alive模式, 除重試之案外皆retry: 1)驗代表案; 判定之全部形狀見unit-WHc2pngInput.test.mjs(假頁面), 服務之回覆見api-WHc2pngServerGate.test.mjs


let CHART = '{ title: { text: \'zqx\' }, plotOptions: { series: { animation: false } }, series: [{ data: [1, 3, 2, 4] }] }' //自行繪圖者須自行關閉動畫, 否則截到動畫之中途
let OWN = '<p style="font-size:60px">zqx</p>' //字串opt自行填入圖表容器之內容
let whOptBase = { mode: 'alive', retry: 1, timeout: 60000, funLog: () => {} }


//draw, 出圖一次, 回傳{ b64, err }(err為reject值, 未reject為null)
async function draw(opt, more = {}) {
    try {
        return { b64: await WHc2png(300, 200, 1, opt, { ...whOptBase, ...more }), err: null }
    }
    catch (err) {
        return { b64: null, err }
    }
}


//assertDrawn, 斷言出圖成功且非空白
function assertDrawn(r, label, minNonWhite = 1000) {
    assert.ok(r.err === null, `${label}: expect resolve, got reject [${String(r.err).slice(0, 200)}]`)
    assertChartPng(Buffer.from(r.b64, 'base64'), { width: 300, height: 200, minNonWhite, name: 'draw' })
}


describe(`unit-WHc2pngDraw`, function() {

    before(async function() {
        await getChromeExe(this) //R19: 取得置於hook首句(時限對齊下載預算), 本檔未給executablePath而於出圖時使用快取之自帶chrome
    })

    after(async function() {
        await WHc2png.close()
    })

    //R11: 沒有畫出圖表者reject固定之Error, 不含頁面之文字
    it(`should reject a fixed message when no chart is drawn `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        for (let [label, opt] of [
            ['syntax error', 'let opt = {'],
            ['throws', `throw new Error('zqx-secret'); let opt = ${CHART}`],
            ['returned but not declared', `(function () { return ${CHART} })()`],
            ['object text', `(${CHART})`],
            ['JSON text', '{"title":{"text":"zqx"}}'],
            ['opt is null', 'let opt = null'],
            ['opt is a text', 'let opt = \'zqx\''],
            ['an empty open shadow root', 'let opt = null; document.getElementById(\'hc\').attachShadow({ mode: \'open\' })'],
            ['own content in a closed shadow root', `let opt = null; document.getElementById('hc').attachShadow({ mode: 'closed' }).innerHTML = '${OWN}'`], //自頁面外取不到其內容
            ['unknown chart type, text', 'let opt = { chart: { type: \'zqx\' }, series: [{ data: [1, 2] }] }'],
            ['unknown chart type, object', { chart: { type: 'zqx' }, series: [{ data: [1, 2] }] }],
        ]) {
            let r = await draw(opt)
            assert.ok(r.err instanceof Error, `${label}: expect an Error, got [${r.err === null ? 'resolve' : String(r.err).slice(0, 200)}]`)
            assert.deepEqual([r.err.code, r.err.message, 'cause' in r.err], ['E_INVALID_OPT', 'invalid opt: must draw a chart', false], label)
        }
    })

    //R11對照(修前修後皆綠): 有畫出內容者照常出圖
    it(`should draw what the code of a text opt puts in the page `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        for (let [label, opt] of [
            ['let', `let opt = ${CHART}`],
            ['var', `var opt = ${CHART}`],
            ['no declaration keyword', `opt = ${CHART}`],
            ['returned and declared', `let opt = (function () { return ${CHART} })()`],
            ['drawn by the code', `let opt = null; Highcharts.chart('hc', ${CHART})`],
            ['drawn a little later', `let opt = null; setTimeout(function () { Highcharts.chart('hc', ${CHART}) }, 100)`],
            ['own content', `let opt = null; document.getElementById('hc').innerHTML = '${OWN}'`],
            ['own content in an open shadow root', `let opt = null; document.getElementById('hc').attachShadow({ mode: 'open' }).innerHTML = '${OWN}'`],
            ['a formatter that throws', 'let opt = { xAxis: { labels: { formatter: function () { throw new Error(\'zqx\') } } }, series: [{ data: [1, 2] }] }'],
            ['a load event that throws', 'let opt = { chart: { events: { load: function () { throw new Error(\'zqx\') } } }, series: [{ data: [1, 2] }] }'],
        ]) {
            assertDrawn(await draw(opt), label)
        }
    })

    //R11: 使用端給了funPageWait者於其回報完成後才檢查, 故可等候較晚才畫之圖
    it(`should wait for funPageWait before checking the page `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        let opt = `let opt = null; setTimeout(function () { Highcharts.chart('hc', ${CHART}); window.isDrawn = true }, 1500)`
        assertDrawn(await draw(opt, { funPageWait: () => window.isDrawn === true }), 'function') //eslint-disable-line no-undef
        assertDrawn(await draw(opt, { funPageWait: async () => window.isDrawn === true }), 'async function that gives false first') //eslint-disable-line no-undef
        let waitDrawn = async () => {
            while (window.isDrawn !== true) { //eslint-disable-line no-undef
                await new Promise((resolve) => setTimeout(resolve, 50))
            }
            return true
        }
        assertDrawn(await draw(opt, { funPageWait: waitDrawn }), 'async function that waits by itself')
        for (let [label, funPageWait] of [
            ['done without a chart', () => true],
            ['async, done without a chart', async () => true],
        ]) {
            let r = await draw('let opt = null', { funPageWait })
            assert.equal(r.err && r.err.code, 'E_INVALID_OPT', label)
        }
    })

    //compareWait, 把同一個funPageWait直接交給w-html2png與交給本套件, 兩者之結果(出圖, 或失敗訊息與頁面內之原錯誤)須相同, 回傳該結果
    let compareWait = async (funPageWait, label) => {
        let run = async (fn) => {
            let logs = []
            let funLog = (label, safe, detail) => logs.push([label, detail.message.split('\n')[0]])
            return await fn({ ...whOptBase, funLog, funPageWait }).then(() => 'drawn', (err) => JSON.stringify([err, logs]))
        }
        let direct = await run((o) => WHtml2png(100, 80, 1, '<div>zqx</div>', o))
        let r = await run((o) => WHc2png(100, 80, 1, { series: [{ data: [1, 2] }] }, o))
        assert.equal(r, direct, label)
        return direct
    }

    //R11: 使用端之funPageWait之各種寫法, 其this、引數與所拋之錯誤, 與直接交給w-html2png者相同
    it(`should call the given funPageWait as w-html2png does `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        let see = 'throw new Error(["zqx", this === window ? "window" : typeof this, String(a)].join(" "))'
        for (let [label, code, expect] of [
            ['function', `function (a) { ${see} }`, 'zqx window null'],
            ['strict function', `function (a) { 'use strict'; ${see} }`, 'zqx undefined null'],
            ['arrow', `(a) => { ${see} }`, 'zqx window null'],
            ['async function', `async function (a) { ${see} }`, 'zqx window null'],
            ['async arrow', `async (a) => { ${see} }`, 'zqx window null'],
            ['method', `{ ready(a) { ${see} } }.ready`, 'zqx window null'],
            ['async method', `{ async ready(a) { ${see} } }.ready`, 'zqx window null'],
            ['static method', `class { static ready(a) { ${see} } }.ready`, 'zqx window null'],
            ['static async method', `class { static async ready(a) { ${see} } }.ready`, 'zqx window null'],
            ['async method with blanks around its text', `Object.assign(() => {}, { toString: () => ' async ready(a) { ${see} } ' })`, 'zqx window null'],
        ]) {
            let r = await compareWait(vm.runInThisContext(`(${code})`), label)
            assert.ok(r.includes(`Error: ${expect}"`), `${label}: ${r}`)
        }
    })

    //R11: 非同步之funPageWait解析後為何值才算完成, 與直接交給w-html2png者相同(各案第1次給該值, 若再執行則拋錯)
    it(`should use the settled value of the given funPageWait as w-html2png does `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        for (let [label, code, isDone] of [
            ['a function', '() => 1', true],
            ['an object', '{}', true],
            ['0', '0', false],
            ['empty text', '""', false],
            ['NaN', 'NaN', false],
            ['null', 'null', false],
            ['undefined', 'undefined', false],
        ]) {
            let once = 'window.n = (window.n || 0) + 1; if (window.n > 1) { throw new Error("again") }'
            let r = await compareWait(vm.runInThisContext(`(async () => { ${once} return (${code}) })`), `async, ${label}`)
            assert.equal(r === 'drawn', isDone, `async, ${label}: ${r}`)
            assert.equal(r.includes('Error: again'), !isDone, `async, ${label}: ${r}`)
        }
    })

    //R11: 沒有畫出圖表者只嘗試一次(retry取預設), 給了scriptsHead或使用端之funRetry不停止者照舊重試
    it(`should not try again when no chart is drawn unless it is asked to `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        for (let [label, more, count] of [
            ['default', { retry: undefined }, 1],
            ['scriptsHead', { retry: 2, scriptsHead: ['data:text/javascript,'] }, 2],
            ['funRetry', { retry: 2, funRetry: () => true }, 2],
        ]) {
            let tr = makeTrace()
            let r = await draw('let opt = {', { ...more, onTrace: tr.onTrace })
            assert.deepEqual([r.err && r.err.code, tr.ofType('attempt').length, tr.ofType('retry').length], ['E_INVALID_OPT', count, count - 1], label)
        }
    })

    //R21: 附加程式碼之陣列含無效元素時, 只有呼叫端所給者不採用, 圖照常畫出
    it(`should draw the chart when the array of additional code has an invalid item `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        let opt = { series: [{ data: [1, 3, 2, 4] }] }
        let base = await draw(opt)
        assertDrawn(base, 'nothing given')
        let red = 'Highcharts.setOptions({ colors: ["#ff0000"] })'
        for (let [label, more] of [
            ['execJsHead [null]', { execJsHead: [null] }],
            ['execJsPost with an object', { execJsPost: [red, {}] }],
        ]) {
            let r = await draw(opt, more)
            assertDrawn(r, label)
            assert.ok(r.b64 === base.b64, `${label}: the picture is the same as nothing given`)
        }
        let r = await draw(opt, { execJsPost: [red, 5] })
        assertDrawn(r, 'valid')
        assert.ok(r.b64 !== base.b64, 'premise: a valid array is used')
    })

    //R36: 同時出多張不同之圖(寬高、倍率與資料皆不同), 每張與單獨出圖者逐位元組相同
    it(`should draw the same pictures at the same time as one by one `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        let jobs = [[300, 200, 1], [420, 260, 3], [360, 300, 2], [500, 240, 3], [280, 340, 1.5], [640, 400, 1]].map(([w, h, s], i) => {
            return () => WHc2png(w, h, s, { title: { text: `zqx${i}` }, series: [{ data: [i, 3, 2 * i, 4, 7 - i] }] }, whOptBase)
        })
        let sha = (b64) => createHash('sha256').update(b64).digest('hex')
        let alone = []
        for (let job of jobs) {
            alone.push(sha(await job()))
        }
        assert.equal(new Set(alone).size, jobs.length, 'premise: the pictures differ from each other')
        let together = (await Promise.all(jobs.map((job) => job()))).map(sha)
        assert.deepEqual(together, alone)
    })

    //R11: 頁面錯誤亦視為失敗(whOpt.rejectOnPageError)者, 有無畫出圖表其訊息皆與直接交給w-html2png者相同: 只有頁面自己之錯誤; 交給funRetry者亦同
    it(`should reject the same page error as w-html2png when rejectOnPageError is true `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        let twice = 'setTimeout(function () { throw new Error(\'zqx-later\') }, 0); '
        for (let [label, code, expect] of [
            ['one error', 'throw new Error(\'zqx-page\')', 'page error: zqx-page in fun(page)\n'],
            ['two errors', `${twice}throw new Error('zqx-page')`, 'page error: zqx-page | zqx-later in fun(page)\n'],
            ['a rejected promise', 'let opt = null; Promise.reject(new Error(\'zqx-page\'))', 'page error: zqx-page in fun(page)\n'],
            ['a chart and an error', `${twice}let opt = ${CHART}`, 'page error: zqx-later in fun(page)\n'],
        ]) {
            let run = async (fn) => {
                let asked = []
                let funRetry = (...args) => {
                    asked.push(args)
                    return false
                }
                let err = await fn({ ...whOptBase, retry: 2, rejectOnPageError: true, funRetry }).then(() => 'drawn', (err) => err)
                return [err, asked]
            }
            let direct = await run((o) => WHtml2png(300, 200, 1, '<div>zqx</div>', { ...o, execJsPost: [code] }))
            assert.deepEqual(direct, [expect, [[expect, { attempt: 1, retry: 2 }]]], `${label}: premise, given to w-html2png`)
            assert.deepEqual(await run((o) => WHc2png(300, 200, 1, code, o)), direct, label)
        }
    })

    //R11: 沒有畫出圖表而頁面沒有錯誤者, 有無給rejectOnPageError之結果與交給funRetry者皆相同
    it(`should reject the fixed message without a page error when rejectOnPageError is true `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        let rs = []
        for (let rejectOnPageError of [true, false]) {
            let asked = []
            let funRetry = (...args) => {
                asked.push(args)
                return false
            }
            let err = await WHc2png(300, 200, 1, 'let opt = null', { ...whOptBase, retry: 2, rejectOnPageError, funRetry }).then(() => 'drawn', (err) => err)
            rs.push([err.code, err.message, asked])
        }
        assert.deepEqual(rs[0], ['E_INVALID_OPT', 'invalid opt: must draw a chart', [['funPageWait failed (Error) in fun(page)\n', { attempt: 1, retry: 2 }]]])
        assert.deepEqual(rs[1], rs[0])
    })

    //R11(對照, 修前修後皆同): 未給rejectOnPageError者, 沒有畫出圖表而頁面有錯誤仍為固定之Error
    it(`should reject the fixed message for a page error when rejectOnPageError is not given `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        let r = await draw('throw new Error(\'zqx-page\')')
        assert.deepEqual([r.err && r.err.code, r.err && r.err.message], ['E_INVALID_OPT', 'invalid opt: must draw a chart'])
    })

})
