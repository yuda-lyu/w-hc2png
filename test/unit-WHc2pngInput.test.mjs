import fs from 'fs'
import path from 'path'
import util from 'util'
import assert from 'assert/strict'
import { createRequire } from 'module'
import { fileURLToPath, pathToFileURL } from 'url'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import pageOpt from './tools/pageOpt.mjs'
import { genNode, genPage, failWait, drawRetry } from './tools/pageWait.mjs'


//排程第1499項(HC-n2)與第1078項①②: WHc2png於交給w-html2png之前之輸入處置
//帳本R27: whOpt為undefined、null時取{}; 給了而非一般物件(原型為Object.prototype或null者以外), 或讀取其屬性即拋錯者, reject固定之Error(code為'E_INVALID_WHOPT', 訊息為'invalid whOpt: must be a readable object'), 先於其他任何處理; 不改寫呼叫端之whOpt
//帳本R28: opt未給或為null時取{}; 為物件(含空物件{})或非空字串時採用, 其餘reject固定之Error(code為'E_INVALID_OPT', 訊息為'invalid opt: must be an object or a non-empty string of JavaScript code'); 物件無法序列化成JSON者code同, 訊息為'invalid opt: must be serializable to JSON'
//帳本R22: 讀本套件highcharts失敗時reject固定之Error(code為'E_READ_HIGHCHARTS'); 本套件之Error皆不帶cause; w-html2png之reject原樣交出
//帳本R18: 未給whOpt.timeout時不代為補上(補上者為服務, 帳本R33)
//帳本R20: width、height為1至20000, 0與1之間者亦視為無效而取預設, 小數四捨五入為整數; scale之下界維持大於0; 像素總量以取整後之寬高計
//帳本R21: execJsHead、execJsPost為非空字串或陣列時採用, 其餘視為未給; 陣列任一元素不合者整個鍵視為未給(同w-html2png), 本套件自身之程式碼恆在
//帳本R11: 沒有畫出圖表者不再重試而reject固定之Error(code為'E_INVALID_OPT', 訊息為'invalid opt: must draw a chart'), 其餘出圖失敗原樣交出且照舊重試; 給了scriptsHead者照舊重試, 給了funRetry者由其判定; 使用端之funPageWait、funLog、logDetail照常生效
//本檔以src副本搭配替身w-html2png(只記錄引數, 不起瀏覽器)觀察「交給下層之值」與「有無到達出圖」; 真瀏覽器之對應案見unit-WHc2pngOpt.test.mjs


let fdCase = path.resolve('./test/_tmp/unit-WHc2pngInput')
let MSG_WHOPT = 'invalid whOpt: must be a readable object'
let MSG_OPT = 'invalid opt: must be an object or a non-empty string of JavaScript code'
let MSG_OPT_JSON = 'invalid opt: must be serializable to JSON'
let MSG_OPT_DRAW = 'invalid opt: must draw a chart'
let MSG_HC = 'can not read highcharts'
let optValid = { series: [{ data: [1, 3, 2, 4] }] }


//STUB, 替身之程式碼: 記錄每次呼叫之引數並回傳固定字串; 標題為'zqx-fail'者以字串失敗(同w-html2png之reject); 給了act者由其決定結果
let STUB = `
let calls = []
let fake = (...args) => {
    calls.push(args)
    if (fake.act !== null) {
        return fake.act(args[4])
    }
    if (args[4].execJsPost.join('').includes('zqx-fail')) {
        return Promise.reject('invalid zqx: x')
    }
    return Promise.resolve('STUB')
}
fake.calls = calls
fake.act = null
fake.close = () => Promise.resolve()
module.exports = fake
`


class WithPath {
    constructor() {
        this.executablePath = 'C:/zqx-not-exist/chrome.exe'
        this.fdErr = 'zqx-err'
    }
}


function revokedProxy() {
    let p = Proxy.revocable({}, {})
    p.revoke()
    return p.proxy
}


//INVALIDS, 給了而非一般物件, 或讀取即拋錯之whOpt(標籤固定, 不由值產生)
let INVALIDS = [
    ['\'ab\'', 'ab'],
    ['\'\'', ''],
    ['[1, 2]', [1, 2]],
    ['[]', []],
    ['5', 5],
    ['0', 0],
    ['NaN', NaN],
    ['true', true],
    ['false', false],
    ['Symbol', Symbol('zqx')],
    ['Map', new Map([['mode', 'alive']])],
    ['Date', new Date(0)],
    ['class instance', new WithPath()],
    ['function', Object.assign(() => {}, { fdErr: 'zqx-err' })],
    ['inherited keys', Object.create({ fdErr: 'zqx-err' })],
    ['revoked proxy', revokedProxy()],
    ['throwing accessor', {
        get fdErr() {
            throw new Error('zqx-secret')
        }
    }],
    ['throwing ownKeys', new Proxy({}, {
        ownKeys() {
            throw new Error('zqx-secret')
        }
    })],
]


//makeCopy, 於fd建立src副本與替身w-html2png, 回傳{ draw, calls, fake }(calls為替身所收之引數, fake為替身)
async function makeCopy(fd) {
    let fdSrc = path.join(fd, 'src')
    let fdFake = path.join(fd, 'node_modules', 'w-html2png')
    fs.mkdirSync(fdSrc, { recursive: true })
    fs.mkdirSync(fdFake, { recursive: true })
    let fp = path.join(fdSrc, 'WHc2png.mjs')
    fs.copyFileSync(fileURLToPath(new URL('../src/WHc2png.mjs', import.meta.url)), fp)
    fs.writeFileSync(path.join(fdFake, 'package.json'), JSON.stringify({ name: 'w-html2png', version: '0.0.0', main: 'index.cjs' }), 'utf8')
    fs.writeFileSync(path.join(fdFake, 'index.cjs'), STUB, 'utf8')
    let draw = (await import(pathToFileURL(fp).href)).default
    let fake = createRequire(fp)('w-html2png')
    let calls = fake.calls
    assert.ok(Array.isArray(calls), 'premise: the copy uses the recording stub')
    return { draw, calls, fake }
}


//assertErr, 斷言reject值為固定之Error: code與訊息恰等(故不含輸入值與原錯誤之文字), 且不帶cause
function assertErr(err, code, message, label) {
    assert.ok(err instanceof Error, `${label}: expect an Error, got a ${typeof err}`)
    assert.equal(err.code, code, label)
    assert.equal(err.message, message, label)
    assert.equal('cause' in err, false, `${label}: the original error must not be attached`)
}


//withWarn, 執行fn期間收集console.warn之引數, 回傳其陣列
async function withWarn(fn) {
    let warns = []
    let orig = console.warn
    console.warn = (...args) => warns.push(args)
    try {
        await fn()
    }
    finally {
        console.warn = orig
    }
    return warns
}


describe(`unit-WHc2pngInput`, function() {

    let WHc2pngCopy = null
    let calls = null
    let fake = null

    before(async function() {
        fs.rmSync(fdCase, { recursive: true, force: true })
        let r = await makeCopy(fdCase)
        WHc2pngCopy = r.draw
        calls = r.calls
        fake = r.fake
    })

    after(function() {
        fs.rmSync(fdCase, { recursive: true, force: true })
    })

    beforeEach(function() {
        calls.length = 0
        fake.act = null
    })

    //run, 呼叫副本一次, 回傳{ res, err, args }(args為替身所收之引數, 未到達出圖為null)
    async function run(...args) {
        let res = null
        let err = null
        calls.length = 0
        try {
            res = await WHc2pngCopy(...args)
        }
        catch (e) {
            err = e
        }
        assert.ok(calls.length <= 1, `the drawing is called ${calls.length} times`)
        return { res, err, args: calls.length === 1 ? calls[0] : null }
    }

    //R27: 逐一reject固定之Error(恰等, 故不含輸入值與原錯誤), 且未到達出圖
    it(`should reject a fixed message before drawing when whOpt is not a readable plain object `, async function() {
        for (let [label, whOpt] of INVALIDS) {
            let r = await run(60, 50, 1, optValid, whOpt)
            assertErr(r.err, 'E_INVALID_WHOPT', MSG_WHOPT, `whOpt=${label}`)
            assert.equal(r.args, null, `whOpt=${label}: the drawing must not be reached`)
        }
    })

    //R27「先於其他任何處理」: opt同時無效時, 回報者為whOpt
    it(`should check whOpt before opt `, async function() {
        let r = await run(60, 50, 1, 123, 'ab')
        assertErr(r.err, 'E_INVALID_WHOPT', MSG_WHOPT, 'both invalid')
    })

    //R27正向對照: 未給、null、空物件、無原型物件皆照常交給下層, 且所給之鍵原樣傳遞
    it(`should accept an omitted, null, empty or null-prototype whOpt `, async function() {
        for (let [label, whOpt] of [['undefined', undefined], ['null', null], ['{}', {}], ['null prototype', Object.create(null)]]) {
            let r = await run(60, 50, 1, optValid, whOpt)
            assert.equal(r.err, null, `whOpt=${label}`)
            assert.equal(r.res, 'STUB', `whOpt=${label}`)
            assert.deepEqual(Object.keys(r.args[4]), ['execJsHead', 'execJsPost', 'funPageWait', 'funLog', 'funRetry'], `whOpt=${label}`)
        }
        let whOpt = Object.assign(Object.create(null), { mode: 'alive', fdErr: 'zqx-err' })
        let r = await run(60, 50, 1, optValid, whOpt)
        assert.equal(r.args[4].mode, 'alive')
        assert.equal(r.args[4].fdErr, 'zqx-err')
        assert.equal(Object.getPrototypeOf(r.args[4]), Object.prototype, 'the drawing receives a plain object')
    })

    //R27「不改寫呼叫端之whOpt」: 同一物件(凍結)重用兩次, 內容不變, 且兩次交給下層者相同(繪圖碼不疊加)
    it(`should not modify the given whOpt when it is reused `, async function() {
        let execJsPost = Object.freeze(['let b = 2'])
        let whOpt = Object.freeze({ mode: 'alive', execJsHead: 'let a = 1', execJsPost })
        let r1 = await run(60, 50, 1, optValid, whOpt)
        let r2 = await run(60, 50, 1, optValid, whOpt)
        assert.equal(r1.err, null)
        assert.equal(r2.err, null)
        assert.deepEqual(whOpt, { mode: 'alive', execJsHead: 'let a = 1', execJsPost: ['let b = 2'] })
        assert.equal(whOpt.execJsPost, execJsPost)
        for (let key of ['mode', 'execJsHead', 'execJsPost']) {
            assert.deepEqual(r2.args[4][key], r1.args[4][key], key)
        }
        assert.deepEqual(Object.keys(r2.args[4]), Object.keys(r1.args[4]))
        assert.equal(r1.args[4].execJsHead[0], 'let a = 1')
        assert.equal(r1.args[4].execJsPost[0], 'let b = 2')
        assert.equal(r1.args[4].execJsPost.length, 2, 'the given code and the drawing code')
    })

    //R28: 空物件、未給與null皆以空設定繪圖(頁面程式碼宣告opt為{})
    it(`should draw with an empty, omitted or null opt `, async function() {
        for (let [label, args] of [['{}', [60, 50, 1, {}]], ['undefined', [60, 50, 1, undefined]], ['null', [60, 50, 1, null]], ['omitted', []]]) {
            let r = await run(...args)
            assert.equal(r.err, null, `opt=${label}`)
            assert.equal(r.res, 'STUB', `opt=${label}`)
            assert.equal(pageOpt(r.args[4]).json, '{}', `opt=${label}`)
        }
    })

    //R28: 非物件非字串(含空字串)者reject固定之Error, 且未到達出圖
    it(`should reject a fixed message when opt is neither an object nor a text `, async function() {
        for (let [label, opt] of [['\'\'', ''], ['123', 123], ['true', true], ['[]', []], ['[1]', [1]], ['Map', new Map([['a', 1]])], ['function', () => {}], ['inherited keys only', Object.create({ title: { text: 'x' } })]]) {
            let r = await run(60, 50, 1, opt, {})
            assertErr(r.err, 'E_INVALID_OPT', MSG_OPT, `opt=${label}`)
            assert.equal(r.args, null, `opt=${label}: the drawing must not be reached`)
        }
    })

    //R28: 物件無法序列化成JSON者reject固定之Error(不含引擎或存取器之文字), 且未到達出圖
    it(`should reject a fixed message when opt can not be serialized to JSON `, async function() {
        let cyclic = { title: { text: 'x' } }
        cyclic.self = cyclic
        let toJSON = () => {
            throw new Error('zqx-secret')
        }
        let cases = [
            ['cyclic', cyclic],
            ['BigInt', { series: [{ data: [BigInt(1)] }] }],
            ['toJSON returns undefined', { zqx: 1, toJSON: () => undefined }],
            ['throwing toJSON', { zqx: 1, toJSON }],
            ['throwing accessor', {
                get title() {
                    throw new Error('zqx-secret')
                }
            }],
        ]
        for (let [label, opt] of cases) {
            let r = await run(60, 50, 1, opt, {})
            assertErr(r.err, 'E_INVALID_OPT', MSG_OPT_JSON, `opt=${label}`)
            assert.equal(r.args, null, `opt=${label}: the drawing must not be reached`)
        }
    })

    //R22: 讀不到highcharts時reject固定之Error, 不帶原錯誤(其訊息含路徑); 以只匯出highcharts.js之假highcharts套件觸發
    it(`should reject a fixed message when highcharts can not be read `, async function() {
        let fd = path.join(fdCase, 'hcfail')
        let fdHc = path.join(fd, 'node_modules', 'highcharts')
        fs.mkdirSync(fdHc, { recursive: true })
        fs.writeFileSync(path.join(fdHc, 'package.json'), JSON.stringify({ name: 'highcharts', version: '0.0.0', exports: { './highcharts.js': './highcharts.js' } }), 'utf8')
        fs.writeFileSync(path.join(fdHc, 'highcharts.js'), '//fake', 'utf8')
        let copy = await makeCopy(fd)
        let err = await copy.draw(60, 50, 1, optValid, {}).catch((e) => e)
        assertErr(err, 'E_READ_HIGHCHARTS', MSG_HC, 'highcharts')
        assert.equal(copy.calls.length, 0, 'the drawing must not be reached')
        //檢查順序: opt無效者先於讀取highcharts
        assertErr(await copy.draw(60, 50, 1, 123, {}).catch((e) => e), 'E_INVALID_OPT', MSG_OPT, 'opt before highcharts')
    })

    //R18: 未給timeout時交給w-html2png之設定沒有timeout鍵(不限時); 給了者原樣
    it(`should not add a timeout to the settings given to the drawing `, async function() {
        for (let whOpt of [undefined, {}, { mode: 'alive' }]) {
            let r = await run(60, 50, 1, optValid, whOpt)
            assert.equal(r.err, null)
            assert.equal('timeout' in r.args[4], false)
        }
        assert.equal((await run(60, 50, 1, optValid, { timeout: 30000 })).args[4].timeout, 30000)
    })

    //R31: w-html2png以字串失敗者原樣reject(供服務以code分辨本套件之輸入錯誤與出圖失敗)
    it(`should reject the text of a failed drawing as it is `, async function() {
        let r = await run(60, 50, 1, { title: { text: 'zqx-fail' } }, {})
        assert.equal(r.err, 'invalid zqx: x')
        assert.ok(r.args !== null, 'the drawing is reached')
    })

    //R28正向對照: 有自有鍵之類別實例與字串程式碼照用
    it(`should accept a class instance with own keys and a text of code `, async function() {
        class Chart {
            constructor() {
                this.title = { text: 'zqx-title' }
            }
        }
        let r1 = await run(60, 50, 1, new Chart(), {})
        assert.equal(r1.err, null)
        assert.equal(pageOpt(r1.args[4]).json, '{"title":{"text":"zqx-title"}}')
        let r2 = await run(60, 50, 1, 'let opt = { zqx: 1 }', {})
        assert.equal(r2.err, null)
        assert.ok(r2.args[4].execJsPost[0].includes('let opt = { zqx: 1 }'))
    })

    //R8: 頁面內之物件opt與所給者之JSON相同, 不論文字含何種字元; 交給下層之程式碼不含字元「<」與「$」; 真瀏覽器之呈現見unit-inject.test.mjs
    it(`should give the page the same texts as an object opt without any less-than or dollar sign in the code `, async function() {
        let bs = String.fromCharCode(92) //反斜線
        for (let [label, text] of [
            ['repeated', 'a<b $1 c<d $2'],
            ['script end', '</script><script>x</script>'],
            ['comment', '<!-- <script>'],
            ['template', '$' + '{x}$& $\' $` $$'],
            ['line separators', `a${String.fromCharCode(0x2028)}b${String.fromCharCode(0x2029)}c\r\n\t\0`],
            ['quotes', `'"\`${bs} ${bs}${bs} ${bs}u003c ${bs}n`],
            ['wide', '中文 ' + String.fromCodePoint(0x1F600) + String.fromCharCode(0xD800)],
        ]) {
            let opt = { title: { text }, [text]: 1 }
            let r = await run(60, 50, 1, opt, {})
            assert.equal(r.err, null, label)
            let p = pageOpt(r.args[4])
            assert.equal(p.json, JSON.stringify(opt), label)
            assert.equal(/[<$]/.test(p.code), false, label)
        }
    })

    //R8: 頁面內之物件opt之鍵與所給者相同, 不論鍵名為何(經JSON取得之物件)
    it(`should give the page the same keys as an object opt read from JSON `, async function() {
        for (let json of ['{"b":2,"a":1,"10":3}', '{"__proto__":{"x":1},"b":2}', '{"constructor":{"x":1},"toString":2}']) {
            let opt = JSON.parse(json)
            let r = await run(60, 50, 1, opt, {})
            assert.equal(r.err, null, json)
            let p = pageOpt(r.args[4])
            assert.equal(p.json, JSON.stringify(opt), json)
            assert.deepEqual(p.keys, Object.keys(opt), json)
        }
    })

    //R28: 物件opt依JSON傳入頁面: 函數與undefined之成員不傳入, 陣列內者成為null; 字串opt原樣執行, 函數照用
    it(`should give the page an object opt as JSON and run a text opt as it is `, async function() {
        let opt = { a: { f: () => 1, u: undefined, d: new Date(0) }, b: [() => 1, undefined, NaN] }
        let r1 = await run(60, 50, 1, opt, {})
        assert.equal(pageOpt(r1.args[4]).json, '{"a":{"d":"1970-01-01T00:00:00.000Z"},"b":[null,null,null]}')
        let r2 = await run(60, 50, 1, 'let opt = { zqx: ((v) => v + 1)(1), f: () => 1 }', {})
        assert.deepEqual(pageOpt(r2.args[4]).keys, ['zqx', 'f'])
        assert.equal(pageOpt(r2.args[4]).json, '{"zqx":2}')
    })

    //R20: width、height小於1者取預設, 恰為1者照用; 交給下層之寬高與頁面內容器之寬高一致
    it(`should use the default width and height when they are below 1 `, async function() {
        for (let [label, v] of [['0.5', 0.5], ['0.999', 0.999], ['\'0.3\'', '0.3'], ['1e-9', 1e-9]]) {
            let rw = await run(v, 50, 2, optValid)
            assert.deepEqual(rw.args.slice(0, 3), [700, 50, 2], `width=${label}`)
            assert.ok(rw.args[3].includes('width:700px; height:50px;'), `width=${label}`)
            let rh = await run(60, v, 2, optValid)
            assert.deepEqual(rh.args.slice(0, 3), [60, 400, 2], `height=${label}`)
            assert.ok(rh.args[3].includes('width:60px; height:400px;'), `height=${label}`)
        }
        assert.deepEqual((await run(1, 1, 2, optValid)).args.slice(0, 3), [1, 1, 2])
        assert.deepEqual((await run('1', '1.5', 2, optValid)).args.slice(0, 3), [1, 2, 2])
        assert.deepEqual((await run(20000, 20000, 0.1, optValid)).args.slice(0, 3), [20000, 20000, 0.1])
        assert.deepEqual((await run(20001, 20001, 0.1, optValid)).args.slice(0, 3), [700, 400, 0.1])
    })

    //R20: 小數四捨五入為整數; 像素總量以取整後之寬高計, 超過64000000者三者皆取預設, 恰為上限者照用; 交給下層之寬高與頁面內容器之寬高一致
    it(`should round width and height before counting the pixels `, async function() {
        for (let [args, expect] of [
            [[8000, 8000, 1], [8000, 8000, 1]],
            [[8000, 8000, 1.000000001], [700, 400, 3]],
            [[8001, 8000, 1], [700, 400, 3]],
            [[8000, 8000.4, 1], [8000, 8000, 1]],
            [[8000, 8000.5, 1], [700, 400, 3]],
            [[799.4, 800.4, 10], [799, 800, 10]],
            [[799.5, 800.5, 10], [700, 400, 3]],
            [[32.6, 19631.6, 10], [700, 400, 3]],
            [[60.6, '50.4', 1], [61, 50, 1]],
            [[19999.6, 1.4, 1], [20000, 1, 1]],
            [[20000.4, 50, 1], [700, 50, 1]],
        ]) {
            let r = await run(...args, optValid)
            assert.deepEqual(r.args.slice(0, 3), expect, args.join(' x '))
            assert.ok(r.args[3].includes(`width:${expect[0]}px; height:${expect[1]}px;`), args.join(' x '))
        }
    })

    //R20: scale之下界維持大於0(小於1者照用), 上限10
    it(`should keep a scale between 0 and 1 `, async function() {
        assert.deepEqual((await run(60, 50, 0.5, optValid)).args.slice(0, 3), [60, 50, 0.5])
        assert.deepEqual((await run(60, 50, '0.01', optValid)).args.slice(0, 3), [60, 50, 0.01])
        assert.deepEqual((await run(60, 50, 0, optValid)).args.slice(0, 3), [60, 50, 3])
        assert.deepEqual((await run(60, 50, 10, optValid)).args.slice(0, 3), [60, 50, 10])
        assert.deepEqual((await run(60, 50, 10.5, optValid)).args.slice(0, 3), [60, 50, 3])
    })

    //R21: execJsHead、execJsPost為非空字串或陣列時排在本套件之程式碼之前, 其餘(含只有型別標籤像陣列之物件、無法讀取之陣列)視為未給, 不拋錯
    it(`should use execJsHead and execJsPost only when they are texts or arrays `, async function() {
        let revokedArray = Proxy.revocable([], {})
        revokedArray.revoke()
        let renamedArray = ['let a = 1']
        renamedArray[Symbol.toStringTag] = 'zqx'
        for (let key of ['execJsHead', 'execJsPost']) {
            let base = (await run(60, 50, 1, optValid, {})).args[4][key]
            for (let [label, v, given] of [
                ['text', 'let a = 1', ['let a = 1']],
                ['array', ['let a = 1', 'let b = 2'], ['let a = 1', 'let b = 2']],
                ['[]', [], []],
                ['\'\'', '', []],
                ['null', null, []],
                ['5', 5, []],
                ['{}', { length: 1, 0: 'let a = 1' }, []],
                ['tagged object', { [Symbol.toStringTag]: 'Array' }, []],
                ['tagged iterable', { [Symbol.toStringTag]: 'Array', [Symbol.iterator]: () => ['let a = 1'].values() }, []],
                ['array of another tag', renamedArray, ['let a = 1']],
                ['revoked array', revokedArray.proxy, []],
                ['blank text', ' \n', []],
                ['array with a number', ['let a = 1', 5], ['let a = 1', 5]],
                ['array with a blank text', ['', 'let a = 1'], ['', 'let a = 1']],
                ['[null]', [null], []],
                ['array with null', ['let a = 1', null], []],
                ['array with undefined', [undefined, 'let a = 1'], []],
                ['array with an object', ['let a = 1', {}], []],
                ['array with a boolean', [true], []],
                ['array with NaN', ['let a = 1', NaN], []],
                ['array with a hole', Array(2).fill('let a = 1', 1), []],
                ['[\'\']', [''], []],
            ]) {
                let r = await run(60, 50, 1, optValid, { [key]: v })
                assert.equal(r.err, null, `${key}=${label}`)
                assert.deepEqual(r.args[4][key], [...given, ...base], `${key}=${label}`)
            }
        }
    })

    //R21: 不採用之陣列於debug時提示一次, 訊息只含程式常數; 未給debug、有效者(含只有空白之字串)不提示
    it(`should warn about execJsHead and execJsPost that are not used when debug is true `, async function() {
        for (let key of ['execJsHead', 'execJsPost']) {
            let msg = `[w-hc2png WHc2png] invalid opt.${key}: must be a string or an array (a lone element must be effective), using default []`
            let msgItem = `[w-hc2png WHc2png] invalid opt.${key}[1]: must be a string or a number, using default []`
            for (let [label, v, expect] of [
                ['array with null', ['zqx-code', null], [msgItem]],
                ['[\'\']', [''], [msg]],
                ['5', 5, [msg]],
                ['blank', ' ', []],
                ['valid', ['zqx-code'], []],
            ]) {
                getOptReader.resetWarned() //警告每行程每鍵一次, 使各案互不影響
                let logs = []
                let funLog = (...args) => logs.push(args)
                await run(60, 50, 1, optValid, { [key]: v, debug: true, funLog })
                assert.deepEqual(logs.map((args) => args[0]), expect, `${key}=${label}`)
                assert.ok(!util.inspect(logs).includes('zqx-code'), `${key}=${label}: the given code is not in the warning`)
                logs.length = 0
                getOptReader.resetWarned()
                await run(60, 50, 1, optValid, { [key]: v, funLog })
                assert.equal(logs.length, 0, `${key}=${label}, without debug`)
            }
        }
    })

    //R21: 只讀whOpt之自有鍵, 不沿原型鏈
    it(`should read only own keys of whOpt `, async function() {
        let base = (await run(60, 50, 1, optValid, {})).args[4]
        let keys = { execJsHead: 'let a = 1', execJsPost: 'let b = 2', funPageWait: () => false, funLog: () => {} }
        let r = null
        try {
            for (let key of Object.keys(keys)) {
                Reflect.defineProperty(Object.prototype, key, { value: keys[key], configurable: true, writable: true, enumerable: false })
            }
            r = await run(60, 50, 1, optValid, {})
        }
        finally {
            for (let key of Object.keys(keys)) {
                delete Object.prototype[key]
            }
        }
        assert.equal(r.err, null)
        assert.deepEqual([r.args[4].execJsHead, r.args[4].execJsPost], [base.execJsHead, base.execJsPost])
        assert.equal(genPage({ nodes: [genNode([false])] })(r.args[4]), true, 'the inherited funPageWait is not used')
    })

    //=== 沒有畫出圖表 ===

    //R11: 圖表容器內是空的(或只有未畫任何東西即失敗之圖表)且沒有任何繪製完成之圖表者視為沒有畫出, 其餘照常
    it(`should tell a page without a chart from the others `, async function() {
        let whOpt = (await run(60, 50, 1, optValid, {})).args[4]
        let blank = genNode([true, true]) //只有defs內之圖形
        let partial = genNode([true, false])
        for (let [label, page, isDrawn] of [
            ['nothing in the container', { nodes: [], charts: [] }, false],
            ['no highcharts', { nodes: [] }, false],
            ['destroyed charts only', { nodes: [], charts: [undefined, undefined] }, false],
            ['a chart that failed before drawing', { nodes: [blank], charts: [{ container: blank }] }, false],
            ['two charts that failed before drawing', { nodes: [blank, blank], charts: [{ container: blank }] }, false],
            ['a drawn chart', { nodes: [blank], charts: [{ container: blank, hasRendered: true }] }, true],
            ['a drawn chart out of the container', { nodes: [], charts: [undefined, { container: genNode(), hasRendered: true }] }, true],
            ['a chart that failed after drawing something', { nodes: [partial], charts: [{ container: partial }] }, true],
            ['own content in the container', { nodes: [genNode()], charts: [] }, true],
            ['own content next to a failed chart', { nodes: [blank, genNode()], charts: [{ container: blank }] }, true],
            ['the container is removed', { nodes: null, charts: [] }, true],
            ['an open shadow root with own content', { nodes: [], shadow: [genNode()], charts: [] }, true],
            ['an open shadow root with own content, no highcharts', { nodes: [], shadow: [genNode()] }, true],
            ['an empty open shadow root', { nodes: [], shadow: [], charts: [] }, false],
            ['an empty open shadow root, own content in the container', { nodes: [genNode()], shadow: [], charts: [] }, true],
            ['a chart that failed before drawing in an open shadow root', { nodes: [], shadow: [blank], charts: [{ container: blank }] }, false],
            ['own content next to a failed chart in an open shadow root', { nodes: [], shadow: [blank, genNode()], charts: [{ container: blank }] }, true],
        ]) {
            let call = genPage(page)
            if (isDrawn) {
                assert.equal(call(whOpt), true, label)
            }
            else {
                assert.throws(() => call(whOpt), { message: 'w-hc2png: no chart is drawn' }, label)
            }
        }
    })

    //R11: 沒有畫出圖表者reject固定之Error, 不含頁面之文字; 有畫出者照常resolve
    it(`should reject a fixed message when no chart is drawn `, async function() {
        fake.act = (whOpt) => {
            let msg = failWait(whOpt)
            return msg === null ? Promise.resolve('STUB') : Promise.reject(msg)
        }
        let warns = await withWarn(async () => {
            for (let [label, opt] of [['object', { chart: { type: 'zqx' } }], ['text', '(function () { return {} })()']]) {
                let r = await run(60, 50, 1, opt, {})
                assertErr(r.err, 'E_INVALID_OPT', MSG_OPT_DRAW, label)
            }
        })
        assert.deepEqual(warns, Array(2).fill(['w-html2png: funPageWait failed', { step: 'funPageWait', attempt: 1, errType: 'Error' }]))
        fake.act = (whOpt) => Promise.resolve(failWait(whOpt, genPage({ nodes: [genNode([false])] })) === null ? 'STUB' : 'FAIL')
        assert.equal((await run(60, 50, 1, optValid, {})).res, 'STUB')
    })

    //R11: 只有最後一次嘗試因沒有畫出圖表而失敗者才改以固定之Error, 其餘失敗原樣交出(同一呼叫之前幾次嘗試不影響)
    it(`should reject other failures as they are even after an attempt without a chart `, async function() {
        let fails = {
            blank: (whOpt, i) => failWait(whOpt, genPage(), i),
            timeout: (whOpt, i) => {
                whOpt.funLog('w-html2png: funPageWait failed', { step: 'funPageWait', attempt: i, errType: 'TimeoutError' }, new Error('Timeout 60000ms exceeded.'))
                return 'funPageWait failed (TimeoutError) in fun(page)'
            },
            shot: (whOpt, i) => {
                whOpt.funLog('w-html2png: page.screenshot() failed', { step: 'page.screenshot()', attempt: i, errType: 'Error' }, new Error('x'))
                return 'page.screenshot() failed (Error) in fun(page)'
            },
            silent: () => 'timeout[5ms] in funPageWait', //被放棄之嘗試沒有紀錄
            page: (whOpt, i) => `${failWait(whOpt, genPage(), i)}\npage error: zqx in pageerror\n`,
            noDetail: (whOpt, i) => {
                whOpt.funLog('w-html2png: funPageWait failed', { step: 'funPageWait', attempt: i, errType: 'null' }, null)
                return 'funPageWait failed (null) in fun(page)'
            },
        }
        for (let [steps, expect] of [
            [['blank', 'timeout'], 'funPageWait failed (TimeoutError) in fun(page)'],
            [['blank', 'shot'], 'page.screenshot() failed (Error) in fun(page)'],
            [['blank', 'silent'], 'timeout[5ms] in funPageWait'],
            [['page'], 'page error: zqx in fun(page)\n'],
            [['noDetail'], 'funPageWait failed (null) in fun(page)'],
            [['timeout', 'blank'], null],
        ]) {
            let label = steps.join(', ')
            fake.act = (whOpt) => {
                let msg = null
                steps.forEach((k, i) => {
                    msg = fails[k](whOpt, i + 1)
                })
                return Promise.reject(msg)
            }
            let r = await run(60, 50, 1, optValid, { funLog: () => {} })
            if (expect === null) {
                assertErr(r.err, 'E_INVALID_OPT', MSG_OPT_DRAW, label)
            }
            else {
                assert.equal(r.err, expect, label)
            }
        }
        let err = new Error('zqx')
        fake.act = (whOpt) => {
            failWait(whOpt)
            return Promise.reject(err)
        }
        assert.ok((await run(60, 50, 1, optValid, { funLog: () => {} })).err === err, 'an Error is given as it is')
    })

    //R11: 沒有畫出圖表之嘗試, 其後關閉頁面亦失敗者(另有一則紀錄), 仍為沒有畫出圖表
    it(`should reject the fixed message when closing the page fails as well `, async function() {
        fake.act = (whOpt) => {
            let msg = failWait(whOpt)
            whOpt.funLog('w-html2png: page.close() failed', { step: 'page.close()', attempt: 1, errType: 'Error' }, new Error('x'))
            return Promise.reject(`${msg}\npage.close() failed (Error) in page.close()\n`)
        }
        assertErr((await run(60, 50, 1, optValid, { funLog: () => {} })).err, 'E_INVALID_OPT', MSG_OPT_DRAW, 'closing fails')
    })

    //R11: 未給funRetry者, 沒有畫出圖表時不再試, 其他失敗照舊用完次數; 給了會插入頁面之scriptsHead者一律照舊重試, 其有無之判定同w-html2png(任一元素不合者整個鍵不採用, 空白者略過)
    it(`should not try again when no chart is drawn unless scriptsHead is given `, async function() {
        let noChart = (whOpt, i) => failWait(whOpt, genPage(), i)
        let shot = (whOpt, i) => {
            whOpt.funLog('w-html2png: page.screenshot() failed', { step: 'page.screenshot()', attempt: i, errType: 'Error' }, new Error('x'))
            return 'page.screenshot() failed (Error) in fun(page)'
        }
        let pageError = (whOpt, i) => `${failWait(whOpt, genPage(), i)}\npage error: zqx in pageerror\n`
        let done = () => null
        let draw = async (whOpt, steps) => {
            let n = {}
            fake.act = (o) => drawRetry(o, steps, [], n)
            let r = await run(60, 50, 1, optValid, { funLog: () => {}, ...whOpt })
            return { ...r, count: n.count }
        }
        let url = 'https://a.example/a.js'
        for (let [label, whOpt, count] of [
            ['nothing', {}, 1],
            ['undefined', { scriptsHead: undefined }, 1],
            ['null', { scriptsHead: null }, 1],
            ['[]', { scriptsHead: [] }, 1],
            ['[\'\']', { scriptsHead: [''] }, 1],
            ['blank items', { scriptsHead: ['', ' '] }, 1],
            ['text', { scriptsHead: url }, 1],
            ['an invalid item', { scriptsHead: [url, null] }, 1],
            ['NaN', { scriptsHead: [NaN] }, 1],
            ['stylesHead only', { stylesHead: [url] }, 1],
            ['funRetry not a function', { funRetry: 'x' }, 1],
            ['one url', { scriptsHead: [url] }, 3],
            ['a blank item and a url', { scriptsHead: ['', url] }, 3],
            ['URL object', { scriptsHead: [new URL(url)] }, 3],
            ['number', { scriptsHead: [5] }, 3],
            ['one url, funRetry not a function', { scriptsHead: [url], funRetry: 'x' }, 3],
        ]) {
            let r = await draw(whOpt, [noChart, noChart, noChart])
            assertErr(r.err, 'E_INVALID_OPT', MSG_OPT_DRAW, label)
            assert.equal(r.count, count, label)
        }
        let r = await draw({ scriptsHead: [url] }, [noChart, done])
        assert.deepEqual([r.res, r.count], ['STUB', 2], 'a script that fails to load once')

        r = await draw({}, [shot, shot, shot])
        assert.deepEqual([r.err, r.count], ['page.screenshot() failed (Error) in fun(page)', 3], 'other failures')
        r = await draw({}, [shot, noChart, done])
        assertErr(r.err, 'E_INVALID_OPT', MSG_OPT_DRAW, 'no chart after another failure')
        assert.equal(r.count, 2)
        r = await draw({}, [pageError, pageError, done])
        assert.deepEqual([r.res, r.count], ['STUB', 3], 'a page error of rejectOnPageError is not a page without a chart')
    })

    //R11: 給了funRetry者每次失敗皆由其判定, 所收之引數為w-html2png所給者; 恰回傳false才停止
    it(`should let the given funRetry decide after every failure `, async function() {
        let noChart = (whOpt, i) => failWait(whOpt, genPage(), i)
        let shot = () => 'page.screenshot() failed (Error) in fun(page)'
        let run3 = async (whOpt, steps) => {
            let n = {}
            fake.act = (o) => drawRetry(o, steps, [], n)
            let r = await run(60, 50, 1, optValid, { funLog: () => {}, ...whOpt })
            return { ...r, count: n.count }
        }
        let asked = []
        let genRetry = (v) => (...args) => {
            asked.push(args)
            return v
        }
        for (let more of [{}, { scriptsHead: ['https://a.example/a.js'] }]) {
            asked.length = 0
            let r = await run3({ funRetry: genRetry(true), ...more }, [noChart, shot, noChart])
            assertErr(r.err, 'E_INVALID_OPT', MSG_OPT_DRAW, 'true')
            assert.equal(r.count, 3)
            assert.deepEqual(asked, [
                ['funPageWait failed (Error) in fun(page)', { attempt: 1, retry: 3 }],
                ['page.screenshot() failed (Error) in fun(page)', { attempt: 2, retry: 3 }],
            ])
            r = await run3({ funRetry: genRetry(false), ...more }, [noChart, noChart])
            assertErr(r.err, 'E_INVALID_OPT', MSG_OPT_DRAW, 'false, no chart')
            assert.equal(r.count, 1)
            r = await run3({ funRetry: genRetry(false), ...more }, [shot, shot])
            assert.deepEqual([r.err, r.count], ['page.screenshot() failed (Error) in fun(page)', 1])
            r = await run3({ funRetry: genRetry(undefined), ...more }, [noChart, noChart])
            assert.equal(r.count, 2, 'undefined')
        }
        getOptReader.resetWarned()
        let logs = []
        fake.act = () => Promise.resolve('STUB')
        await run(60, 50, 1, optValid, { debug: true, funLog: (...args) => logs.push(args), funRetry: 'x' })
        assert.deepEqual(logs.map((args) => args[0]), ['[w-hc2png WHc2png] invalid opt.funRetry: must be a function, using default null'])
    })

    //R11: 沒有畫出圖表而頁面有錯誤者(whOpt.rejectOnPageError), 對外之訊息與直接交給w-html2png者相同, 只有頁面自己之錯誤; 失敗另有原因者逐字不變
    //  各案之輸入為w-html2png 1.0.141之訊息格式(真瀏覽器之對應案見unit-WHc2pngDraw.test.mjs); 交給funRetry者與reject者相同, 重試與否不變
    it(`should give only the errors of the page when no chart is drawn and the page has errors `, async function() {
        let head = 'funPageWait failed (Error) in fun(page)\npage error: '
        let mark = 'w-hc2png: no chart is drawn'
        let close = '\npage.close() failed (Error) in page.close()\n'
        for (let [label, msg, expect] of [
            ['one error', `${head}zqx | ${mark} in pageerror\n`, 'page error: zqx in fun(page)\n'],
            ['errors before and after', `${head}zqx1 | ${mark} | zqx2 in pageerror\n`, 'page error: zqx1 | zqx2 in fun(page)\n'],
            ['an error after', `${head}${mark} | zqx in pageerror\n`, 'page error: zqx in fun(page)\n'],
            ['an error with the separator', `${head}a | b | ${mark} in pageerror\n`, 'page error: a | b in fun(page)\n'],
            ['an error of several lines', `${head}a in pageerror\nb | ${mark} in pageerror\n`, 'page error: a in pageerror\nb in fun(page)\n'],
            ['an error that has the mark in its text', `${head}see ${mark} | ${mark} in pageerror\n`, `page error: see ${mark} in fun(page)\n`],
            ['an error without text', `${head} | ${mark} in pageerror\n`, 'page error:  in fun(page)\n'],
            ['closing the page fails as well', `${head}zqx | ${mark} in pageerror${close}`, `page error: zqx in fun(page)${close}`],
            ['a failed screenshot', 'page.screenshot() failed (Error) in fun(page)\npage error: zqx in pageerror\n', null],
            ['timeout', 'timeout[5ms] in funPageWait', null],
        ]) {
            let asked = []
            let n = {}
            let noChart = (whOpt, i) => {
                failWait(whOpt, genPage(), i)
                return msg
            }
            fake.act = (o) => drawRetry(o, [noChart, noChart], [], n)
            let funRetry = (...args) => {
                asked.push(args)
                return true
            }
            let r = await run(60, 50, 1, optValid, { funLog: () => {}, rejectOnPageError: true, funRetry })
            assert.equal(r.err, expect ?? msg, label)
            assert.deepEqual([asked, n.count], [[[expect ?? msg, { attempt: 1, retry: 2 }]], 2], label)
            r = await run(60, 50, 1, optValid, { funLog: () => {}, rejectOnPageError: true })
            assert.deepEqual([r.err, n.count], [expect ?? msg, 2], `${label}, no funRetry: tried again`)
        }
        //使用端自己之funPageWait拋錯者不是沒有畫出圖表, 訊息不變
        let msg = `${head}zqx | wait-probe in pageerror\n`
        fake.act = (o) => {
            o.funLog('w-html2png: funPageWait failed', { step: 'funPageWait', attempt: 1, errType: 'Error' }, new Error('wait-probe'))
            return Promise.reject(msg)
        }
        assert.equal((await run(60, 50, 1, optValid, { funLog: () => {}, rejectOnPageError: true })).err, msg)
    })

    //R11: 沒有畫出圖表而頁面沒有錯誤者, 給了rejectOnPageError與未給者相同: 不再試, reject固定之Error; 交給funRetry者不含本套件內部之文字
    it(`should treat no chart without a page error the same with rejectOnPageError `, async function() {
        let first = 'funPageWait failed (Error) in fun(page)'
        let close = 'page.close() failed (Error) in page.close()\n'
        for (let [label, msg, expect] of [
            ['rejectOnPageError is given', `${first}\npage error: w-hc2png: no chart is drawn in pageerror\n`, `${first}\n`],
            ['closing the page fails as well', `${first}\npage error: w-hc2png: no chart is drawn in pageerror\n${close}`, `${first}\n${close}`],
            ['rejectOnPageError is not given', `${first}\n`, `${first}\n`],
        ]) {
            let asked = []
            let n = {}
            let noChart = (whOpt, i) => {
                failWait(whOpt, genPage(), i)
                return msg
            }
            fake.act = (o) => drawRetry(o, [noChart, noChart], [], n)
            let r = await run(60, 50, 1, optValid, { funLog: () => {}, rejectOnPageError: true })
            assertErr(r.err, 'E_INVALID_OPT', MSG_OPT_DRAW, label)
            assert.equal(n.count, 1, `${label}: not tried again`)
            let funRetry = (...args) => {
                asked.push(args)
                return true
            }
            r = await run(60, 50, 1, optValid, { funLog: () => {}, rejectOnPageError: true, funRetry })
            assertErr(r.err, 'E_INVALID_OPT', MSG_OPT_DRAW, `${label}, funRetry`)
            assert.deepEqual([asked, n.count], [[[expect, { attempt: 1, retry: 2 }]], 2], `${label}, funRetry`)
        }
    })

    //R11: 啟動瀏覽器失敗之原錯誤照常交給funLog, 不當成沒有畫出圖表, 照舊重試
    it(`should give the original error of a failed launch to funLog `, async function() {
        let logs = []
        let n = {}
        let err = new Error('spawn zqx')
        let launch = (whOpt, i) => {
            whOpt.funLog('w-html2png: launch browser failed', { step: 'launch browser', attempt: i, errType: 'Error' }, err)
            return '[E_LAUNCH] browser launch failed in exec'
        }
        fake.act = (o) => drawRetry(o, [launch, launch], [], n)
        let r = await run(60, 50, 1, optValid, { funLog: (...args) => logs.push(args) })
        assert.deepEqual([r.err, n.count], ['[E_LAUNCH] browser launch failed in exec', 2])
        assert.deepEqual(logs.map((args) => [args[0], args[1].attempt, args[2].message]), [1, 2].map((i) => ['w-html2png: launch browser failed', i, 'spawn zqx']))
    })

    //R11: 使用端給了funPageWait者, 於其回報完成後才檢查: 未完成(假值, 非同步者為解析後之值)時原樣交回, 由w-html2png再次執行; 函數之各種寫法皆可, 同一頁面內之狀態跨次保留; 其拋錯者為一般之出圖失敗
    it(`should check the page after the given funPageWait is done `, async function() {
        let o = {
            method() {
                return window.isReady //eslint-disable-line no-undef
            },
            async asyncMethod() {
                return window.isReady //eslint-disable-line no-undef
            },
        }
        let drawn = [genNode([false])]
        for (let [label, funPageWait, isAsync] of [
            ['function', function () {
                return window.isReady //eslint-disable-line no-undef
            }, false],
            ['arrow', () => window.isReady, false], //eslint-disable-line no-undef
            ['method', o.method, false],
            ['async arrow', async () => window.isReady, true], //eslint-disable-line no-undef
            ['async method', o.asyncMethod, true],
            ['async method with blanks around its text', Object.assign(() => {}, { toString: () => '\n  async ready() { return window.isReady }\n' }), true],
        ]) {
            let whOpt = (await run(60, 50, 1, optValid, { funPageWait })).args[4]
            for (let v of [false, 0, '', null, undefined, NaN]) {
                let first = genPage({ isReady: v })(whOpt)
                assert.equal(first !== null && typeof first === 'object', isAsync, `${label}: only an async function gives a promise`)
                assert.ok(Object.is(await first, v), `${label}: ${String(v)} is given back without a check`)
            }
            assert.equal(await genPage({ isReady: 'zqx', nodes: drawn })(whOpt), 'zqx', `${label}: ready with a chart`)
            await assert.rejects(async () => genPage({ isReady: true })(whOpt), { message: 'w-hc2png: no chart is drawn' }, `${label}: ready without a chart`)
        }
        let third = () => {
            window.n = (window.n || 0) + 1 //eslint-disable-line no-undef
            return window.n >= 3 //eslint-disable-line no-undef
        }
        let whOpt = (await run(60, 50, 1, optValid, { funPageWait: third })).args[4]
        let call = genPage({ nodes: drawn })
        assert.deepEqual([call(whOpt), call(whOpt), call(whOpt)], [false, false, true])
        let counted = function ready() {
            ready.n = (ready.n || 0) + 1
            return ready.n >= 3
        }
        whOpt = (await run(60, 50, 1, optValid, { funPageWait: counted })).args[4]
        call = genPage({ nodes: drawn })
        assert.deepEqual([call(whOpt), call(whOpt), call(whOpt)], [false, false, true], 'the function is the same one in every call')
        let late = async () => {
            await null
            document.getElementById('hc').childNodes.push(window.mark) //eslint-disable-line no-undef
            return 'zqx'
        }
        whOpt = (await run(60, 50, 1, optValid, { funPageWait: late })).args[4]
        assert.equal(await genPage({ mark: drawn[0] })(whOpt), 'zqx', 'a chart drawn before an async function is settled is seen')

        //其this為window, 引數只有一個; 只有then方法之物件同Promise, 以其值判定
        let sees = {
            function: function (...args) {
                return [this === window, args.length] //eslint-disable-line no-undef
            },
            method(...args) {
                return [this === window, args.length] //eslint-disable-line no-undef
            },
            async asyncMethod(...args) {
                return [this === window, args.length] //eslint-disable-line no-undef
            },
        }
        for (let k of Object.keys(sees)) {
            whOpt = (await run(60, 50, 1, optValid, { funPageWait: sees[k] })).args[4]
            assert.deepEqual([...await genPage({ nodes: drawn })(whOpt)], [true, 1], `${k}: called without a receiver`)
        }
        let thenable = () => ({
            then: (f) => {
                f(window.isReady) //eslint-disable-line no-undef
            }
        })
        whOpt = (await run(60, 50, 1, optValid, { funPageWait: thenable })).args[4]
        assert.equal(await genPage({ isReady: false })(whOpt), false, 'a thenable that is not ready')
        assert.equal(await genPage({ isReady: true, nodes: drawn })(whOpt), true, 'a thenable that is ready')
        await assert.rejects(async () => genPage({ isReady: true })(whOpt), { message: 'w-hc2png: no chart is drawn' }, 'a thenable, ready without a chart')

        fake.act = (whOpt) => Promise.reject(failWait(whOpt))
        let failed = () => {
            throw new Error('zqx')
        }
        let r = await run(60, 50, 1, optValid, { funLog: () => {}, funPageWait: failed })
        assert.equal(r.err, 'funPageWait failed (Error) in fun(page)')
    })

    //R11: 出圖之診斷仍依使用端之funLog、logDetail輸出, 同直接使用w-html2png; 給了而非函數之funPageWait視為未給, debug時提示
    it(`should keep funLog, logDetail and debug of whOpt working `, async function() {
        let label = 'w-html2png: page.goto() failed'
        let safe = { step: 'page.goto()', attempt: 2, errType: 'Error' }
        let info = { fn: 'w-html2png', reason: 'invalid', key: 'retry' }
        fake.act = (whOpt) => {
            whOpt.funLog(label, safe, new Error('zqx-detail'))
            whOpt.funLog('[w-html2png] invalid opt.retry', info)
            return Promise.resolve('STUB')
        }
        let logs = []
        let funLog = (...args) => logs.push(args)
        assert.deepEqual(await withWarn(() => run(60, 50, 1, optValid, { funLog })), [])
        assert.equal(logs.length, 2)
        assert.deepEqual(logs[0].slice(0, 2), [label, safe])
        assert.equal(logs[0][2].message, 'zqx-detail')
        assert.deepEqual(logs[1], ['[w-html2png] invalid opt.retry', info])

        for (let whOpt of [{}, { funLog: 'x' }, { logDetail: 'x' }]) {
            assert.deepEqual(await withWarn(() => run(60, 50, 1, optValid, whOpt)), [[label, safe], ['[w-html2png] invalid opt.retry']])
        }
        let [w] = await withWarn(() => run(60, 50, 1, optValid, { logDetail: true }))
        assert.equal(w[0], label)
        assert.ok(util.inspect(w[1]).includes('zqx-detail'), 'the console has the original error only when logDetail is true')

        fake.act = null
        logs.length = 0
        let r = await run(60, 50, 1, optValid, { debug: true, funLog, funPageWait: 'x' })
        assert.equal(genPage({ nodes: [genNode([false])] })(r.args[4]), true)
        assert.deepEqual(logs.map((args) => args[0]), ['[w-hc2png WHc2png] invalid opt.funPageWait: must be a function, using default null'])
    })

})
