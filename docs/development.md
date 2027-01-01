# 简聊 Web 开发指南

[返回项目首页](../README.md) · [English](development.en.md)

本仓库包含 Web 客户端和 Windows 启动程序。服务端和管理后台单独维护。下文使用 `example.com` 下的示例域名，接入自有服务时请替换为你的地址。

## 本地运行

使用 Node.js 22.22.3 和 npm 10.9.8。客户端基于 Vue 2.7、Pinia 和 Element UI。

```sh
git clone https://github.com/jianliao-dev/jianliao-web.git
cd jianliao-web
npm ci
npm run build:pages
npx serve dist
```

打开终端显示的地址预览页面。开发时可运行 `npm run serve`。公开服务不接受来自本地网页的直接跨域登录请求。要体验实时聊天，请使用下面的 Docker 预览。

## Docker 预览

```sh
docker build --target preview -t jianliao-web:preview .
docker run --rm -p 127.0.0.1:8080:80 jianliao-web:preview
```

打开[本机登录页](http://127.0.0.1:8080/#/login)，选择一个演示身份。请保留回环地址绑定。只有这个预览构建在本机通过同源路径 `/api/` 转发请求，WebSocket 仍直连公开服务。**消息会发送到真实体验站，其他访客也能看到。**

## 接入自有服务

| 用途 | 示例地址 |
| --- | --- |
| 网页来源 | `https://chat.example.com` |
| HTTPS API | `https://api.example.com` |
| WebSocket | `wss://ws.example.com/im` |

1. 在[客户端地址配置](../src/api/runtimeEndpoint.js)中替换 API 和 WebSocket 地址。保留预览构建的本机分支。
2. 在[网页连接策略](../public/index.html)的 `connect-src` 中同步更新两个服务的来源。如果也要让 Docker 预览使用自有服务，请更新[预览代理](../scripts/preview.nginx.conf)中的 `proxy_pass` 和 `Host`。
3. 为服务配置有效的 TLS 证书，在 API 的跨域规则中允许实际网页来源，并确保网关支持 WebSocket 升级。使用自己的服务账号验证登录。
4. 运行 `npm run build`，部署 `dist/`。在浏览器网络面板核对请求和 WebSocket 连接的目标。

### 共享演示账号

[登录页](../src/view/Login.vue)通过 `POST /login?demo=1` 提交演示序号，请求体只包含 `deviceInfo`。序号 1、2、3 分别对应林夏、小周、阿宁。客户端会检查返回的 `companyCode` 是否为 `demo`。

自建服务如保留此入口，请在服务端将序号映射到受限账号，执行登录校验并限制上传、发言和账号修改。没有对应服务时请移除演示入口。不要把账号密码写入客户端。

### 浏览器快捷登录

登录页只展示服务端已启用的平台。首次授权可按注册规则创建账号，或验证已有账号后绑定。关闭注册时仅可绑定。再次授权同一身份即可直接登录。共享账号不允许绑定，Windows 内嵌窗口保留原有登录方式。

以 Google 为例，登记的回调地址为 `https://api.example.com/oauth/callback/google`。其他平台将末段替换为 `apple`、`microsoft` 或 `github`。同步更新服务端回调、登录后返回的网页地址和[客户端回调校验](../src/utils/oauth.mjs)。应用密钥只保存在服务端。

## 验证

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

浏览器检查会启动临时静态站，检查登录表单、桌面主题、九种视口宽度和请求目标。使用 `AUDIT_URL` 指定部署站点，设置 `REQUIRE_LIVE=1` 要求成功加载配置。检查不会提交登录凭证或发送消息。更换域名后，请同步调整[布局检查](../scripts/audit-responsive-layout.cjs)、[演示测试](../tests/public-demo.test.mjs)和[快捷登录测试](../tests/oauth.test.mjs)中的预期地址。
