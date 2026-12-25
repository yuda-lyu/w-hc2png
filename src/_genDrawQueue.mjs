//限同時出圖數; 等候者依序, 有等候數上限與等候時限, 請求端離開即讓出(進入前已離開者不占名額), 停止後不再開始
//  不用 wsemi pmQueue: 它無法移除等候中之任務, 已離開者之請求內容會留到輪到它為止
let genDrawQueue = ({ maxConcurrent, maxQueue, queueTimeoutMs, genFail }) => {
    let nRun = 0
    let isStopped = false
    let waits = new Set() //等候中之工作, Set 依加入順序列舉
    let idles = [] //等執行中數歸零者
    let failStop = () => genFail('stopping', 503, 'the server is stopping')

    //leave, 等候中之工作離開佇列: 給err者以其失敗; 請求端已離開者不給err而得null, 不可拋錯(關卡會記成伺服器端錯誤)
    let leave = (job, err) => {
        if (!waits.delete(job)) return //已開始或已離開
        clearTimeout(job.timer)
        if (err) job.reject(err)
        else job.resolve(null)
    }

    let start = async (job) => {
        nRun += 1
        try {
            job.resolve(await job.fun())
        }
        catch (err) {
            job.reject(err)
        }
        finally {
            nRun -= 1
            next()
            if (nRun === 0) idles.splice(0).forEach((f) => f())
        }
    }

    let next = () => {
        if (nRun >= maxConcurrent || waits.size === 0) return
        let [job] = waits
        waits.delete(job)
        clearTimeout(job.timer)
        start(job)
    }

    let run = (req, fun) => new Promise((resolve, reject) => {
        let { res } = req.raw
        //進入前請求端已離開(如解壓縮本體或使用端之擴充點期間): close事件已過而不會再觸發, 故不可進入等候; 先於其他判定, 拋錯者關卡會多記一則
        if (res.destroyed) return resolve(null)
        if (isStopped) return reject(failStop())
        let job = { fun, resolve, reject, timer: null }
        if (nRun < maxConcurrent) return start(job) //有名額即沒有等候者
        if (waits.size >= maxQueue) return reject(genFail('busy', 503, 'too many drawings are waiting'))
        waits.add(job)
        job.timer = setTimeout(() => leave(job, genFail('queueTimeout', 503, 'the drawing did not start in time')), queueTimeoutMs)
        res.once('close', () => leave(job))
    })

    //stop, 不再開始新工作, 令等候者失敗; 回傳執行中數歸零時resolve之Promise(每次出圖皆有時限, 故必會結束)
    let stop = () => {
        isStopped = true
        for (let job of [...waits]) leave(job, failStop())
        return new Promise((resolve) => {
            if (nRun === 0) resolve()
            else idles.push(resolve)
        })
    }

    //open, 同一伺服器停止後再啟動時恢復受理
    let open = () => {
        isStopped = false
    }

    return { run, stop, open }
}


export default genDrawQueue
