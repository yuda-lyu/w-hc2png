import fs from 'fs'
import path from 'path'
import assert from 'assert/strict'
import { createRequire } from 'module'
import { fileURLToPath, pathToFileURL } from 'url'


//排程第1499項(HC-n2)與第1078項①②: WHc2png於交給w-html2png之前之輸入處置
//帳本R27: whOpt為undefined、null時取{}; 給了而非一般物件(原型為Object.prototype或null者以外), 或讀取其屬性即拋錯者, reject固定字串'invalid whOpt: must be a readable object', 先於其他任何處理; 不改寫呼叫端之whOpt
//帳本R28: opt未給或為null時取{}; 為物件(含空物件{})或非空字串時採用, 其餘reject固定字串'invalid opt: must be an object or a non-empty string of JavaScript code'
//帳本R20: width、height為1至20000, 0與1之間者亦視為無效而取預設; scale之下界維持大於0
//本檔以src副本搭配替身w-html2png(只記錄引數, 不起瀏覽器)觀察「交給下層之值」與「有無到達出圖」; 真瀏覽器之對應案見unit-WHc2pngOpt.test.mjs


let fdCase = path.resolve('./test/_tmp/unit-WHc2pngInput')
let MSG_WHOPT = 'invalid whOpt: must be a readable object'
let MSG_OPT = 'invalid opt: must be an object or a non-empty string of JavaScript code'
let optValid = { series: [{ data: [1, 3, 2, 4] }] }


//STUB, 替身之程式碼: 記錄每次呼叫之引數並回傳固定字串
let STUB = `
let calls = []
let fake = (...args) => {
    calls.push(args)
    return Promise.resolve('STUB')
}
fake.calls = calls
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


describe(`unit-WHc2pngInput`, function() {

    let WHc2pngCopy = null
    let calls = null

    before(async function() {
        fs.rmSync(fdCase, { recursive: true, force: true })
        let fdSrc = path.join(fdCase, 'src')
        let fdFake = path.join(fdCase, 'node_modules', 'w-html2png')
        fs.mkdirSync(fdSrc, { recursive: true })
        fs.mkdirSync(fdFake, { recursive: true })
        let fp = path.join(fdSrc, 'WHc2png.mjs')
        fs.copyFileSync(fileURLToPath(new URL('../src/WHc2png.mjs', import.meta.url)), fp)
        fs.writeFileSync(path.join(fdFake, 'package.json'), JSON.stringify({ name: 'w-html2png', version: '0.0.0', main: 'index.cjs' }), 'utf8')
        fs.writeFileSync(path.join(fdFake, 'index.cjs'), STUB, 'utf8')
        WHc2pngCopy = (await import(pathToFileURL(fp).href)).default
        calls = createRequire(fp)('w-html2png').calls
        assert.ok(Array.isArray(calls), 'premise: the copy uses the recording stub')
    })

    after(function() {
        fs.rmSync(fdCase, { recursive: true, force: true })
    })

    beforeEach(function() {
        calls.length = 0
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

    //R27: 逐一reject固定字串(恰等, 故不含輸入值與原錯誤), 且未到達出圖
    it(`should reject a fixed message before drawing when whOpt is not a readable plain object `, async function() {
        for (let [label, whOpt] of INVALIDS) {
            let r = await run(60, 50, 1, optValid, whOpt)
            assert.equal(r.err, MSG_WHOPT, `whOpt=${label}`)
            assert.equal(r.args, null, `whOpt=${label}: the drawing must not be reached`)
        }
    })

    //R27「先於其他任何處理」: opt同時無效時, 回報者為whOpt
    it(`should check whOpt before opt `, async function() {
        let r = await run(60, 50, 1, 123, 'ab')
        assert.equal(r.err, MSG_WHOPT)
    })

    //R27正向對照: 未給、null、空物件、無原型物件皆照常交給下層, 且所給之鍵原樣傳遞
    it(`should accept an omitted, null, empty or null-prototype whOpt `, async function() {
        for (let [label, whOpt] of [['undefined', undefined], ['null', null], ['{}', {}], ['null prototype', Object.create(null)]]) {
            let r = await run(60, 50, 1, optValid, whOpt)
            assert.equal(r.err, null, `whOpt=${label}`)
            assert.equal(r.res, 'STUB', `whOpt=${label}`)
            assert.deepEqual(Object.keys(r.args[4]), ['execJsHead', 'execJsPost'], `whOpt=${label}`)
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
        assert.deepEqual(r2.args[4], r1.args[4])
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
            assert.ok(r.args[4].execJsPost[0].includes('let opt={};'), `opt=${label}`)
        }
    })

    //R28: 非物件非字串(含空字串)者reject固定字串, 且未到達出圖
    it(`should reject a fixed message when opt is neither an object nor a text `, async function() {
        for (let [label, opt] of [['\'\'', ''], ['123', 123], ['true', true], ['[]', []], ['[1]', [1]], ['Map', new Map([['a', 1]])], ['function', () => {}], ['inherited keys only', Object.create({ title: { text: 'x' } })]]) {
            let r = await run(60, 50, 1, opt, {})
            assert.equal(r.err, MSG_OPT, `opt=${label}`)
            assert.equal(r.args, null, `opt=${label}: the drawing must not be reached`)
        }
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
        assert.ok(r1.args[4].execJsPost[0].includes('let opt={"title":{"text":"zqx-title"}};'))
        let r2 = await run(60, 50, 1, 'let opt = { zqx: 1 }', {})
        assert.equal(r2.err, null)
        assert.ok(r2.args[4].execJsPost[0].includes('let opt = { zqx: 1 }'))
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
        assert.deepEqual((await run('1', '1.5', 2, optValid)).args.slice(0, 3), [1, 1.5, 2])
        assert.deepEqual((await run(20000, 20000, 0.1, optValid)).args.slice(0, 3), [20000, 20000, 0.1])
        assert.deepEqual((await run(20001, 20001, 0.1, optValid)).args.slice(0, 3), [700, 400, 0.1])
    })

    //R20: scale之下界維持大於0(小於1者照用), 上限10
    it(`should keep a scale between 0 and 1 `, async function() {
        assert.deepEqual((await run(60, 50, 0.5, optValid)).args.slice(0, 3), [60, 50, 0.5])
        assert.deepEqual((await run(60, 50, '0.01', optValid)).args.slice(0, 3), [60, 50, 0.01])
        assert.deepEqual((await run(60, 50, 0, optValid)).args.slice(0, 3), [60, 50, 3])
        assert.deepEqual((await run(60, 50, 10, optValid)).args.slice(0, 3), [60, 50, 10])
        assert.deepEqual((await run(60, 50, 10.5, optValid)).args.slice(0, 3), [60, 50, 3])
    })

})
