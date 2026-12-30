# 简聊 Web · Jianliao Web

简聊是一款微信风格的即时通讯应用。Web 客户端通过 HTTPS 登录，通过 WebSocket 实时接收私聊和群聊消息。

**[打开在线体验](https://jianliao-dev.github.io/jianliao-web/#/login)** · [本地运行](#本地运行) · [MIT 许可](LICENSE) · [反馈问题](https://github.com/jianliao-dev/jianliao-web/issues)

## 在线体验

[打开简聊，选一个身份直接聊天](https://jianliao-dev.github.io/jianliao-web/#/login)。点击「一键体验」下的 **林夏、小周或阿宁**，无需注册或填写密码。使用自己的账号时，仍可从下方登录或扫码。

**三个体验账号由所有访客共享。** 私聊和群聊都会保存到演示服务器，其他使用同一身份的访客也能看到。请勿发送个人信息、照片或密钥。如果所选身份已被其他访客使用，可以换一个身份。

### 两个窗口试试实时聊天

1. 在普通窗口选择「林夏」，再用隐私窗口或另一台设备选择「小周」。
2. 用林夏给小周发一条私聊，切到第二个窗口回复。
3. 两边都打开「周末出游计划」，发一条群消息，刷新后查看历史。也可以让朋友选「阿宁」加入聊天。

三人互为好友，另有「窗边咖啡馆」「光影放映室」「阳台植物交换」三个群。试试在聊天记录里找手冲咖啡的比例、周四的放映时间或薄荷的养护建议。

体验账号可以查看会话、收发文字消息和标记已读。服务端限制修改密码、用户名和个人资料，禁止注销账号、绑定联系方式、建群和发起通话。正常退出登录不受影响。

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
