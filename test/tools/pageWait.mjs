import vm from 'vm'


//pageWait: 以最小之假頁面執行交給w-html2png之funPageWait(帳本R11), 供不起瀏覽器之測試觀察「何種頁面視為沒有畫出圖表」; 真瀏覽器之對應案見unit-WHc2pngDraw.test.mjs
//  假頁面只有圖表容器(#hc)、其子節點與Highcharts.charts; 真頁面另有版面、網路與計時器


//genNode, 圖表容器之子節點: marks為其內各圖形元素是否位於defs內(true為在內, 即不可見)
function genNode(marks = []) {
    let items = marks.map((inDefs) => ({ closest: () => (inDefs ? {} : null) }))
    return { querySelectorAll: () => items }
}


//genPage, 建立假頁面: nodes為圖表容器之子節點(null代表容器已被移除), shadow為容器之open Shadow DOM之子節點(未給代表沒有Shadow DOM或其mode為closed, 真頁面此時shadowRoot皆為null), charts為Highcharts.charts(undefined代表沒有Highcharts), more為頁面之其他全域變數
//  回傳函數call(whOpt), 執行一次funPageWait(同一頁面可重複呼叫, 同w-html2png之輪詢), 回傳其回傳值, 拋錯者原樣拋出
function genPage({ nodes = [], shadow, charts, ...more } = {}) {
    let el = nodes === null ? null : { childNodes: nodes, shadowRoot: shadow === undefined ? null : { childNodes: shadow } }
    let page = { document: { getElementById: (id) => (id === 'hc' ? el : null) }, ...more }
    if (charts !== undefined) {
        page.Highcharts = { charts }
    }
    vm.createContext(page)
    page.window = vm.runInContext('this', page) //同真頁面, window即全域物件, 使不帶接收者之呼叫其this為window
    let fun = null
    return (whOpt) => {
        if (fun === null) {
            fun = vm.runInContext(`(${String(whOpt.funPageWait)})`, page, { timeout: 5000 })
        }
        return fun(null)
    }
}


//failWait, 仿w-html2png於funPageWait拋錯時之作法: 原錯誤只交funLog, 回傳對外之固定訊息; 沒有拋錯者回傳null
function failWait(whOpt, call = genPage(), attempt = 1) {
    try {
        call(whOpt)
    }
    catch (err) {
        whOpt.funLog('w-html2png: funPageWait failed', { step: 'funPageWait', attempt, errType: 'Error' }, new Error(err.message)) //真品收到者為Playwright於Node端建立之Error, 非頁面內之物件
        return 'funPageWait failed (Error) in fun(page)'
    }
    return null
}


//drawRetry, 仿w-html2png之重試: steps逐次為各次嘗試, 為函數(whOpt, i)=>失敗訊息或null(成功); 每次失敗後先交funLog(由steps為之), 尚有剩餘次數才問whOpt.funRetry, 恰回傳false即不再試(真品另於重試前等待5秒)
//  回傳Promise, 同w-html2png之結果; asked為每次詢問之引數, 由呼叫端給予陣列收集; 嘗試次數為n.count
function drawRetry(whOpt, steps, asked = [], n = {}) {
    let retry = steps.length
    n.count = 0
    for (let i = 1; ; i++) {
        n.count = i
        let msg = steps[i - 1](whOpt, i)
        if (msg === null) {
            return Promise.resolve('STUB')
        }
        if (i >= retry) {
            return Promise.reject(msg)
        }
        if (typeof whOpt.funRetry === 'function') {
            let args = [msg, { attempt: i, retry }]
            asked.push(args)
            if (whOpt.funRetry(...args) === false) {
                return Promise.reject(msg)
            }
        }
    }
}


export {
    genNode,
    genPage,
    failWait,
    drawRetry
}
