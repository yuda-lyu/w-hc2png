# 規則帳本:打包、建置、解析與注入(R1–R5、R7–R9、R17)

本檔為 `rulebook.md` 之分冊(2026-12-31 起,只搬移),總說明與索引見該檔.內文之「本檔」「上節」「下表」等為拆分前之說法,所引之條號與節依 `rulebook.md` 之索引找到所在之檔.

### R1 打包策略與外部模組一致性(裁示 D-2,方案 S9)

- 規則:dist 不內嵌任何自有套件之有狀態模組;`src/WHc2png.mjs` 以 `import WHtml2png from 'w-html2png'`(其 main 為 CJS dist)引用,打包時列 external。dist 之 UMD 頭外部模組集合 = `toolg/gDistRollup.mjs` 之 `external` = `globals` 之鍵 = `fs`、`module`、`w-html2png`,且 ⊆ Node 內建模組 ∪ `package.json` 之 `dependencies`。
- 理由:playwright-core 以 `__dirname`/動態 require 定位自身檔案,打包必失真;內嵌 w-html2png 會帶入 playwright-core 並造成多份常駐瀏覽器(審計 F1、F2、F13)。
- 單一擁有者:`toolg/gDistRollup.mjs`(選項寫於本檔;寫法依 dspec〈自有套件之發布與建置腳本〉規則 4,測試以副本並指定 cwd 執行該腳本,不共用設定檔)。
- 盤點:建置後讀產物頭 `module.exports=t(require(...))` 之清單與 `*.umd.js.map` 之 `sources`。
- 測試:`test/unit-dist.test.mjs`(外部模組集合於測試內明列、sourcemap、載入、出圖)。

### R2 本套件為 Node-only,建置一律 `runin: 'nodejs'`

- 站點:`toolg/gDistRollup.mjs`(`runin: 'nodejs'`)。
- 理由:未給時 w-package-tools 預設 browser(node-resolve `preferBuiltins:false`),Node 內建模組全列「could not be resolved」,且同名 npm 套件可遮蔽內建模組(審計 F4)。
- 測試:`test/unit-dist.test.mjs`(建置輸出「could not be resolved」0 筆、無 `invalid runin`)。現行 src 用到之 Node 內建模組皆已列 external,故另有一案於副本之入口加入 `path` 之 import 作探針;同檔之建置類案中,只有此案能抓「拿掉 `runin`」(2026-12-09 變異實證)。
- 改寫建置副本之入口時,插入之內容不得新增具名匯出:入口已有 `export default`,混用即被 w-package-tools 之建置檢查(`WPT_MIXED_EXPORTS`,1.1.40 實測)擋下而建置失敗。要使插入之使用保留於產物,用頂層副作用(寫 `globalThis` 之屬性)。盤點:Grep `writeFileSync\([^\n]*(fpEntry|'src')` 於 `test/`(現有 2 處:`unit-dist` 之探針案;`unit-buildScript` 寫入語法錯之入口、只有 `export default`、預期建置失敗)。

### R3 建置與清空失敗以非 0 結束

- 規則:依 dspec〈自有套件之發布與建置腳本〉規則 4 之標準寫法,本套件不另立寫法:`toolg/cleanFolder.mjs` 直接呼叫 w-package-tools 之 `cleanFolder('dist')`、`cleanFolder('docs')`(該函數失敗即拋錯並重試,故腳本以非 0 結束);`toolg/gDistRollup.mjs` 於建置失敗時印出錯誤並 `process.exitCode = 1`。
- 站點:`toolg/gDistRollup.mjs`、`toolg/cleanFolder.mjs`。
- 測試:`test/unit-buildScript.test.mjs`(以副本並指定 cwd 執行 toolg 腳本:語法錯之來源 → `gDistRollup.mjs` 離開碼 1;`dist` 或 `docs` 為檔案 → `cleanFolder.mjs` 非 0;正常 → 清空既有內容並建立缺少者、離開碼 0)。
- 刻意不套:執行器是否於非 0 時中止屬主控發布流程(裁示 D-13)。

### R4 套件自身相依之檔案以模組位置解析,且延遲讀取(裁示 D-9,方案 S5')

- 規則:highcharts 程式碼以 `createRequire(import.meta.url).resolve('highcharts/…')` 解析,第一次呼叫時才讀並快取;不得以 cwd 相對路徑讀檔;不得於頂層宣告 `__filename`/`__dirname`(rollup umd 之 `import.meta.url` 墊片自我參照 TDZ);`import.meta` 只用 `url`。
- 站點:`src/WHc2png.mjs`。
- 盤點:Grep `\./node_modules|readFileSync\(['"]\.|^\s*(export\s+)?(let|const|var)\s+__(filename|dirname)|import\.meta\.(dirname|filename|resolve)` 於 `src/`(0 筆為已套)。
- 測試:`test/unit-hcResolve.test.mjs`(cwd 指向含替身 highcharts 之資料夾仍正常出圖)、`test/unit-dist.test.mjs`(cwd 在他處可載入出圖)。

### R5 dist 以「由現行 src 建出」者測載入與出圖

- 規則:不得只測 src、不得只測可載入;repo 之 `dist/` 只於發布時重建,測試一律把 `src`、`toolg`、`package.json` 複製到 `test/_tmp/<案名>/` 副本,以 `spawn` 指定 cwd=副本執行 `toolg/gDistRollup.mjs` 自建(輔助 `test/tools/buildCopy.mjs`;dspec〈自有套件之發布與建置腳本〉規則 4)。
- 測試:`test/unit-dist.test.mjs`。

### R7 不以字串替換值把資料注入模板

- 規則:本套件程式注入資料一律用模板字面值或替換函式,不用 `str.replace('{x}', 字串)`(替換字串之 `$&`、`$'`、`$$`、`` $` `` 為特殊樣式)。
- 站點:`src/*.mjs`(目前 0 處);w-html2png 側之同型問題已由主控排程(第 29 項)。
- 盤點:Grep `\.replace\(['"]\{` 於 `src/`。

### R8 嵌入 inline script 之 JSON 須跳脫(裁示 D-10,方案 S10)

- 規則:物件 opt 以 `JSON.stringify` 得其文字,再以字串字面值嵌入,於頁面內以 `JSON.parse` 還原(2026-12-30 起;原直接寫成物件字面值,部分鍵名於 JavaScript 內另有語意而與所給者不同)。字串字面值內之 `<` 轉 `\u003c`(防 `</script>`)、`$` 轉 `\u0024`(防 w-html2png 模板之 `$` 特殊樣式)。頁面內所得之 `opt` 須與 `JSON.parse(JSON.stringify(opt))` 相同,鍵名與文字皆不得改變(含 U+2028、U+2029,兩者於字串字面值內合法,不另跳脫)。字串 opt 為呼叫端之程式碼,不改寫,文件載明不得含字面 `</script>`。
- 站點:`src/WHc2png.mjs`。
- 測試:`test/unit-inject.test.mjs`(真瀏覽器之呈現)、`test/unit-WHc2pngInput.test.mjs`(執行交給下層之程式碼,所得之 `opt` 與所給者相同,且程式碼不含兩字元)。測試以 `test/tools/pageOpt.mjs` 取得頁面內之 `opt`,不釘住嵌入之寫法。

### R9 不內嵌有模組層狀態之自有套件

- 規則:dist 之 sourcemap 不得含 `w-html2png/`;同行程 main(dist)與 src 並用時只有一個常駐瀏覽器。
- 測試:`test/unit-dist.test.mjs`(sourcemap、同行程實例數)。

### R17 對 w-html2png 一律走公開入口(2026-10-31,主控排程第 182 項)

- 規則:本套件之 `src/`、`test/`(不含 `test/_tmp/`)、`toolg/`、根目錄腳本對 w-html2png 之匯入只用公開入口 `'w-html2png'`(其 main 為 CJS dist),不得深層匯入其 `src/`、`dist/` 內檔(例如 1.0.57 已移除之 `w-html2png/src/autoDownloadFiles.mjs`)。需要自帶 chrome.exe 路徑者經 `WHtml2png.ensureBins()`,取組 chrome 內符合 `portable/App/Chrome-bin/<版本>/chrome.exe` 之唯一一筆(版本不寫死;組根層之 `Chrome-bin/chrome.exe` 為啟動器,不取),單一定義於 `test/tools/chromeExe.mjs`(`getChromeExe(ctx)`、`getChromeInfo(ctx)`;取得之時限、集中與跨程序只下載一次見 R19)。R19 之預算以 wsemi 之 `fsEnsureBinsBudget` 讀 w-html2png 之清單**資料檔** `bin/manifest.json`,不是匯入其 `src/`、`dist/` 程式,不違本條;測試中取其套件根不得寫 `'w-html2png/<子路徑>'` 字樣(本條之掃描器會判為深層匯入),改自公開入口之主檔位置推得。
- 理由:深層路徑不屬 w-html2png 之公開契約,上游整理即壞。實例:1.0.57 移除 `autoDownloadFiles.mjs` 後,`unit-dist`、`unit-hcResolve`、`api-WHc2pngServerSecurity` 三檔之 `before` hook 全拋 `ERR_MODULE_NOT_FOUND`,三檔之全部案例未執行(修前 0 passing / 3 failing)。
- 盤點:Grep `['"`]w-html2png/` 於 `src/ test/ toolg/` 與根目錄 `*.mjs`(0 筆為已套);已由 `test/unit-publicEntry.test.mjs` 自動盤點。
- 範圍:只含 w-html2png。`wsemi/src/*.mjs`、`w-package-tools/src/*.mjs` 之逐檔匯入(`src/` 10 處、`toolg/` 6 處)為既有慣用法,本輪未改亦未盤點其公開契約。
- 測試:`test/unit-publicEntry.test.mjs`(掃描器以 fixture 驗正反例、實際檔案 0 筆、公開入口提供 `ensureBins`、取得之 chrome.exe 為組內帶版本者);`unit-dist`、`unit-hcResolve`、`api-WHc2pngServerSecurity` 之 `before` 經 `getChromeExe`。
