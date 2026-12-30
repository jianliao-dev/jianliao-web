# 简聊 Web · Jianliao Web

简聊是一款微信风格的开源即时通讯客户端。用浏览器或 Windows 桌面版登录，和好友私聊、在群里分享照片与文件，或随时回看聊天记录。

**[在线体验](https://jianliao-dev.github.io/jianliao-web/#/login)**　·　**[下载 Windows x64 桌面版](https://jianliao-dev.github.io/jianliao-web/downloads/Jianliao-Desktop-1.3.0-win-x64.zip)**　·　[演示账号](#演示账号)　·　[界面截图](#界面截图)　·　[本地运行](#本地运行)　·　[MIT 许可](LICENSE)

![周末出游计划群聊，展示白桥照片、骑行路线 PDF 和猫咪贴纸](docs/screenshots/weekend.png)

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

[下载简聊桌面版 1.3.0 · Windows x64 便携包](https://jianliao-dev.github.io/jianliao-web/downloads/Jianliao-Desktop-1.3.0-win-x64.zip)　·　[查看桌面源码和构建方法](desktop/windows/README.md)

将 ZIP **完整解压**，打开 `Jianliao` 文件夹中的 `Jianliao.exe`。桌面版使用 WebView2 在独立窗口加载在线体验站，需要联网。适用于 Windows 10 / 11 x64，需要 .NET Framework 4.8 和 [Microsoft Edge WebView2 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)。其他系统可使用[网页版](https://jianliao-dev.github.io/jianliao-web/#/login)。

此版本未做代码签名。下载后可用 PowerShell 执行 `Get-FileHash .\Jianliao-Desktop-1.3.0-win-x64.zip`，核对 SHA-256。

```text
5FF41733DAB500D39B0BF0473274013BF9F33BB658989E249190626B81E554C5
```

## 界面截图

| 一键登录 | 好友私聊 |
| --- | --- |
| [![登录页的三个体验身份](docs/screenshots/login.png)](docs/screenshots/login.png) | [![林夏和小周分享骑行照片与贴纸](docs/screenshots/zhou.png)](docs/screenshots/zhou.png) |

<details>
<summary>展开查看「窗边咖啡馆」群聊和文件卡片</summary>

![窗边咖啡馆中展示手冲笔记、咖啡照片和表情](docs/screenshots/cafe.png)

</details>

## 本地运行

使用 Node.js 22.22.3 和 npm 10.9.8。项目基于 Vue 2.7、Pinia 和 Element UI。

```sh
git clone https://github.com/jianliao-dev/jianliao-web.git
cd jianliao-web
npm ci
npm run build:pages
npx serve dist
```

打开终端显示的本地地址即可查看界面。要从本地登录，服务端需允许该网页来源。也可以用 Docker 构建客户端。

```sh
docker build -t jianliao-web .
docker run --rm -p 127.0.0.1:8080:80 jianliao-web
```

### 连接真实服务

`npm run serve` 启动本地开发服务器，`npm run build` 生成连接真实服务的静态文件。两者使用 [客户端地址配置](src/api/runtimeEndpoint.js) 中的固定入口。使用自有服务时，请同时修改以下两个地址和 [网页连接策略](public/index.html)，然后重新构建。

| 用途 | 默认地址 |
| --- | --- |
| HTTPS API | `https://api.jianliao.dev` |
| WebSocket | `wss://wss.jianliao.dev/im` |

真实服务需要独立的简聊账号、有效的 TLS 证书、允许网页来源的跨域配置和支持 WebSocket 升级的网关。GitHub Pages 的网页来源为 `https://jianliao-dev.github.io`。本仓库不包含服务端、管理后台或部署密钥。

一键体验通过 `POST /login?demo=1`（序号为 1、2、3）提交设备信息。服务端将序号映射到受限账号并执行常规登录校验。自建服务需实现对应接口、限制共享账号权限，或移除体验入口。请勿在前端或公开仓库保存密码。

[反馈问题](https://github.com/jianliao-dev/jianliao-web/issues) 时请勿附上密码、登录凭证或私人聊天记录。

### 验证

```sh
npm test
npm run test:message-sync
npm run test:websocket-recovery
npm run test:chat-switch
npm run test:responsive-layout
npm run build:pages
npx playwright-core install chromium
npm run audit:responsive-layout
```

浏览器测试会在本地临时端口启动静态站，检查登录表单、桌面主题、九种视口宽度和 API 请求目标。用 `AUDIT_URL` 指定已部署站点，设置 `REQUIRE_LIVE=1` 可要求配置接口可用。该测试不会提交登录凭证或发送消息。

## 后续计划与致谢

- 计划通过 [Model Context Protocol（MCP）](https://modelcontextprotocol.io/) 接入 AI 助手，例如在用户授权后整理群聊中的待办事项。当前版本尚未提供 MCP 服务。
- iOS 和 Android 客户端计划后续开放。
- AI 助手与即时通讯的交互设计参考了 [Agent WeChat](https://github.com/thisnick/agent-wechat)。感谢项目作者与贡献者。简聊是独立项目，与腾讯及微信官方无关联，不能使用微信账号登录。

## 许可

项目自有代码采用 [MIT License](LICENSE)。第三方依赖和素材遵循各自许可。随应用分发的依赖声明见 [第三方声明](public/THIRD_PARTY_NOTICES.txt)。
