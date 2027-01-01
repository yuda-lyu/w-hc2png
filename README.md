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
| WHc2png | [width], [height], [scale], [opt], [whOpt], [whOpt.mode], [whOpt.executablePath], [whOpt.stylesHead], [whOpt.scriptsHead], [whOpt.execJsHead], [whOpt.execJsPost], [whOpt.funPageWait], [whOpt.retry], [whOpt.funRetry], [whOpt.timeout], [whOpt.onTrace], [whOpt.funLog], [whOpt.logDetail], [whOpt.writeError], [whOpt.fdHtml], [whOpt.fdErr], [whOpt.debug] | 開啟瀏覽器依照Highcharts設定檔(含數據)繪圖並儲存成png |
| WHc2pngServer | [opt], [opt.port], [opt.apiName], [opt.host], [opt.token], [opt.verify], [opt.checkTimeoutMs], [opt.allowedOrigins], [opt.allowedHosts], [opt.cors], [opt.maxBytes], [opt.maxConcurrent], [opt.maxQueue], [opt.queueTimeoutMs], [opt.whOpt], [opt.whOpt.timeout], [opt.debug], [opt.logDetail], [opt.funLog] | 提供Highcharts設定檔(含數據)轉png圖服務 |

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
    //a text opt is executed in the page, so it must declare opt by itself and can have functions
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

        plotOptions: {
            series: {
                dataLabels: {
                    enabled: true,
                    formatter: function() {
                        return this.y.toFixed(3)
                    }
                }
            }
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

#### `opt` as an object or a text of code:
- An object is passed to the page as JSON. Functions and members whose value is `undefined` are not passed (they become `null` in an array). Give a text instead when the settings need functions, such as `formatter`.
- A text is JavaScript code executed in the page. It must declare `opt` by itself, for example `let opt = { ... }`; code that only gives or returns the settings without declaring `opt` draws nothing. It must not contain a literal `</script>`.
- A chart or other content that your code puts in `#hc` by itself is drawn as well, also when it is in an open shadow root of `#hc` (`attachShadow({ mode: 'open' })`). A closed shadow root can not be read from outside, so it counts as no chart.
- When no chart is drawn (a syntax error, an error thrown by the code, `opt` not declared or not an object, a chart type that is not in the bundled Highcharts, ...), the drawing rejects with an `Error` whose `code` is `E_INVALID_OPT` and whose message is `invalid opt: must draw a chart`. It is not tried again, except in the two cases below.
    - `whOpt.scriptsHead` is given: it is tried again according to `whOpt.retry`, because an external script may have failed to load only that time.
    - `whOpt.funRetry` is given: it decides. When your code gets external data in another way, such as a request made in the page, give `funRetry: () => true` to have it tried again.
- With `whOpt.rejectOnPageError: true`, a page with errors always rejects with the message of `w-html2png`, such as `page error: x is not defined in fun(page)`, whether a chart is drawn or not. This failure is tried again according to `whOpt.retry`. Without an error of the page, no chart is the same failure as above (`E_INVALID_OPT`).
```alias
import WHc2png from 'w-hc2png'

let opt = `
let genOpt = function() {
    return {
        title: { text: 'demo' },
        yAxis: {
            labels: {
                formatter: function() {
                    return this.value + ' m'
                }
            }
        },
        series: [{ data: [1, 3, 2, 4] }]
    }
}
let opt = genOpt()
`
let b64 = await WHc2png(500, 400, 3, opt)
```

#### Charts drawn later (`whOpt.funPageWait`) and trying again (`whOpt.funRetry`):
- `funPageWait` is a function executed in the page every 200 milliseconds until it gives a true value; only then is the page checked for a chart and the picture taken. It can be an async function, whose settled value is used. It must return a value, can not use variables outside of itself, and fails the attempt when it throws or takes more than 60 seconds in total. A generator function can not be used.
- `funRetry` is called as `(err, { attempt, retry })` after each failed attempt while attempts are left, where `err` is the message of that failure. Returning exactly `false` ends the drawing with that failure; any other value goes on.
```alias
import WHc2png from 'w-hc2png'

let opt = `
let opt = null
setTimeout(function() {
    Highcharts.chart('hc', {
        plotOptions: { series: { animation: false } }, //without this, the picture may be taken before the animation ends
        series: [{ data: [1, 3, 2, 4] }],
    })
    window.isDrawn = true
}, 1000)
`
let b64 = await WHc2png(500, 400, 3, opt, {
    funPageWait: () => window.isDrawn === true,
    funRetry: (err, { attempt }) => attempt < 2, //at most 2 attempts, whatever the failure is
})
```

#### Logs of the drawing (`whOpt.funLog`, `whOpt.logDetail`, `whOpt.debug`):
- A rejection only has a fixed text. The original error of a failed step (launching the browser, `funPageWait`, taking the picture, ...) is given to `funLog(label, safe, detail)`; `safe` has the step, the attempt and the type of the error, and `detail` is the error with credentials masked. Without `funLog`, `label` and `safe` are written to the console by `console.warn`, or `detail` instead of `safe` when `logDetail` is `true`.
- With `debug: true`, an option that is given but not used because it is invalid is reported once, as `(msg, info)` to `funLog` or by `console.warn`. The message does not contain the given value.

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

//check the token before passing it: when both token and verify are not given (including a value of undefined, such as an environment variable that is not set), the server does not verify requests
let token = process.env.HC2PNG_TOKEN
if (!token) {
    throw new Error('HC2PNG_TOKEN is not set')
}

let opt = {
    port: 9020,
    apiName: 'api',
    token, //requests must have the header 'Authorization: Bearer <token>'
    // verify: async ({ token, method, path, req }) => true, //use this instead of token to check requests by yourself, only a result of exactly true passes
    // host: 'localhost', //default 'localhost' (loopback only); use '0.0.0.0' to accept remote connections
    // allowedOrigins: '*', //default '*' (web pages of any origin may call the API); list the allowed ones such as ['https://example.com'], or use [] to refuse every request that has an Origin header
    // cors: { credentials: true }, //Hapi cors settings other than origin
    // maxBytes: 10485760, maxConcurrent: 2, maxQueue: 50, queueTimeoutMs: 60000, //limits, see the notes below
    // whOpt: { executablePath: '...', retry: 3, timeout: 60000, writeError: false, fdErr: './_convertTemp' }, //server-side drawing options
    // funLog: (label, safe, detail) => {}, //receives the logs of the requests and of the drawings, instead of the console
}
WHc2pngServer(opt)

------------------------

[POST] http://localhost:9020/api
Authorization: Bearer <token>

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

success: status 200, { b64: 'data:image/png;base64, ...' },
plus ignoredWhOpt: [...] when the request whOpt contains keys that are not accepted

failure: status 4xx or 5xx, { err: '...', code: '...' },
plus data: { ignoredWhOpt: [...] } when opt is invalid or the drawing fails, and the request whOpt contains keys that are not accepted
```

Check the HTTP status first, then branch on `code`. `err` is a fixed text; the reason of a failed drawing is only in the server log (`logDetail: true` or `funLog`). The logs of the drawings go to the same place as the logs of the requests: `opt.funLog` when it is given, otherwise the console, with details when `opt.logDetail` is `true`. Give `funLog` or `logDetail` in the server-side `opt.whOpt` to have them handled in another way.

This applies to every failure that the service replies to. The connection is closed without a reply when a body larger than `maxBytes` is sent with chunked transfer encoding, or when the body is not completed within the time limit. A request that is not valid HTTP, an HTTP/1.1 request without a `Host` header, headers that are too long and an unknown value of `Expect` do not reach the service: Node answers them itself with 400 or 417, without a JSON body, and they are not logged.

| Status | `code` | Meaning |
|---|---|---|
| 400 | `badRequest` | the body, the Cookie header or the request target is malformed |
| 400 | `invalidBody` | the body is not an object |
| 400 | `invalidWhOpt` | `whOpt` is a text that is not valid JSON5 |
| 400 | `invalidOpt` | `opt` is invalid, or no chart is drawn |
| 401 | `unauthorized` | the token is missing or wrong, or `verify` did not give `true` |
| 403 | `badOrigin`, `badHost` | the origin is not in `allowedOrigins`, or the Host header is malformed or not in `allowedHosts` |
| 403 | `undeclared` | the route was not added by `server.app.gate.route` |
| 404 | `notFound` | unknown path or method |
| 408 | `bodyTimeout` | the body was not received in 180 seconds |
| 413 | `bodyTooLarge` | the body is larger than `maxBytes` |
| 415 | `badMediaType` | the content type is not supported |
| 500 | `drawFailed`, `handlerError` | the drawing failed, or another unexpected error happened |
| 503 | `busy`, `queueTimeout` | too many drawings are waiting, or the drawing did not start in time; retry later |
| 503 | `stopping`, `unavailable` | the server is stopping, or the whole request took more than 290 seconds |

The promise returned by `WHc2pngServer` resolves to the Hapi server. To add your own route to it, use `server.app.gate.route({ method, path, gate: 'public', handler })` (or `gate: 'login'` for the same verification as the API); a route added directly by `server.route` always replies 403, and `server.start()` throws when the server is started again after `server.stop()` with such a route. When several routes are given in one call and it fails halfway, the routes before the failing one are already in use; give only the others when you call it again. The settings of `opt.cors` only apply to the drawing route; write `options: { cors: { ... } }` in your own route when it needs them. `server.app.gate.table()` gives all registered routes as `[{ method, path, vhost, gate }]`.

`server.stop()` first refuses the waiting and new requests, waits for the running drawings to finish and reply, and then closes the resident browser. It may take as long as one drawing can take, about `retry × (timeout + 25 s) + 5 s × (retry - 1)`, which is about 265 seconds by default, and longer while the first drawing is still downloading the browser. The `timeout` of `server.stop({ timeout })` does not limit this wait. To shorten it, lower the server-side `whOpt.timeout` or `whOpt.retry`, and get the browser with `ensureBins()` of `w-html2png` before starting the server. The download also counts toward the 290 seconds of the request that triggers it.

Servers in the same process share one resident browser. It is closed by the last one that stops, so stopping a server does not affect the drawings of the others. Drawings made by calling `WHc2png` directly with `mode: 'alive'` in the same process are not counted: wait for them before stopping the last server, or use `mode: 'single'` for them.

#### Server security notes:
- The server binds to `localhost` by default. Set `token` or `verify` when you expose it (`host: '0.0.0.0'`), and put it behind a gateway/reverse proxy that restricts who can call it.
- When neither `token` nor `verify` is given, anyone who can connect can use the server, and a warning is printed at start. A value of `undefined` counts as not given for `token`, `verify` and `allowedHosts`, so check values taken from environment variables before passing them. An empty string throws synchronously. To state that the server is public on purpose, use `verify: () => true`.
- Requests are verified before the body is read. A caller that is not verified and sends a large body may only see the connection being closed. The same applies to a verified caller that sends a body larger than `maxBytes` with chunked transfer encoding.
- Four limits keep the use of memory and time bounded: `maxBytes` (size of a request body, also after decompression) prevents a single request from using up the memory; `maxConcurrent` is the number of drawings at the same time; `maxQueue` is the number of requests waiting for a drawing; `queueTimeoutMs` is the longest wait. The bodies of waiting requests stay in memory, so lower `maxQueue` when you raise `maxBytes`. An invalid value takes the default. Each server instance counts its own drawings.
- A request whose client leaves before its drawing starts is not drawn and gives up its place at once. A drawing whose request has timed out, or whose client leaves after it starts, keeps running and keeps its place until it ends. Each attempt of a drawing is limited to 60 seconds unless the server-side `whOpt.timeout` is given.
- `opt` given as a string, and `whOpt.execJsHead` / `whOpt.execJsPost`, are JavaScript executed in a Chrome launched with `--no-sandbox`. This is inherent to the feature: anyone who can call the API can run arbitrary JavaScript in that browser.
- `allowedOrigins` defaults to `'*'`, so any web page opened by a user on the same machine/network can call the API from the browser. Use `allowedOrigins: []` when calls from web pages are not needed, or list the allowed origins, for example `allowedOrigins: ['https://example.com']`. Each one must be exactly what the browser sends; patterns such as `https://*.example.com` are not supported. List them in the form given by `new URL(v).origin`, which for http and https origins means a lower-case host, no default port and no trailing slash. An origin of a custom scheme used by desktop or mobile shells can be listed as well, such as `app://main` or `capacitor://localhost`: lower case, with a port when there is one, without a path or a trailing slash. `null` (what a browser sends for `file:` pages and sandboxed frames) can not be listed; use `'*'` with `token` or `verify` for it. A request from another origin gets 403 and nothing is drawn; a request without an Origin header is not affected. An invalid value throws synchronously and the server does not start, and so does `allowedOrigins: undefined` (for example an allow list that was not loaded).
- `cors` only takes the Hapi cors settings other than `origin` (`credentials`, `maxAge`, `additionalHeaders`, `additionalExposedHeaders`, ...), and only applies to the drawing route. A boolean, an object with an `origin` key, or settings that Hapi does not accept throw synchronously.
- From the request, `whOpt` only accepts `mode`, `scriptsHead`, `stylesHead`, `execJsHead`, `execJsPost`. Settings that involve paths, processes or file writes (such as `executablePath`, `modeHeadless`, `retry`, `timeout`, `writeError`, `fdHtml`, `fdErr`), and the functions and settings of logs (`funPageWait`, `funRetry`, `funLog`, `logDetail`), are ignored and listed in the response field `ignoredWhOpt` (`data.ignoredWhOpt` when the request fails); provide them on the server side via `WHc2pngServer({ whOpt })`. `mode` is used only when it is exactly `'single'` or `'alive'`; any other value is treated as not given, and the server-side `whOpt.mode` (default `'alive'`) is used. `timeout` is ignored from the request because an attempt that times out may close (or force-kill) the resident browser shared by all requests, failing the concurrent ones; the server-side `whOpt.timeout` cannot be lengthened or shortened by a request.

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

### Versions after 1.1.92: charts in a shadow root, messages of page errors and relative paths of the server

| # | Before | Now | What to do |
|---|---|---|---|
| 1 | A text `opt` that drew only in an open shadow root of `#hc` rejected with `E_INVALID_OPT` | The picture is given, as for other content that the code puts in `#hc`. An empty shadow root, or a closed one, still rejects with `E_INVALID_OPT` | Nothing |
| 2 | With `whOpt.rejectOnPageError: true`, when no chart was drawn and the page had errors, the message started with `funPageWait failed (Error) in fun(page)`, and the errors of the page were in the second line together with a text of this package | The message has only the errors of the page, such as `page error: x is not defined in fun(page)`, the same as from `w-html2png`. The `err` given to `whOpt.funRetry` is the same. When no chart was drawn and the page had no errors, the drawing rejects with `E_INVALID_OPT` and is not tried again, the same as without `rejectOnPageError`. All other messages are unchanged | When you check this message by its first line, look for `page error:` instead |
| 3 | A relative `fdHtml`, `fdErr` or `executablePath` in the server-side `opt.whOpt`, and the default folder `./_convertTemp`, belonged to the working directory at the time of each request | They belong to the working directory at the time when `WHc2pngServer(opt)` is called | Nothing, if the working directory does not change. Otherwise give absolute paths |

### Versions after 1.1.91: no more attempts without a chart, `whOpt.funPageWait`, arrays of additional code and logs of the server

| # | Before | Now | What to do |
|---|---|---|---|
| 1 | When no chart was drawn, `WHc2png` tried again according to `whOpt.retry`, which took about 13 seconds by default, and then rejected with `E_INVALID_OPT` | It rejects with the same error after the first attempt. It is still tried again when `whOpt.scriptsHead` is given. Other failures are tried again as before | Nothing in most cases; `retry: 1` that was only given to fail at once can be removed. When your code gets external data in another way and needs to be tried again, give `funRetry: () => true`, which gives the old behavior. For the server, give it in the server-side `opt.whOpt` |
| 2 | An async `whOpt.funPageWait` was called once, and the picture was taken when it settled, whatever its value was | Its settled value is used in the same way as the value of a normal function: a true value takes the picture, any other value calls it again after 200 milliseconds, and the attempt fails after 60 seconds | Return `true` at the end of an async `funPageWait`. One that returns nothing now fails |
| 3 | In `whOpt.funPageWait` written as `function () {}`, `this` was a function | `this` is `window`, or `undefined` in strict mode | Use `window` instead of `this` to keep values between calls |
| 4 | When an array given as `whOpt.execJsHead` or `whOpt.execJsPost` had an item that is neither a text nor a finite number, such as `[null]`, no chart was drawn | The whole array is treated as not given, and the chart is drawn without it. With `debug: true` a warning is given | Remove such items, for example `[code].filter(Boolean)` |
| 5 | The server always wrote the logs of the drawings (labels that start with `w-html2png:`) to the console, even when `opt.funLog` was given | They are given to `opt.funLog`, and follow `opt.logDetail`, unless `funLog` or `logDetail` is given in the server-side `opt.whOpt` | An `opt.funLog` that assumes that all labels start with `[w-hc2png]` should accept these labels as well. With `logDetail: true`, the console also has the original errors of the drawings |

### Versions after 1.1.90: drawings without a chart, `mode` of a request and sizes with decimals

| # | Before | Now | What to do |
|---|---|---|---|
| 1 | When no chart was drawn (a text `opt` with a syntax error, that throws, or that does not declare `opt` as an object; an `opt` with an unknown chart type; ...), `WHc2png` resolved a blank image, and the server replied 200 with it | `WHc2png` rejects with an `Error` whose `code` is `E_INVALID_OPT` and whose message is `invalid opt: must draw a chart`; the server replies 400 `invalidOpt` with the same text. It is tried again according to `whOpt.retry` first, which takes about 13 seconds by default (changed again after 1.1.91, see row 1 of the section above) | Make sure that a text `opt` declares `opt`, such as `let opt = { ... }`. Give `retry: 1` to fail at once. When your code draws the chart later than the page is loaded, wait for it with `whOpt.funPageWait`, a function that is called again until it returns true (an async function was called only once; changed again after 1.1.91, see row 2 of the section above). Code that draws by itself, or puts its own content in the chart container (`#hc`), works as before; content put only outside of the container, without any chart, is treated as no chart |
| 2 | In a request, a `whOpt.mode` that is empty, `null` or not a text was drawn in `alive` mode even when the server-side `whOpt.mode` was `'single'`, and any other text was drawn in `single` mode. A server-side `whOpt.mode` with another text was drawn in `single` mode | Only exactly `'single'` or `'alive'` is used. In a request, any other value is treated as not given, and the server-side `mode` is used; on the server side it is `'alive'` | Check the spelling of `mode` |
| 3 | A `width` or `height` with decimals was rounded only when the page was opened, so the output could be slightly above 64,000,000 pixels | They are rounded first, and the rounded sizes are used for the limit, the chart container and the output. An output that is above the limit after rounding takes the defaults | Nothing for integers. A chart with decimals in its sizes may differ by less than 1 pixel |
| 4 | Changing an array inside `opt.whOpt` (such as `stylesHead`) after `WHc2pngServer` was called affected the running server | The arrays are copied as well | Give the final settings when you start the server |
| 5 | With several servers in one process, stopping one of them closed the browser that the others were using | The last one that stops closes the browser | Nothing |

### Versions after 1.1.87: verification, origins, limits and failure replies of the server

To find the code to check before upgrading, search your project, for example `git grep -nE "w-hc2png|WHc2png|cors|ignoredWhOpt|\.err\b"`. Projects that only call the server over HTTP are affected as well. The drawing itself, the parameters of `WHc2png` and the body of a successful reply are unchanged. A request whose body is followed by content that is not legal gets 400, and the server goes on.

| # | Before | Now | What to do |
|---|---|---|---|
| 1 | `opt.cors` took a boolean or Hapi cors settings. Settings that Hapi does not accept rejected the returned promise, and `{}` threw synchronously. `origin` could list `null`, custom schemes (such as `app://` in desktop or mobile shells), and origins with an upper-case host, a default port or a trailing slash | `opt.cors` only takes the settings other than `origin`; a boolean, an object with an `origin` key, or settings that Hapi does not accept throw synchronously, and `{}` is valid and does not limit the origins. Origins are decided by `opt.allowedOrigins`, and a request from another origin gets 403 without being executed. It takes origins in the form given by `new URL(v).origin` (for http and https: a lower-case host, no default port, no trailing slash) and origins of custom schemes such as `app://main` (lower case, no path, no trailing slash); `null` and any other form throw synchronously at start, and so does `allowedOrigins: undefined` (as `{ origin: undefined }` did) | See the table below. Each origin must be exactly what the browser sends; patterns such as `https://*.example.com` are not supported. When you only handled a wrong `cors` by `.catch`, also catch the synchronous error |
| 2 | Invalid input and failed drawings replied HTTP 200 with `{ err }` | 400, 401, 403, 404, 408, 413, 415, 500 or 503 with `{ err, code[, data] }` | Check the HTTP status first, then branch on `code`. With axios and other clients that throw for a status other than 2xx, read `response.data` of the error |
| 3 | `err` of a failed drawing was the original error text | `err` is always `can not generate png` | Find the reason on the server: `logDetail: true` or `funLog` |
| 4 | `ignoredWhOpt` was at the top level of a failure reply | It is in `data.ignoredWhOpt` | Read the new place; it is unchanged in a successful reply |
| 5 | The content type of a successful reply was `text/html` | `application/json` | Nothing when you read it with `r.json()`, axios or `JSON.parse`; change code that depends on the content type |
| 6 | The body limit was 1000 MB | 10 MB by default; a larger body gets 413. Sent with chunked transfer encoding, JSON and form bodies get the connection closed, and multipart gets 400 `badRequest` | Set `maxBytes` when you need more, and lower `maxQueue`. When you send large bodies chunked, treat a closed connection as possibly too large |
| 7 | The number of drawings was not limited | 2 at the same time, 50 waiting, waiting at most 60 seconds; beyond that 503. A request whose client leaves before its drawing starts is not drawn | Set `maxConcurrent`, `maxQueue` and `queueTimeoutMs` according to the memory of the host. Clients retry later on 503 `busy` and `queueTimeout` |
| 8 | There was no time limit when the server-side `whOpt.timeout` was not given | 60 seconds for each attempt, and 503 after 290 seconds for the whole request | Set the server-side `whOpt.timeout` when a drawing needs more time, for example to wait for external resources |
| 9 | A body that is not an object replied a blank image | 400 `invalidBody` | Send an object |
| 10 | `token`, `verify` and other unknown keys were ignored | They take effect. When neither is given (including a value of `undefined`), requests are not verified and a warning is printed at start; an empty `token` throws synchronously | Set one of them to restrict who can call the server, and check that a value from an environment variable exists before passing it. When the server is public on purpose, ignore the warning or use `verify: () => true` |
| 11 | You could add your own route by `server.route`, and it also had the settings of `opt.cors` | Such a route replies 403 `undeclared`, and `server.start()` throws when the server is started again after `server.stop()`. `credentials`, `maxAge`, `additionalHeaders` and `additionalExposedHeaders` of `opt.cors` only apply to the drawing route | Use `server.app.gate.route({ ..., gate: 'public' })` or `'login'`, and write `options: { cors: { ... } }` in the route when it needs those settings |
| 12 | `WHc2png` rejected its own errors as strings, and an `opt` that can not be serialized as the original error of the engine | An `Error` with `code`: `E_INVALID_WHOPT`, `E_INVALID_OPT` or `E_READ_HIGHCHARTS`; the messages are unchanged, and `invalid opt: must be serializable to JSON` is new | Compare `err.code` instead of the string; read `err.message` for the text. Errors from `w-html2png` are still strings |
| 13 | `funLog` only received the warnings of `debug`; logs were texts such as `w-hc2png catch ...`; the start error for an invalid `host` mentioned `opt.cors` | `funLog` receives the logs as `(label, safe, detail)` with labels that start with `[w-hc2png]`, except for the warnings of `debug`, which are still `(msg, info)`, and the start message `Server running at: ...`, which is still written to the console; the start error is `invalid opt.host: must be a valid host of a Hapi server` | Change code that filters logs or compares messages by text |
| 14 | A request target without a path replied 400 `{ err: 'invalid request path: ...' }`; a malformed Host header replied 400 `{ statusCode, error, message }`; a full URL whose host differs from the Host header, or more than one Host header, was served | The first still replies 400, with `{ err: 'bad request', code: 'badRequest' }`; the other three reply 403 `badHost` | Compare `code` instead of the text. Behind a proxy, make sure there is only one well-formed Host header and that it matches the host of a full URL |
| 15 | `server.stop()` made running drawings fail in the default `alive` mode, and waited at most 5 more seconds in `single` mode | Waiting and new requests get 503 `stopping`, and the browser is closed after all running drawings finish. `server.stop()` may therefore take about 265 seconds (default; longer while the first drawing is downloading the browser) | If your shutdown procedure has its own time limit, raise it, or lower the server-side `whOpt.timeout` and `whOpt.retry`, and get the browser with `ensureBins()` of `w-html2png` before starting the server |
| 16 | Bad JSON, a broken compressed body, a malformed multipart body or Cookie header (400), an unknown path (404), a body that is too large (413) and an unsupported content type (415) replied `{ statusCode, error, message }` | `{ err, code }` with the same status. A malformed Cookie header is found before the verification, so it is 400 even without a token | Read `err`, `code` and the HTTP status instead of `message` and `statusCode` |
| 17 | A body not received in 180 seconds got 408 `{ statusCode, error, message }` whenever it was completed, or the connection was closed after 300 seconds | 408 `{ err: 'request timeout', code: 'bodyTimeout' }` when it is completed within 1 second after the limit, otherwise the server closes the connection | Clients that upload slowly treat a closed connection as a failure and retry |
| 18 | A 404 for a request with an Origin header had `access-control-expose-headers`, and `access-control-allow-credentials` when `credentials` was set | The 404 only has `access-control-allow-origin` and `vary`; the drawing route is unchanged | A web page that calls with credentials can not read the body of the 404; check that the path is right |

How to change `opt.cors`:

| Old `cors` | New options |
|---|---|
| `true`, or an object without `origin` | not needed, or the same object |
| `false` | `allowedOrigins: []` |
| `{ origin: ['https://example.com'], ...others }` | `allowedOrigins: ['https://example.com'], cors: { ...others }` |
| `{ origin: ['*'], ...others }`, `{ origin: 'ignore', ...others }` | `cors: { ...others }`, with `allowedOrigins` not given or `'*'` (not `['*']` or `'ignore'`). With the old `'ignore'`, `access-control-allow-origin` changes from `*` to the origin of the request |
| `origin` with an upper-case host, a default port or a trailing slash, such as `'https://Example.com:443/'` | the form given by `new URL(v).origin`, such as `allowedOrigins: ['https://example.com']` |
| `origin` with a custom scheme, such as `['app://main']` | the same text in lower case, without a path or a trailing slash, such as `allowedOrigins: ['app://main']` |
| `origin` with `null` | can not be listed: `allowedOrigins` not given or `'*'`, with `token` or `verify` set |

### Versions after 1.1.85: `cors`, `whOpt`, `opt` and server start errors

To find the code to check before upgrading, search your project for the settings below, for example `git grep -nE "cors|whOpt|WHc2pngServer|not an effective object"`.

- **`WHc2pngServer` `opt.cors`** (changed again after 1.1.87, see row 1 of the section above): a given but invalid value now throws synchronously `Error('invalid opt.cors: must be a boolean or a non-empty object')`. Previously it was replaced by `true`, which allows any origin, so an attempt to restrict access could silently open it. `undefined` and `null` still use `true`; `true`, `false` and a non-empty Hapi cors object work as before. Common mistakes that now throw:

| Given `cors` | Correct form |
|---|---|
| `'false'`, `0`, `''` | `false` |
| `'https://example.com'` | `{ origin: ['https://example.com'] }` |
| `['https://example.com']` | `{ origin: ['https://example.com'] }` |
| `{}`, `{ origin: undefined }` (for example an allow list that was not loaded) | `{ origin: ['https://example.com'] }`, or `true` when any origin is intended |

- **`WHc2pngServer` `opt.whOpt`**: a given value that is not a plain object (string, array, number, class instance, ...) now throws synchronously `Error('invalid opt.whOpt: must be a readable object')`. Previously the whole setting, including `executablePath`, `timeout` and `fdErr`, was silently dropped, or a class instance was accepted. `{}` is valid. The object is copied when the server starts; changing it afterwards has no effect on the running server.
- **`WHc2png` `whOpt`** (after 1.1.87 the rejection is an `Error` with `code`, see row 12 of the section above): a given value that is not a plain object now rejects with the string `'invalid whOpt: must be a readable object'`. Previously it was spread into a plain object, so a string or an array was ignored and a class instance bypassed the checks of `w-html2png`. `undefined`, `null`, `{}` and objects without a prototype are accepted.
- **`WHc2png` `opt`** (after 1.1.87 the rejection is an `Error` with `code`, and the server replies 400 with `code`, see rows 2 and 12 of the section above): an empty object `{}` (the documented default) is now accepted and draws a chart without data; `null` is treated as not given and takes the same default (previously rejected). Other invalid values still reject, and the message changed from `'opt is not an effective object or string'` to `'invalid opt: must be an object or a non-empty string of JavaScript code'`. The server replies with the same message in `err`.
- **`width`, `height`**: the minimum is now 1. A value between 0 and 1 takes the default (700, 400); previously it was drawn with a rounded size or rejected with `'width <= 0'`. `scale` is unchanged (greater than 0).
- **Server start errors** (after 1.1.87 the first message only names `opt.host`, see row 13 of the section above): the returned promise now rejects with a fixed message that does not contain the given settings: `'invalid opt.host or opt.cors: must be valid settings of a Hapi server'`, `'invalid opt.apiName: must be a valid Hapi route path'`, or `'can not start server (code X)'` with the system error code in `err.code` (for example `EADDRINUSE`, `ENOTFOUND`). Previously the original error of Hapi or Node was passed on. Code that reads `err.code` keeps working; code that matches the original message, or reads `err.address` or `err.port`, needs to change.
- **Request target without a path** (after 1.1.86; the body of the reply changed after 1.1.87, see row 14 of the section above): the server replies with status 400 and `{ err: 'invalid request path: must be a non-empty string' }`. Requests whose target has a path are not affected.

### Input checks: size limits, server port and options

The signatures of `WHc2png` and `WHc2pngServer` are unchanged; the handling of invalid input changes as follows:
- **`width`, `height`, `scale` no longer reject.** A value that is not given (`undefined`, `null`) or is given but invalid now takes the default (700, 400, 3) instead of rejecting with `'width is not a number'` or `'width <= 0'` (likewise for `height` and `scale`). Invalid means: not a finite number or numeric string (for example `'Infinity'`, `'0x10'`, `'1e400'`, wrapper objects, arrays), not greater than 0, or above the upper limit.
- **Upper limits.** `width` and `height` are at most 20000, `scale` is at most 10. If the output size `(width × scale) × (height × scale)` is then above 64,000,000 pixels (for example 8001 × 8000; exactly 8000 × 8000 is accepted), all three take the defaults (output 2100 × 1200). With the bundled Chrome, a 64,000,000-pixel drawing peaked at about 1.3 to 1.9 GB of browser memory in our measurements.
- **Highcharts read failure** (after 1.1.87 the rejection is an `Error` with `code`, see row 12 of the section for versions after 1.1.87) rejects with the fixed string `'can not read highcharts'`. The original error message, which could contain local paths, is no longer appended.
- **`whOpt.execJsHead` / `whOpt.execJsPost`**: a value that is neither a string nor an array (for example `null`, a number, an object or a boolean) is treated as not given. Previously it failed with a `TypeError`.
- **`WHc2pngServer` `opt.port`** must be an integer from 1 to 65535 (number or numeric string). A given but invalid port, including `0`, now throws synchronously `Error('invalid opt.port: must be an integer from 1 to 65535')`. Previously such a port fell back to 8080, listened on a random port (`0` and negative numbers), was converted (`'0x10'` became port 16), or failed asynchronously at start. `undefined` and `null` still use 8080.
- **`WHc2pngServer` `opt`** must be a plain object. A given non-plain value (string, array, number, class instance, object with a custom prototype) throws synchronously `Error('invalid opt: must be a readable object')`. Only own properties of `opt` are read.
- **Server requests** (after 1.1.87 failures reply 4xx or 5xx with `code`, and the server log has another format, see rows 2 and 13 of the section for versions after 1.1.87). A request without `width`, `height` or `scale` (or with `null` or invalid values) is drawn with the defaults above instead of replying `{ err: 'width is not a number' }`. A `whOpt` string that is not valid JSON5 replies `{ err: 'invalid whOpt: must be a valid JSON5 text' }`. The `err` field holds the error message only, without an `Error: ` prefix. The server log prints the message only, without the stack, and replaces control characters in ignored request keys with `?`.

### Dependency upgrade (`w-html2png` ^1.0.57, `wsemi` ^1.9.33)

The public API of `w-hc2png` (`WHc2png`, `WHc2pngServer`) is unchanged. This version upgrades its dependencies to `w-html2png` ^1.0.57 and `wsemi` ^1.9.33, and backward compatibility with the old `w-html2png` is not kept. The changes below come from `w-html2png` 1.0.57 (details in its README):
- **Bundled Chrome location**: when `whOpt.executablePath` is not given, the bundled portable Chrome (Windows only) is obtained by `WHtml2png.ensureBins()` on the first drawing call and cached in `<w-html2png package>/bin-cache/` (or the folder given by `W_BIN_CACHE`), independent of the current working directory. The old `<w-html2png package>/chrome/` folder is no longer used and can be deleted.
- **Environment variables**: `W_HTML2PNG_CHROME_DIR` and `W_HTML2PNG_SKIP_DOWNLOAD` are removed; use `W_BIN_CACHE`, `W_BIN_MIRROR` and `W_BIN_OFFLINE` instead. Nothing is downloaded at install time; call `WHtml2png.ensureBins()` beforehand to fetch Chrome before deployment.
- **Failure message**: when the bundled Chrome cannot be obtained, drawing rejects with a string of the form `[error code] description` (for example `[E_OFFLINE_MISSING] ...`).
- **Removed deep import**: `w-html2png/src/autoDownloadFiles.mjs` (which returned `{ fpExe }`) no longer exists. Code that needs the path of the bundled `chrome.exe` should use only the public entry: `import WHtml2png from 'w-html2png'`, then `let bins = await WHtml2png.ensureBins()` and take the single `portable/App/Chrome-bin/<version>/chrome.exe` key of `bins.bundles.chrome.files`. This package's own tests do so through `test/tools/chromeExe.mjs`, and `test/unit-publicEntry.test.mjs` asserts that no file in this package deep-imports `w-html2png`.

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-hc2png/WHc2png.html).
