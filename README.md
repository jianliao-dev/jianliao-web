# 简聊 Web · Jianliao Web

简聊是一款微信风格的即时通讯应用。这个仓库提供 Web 客户端源码和一个可以直接在浏览器中运行的演示环境。

**[打开在线体验](https://jianliao-dev.github.io/jianliao-web/)** · [本地运行](#本地运行) · [MIT 许可](LICENSE) · [反馈问题](https://github.com/jianliao-dev/jianliao-web/issues)

## 两个标签页，体验一次对话

在同一个浏览器的两个标签页中打开[体验站](https://jianliao-dev.github.io/jianliao-web/)，分别点击「林夏」和「小周」。用林夏给小周发一条私聊，再进入「周末出游计划」群，和阿宁商量集合时间。

| 体验账号 | 身份 | 可以接着聊的话题 |
| --- | --- | --- |
| demo01 | 林夏 | 约大家去公园骑车 |
| demo02 | 小周 | 确认骑行路线和头盔 |
| demo03 | 阿宁 | 准备三明治和相机 |

体验站使用模拟账号，无需密码。每个身份都有两位好友和一个共同群组。示例消息和新发送的文字保存在当前浏览器中，刷新后仍可查看。不同设备或浏览器之间不会同步。任何能使用同一浏览器的人都能切换身份，请勿发送隐私信息。想从头体验，可以使用新的无痕窗口。

体验站仅演示本地会话、通讯录、文字私聊和群聊。注册、文件上传、音视频通话等功能需要配套服务。演示版不会在连接失败时切换到真实服务。

## 本地运行

使用 Node.js 22.22.3 和 npm 10.9.8。项目基于 Vue 2.7、Pinia 和 Element UI。

```sh
git clone https://github.com/jianliao-dev/jianliao-web.git
cd jianliao-web
npm ci
npm run build:pages
npx serve dist
```

打开终端显示的本地地址，选择任一体验身份即可。也可以用 Docker 构建独立的演示站。

```sh
docker build --build-arg JIANLIAO_DEMO=1 -t jianliao-web-demo .
docker run --rm -p 127.0.0.1:8080:80 jianliao-web-demo
```

### 连接真实服务

`npm run serve` 启动本地开发服务器，`npm run build` 生成连接真实服务的静态文件。两者使用 [客户端地址配置](src/api/runtimeEndpoint.js) 中的固定入口。使用自有服务时，请同时调整以下两个地址并重新构建。

| 用途 | 默认地址 |
| --- | --- |
| HTTPS API | `https://api.jianliao.dev` |
| WebSocket | `wss://wss.jianliao.dev/im` |

真实服务需要独立的简聊账号、有效的 TLS 证书、允许网页来源的跨域配置和支持 WebSocket 升级的网关。默认域名仍待联调。演示身份仅在演示版有效。本仓库不包含服务端、管理后台或部署密钥。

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

浏览器测试会在本地临时端口启动静态站，验证三个身份之间的私聊、群聊、刷新恢复、页面宽度及外部网络请求。测试结束后自动关闭服务。

## 后续计划与致谢

- 计划通过 [Model Context Protocol（MCP）](https://modelcontextprotocol.io/) 接入 AI 助手，例如在用户授权后整理群聊中的待办事项。当前版本尚未提供 MCP 服务。
- iOS 和 Android 客户端计划后续开放。
- AI 助手与即时通讯的交互设计参考了 [Agent WeChat](https://github.com/thisnick/agent-wechat)。感谢项目作者与贡献者。简聊是独立项目，与腾讯及微信官方无关联，不能使用微信账号登录。

## 许可

项目自有代码采用 [MIT License](LICENSE)。第三方依赖和素材遵循各自许可。随应用分发的依赖声明见 [第三方声明](public/THIRD_PARTY_NOTICES.txt)。
