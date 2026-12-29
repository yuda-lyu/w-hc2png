import assert from 'assert/strict'
import WHc2png from '../src/WHc2png.mjs'
import { assertChartPng } from './tools/assertChart.mjs'
import { isWindows } from './tools/child.mjs'
import { getChromeExe } from './tools/chromeExe.mjs'


//帳本R11: 頁面上沒有畫出圖表者(字串opt之語法錯誤、執行時拋錯、未宣告opt、opt不是物件, 或圖表種類未包含於所注入之Highcharts等)reject固定之Error, 不以空白圖resolve
//  code為'E_INVALID_OPT', 訊息為'invalid opt: must draw a chart'; 字串opt自行繪圖、自行填入圖表容器, 或圖表畫了一部分才失敗者照常出圖
//本檔以真瀏覽器(alive模式, retry: 1)驗代表案; 判定之全部形狀見unit-WHc2pngInput.test.mjs(假頁面), 服務之回覆見api-WHc2pngServerGate.test.mjs


let CHART = '{ title: { text: \'zqx\' }, plotOptions: { series: { animation: false } }, series: [{ data: [1, 3, 2, 4] }] }' //自行繪圖者須自行關閉動畫, 否則截到動畫之中途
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
            ['own content', 'let opt = null; document.getElementById(\'hc\').innerHTML = \'<p style="font-size:60px">zqx</p>\''],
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
        let waitDrawn = async () => {
            while (window.isDrawn !== true) { //eslint-disable-line no-undef
                await new Promise((resolve) => setTimeout(resolve, 50))
            }
        }
        assertDrawn(await draw(opt, { funPageWait: waitDrawn }), 'async function')
        for (let [label, funPageWait] of [
            ['done without a chart', () => true],
            ['async, done without a chart', async () => true],
            ['async, settled with false', async () => false], //非同步者之值不影響是否截圖
        ]) {
            let r = await draw('let opt = null', { funPageWait })
            assert.equal(r.err && r.err.code, 'E_INVALID_OPT', label)
        }
    })

    //R11: 頁面錯誤亦視為失敗(whOpt.rejectOnPageError)者, 原樣交出w-html2png之訊息, 其含頁面之錯誤
    it(`should reject the page error when rejectOnPageError is true `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        let r = await draw('throw new Error(\'zqx-page\')', { rejectOnPageError: true })
        assert.equal(typeof r.err, 'string')
        assert.ok(r.err.includes('zqx-page'), r.err)
    })

})
