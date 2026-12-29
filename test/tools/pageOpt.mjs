import vm from 'vm'


//pageOpt: 由交給w-html2png之設定(whOpt)取出繪圖程式碼內宣告opt之部分, 執行後回傳{ code, json, keys }, 供不起瀏覽器之測試觀察「頁面內之opt」
//  code為宣告opt之程式碼(未執行), json為opt之JSON, keys為opt之自有鍵; 只看所得之值, 不釘住嵌入之寫法(帳本R8)


//MARK_DRAW, 繪圖程式碼中, 宣告opt之後接續之第一句
let MARK_DRAW = 'if(_.isObject(opt)){'


function pageOpt(whOpt) {
    let codes = whOpt.execJsPost
    let code = codes[codes.length - 1]
    let k = code.indexOf(MARK_DRAW)
    if (k < 0) {
        throw new Error('the drawing code is not found')
    }
    code = code.slice(0, k)
    let [json, keys] = vm.runInNewContext(`${code}\n;[JSON.stringify(opt), JSON.stringify(Object.keys(opt))]`, {}, { timeout: 5000 })
    return { code, json, keys: JSON.parse(keys) }
}


export default pageOpt
