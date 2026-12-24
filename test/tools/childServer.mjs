import WHc2pngServer from '../../src/WHc2pngServer.mjs'


//childServer: 子行程以指定設定起動WHc2pngServer, 供測試自父行程送請求; 起動完成時以IPC送出'ready'
//用法: spawn(process.execPath, ['test/tools/childServer.mjs', '<opt之JSON>'], { stdio: [..., 'ipc'] })
//父行程斷開IPC(或父行程結束)時本行程即結束, 不殘留; 本工具只供不出圖之請求使用(不開瀏覽器, 故不必等server.stop()釋放資源)


process.on('disconnect', () => {
    process.exit(0)
})


await WHc2pngServer(JSON.parse(process.argv[2]))
process.send('ready')
