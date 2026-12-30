# 简聊 Web · Jianliao Web

简聊是一款微信风格的即时通讯应用。Web 客户端通过 HTTPS 登录，通过 WebSocket 实时接收私聊和群聊消息。

**[打开在线体验](https://jianliao-dev.github.io/jianliao-web/#/login)** · [本地运行](#本地运行) · [MIT 许可](LICENSE) · [反馈问题](https://github.com/jianliao-dev/jianliao-web/issues)

## 在线体验

[打开简聊](https://jianliao-dev.github.io/jianliao-web/#/login)，使用简聊账号登录。在线版直连正式服务。服务不可用时，登录页会提示重新连接。

体验服务器 `demo` 已准备林夏、小周和阿宁三个测试身份，三人互为好友，共同加入「周末出游计划」。取得体验账号后，可以在不同浏览器或设备上分别登录，试试私聊、群聊和刷新查看历史消息。共享账号中的消息可被其他使用者看到，请勿发送隐私信息。

公开入口正在联调，体验账号尚未开放领取。请勿在 Issue 中发送密码、登录凭证或私聊记录。

## 本地运行

使用 Node.js 22.22.3 和 npm 10.9.8。项目基于 Vue 2.7、Pinia 和 Element UI。

```sh
git clone https://github.com/jianliao-dev/jianliao-web.git
cd jianliao-web
npm ci
npm run build:pages
npx serve dist
```

打开终端显示的本地地址即可登录。也可以用 Docker 构建客户端。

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
