import fs from 'fs'
import path from 'path'
import assert from 'assert'
import { fileURLToPath, pathToFileURL } from 'url'
import WHc2png from '../src/WHc2png.mjs'
import { pngInfo, decodePng, pixelAt } from './tools/png.mjs'
import { assertChartPng } from './tools/assertChart.mjs'
import { isWindows } from './tools/child.mjs'
import { getChromeExe } from './tools/chromeExe.mjs'


//帳本R20(排程第1056項): WHc2png之width、height、scale為帶預設之位置參數, 依dspec〈輸入參數之檢測機制〉K2視同opt鍵:
//  undefined、null取預設(700、400、3); 給了而非有效數字(isenum: 'Infinity'、'0x10'、'1e400'、包裝物件等)或超出範圍(width、height為1至20000, scale大於0且至多10)亦取預設(K3〈超出範圍亦同〉);
//  輸出像素總量(width×scale)×(height×scale)超過64000000時, 三者皆取預設; 有效者(含數字字串)轉為數值使用
//帳本R21: whOpt.execJsHead、execJsPost為非空字串轉單元素陣列、陣列照用, 其餘(null、數字、物件、布林、空字串)視為未給(不得拋TypeError)
//帳本R22: 讀本套件highcharts失敗時reject固定之Error(code為'E_READ_HIGHCHARTS', 訊息為'can not read highcharts'; V20: 不含路徑與原錯誤之訊息)
//帳本R27、R28(第1499、1078項): whOpt非一般物件即reject, 空物件opt照常出圖(本檔以真瀏覽器各驗代表案, 全部形狀見unit-WHc2pngInput.test.mjs)
//出圖以alive模式(retry: 1, timeout: 60000)進行, 斷言輸出PNG之寬高(=寬×scale、高×scale), 以此觀察WHc2png實際採用之值(不用替身)


let fdCase = path.resolve('./test/_tmp/unit-WHc2pngOpt')
let opt = { title: { text: 'size' }, series: [{ data: [1, 3, 2, 4] }] }
let whOptBase = { mode: 'alive', retry: 1, timeout: 60000 }


//draw, 出圖一次, 回傳{ b64, err }(err為reject值, 未reject為null)
async function draw(w, h, s, whOpt = whOptBase, o = opt) {
    let b64 = null
    let err = null
    try {
        b64 = await WHc2png(w, h, s, o, whOpt)
    }
    catch (e) {
        err = e
    }
    return { b64, err }
}


//errText, reject值之摘要(固定格式, 不內插不可讀之值)
function errText(err) {
    if (typeof err === 'string') {
        return err.slice(0, 200)
    }
    if (err instanceof Error) {
        return `${err.name}: ${String(err.message).slice(0, 200)}`
    }
    return 'non-string'
}


//dimsOf, 斷言出圖成功並回傳輸出PNG之[寬, 高]
function dimsOf(r, label) {
    assert.ok(r.err === null, `${label}: expect resolve, got reject [${errText(r.err)}]`)
    let info = pngInfo(Buffer.from(r.b64, 'base64'))
    assert.ok(info.sig, `${label}: not a png`)
    return [info.width, info.height]
}


//INVALIDS, 給了而無效之值(標籤固定, 不由值產生): 非有效數字、包裝物件、陣列、物件、布林、不大於0
let INVALIDS = [
    ['null', null],
    ['\'Infinity\'', 'Infinity'],
    ['Infinity', Infinity],
    ['-Infinity', -Infinity],
    ['NaN', NaN],
    ['\'0x10\'', '0x10'],
    ['\'1e400\'', '1e400'],
    ['0', 0],
    ['-5', -5],
    ['\'abc\'', 'abc'],
    ['\'\'', ''],
    ['true', true],
    ['{}', {}],
    ['[]', []],
    ['[60]', [60]],
    ['Object(60)', Object(60)], //Number之包裝物件
]


//marker之頁面程式碼: execJsHead設定顏色, execJsPost於load後在左上角放20×20之色塊(未設定顏色時為綠)
let JS_HEAD_BLUE = `window.__hcMarker = 'rgb(0,0,255)'`
let JS_POST_MARK = `window.addEventListener('load', function () { var d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;top:0;width:20px;height:20px;z-index:99999;background:' + (window.__hcMarker || 'rgb(0,255,0)'); document.body.appendChild(d) })`


function markerOf(r, label) {
    assert.ok(r.err === null, `${label}: expect resolve, got reject [${errText(r.err)}]`)
    return pixelAt(decodePng(Buffer.from(r.b64, 'base64')), 10, 10)
}


describe(`unit-WHc2pngOpt`, function() {

    before(async function() {
        await getChromeExe(this) //R19: 取得置於hook首句(時限對齊下載預算), 本檔未給executablePath而於出圖時使用快取之自帶chrome
        fs.rmSync(fdCase, { recursive: true, force: true })
        fs.mkdirSync(fdCase, { recursive: true })
    })

    after(async function() {
        await WHc2png.close()
        fs.rmSync(fdCase, { recursive: true, force: true })
    })

    //R20正向對照(修前修後皆綠): 有效之數字、數字字串、小數、上限內之大值、undefined取預設
    it(`should use valid numbers and numeric strings as given `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        assert.deepStrictEqual(dimsOf(await draw(60, 50, 1), '60,50,1'), [60, 50])
        assert.deepStrictEqual(dimsOf(await draw(' 60 ', '50', '2'), '\' 60 \',\'50\',\'2\''), [120, 100])
        assert.deepStrictEqual(dimsOf(await draw(60, 50, 1.5), '60,50,1.5'), [90, 75])
        assert.deepStrictEqual(dimsOf(await draw(undefined, 50, 1), 'undefined,50,1'), [700, 50])
    })

    //R20上限(含端點): width、height為20000、scale為10時照用
    it(`should accept the upper bounds of width, height and scale `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        assert.deepStrictEqual(dimsOf(await draw(20000, 50, 1), '20000,50,1'), [20000, 50])
        assert.deepStrictEqual(dimsOf(await draw(60, 20000, 1), '60,20000,1'), [60, 20000])
        assert.deepStrictEqual(dimsOf(await draw(60, 50, 10), '60,50,10'), [600, 500])
    })

    //R20: width給了而無效 → 700(height、scale照用)
    it(`should use the default width when width is invalid `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        for (let [label, v] of INVALIDS) {
            assert.deepStrictEqual(dimsOf(await draw(v, 50, 1), `width=${label}`), [700, 50], `width=${label}`)
        }
    })

    //R20: height給了而無效 → 400
    it(`should use the default height when height is invalid `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        for (let [label, v] of INVALIDS) {
            assert.deepStrictEqual(dimsOf(await draw(60, v, 1), `height=${label}`), [60, 400], `height=${label}`)
        }
    })

    //R20: scale給了而無效 → 3
    it(`should use the default scale when scale is invalid `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        for (let [label, v] of INVALIDS) {
            assert.deepStrictEqual(dimsOf(await draw(60, 50, v), `scale=${label}`), [180, 150], `scale=${label}`)
        }
    })

    //R20〈超出範圍亦同〉: 超過上限者視為無效而取該鍵之預設(其餘照用)
    it(`should use the default when a value is above its upper bound `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        assert.deepStrictEqual(dimsOf(await draw(20001, 50, 1), 'width=20001'), [700, 50])
        assert.deepStrictEqual(dimsOf(await draw(60, 20001, 1), 'height=20001'), [60, 400])
        assert.deepStrictEqual(dimsOf(await draw(60, 50, 10.5), 'scale=10.5'), [180, 150])
    })

    //R20下界: width、height小於1(含經下層取整後為1之0.5至1)取預設, 恰為1者照用
    it(`should use the default when width or height is below 1 `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        assert.deepStrictEqual(dimsOf(await draw(0.3, 50, 1), 'width=0.3'), [700, 50])
        assert.deepStrictEqual(dimsOf(await draw(0.7, 50, 1), 'width=0.7'), [700, 50])
        assert.deepStrictEqual(dimsOf(await draw(60, 0.7, 1), 'height=0.7'), [60, 400])
        assert.deepStrictEqual(dimsOf(await draw(1, 1, 10), '1,1,10'), [10, 10])
    })

    //R28: 空物件opt以Highcharts之預設出圖(標題等可見, 非空白)
    it(`should draw a chart when opt is an empty object `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        let r = await draw(300, 200, 1, whOptBase, {})
        assert.ok(r.err === null, `expect resolve, got reject [${errText(r.err)}]`)
        assertChartPng(Buffer.from(r.b64, 'base64'), { width: 300, height: 200, minNonWhite: 100, name: 'empty-opt' })
    })

    //R27: 真模組對非一般物件之whOpt亦reject固定之Error(類別實例之executablePath指向不存在之檔: 若到達出圖, 訊息會是w-html2png者); 無原型物件照常出圖
    it(`should reject a whOpt that is not a plain object and accept a null-prototype one `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        class WithPath {
            constructor() {
                this.executablePath = path.join(fdCase, 'not-exist.exe')
            }
        }
        for (let [label, whOpt] of [['\'ab\'', 'ab'], ['class instance', new WithPath()]]) {
            let r = await draw(60, 50, 1, whOpt)
            assert.ok(r.err instanceof Error, `whOpt=${label}: expect an Error, got [${errText(r.err)}]`)
            assert.deepStrictEqual([r.err.code, r.err.message], ['E_INVALID_WHOPT', 'invalid whOpt: must be a readable object'], `whOpt=${label}`)
        }
        let r = await draw(60, 50, 1, Object.assign(Object.create(null), whOptBase))
        assert.deepStrictEqual(dimsOf(r, 'null prototype'), [60, 50])
    })

    //R20輸出像素總量: 恰為64000000時照用(8000×8000, 瀏覽器記憶體峰值約1.4 GB、約5秒, 見帳本R20實測表), 超過時三者皆取預設(2100×1200)
    it(`should cap the output pixels at 64000000 `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        assert.deepStrictEqual(dimsOf(await draw(2000, 2000, 4), '2000,2000,4'), [8000, 8000])
        assert.deepStrictEqual(dimsOf(await draw(20000, 3201, 1), '20000,3201,1'), [2100, 1200])
        assert.deepStrictEqual(dimsOf(await draw(2000, 2000, 4.001), '2000,2000,4.001'), [2100, 1200])
        //恰超過上限(不足64000001): 上限多1即會照用而輸出8000×8000
        let sJust = 1.000000001
        assert.ok((8000 * sJust) ** 2 > 64000000 && (8000 * sJust) ** 2 < 64000001, 'premise: the pixels are between 64000000 and 64000001')
        assert.deepStrictEqual(dimsOf(await draw(8000, 8000, sJust), '8000,8000,1.000000001'), [2100, 1200])
    })

    //R20: 像素總量以取整後之寬高計(取整與w-html2png相同, 故輸出不超過上限): 取整後超過者三者皆取預設, 未超過者照用
    it(`should count the pixels with the rounded width and height `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        assert.deepStrictEqual(dimsOf(await draw(60.6, 50.4, 2), '60.6,50.4,2'), [122, 100])
        assert.deepStrictEqual(dimsOf(await draw(799.4, 800.4, 10), '799.4,800.4,10'), [7990, 8000])
        assert.deepStrictEqual(dimsOf(await draw(799.5, 800.5, 10), '799.5,800.5,10'), [2100, 1200])
        assert.deepStrictEqual(dimsOf(await draw(32.6, 19631.6, 10), '32.6,19631.6,10'), [2100, 1200])
    })

    //R20: 各自取值後才判像素總量, 取預設之鍵以其預設值參與計算; 無效之鍵取預設後總量超過上限即三者皆取預設(2100×1200)
    //  w-html2png之寬高倍數預設與本套件同值, 若無效之鍵未取預設(留為undefined交由下層)而使總量檢查失效, 輸出即為超過上限之圖
    it(`should count a defaulted value in the pixel cap `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        //前提: 以預設參與計算時, 各案之總量皆超過上限
        assert.ok((700 * 2.2) * (20000 * 2.2) > 64000000, 'premise: width takes 700')
        assert.ok((20000 * 3) * (400 * 3) > 64000000, 'premise: height takes 400')
        assert.ok((4000 * 3) * (2000 * 3) > 64000000, 'premise: scale takes 3')
        assert.deepStrictEqual(dimsOf(await draw('x', 20000, 2.2), '\'x\',20000,2.2'), [2100, 1200])
        assert.deepStrictEqual(dimsOf(await draw(20000, null, 3), '20000,null,3'), [2100, 1200])
        assert.deepStrictEqual(dimsOf(await draw(4000, 2000, 'x'), '4000,2000,\'x\''), [2100, 1200])
    })

    //R21正向對照(修前修後皆綠): 字串與陣列皆採用(execJsHead之顏色經execJsPost之色塊呈現); 空字串視為未給
    it(`should apply execJsHead and execJsPost given as a string or an array `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        let r1 = await draw(200, 100, 1, { ...whOptBase, execJsHead: JS_HEAD_BLUE, execJsPost: JS_POST_MARK })
        assert.deepStrictEqual(markerOf(r1, 'string'), [0, 0, 255])
        let r2 = await draw(200, 100, 1, { ...whOptBase, execJsHead: [JS_HEAD_BLUE], execJsPost: [JS_POST_MARK] })
        assert.deepStrictEqual(markerOf(r2, 'array'), [0, 0, 255])
        let r3 = await draw(200, 100, 1, { ...whOptBase, execJsHead: '', execJsPost: JS_POST_MARK })
        assert.deepStrictEqual(markerOf(r3, 'execJsHead=\'\''), [0, 255, 0])
    })

    //R21: execJsHead為null、數字、物件、布林時視為未給(不拋TypeError, execJsPost照用)
    it(`should ignore execJsHead that is neither a string nor an array `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        for (let [label, v] of [['null', null], ['123', 123], ['{a:1}', { a: 1 }], ['true', true]]) {
            let r = await draw(200, 100, 1, { ...whOptBase, execJsHead: v, execJsPost: JS_POST_MARK })
            assert.deepStrictEqual(markerOf(r, `execJsHead=${label}`), [0, 255, 0], `execJsHead=${label}`)
        }
    })

    //R21: execJsPost為null、數字、物件、布林時視為未給(不拋TypeError, 照常出圖)
    it(`should ignore execJsPost that is neither a string nor an array `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        for (let [label, v] of [['null', null], ['123', 123], ['{a:1}', { a: 1 }], ['true', true]]) {
            let r = await draw(200, 100, 1, { ...whOptBase, execJsHead: JS_HEAD_BLUE, execJsPost: v })
            assert.deepStrictEqual(dimsOf(r, `execJsPost=${label}`), [200, 100], `execJsPost=${label}`)
            assert.notDeepStrictEqual(markerOf(r, `execJsPost=${label}`), [0, 0, 255], `execJsPost=${label}: marker must not be drawn`)
        }
    })

    //R22正向對照(修前修後皆綠): 以fsReadText讀取之七個檔皆注入, 需highcharts-more之arearange可繪出(非空白)
    it(`should inject all bundled highcharts files `, async function() {
        if (!isWindows()) {
            this.skip()
        }
        let oRange = { title: { text: 'range' }, chart: { type: 'arearange' }, series: [{ data: [[1, 2], [2, 5], [3, 3], [4, 6]] }] }
        let r = await draw(300, 200, 1, whOptBase, oRange)
        assert.ok(r.err === null, `expect resolve, got reject [${errText(r.err)}]`)
        assertChartPng(Buffer.from(r.b64, 'base64'), { width: 300, height: 200, minNonWhite: 3000, name: 'arearange' })
    })

    //R22: 本套件之highcharts無法解析或讀取時, reject固定訊息, 不含路徑與原錯誤之訊息(以副本搭配只匯出highcharts.js之假highcharts套件觸發; 副本取自與本測試檔同層之src)
    it(`should reject a fixed message when highcharts can not be read `, async function() {
        let fdHc = path.join(fdCase, 'hcfail')
        let fdPkg = path.join(fdHc, 'node_modules', 'highcharts')
        fs.mkdirSync(path.join(fdHc, 'src'), { recursive: true })
        fs.mkdirSync(fdPkg, { recursive: true })
        fs.copyFileSync(fileURLToPath(new URL('../src/WHc2png.mjs', import.meta.url)), path.join(fdHc, 'src', 'WHc2png.mjs'))
        fs.writeFileSync(path.join(fdPkg, 'package.json'), JSON.stringify({ name: 'highcharts', version: '0.0.0', exports: { './highcharts.js': './highcharts.js' } }), 'utf8')
        fs.writeFileSync(path.join(fdPkg, 'highcharts.js'), '//fake', 'utf8')
        let m = await import(pathToFileURL(path.join(fdHc, 'src', 'WHc2png.mjs')).href)
        let err = null
        try {
            await m.default(60, 50, 1, opt, { mode: 'alive' })
        }
        catch (e) {
            err = e
        }
        assert.ok(err instanceof Error, `expect an Error, got [${errText(err)}]`)
        assert.deepStrictEqual([err.code, err.message], ['E_READ_HIGHCHARTS', 'can not read highcharts'])
        assert.strict.equal(Object.prototype.hasOwnProperty.call(err, 'cause'), false, 'the original error (which has the path) is not attached')
    })

})
