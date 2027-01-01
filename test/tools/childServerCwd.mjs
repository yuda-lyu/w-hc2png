import fs from 'fs'
import path from 'path'
import WHc2pngServer from '../../src/WHc2pngServer.mjs'


//childServerCwd: 於甲夾建立WHc2pngServer後切換至乙夾, 再送一個出圖請求, 停止服務後以stdout最後一行輸出JSON結果(api-WHc2pngServerCwd.test.mjs之子行程)
//  另起行程: process.chdir對整個行程有效, 不於mocha行程內切換
//  執行檔為純文字檔, 故出圖必然失敗而不開瀏覽器; 失敗之前已寫出繪圖用html檔(給funGetUrl時), 失敗後寫錯誤檔, 兩者即可看出落點
//引數: <甲夾絕對路徑> <乙夾絕對路徑> <案名> <埠>


let [fdA, fdB, kind, port] = process.argv.slice(2)

let seen = [] //funGetUrl所收之html檔位置

let paths = {
    'def': {},
    'rel': { fdHtml: './h', fdErr: 'e', executablePath: './fake.exe' },
    'abs': { fdHtml: path.join(fdA, 'h'), fdErr: path.join(fdA, 'e'), executablePath: path.join(fdA, 'fake.exe') },
}

let whOpt = {
    retry: 1,
    timeout: 20000,
    writeError: true,
    executablePath: path.join(fdA, 'fake.exe'),
    funGetUrl: (fp) => {
        seen.push([path.dirname(fp), fs.existsSync(fp)])
        return 'about:blank'
    },
    ...paths[kind],
}

process.chdir(fdA)
let errs = []
let server = await WHc2pngServer({ host: '127.0.0.1', port: Number(port), token: 'zqx-token', whOpt, funLog: (label, safe) => errs.push([label, safe]) })
process.chdir(fdB)

let r = {}
try {
    let res = await fetch(`http://127.0.0.1:${port}/api`, {
        method: 'POST',
        headers: { 'authorization': 'Bearer zqx-token', 'content-type': 'application/json' },
        body: JSON.stringify({ width: 60, height: 50, scale: 1, opt: { series: [{ data: [1, 2] }] } }),
    })
    r.status = res.status
    r.body = await res.json()
}
finally {
    await server.stop({ timeout: 2000 })
}
r.seen = seen
r.errs = errs
r.cwd = fs.realpathSync.native(process.cwd())
console.log(JSON.stringify(r))
