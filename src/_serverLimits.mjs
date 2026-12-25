//serverLimits, 轉圖服務之時限(毫秒), 不開放為選項
//  payload: 收完請求本體之時限; 須小於socket與server
//  socket: 連線閒置之時限, 到期即斷線而沒有回覆
//  server: 整個請求(自收到請求起, 含收本體、等候與出圖)之時限, 到期回503; 須小於socket, 否則先斷線而沒有回覆
//  draw: 單次出圖之允許時長, 伺服器端未給有效之opt.whOpt.timeout時採用; 沒有它則永不結束之出圖會一直占著名額
let serverLimits = Object.freeze({
    payload: 180000,
    socket: 300000,
    server: 290000,
    draw: 60000,
})


export default serverLimits
