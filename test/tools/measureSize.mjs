//measureSize, 量測WHc2png在不同width、height、scale下之出圖成敗、耗時、瀏覽器行程記憶體峰值(帳本R20之上限實測工具, 非測試檔; 只支援Windows)
//用法: node test/tools/measureSize.mjs <mode:single|alive> <configs json檔> <輸出json檔> [WHc2png.mjs之路徑]
//  configs為陣列, 每項{ w, h, s }(原樣傳給WHc2png, 可為字串); 輸出為各項之結果陣列(每完成一項即覆寫一次)
//  第4參數未給時量本套件之src/WHc2png.mjs; 其width、height、scale超過上限或像素總量超過上限者會取預設(R20), 要量上限以外之尺寸, 須另給「放寬上限常數之src副本」之路徑(副本置於test/_tmp/<案名>/下, 用畢刪除)
//記憶體: 每300ms以tasklist取chrome.exe與chrome-headless-shell.exe之工作集(Mem Usage), 只計開跑前不存在之pid(本工具所起者), 加總取峰值(共用頁會重複計入, 偏高); 同機另起之chrome亦會計入, 量測期間勿另開
//防護: 每次出圖whOpt.timeout=120000、retry=1; 新起之chrome工作集加總超過ABORT_MB即以taskkill /T /F結束該批新pid並記為aborted; 整體逾280秒即略過其餘項; 本行程優先權降為低於一般
import fs from 'fs'
import os from 'os'
import path from 'path'
import { spawn } from 'child_process'
import { fileURLToPath, pathToFileURL } from 'url'
import { pngInfo, decodePng, nonWhitePixels } from './png.mjs'

let [mode, fpCfg, fpOut, fpSrc] = process.argv.slice(2)
if (!['single', 'alive'].includes(mode) || !fpCfg || !fpOut) {
    console.log('usage: node test/tools/measureSize.mjs <single|alive> <configs json> <out json> [WHc2png.mjs]')
    process.exit(2)
}
fpSrc = fpSrc ? path.resolve(fpSrc) : fileURLToPath(new URL('../../src/WHc2png.mjs', import.meta.url))
let WHc2png = (await import(pathToFileURL(fpSrc).href)).default
let cfgs = JSON.parse(fs.readFileSync(fpCfg, 'utf8'))
let ABORT_MB = 4096
let T_ALL = Date.now()

os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL)

let opt = {
    title: { text: 'size probe' },
    xAxis: { type: 'logarithmic' },
    series: [{ data: [1, 2, 4, 8, 16, 32, 64, 128, 256, 512], pointStart: 1 }],
}

function listChrome() {
    return new Promise((resolve) => {
        let out = []
        let p = spawn('tasklist', ['/fo', 'csv', '/nh'], { windowsHide: true })
        p.stdout.on('data', (b) => out.push(b))
        p.on('error', () => resolve([]))
        p.on('close', () => {
            let rs = []
            for (let line of Buffer.concat(out).toString('latin1').split(/\r?\n/)) {
                let m = /^"(chrome\.exe|chrome-headless-shell\.exe)","(\d+)",".*?","\d+","([\d,.]+) K"$/i.exec(line.trim())
                if (m) {
                    rs.push({ pid: Number(m[2]), kb: Number(m[3].replace(/[,.]/g, '')) })
                }
            }
            resolve(rs)
        })
    })
}

function killTree(pid) {
    return new Promise((resolve) => {
        let p = spawn('taskkill', ['/F', '/T', '/PID', String(pid)], { windowsHide: true, stdio: 'ignore' })
        p.on('error', () => resolve())
        p.on('close', () => resolve())
    })
}

let base = new Set((await listChrome()).map((r) => r.pid))
let results = []

for (let c of cfgs) {
    if (Date.now() - T_ALL > 280000) {
        results.push({ ...c, skipped: 'overall time limit' })
        continue
    }
    let peakMb = 0
    let peakN = 0
    let peakNodeMb = 0
    let aborted = false
    let st = { stop: false } //取樣迴圈之停止旗標(出圖結束後設為true)
    let sampler = (async () => {
        while (!st.stop) {
            let rs = (await listChrome()).filter((r) => !base.has(r.pid))
            let mb = rs.reduce((a, r) => a + r.kb, 0) / 1024
            peakMb = Math.max(peakMb, mb)
            peakN = Math.max(peakN, rs.length)
            peakNodeMb = Math.max(peakNodeMb, process.memoryUsage().rss / 2 ** 20)
            if (mb > ABORT_MB && !aborted) {
                aborted = true
                for (let r of rs) {
                    await killTree(r.pid)
                }
            }
            await new Promise((resolve) => setTimeout(resolve, 300))
        }
    })()
    let t0 = Date.now()
    let r = { ...c, mode }
    try {
        let b64 = await WHc2png(c.w, c.h, c.s, opt, { mode, retry: 1, timeout: 120000 })
        r.ms = Date.now() - t0
        let buf = Buffer.from(b64, 'base64')
        let info = pngInfo(buf)
        r.ok = true
        r.png = { sig: info.sig, width: info.width, height: info.height, bytes: buf.length }
        if (info.width * info.height <= 60e6) {
            r.nonWhite = nonWhitePixels(decodePng(buf))
        }
    }
    catch (err) {
        r.ms = Date.now() - t0
        r.ok = false
        r.err = String(err && err.message ? err.message : err).slice(0, 300)
    }
    st.stop = true
    await sampler
    r.peakChromeMb = Math.round(peakMb)
    r.peakChromeProcs = peakN
    r.peakNodeMb = Math.round(peakNodeMb)
    r.aborted = aborted
    results.push(r)
    console.log(JSON.stringify(r))
    fs.writeFileSync(fpOut, JSON.stringify(results, null, 1))
}

await WHc2png.close()
let left = (await listChrome()).filter((r) => !base.has(r.pid))
console.log('leftover chrome pids', left.map((r) => r.pid).join(',') || 'none')
fs.writeFileSync(fpOut, JSON.stringify(results, null, 1))
process.exit(0)
