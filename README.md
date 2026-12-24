# w-hc2png
A package for Highcharts to png by chromium.

![language](https://img.shields.io/badge/language-JavaScript-orange.svg) 
[![npm version](http://img.shields.io/npm/v/w-hc2png.svg?style=flat)](https://npmjs.org/package/w-hc2png) 
[![license](https://img.shields.io/npm/l/w-hc2png.svg?style=flat)](https://npmjs.org/package/w-hc2png) 
[![npm download](https://img.shields.io/npm/dt/w-hc2png.svg)](https://npmjs.org/package/w-hc2png) 
[![npm download](https://img.shields.io/npm/dm/w-hc2png.svg)](https://npmjs.org/package/w-hc2png) 
[![jsdelivr download](https://img.shields.io/jsdelivr/npm/hm/w-hc2png.svg)](https://www.jsdelivr.com/package/npm/w-hc2png)

## 定位
把Highcharts圖表設定繪成png圖片之工具,含轉圖服務

## 何時用 / 不適用
- 適用:Node 端(報告、排程批次)把 Highcharts 設定物件或程式碼字串繪成 png(回傳 base64),固定以 `Highcharts.chart` 繪製,並已載入 more、stock、annotations、heatmap、boost 模組
- 適用:以 HTTP 服務提供轉圖(`WHc2pngServer`,以 POST 送設定、回傳 base64)
- 不適用:任意 HTML 轉圖請用 w-html2png
- 不適用:Vue 2 網頁上之互動圖表元件請用 w-highcharts-vue;組裝 Highcharts 設定之輔助函式請用 w-highcharts

## API 一覽
<!-- wpt:api:start -->

| 名稱 | 參數 | 說明 |
| --- | --- | --- |
| WHc2png | [width], [height], [scale], [opt], [whOpt], [whOpt.mode], [whOpt.executablePath], [whOpt.stylesHead], [whOpt.scriptsHead], [whOpt.execJsHead], [whOpt.execJsPost], [whOpt.retry], [whOpt.timeout], [whOpt.onTrace], [whOpt.writeError], [whOpt.fdHtml], [whOpt.fdErr] | 開啟瀏覽器依照Highcharts設定檔(含數據)繪圖並儲存成png |
| WHc2pngServer | [opt], [opt.port], [opt.apiName], [opt.host], [opt.cors], [opt.whOpt], [opt.debug], [opt.funLog] | 提供Highcharts設定檔(含數據)轉png圖服務 |

<!-- wpt:api:end -->

## Installation

### Using npm(ES6 module):
```alias
npm i w-hc2png
```

#### Example for function:
> **Link:** [[dev source code](https://github.com/yuda-lyu/w-hc2png/blob/master/scla.mjs)]
```alias
import fs from 'fs'
import WHc2png from 'w-hc2png'

function genPlotHtml(fp, b64) {
    let h = `
<html>
    <head></head>
    <body>
        <img style="border:1px dashed #ddd;" src="data:image/png;base64, {b64}">
    </body>
</html>
    `
    h = h.replace('{b64}', b64)
    fs.writeFileSync(fp, h, 'utf8')
}

async function testa() {

    let width = 500
    let height = 400
    let scale = 3
    let opt = {

        title: {
            text: 'Logarithmic axis demo'
        },

        xAxis: {
            tickInterval: 1,
            type: 'logarithmic',
            accessibility: {
                rangeDescription: 'Range: 1 to 10'
            }
        },

        yAxis: {
            type: 'logarithmic',
            minorTickInterval: 0.1,
            accessibility: {
                rangeDescription: 'Range: 0.1 to 1000'
            }
        },

        tooltip: {
            headerFormat: '<b>{series.name}</b><br />',
            pointFormat: 'x = {point.x}, y = {point.y}'
        },

        series: [{
            data: [1, 2, 4, 8, 16, 32, 64, 128, 256, 512],
            pointStart: 1
        }]

    }

    let b64 = await WHc2png(width, height, scale, opt)
    // console.log('b64', b64)

    fs.writeFileSync('./test-scla.b64', b64)
    genPlotHtml('./test-scla.html', b64)

    console.log('finish')
}
testa()
    .catch((err) => {
        console.log(err)
    })

async function testb() {

    let width = 500
    let height = 400
    let scale = 3
    let cOpt = `
    let ds = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512]
    for (let i = 0; i < ds.length; i++) {
        ds[i] = Math.sin(ds[i]/360*Math.PI)
    }
    let opt = {

        title: {
            text: 'Logarithmic axis demo'
        },

        xAxis: {
            tickInterval: 1,
            type: 'logarithmic',
            accessibility: {
                rangeDescription: 'Range: 1 to 10'
            }
        },

        yAxis: {
            type: 'logarithmic',
            minorTickInterval: 0.1,
            accessibility: {
                rangeDescription: 'Range: 0.1 to 1000'
            }
        },

        tooltip: {
            headerFormat: '<b>{series.name}</b><br />',
            pointFormat: 'x = {point.x}, y = {point.y}'
        },

        series: [{
            data: ds,
            pointStart: 1
        }]

    }
    `
    let whOpt = {}

    let b64 = await WHc2png(width, height, scale, cOpt, whOpt)
    // console.log('b64', b64)

    fs.writeFileSync('./test-sclb.b64', b64)
    genPlotHtml('./test-sclb.html', b64)

    console.log('finish')
}
testb()
    .catch((err) => {
        console.log(err)
    })

```

#### Time limit for one drawing (`whOpt.timeout`):
`whOpt` is passed through to `w-html2png` as a whole, so its `opt.timeout` (milliseconds allowed for each attempt) and `opt.onTrace` (observation callback) can be given in `whOpt`. Without `timeout` nothing changes (no time limit). See `w-html2png` for the full semantics (what happens to the browser when an attempt times out, the extra time the clean-up may take, and the events passed to `onTrace`).
```alias
import WHc2png from 'w-hc2png'

// each attempt is allowed 30 seconds; a stuck attempt rejects with 'timeout[30000ms] in <step>' and is retried according to retry
let b64 = await WHc2png(500, 400, 3, opt, { mode: 'alive', retry: 3, timeout: 30000 })
```

#### Example for Server:
> **Link:** [[dev source code](https://github.com/yuda-lyu/w-hc2png/blob/master/srv.mjs)]
```alias
import WHc2pngServer from 'w-hc2png/src/WHc2pngServer.mjs'

let opt = {
    port: 9020,
    apiName: 'api',
    // host: 'localhost', //default 'localhost' (loopback only); use '0.0.0.0' to accept remote connections
    // cors: true, //default true (any web page may call the API cross-origin); set false or a Hapi cors object such as { origin: ['https://example.com'] } to restrict; a given but invalid value throws
    // whOpt: { executablePath: '...', retry: 3, timeout: 30000, writeError: false, fdErr: './_convertTemp' }, //server-side drawing options
}
WHc2pngServer(opt)

------------------------

[POST] http://localhost:9020/api

{
    width: 500,
    height: 400,
    scale: 3,
    whOpt: {}, //optional, only keys mode, scriptsHead, stylesHead, execJsHead, execJsPost are accepted
    opt: {
    
        title: {
            text: 'Logarithmic axis demo'
        },
    
        xAxis: {
            tickInterval: 1,
            type: 'logarithmic',
            accessibility: {
                rangeDescription: 'Range: 1 to 10'
            }
        },
    
        yAxis: {
            type: 'logarithmic',
            minorTickInterval: 0.1,
            accessibility: {
                rangeDescription: 'Range: 0.1 to 1000'
            }
        },
    
        tooltip: {
            headerFormat: '<b>{series.name}</b><br />',
            pointFormat: 'x = {point.x}, y = {point.y}'
        },
    
        series: [{
            data: [1, 2, 4, 8, 16, 32, 64, 128, 256, 512],
            pointStart: 1
        }]
    
    }

}

------------------------

response: { b64: 'data:image/png;base64, ...' } or { err: '...' },
plus ignoredWhOpt: [...] when the request whOpt contains keys that are not accepted
```

#### Server security notes:
- The server binds to `localhost` by default. Exposing it (`host: '0.0.0.0'`) is only recommended behind a gateway/reverse proxy that restricts who can call it.
- `opt` given as a string, and `whOpt.execJsHead` / `whOpt.execJsPost`, are JavaScript executed in a Chrome launched with `--no-sandbox`. This is inherent to the feature: anyone who can call the API can run arbitrary JavaScript in that browser.
- `cors` defaults to `true`, so any web page opened by a user on the same machine/network can call the API from the browser. Set `cors: false` when cross-origin calls are not needed, or a Hapi cors object that lists the allowed origins, for example `cors: { origin: ['https://example.com'] }`. A given but invalid `cors` (for example `'false'`, `0`, `{}`, an origin given as a string or an array, or `{ origin: undefined }`) throws synchronously and the server does not start. An object without an `origin` key, such as `{ credentials: true }`, is passed to Hapi, whose default origin is any origin.
- From the request, `whOpt` only accepts `mode`, `scriptsHead`, `stylesHead`, `execJsHead`, `execJsPost`. Settings that involve paths, processes or file writes (such as `executablePath`, `modeHeadless`, `retry`, `timeout`, `writeError`, `fdHtml`, `fdErr`) are ignored and listed in the response field `ignoredWhOpt`; provide them on the server side via `WHc2pngServer({ whOpt })`. `timeout` is ignored from the request because an attempt that times out may close (or force-kill) the resident browser shared by all requests, failing the concurrent ones; the server-side `whOpt.timeout` cannot be lengthened or shortened by a request.

## 用法
前置條件:未給 `whOpt.executablePath` 時,首次出圖經 w-html2png 取得免安裝 Chrome(下載約 200MB,只支援 Windows);可先呼叫 w-html2png 之 `ensureBins()` 取得.

```js
import fs from 'fs'
import WHc2png from 'w-hc2png'

async function test() {

    let opt = {
        title: { text: 'demo' },
        series: [{ data: [1, 3, 2, 4] }],
    }
    let b64 = await WHc2png(500, 400, 2, opt)

    fs.writeFileSync('./chart.png', b64, { encoding: 'base64' })

}
test()
    .catch((err) => {
        console.log(err)
    })
```

## Breaking changes

### Versions after 1.1.85: `cors`, `whOpt`, `opt` and server start errors

To find the code to check before upgrading, search your project for the settings below, for example `git grep -nE "cors|whOpt|WHc2pngServer|not an effective object"`.

- **`WHc2pngServer` `opt.cors`**: a given but invalid value now throws synchronously `Error('invalid opt.cors: must be a boolean or a non-empty object')`. Previously it was replaced by `true`, which allows any origin, so an attempt to restrict access could silently open it. `undefined` and `null` still use `true`; `true`, `false` and a non-empty Hapi cors object work as before. Common mistakes that now throw:

| Given `cors` | Correct form |
|---|---|
| `'false'`, `0`, `''` | `false` |
| `'https://example.com'` | `{ origin: ['https://example.com'] }` |
| `['https://example.com']` | `{ origin: ['https://example.com'] }` |
| `{}`, `{ origin: undefined }` (for example an allow list that was not loaded) | `{ origin: ['https://example.com'] }`, or `true` when any origin is intended |

- **`WHc2pngServer` `opt.whOpt`**: a given value that is not a plain object (string, array, number, class instance, ...) now throws synchronously `Error('invalid opt.whOpt: must be a readable object')`. Previously the whole setting, including `executablePath`, `timeout` and `fdErr`, was silently dropped, or a class instance was accepted. `{}` is valid. The object is copied when the server starts; changing it afterwards has no effect on the running server.
- **`WHc2png` `whOpt`**: a given value that is not a plain object now rejects with the string `'invalid whOpt: must be a readable object'`. Previously it was spread into a plain object, so a string or an array was ignored and a class instance bypassed the checks of `w-html2png`. `undefined`, `null`, `{}` and objects without a prototype are accepted.
- **`WHc2png` `opt`**: an empty object `{}` (the documented default) is now accepted and draws a chart without data; `null` is treated as not given and takes the same default (previously rejected). Other invalid values still reject, and the message changed from `'opt is not an effective object or string'` to `'invalid opt: must be an object or a non-empty string of JavaScript code'`. The server replies with the same message in `err`.
- **`width`, `height`**: the minimum is now 1. A value between 0 and 1 takes the default (700, 400); previously it was drawn with a rounded size or rejected with `'width <= 0'`. `scale` is unchanged (greater than 0).
- **Server start errors**: the returned promise now rejects with a fixed message that does not contain the given settings: `'invalid opt.host or opt.cors: must be valid settings of a Hapi server'`, `'invalid opt.apiName: must be a valid Hapi route path'`, or `'can not start server (code X)'` with the system error code in `err.code` (for example `EADDRINUSE`, `ENOTFOUND`). Previously the original error of Hapi or Node was passed on. Code that reads `err.code` keeps working; code that matches the original message, or reads `err.address` or `err.port`, needs to change.
- **Request target without a path** (after 1.1.86): the server replies with status 400 and `{ err: 'invalid request path: must be a non-empty string' }`. Requests whose target has a path are not affected.

### Input checks: size limits, server port and options

The signatures of `WHc2png` and `WHc2pngServer` are unchanged; the handling of invalid input changes as follows:
- **`width`, `height`, `scale` no longer reject.** A value that is not given (`undefined`, `null`) or is given but invalid now takes the default (700, 400, 3) instead of rejecting with `'width is not a number'` or `'width <= 0'` (likewise for `height` and `scale`). Invalid means: not a finite number or numeric string (for example `'Infinity'`, `'0x10'`, `'1e400'`, wrapper objects, arrays), not greater than 0, or above the upper limit.
- **Upper limits.** `width` and `height` are at most 20000, `scale` is at most 10. If the output size `(width × scale) × (height × scale)` is then above 64,000,000 pixels (for example 8000 × 8000), all three take the defaults (output 2100 × 1200). With the bundled Chrome, a 64,000,000-pixel drawing peaked at about 1.3 to 1.9 GB of browser memory in our measurements.
- **Highcharts read failure** rejects with the fixed string `'can not read highcharts'`. The original error message, which could contain local paths, is no longer appended.
- **`whOpt.execJsHead` / `whOpt.execJsPost`**: a value that is neither a string nor an array (for example `null`, a number, an object or a boolean) is treated as not given. Previously it failed with a `TypeError`.
- **`WHc2pngServer` `opt.port`** must be an integer from 1 to 65535 (number or numeric string). A given but invalid port, including `0`, now throws synchronously `Error('invalid opt.port: must be an integer from 1 to 65535')`. Previously such a port fell back to 8080, listened on a random port (`0` and negative numbers), was converted (`'0x10'` became port 16), or failed asynchronously at start. `undefined` and `null` still use 8080.
- **`WHc2pngServer` `opt`** must be a plain object. A given non-plain value (string, array, number, class instance, object with a custom prototype) throws synchronously `Error('invalid opt: must be a readable object')`. Only own properties of `opt` are read.
- **Server requests.** A request without `width`, `height` or `scale` (or with `null` or invalid values) is drawn with the defaults above instead of replying `{ err: 'width is not a number' }`. A `whOpt` string that is not valid JSON5 replies `{ err: 'invalid whOpt: must be a valid JSON5 text' }`. The `err` field holds the error message only, without an `Error: ` prefix. The server log prints the message only, without the stack, and replaces control characters in ignored request keys with `?`.

### Dependency upgrade (`w-html2png` ^1.0.57, `wsemi` ^1.9.33)

The public API of `w-hc2png` (`WHc2png`, `WHc2pngServer`) is unchanged. This version upgrades its dependencies to `w-html2png` ^1.0.57 and `wsemi` ^1.9.33, and backward compatibility with the old `w-html2png` is not kept. The changes below come from `w-html2png` 1.0.57 (details in its README):
- **Bundled Chrome location**: when `whOpt.executablePath` is not given, the bundled portable Chrome (Windows only) is obtained by `WHtml2png.ensureBins()` on the first drawing call and cached in `<w-html2png package>/bin-cache/` (or the folder given by `W_BIN_CACHE`), independent of the current working directory. The old `<w-html2png package>/chrome/` folder is no longer used and can be deleted.
- **Environment variables**: `W_HTML2PNG_CHROME_DIR` and `W_HTML2PNG_SKIP_DOWNLOAD` are removed; use `W_BIN_CACHE`, `W_BIN_MIRROR` and `W_BIN_OFFLINE` instead. Nothing is downloaded at install time; call `WHtml2png.ensureBins()` beforehand to fetch Chrome before deployment.
- **Failure message**: when the bundled Chrome cannot be obtained, drawing rejects with a string of the form `[error code] description` (for example `[E_OFFLINE_MISSING] ...`).
- **Removed deep import**: `w-html2png/src/autoDownloadFiles.mjs` (which returned `{ fpExe }`) no longer exists. Code that needs the path of the bundled `chrome.exe` should use only the public entry: `import WHtml2png from 'w-html2png'`, then `let bins = await WHtml2png.ensureBins()` and take the single `portable/App/Chrome-bin/<version>/chrome.exe` key of `bins.bundles.chrome.files`. This package's own tests do so through `test/tools/chromeExe.mjs`, and `test/unit-publicEntry.test.mjs` asserts that no file in this package deep-imports `w-html2png`.

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-hc2png/WHc2png.html).
