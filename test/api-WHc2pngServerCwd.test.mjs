import fs from 'fs'
import path from 'path'
import assert from 'assert/strict'
import { spawnSync } from 'child_process'
import { fileURLToPath } from 'url'
import { isWindows } from './tools/child.mjs'


//帳本R38: 服務之opt.whOpt所給之相對路徑(fdHtml、fdErr、executablePath)與未給時之預設資料夾, 皆以建立服務當時之工作目錄為準; 其後行程切換工作目錄不影響各請求
//以子行程進行: 於甲夾建立服務後切換至放有同名項目之乙夾再送請求, 產物須在甲夾而乙夾逐位不變; 執行檔為純文字檔, 不開瀏覽器


let PORT = 9050
let fdBase = path.resolve('./test/_tmp/api-WHc2pngServerCwd')
let fpChild = fileURLToPath(new URL('./tools/childServerCwd.mjs', import.meta.url))


//snap, 夾內全部項目(相對路徑 → 內容, 資料夾為'dir')
function snap(fd) {
    let r = {}
    for (let e of fs.readdirSync(fd, { withFileTypes: true, recursive: true })) {
        let p = path.join(e.parentPath, e.name)
        r[path.relative(fd, p).replaceAll('\\', '/')] = e.isDirectory() ? 'dir' : fs.readFileSync(p, 'utf8')
    }
    return r
}


//run, 建甲乙兩夾並執行子行程
function run(kind) {
    let fds = {}
    for (let k of ['a', 'b']) {
        fds[k] = path.join(fdBase, kind, k)
        fs.mkdirSync(fds[k], { recursive: true })
    }
    fs.writeFileSync(path.join(fds.a, 'fake.exe'), 'not an executable')
    for (let d of ['h', 'e', '_convertTemp']) { //乙夾之同名項目; 沒有fake.exe, 誤用乙夾者即為找不到執行檔
        fs.mkdirSync(path.join(fds.b, d))
        fs.writeFileSync(path.join(fds.b, d, 'keep.txt'), `old-${d}`)
    }
    let a0 = snap(fds.a)
    let b0 = snap(fds.b)
    let s = spawnSync(process.execPath, [fpChild, fds.a, fds.b, kind, String(PORT)], { encoding: 'utf8', windowsHide: true, timeout: 120000 })
    assert.equal(s.status, 0, s.stderr)
    let r = JSON.parse(s.stdout.trim().split('\n').pop())
    assert.equal(r.cwd, fs.realpathSync.native(fds.b), 'premise: the child has changed its working folder')
    assert.deepEqual([r.status, r.body], [500, { err: 'can not generate png', code: 'drawFailed' }], 'premise: the browser can not be started')
    return { r, fds, added: Object.keys(snap(fds.a)).filter((k) => !(k in a0)).sort(), b0, b1: snap(fds.b) }
}


describe(`api-WHc2pngServerCwd`, function() {

    before(function() {
        fs.rmSync(fdBase, { recursive: true, force: true })
        fs.mkdirSync(fdBase, { recursive: true })
    })

    after(function() {
        fs.rmSync(fdBase, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
    })

    for (let [kind, label, html, err] of [
        ['def', 'the default folders', '_convertTemp', '_convertTemp'],
        ['rel', 'relative paths', 'h', 'e'],
        ['abs', 'absolute paths', 'h', 'e'],
    ]) {
        it(`should use ${label} as of the time when the server was created `, function() {
            if (!isWindows()) {
                this.skip()
            }
            let t = run(kind)
            assert.deepEqual(t.r.seen, [[path.join(t.fds.a, html), true]], 'the html file')
            let files = t.added.filter((k) => k.includes('/'))
            assert.deepEqual(t.added.filter((k) => !k.includes('/')), [...new Set([err, html])].sort(), 'the folders')
            assert.ok(files.length >= 1 && files.every((k) => k.startsWith(`${err}/err_`)), `the error files: ${files.join(', ')}`) //html檔於出圖結束時刪除
            assert.deepEqual(t.b1, t.b0, 'nothing is changed in the later working folder')
        })
    }

})
