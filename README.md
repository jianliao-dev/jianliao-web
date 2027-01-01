<div align="center">

<img src="docs/logo.png" width="76" alt="Jianliao">

# 简聊 · Jianliao Web

开源即时通讯客户端。在浏览器或 Windows 上实时私聊、群聊，分享照片、表情和文件。

[![MIT](https://img.shields.io/badge/license-MIT-1565C0)](LICENSE)
[![Windows x64](https://img.shields.io/badge/Windows-v1.3.1-0078D4)](https://github.com/jianliao-dev/jianliao-web/releases/tag/v1.3.1)
[![Live demo](https://img.shields.io/badge/demo-live-16845B)](https://jianliao-dev.github.io/jianliao-web/#/login)
[![GitHub Stars](https://img.shields.io/github/stars/jianliao-dev/jianliao-web?style=flat)](https://github.com/jianliao-dev/jianliao-web/stargazers)

[官网](https://jianliao.dev/)　·　**[一键体验](https://jianliao-dev.github.io/jianliao-web/#/login)**　·　**[下载 Windows x64](https://github.com/jianliao-dev/jianliao-web/releases/download/v1.3.1/Jianliao-Desktop-1.3.1-win-x64.zip)**　·　[开发者文档](docs/development.md)　·　[English](README.en.md)　·　[Telegram](https://t.me/jianliaodev)

</div>

[![周末出游计划中的白桥照片、骑行路线 PDF 和猫咪贴纸](docs/screenshots/weekend.png)](https://jianliao-dev.github.io/jianliao-web/#/login)

## 功能特性

- **实时聊天**　私聊和群聊共用一个会话列表，重新打开后可以继续查看历史消息。
- **分享内容**　发送照片、表情、贴纸和文件，点击聊天中的文件卡片即可下载。
- **两个入口**　网页版和 Windows 桌面版连接同一服务。此仓库开放 Web 客户端和 Windows 启动程序的源码，服务端与管理后台单独维护。

## 演示账号

[打开登录页](https://jianliao-dev.github.io/jianliao-web/#/login)，点击「一键体验」下的头像即可进入演示服务器 `demo`，无需注册、输入账号或填写密码。

| 选择身份 | 账号 | 可以先试试 |
| --- | --- | --- |
| <img src="public/demo/linxia.jpg" width="36" alt=""> 林夏 | `jldemo0001` | 打开「周末出游计划」，查看白桥照片和骑行路线卡 |
| <img src="public/demo/xiaozhou.jpg" width="36" alt=""> 小周 | `jldemo0002` | 在「窗边咖啡馆」下载手冲笔记，看看阿宁拍的曲奇 |
| <img src="public/demo/aning.jpg" width="36" alt=""> 阿宁 | `jldemo0003` | 去「阳台植物交换」找养护卡，再去「光影放映室」看本周片单 |

**演示账号由访客共享。** 其他人使用同一身份时也能看到私聊和群聊记录。请勿发送个人信息、密码或私人文件。头像和配图为生成的演示素材。

想看实时收发？在浏览器里选择林夏，在桌面版或隐私窗口里选择小周。先互发一条私聊，再一起打开「周末出游计划」发送群消息。刷新后可以查看历史记录。

体验账号可收发文字、表情、图片（2 MB 以内）和 PDF、TXT 文件（5 MB 以内）。每个账号每分钟最多发送 20 条消息、上传 6 次，24 小时上传总量上限为 100 MB。账号资料和密码锁定，不能注销、建群或发起通话。

公开体验站使用 Matomo 统计访问量，自建站默认不启用。

## Windows 桌面版

[下载简聊桌面版 1.3.1 · Windows x64 便携包](https://github.com/jianliao-dev/jianliao-web/releases/download/v1.3.1/Jianliao-Desktop-1.3.1-win-x64.zip)　·　[发布说明与校验文件](https://github.com/jianliao-dev/jianliao-web/releases/tag/v1.3.1)　·　[桌面源码与构建方法](desktop/windows/README.md)

将 ZIP **完整解压**，打开 `Jianliao` 文件夹中的 `Jianliao.exe`。桌面版使用 WebView2 在独立窗口加载在线体验站，需要联网。适用于 Windows 10 / 11 x64，需要 .NET Framework 4.8 和 [Microsoft Edge WebView2 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)。其他系统可使用[网页版](https://jianliao-dev.github.io/jianliao-web/#/login)。

此版本未做代码签名。下载后可用 PowerShell 执行 `Get-FileHash .\Jianliao-Desktop-1.3.1-win-x64.zip`，核对 SHA-256。

```text
F2A19053A5A89B23E578B5A73C1BA7862E798C90607837D926395BB283B7B03F
```

[备用下载](https://jianliao-dev.github.io/jianliao-web/downloads/Jianliao-Desktop-1.3.1-win-x64.zip) 与 GitHub Release 使用相同的压缩包。

## 界面截图

| 一键登录 | 好友私聊 |
| --- | --- |
| [![登录页的三个体验身份](docs/screenshots/login.png)](docs/screenshots/login.png) | [![林夏和小周分享骑行照片与贴纸](docs/screenshots/zhou.png)](docs/screenshots/zhou.png) |

<details>
<summary>展开查看「窗边咖啡馆」群聊和文件卡片</summary>

![窗边咖啡馆中展示手冲笔记、咖啡照片和表情](docs/screenshots/cafe.png)

</details>

## 参与开发

[本地运行](docs/development.md#本地运行)　·　[接入自有服务](docs/development.md#接入自有服务)　·　[运行测试](docs/development.md#验证)

## 社区与联系

- 在 [Telegram 社区](https://t.me/jianliaodev) 交流使用经验。报告问题或建议功能，请到 [GitHub Issues](https://github.com/jianliao-dev/jianliao-web/issues)。
- 想改进界面、文档或测试？先看[贡献指南](CONTRIBUTING.md)。
- 合作与一般咨询请发邮件至 [mail@jianliao.dev](mailto:mail@jianliao.dev)。发现安全漏洞，请按[安全报告指南](SECURITY.md)私下联系。

## 开发计划

| 项目 | 状态 |
| --- | --- |
| Web 与 Windows x64 | 已开放源码，可连接在线体验站 |
| [MCP](https://modelcontextprotocol.io/) 与 AI 助手 | 计划在用户授权后整理群聊待办，当前版本尚未提供 MCP 服务 |
| iOS 与 Android | 计划后续开放 |

## 致谢与许可

AI 助手与即时通讯的交互设计参考了 [Agent WeChat](https://github.com/thisnick/agent-wechat)。感谢项目作者与贡献者。简聊是独立项目，与腾讯及微信官方无关联，不能使用微信账号登录。

项目自有代码采用 [MIT License](LICENSE)。第三方依赖和素材遵循各自许可，详见[第三方声明](public/THIRD_PARTY_NOTICES.txt)。
