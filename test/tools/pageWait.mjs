import vm from 'vm'


//pageWait: 以最小之假頁面執行交給w-html2png之funPageWait(帳本R11), 供不起瀏覽器之測試觀察「何種頁面視為沒有畫出圖表」; 真瀏覽器之對應案見unit-WHc2pngDraw.test.mjs
//  假頁面只有圖表容器(#hc)、其子節點與Highcharts.charts; 真頁面另有版面、網路與計時器


//genNode, 圖表容器之子節點: marks為其內各圖形元素是否位於defs內(true為在內, 即不可見)
function genNode(marks = []) {
    let items = marks.map((inDefs) => ({ closest: () => (inDefs ? {} : null) }))
    return { querySelectorAll: () => items }
}


//genPage, 建立假頁面: nodes為圖表容器之子節點(null代表容器已被移除), charts為Highcharts.charts(undefined代表沒有Highcharts), more為頁面之其他全域變數
//  回傳函數call(whOpt), 執行一次funPageWait(同一頁面可重複呼叫, 同w-html2png之輪詢), 回傳其回傳值, 拋錯者原樣拋出
function genPage({ nodes = [], charts, ...more } = {}) {
    let el = nodes === null ? null : { childNodes: nodes }
    let page = { document: { getElementById: (id) => (id === 'hc' ? el : null) }, ...more }
    if (charts !== undefined) {
        page.Highcharts = { charts }
    }
    page.window = page
    vm.createContext(page)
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
        whOpt.funLog('w-html2png: funPageWait failed', { step: 'funPageWait', attempt, errType: 'Error' }, err)
        return 'funPageWait failed (Error) in fun(page)'
    }
    return null
}


export {
    genNode,
    genPage,
    failWait
}
