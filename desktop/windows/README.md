# 简聊桌面版 · Windows x64

完整解压 ZIP，打开 Jianliao 文件夹里的 `Jianliao.exe`。请保留同一目录中的 DLL 文件。支持 Windows 10 / 11 x64，需要 .NET Framework 4.8 和 [Microsoft Edge WebView2 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)。

桌面版在独立窗口中加载[简聊在线体验站](https://jianliao-dev.github.io/jianliao-web/)，需要联网。网页更新后，重新打开窗口即可使用新版。网页数据保存在 `%LOCALAPPDATA%\JianliaoDesktop\WebView2`。如需清除本机记录，请先退出应用再清理此目录。清理本机记录不会移除服务器上的消息。

体验账号由访客共享，请勿发送个人信息。外部 HTTPS 链接可在新窗口中打开。本版未做代码签名，请从项目 README 提供的链接获取，使用 SHA-256 校验压缩包。

## 从源码构建

在 Windows x64 上安装 PowerShell 7、.NET Framework 4.8 和 .NET SDK，进入公开仓库根目录执行 `pwsh -File desktop/windows/build.ps1`。脚本使用固定版本的 Microsoft.Web.WebView2 SDK，在 `dist-desktop` 中生成便携压缩包。WebView2 组件适用压缩包中附带的微软许可和声明。
