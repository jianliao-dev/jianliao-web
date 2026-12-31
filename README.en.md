<div align="center">

<img src="docs/logo.png" width="76" alt="Jianliao">

# Jianliao Web · 简聊

Open-source chat for the web and Windows. Message a friend, plan a trip in a group, or share a photo and a route map.

[![MIT](https://img.shields.io/badge/license-MIT-1565C0)](LICENSE)
[![Windows x64](https://img.shields.io/badge/Windows-v1.3.1-0078D4)](https://github.com/jianliao-dev/jianliao-web/releases/tag/v1.3.1)
[![Live demo](https://img.shields.io/badge/demo-live-16845B)](https://jianliao-dev.github.io/jianliao-web/#/login)
[![GitHub Stars](https://img.shields.io/github/stars/jianliao-dev/jianliao-web?style=flat)](https://github.com/jianliao-dev/jianliao-web/stargazers)

[Website](https://jianliao.dev/)　·　**[Try live chat](https://jianliao-dev.github.io/jianliao-web/#/login)**　·　**[Download Windows x64](https://github.com/jianliao-dev/jianliao-web/releases/download/v1.3.1/Jianliao-Desktop-1.3.1-win-x64.zip)**　·　[Local setup](#local-setup)　·　[简体中文](README.md)　·　[Telegram](https://t.me/jianliaodev)

</div>

[![A group planning a bike ride with a photo, PDF route card and sticker](docs/screenshots/weekend.png)](https://jianliao-dev.github.io/jianliao-web/#/login)

## Features

- **Live conversations.** Switch between direct messages and group chats, then reopen a conversation to read its history.
- **Photos and attachments.** Send images, emoji, stickers and files. Click a file card in a conversation to download it.
- **Two ways to connect.** The web client and Windows app use the same service. This repository includes the web client and the Windows launcher. The server and admin console are maintained separately.

## Demo accounts

[Open the demo](https://jianliao-dev.github.io/jianliao-web/#/login) and choose an avatar under **一键体验**. The interface is in Simplified Chinese. No sign-up or password is required.

| Identity | Account | Try this |
| --- | --- | --- |
| <img src="public/demo/linxia.jpg" width="36" alt=""> 林夏 · Lin Xia | `jldemo0001` | Open 周末出游计划 (Weekend Trip) for a bridge photo and a cycling route. |
| <img src="public/demo/xiaozhou.jpg" width="36" alt=""> 小周 · Xiao Zhou | `jldemo0002` | Download the pour-over guide in 窗边咖啡馆 (Window Café). |
| <img src="public/demo/aning.jpg" width="36" alt=""> 阿宁 · A Ning | `jldemo0003` | Find plant care tips in 阳台植物交换 (Plant Swap) and the film list in 光影放映室 (Film Club). |

**These accounts are shared.** Other visitors using the same identity can read direct and group messages. Keep personal information, passwords and private files out of the demo. Avatars and sample photos are generated illustrations.

To try live messaging, choose Lin Xia in a browser and Xiao Zhou in a private window or the Windows app. Send a direct message, join the same group, then refresh to see the history.

Each account can send 20 messages and upload 6 items per minute, with a 100 MB upload allowance per 24 hours. Images can be up to 2 MB. PDFs and UTF-8 text files can be up to 5 MB. Profile edits, password changes, account deletion, group creation and calls are disabled for shared accounts.

The public demo uses Matomo for visit counts. Tracking is off by default on self-hosted sites.

## Windows desktop

[Download Windows x64 ZIP](https://github.com/jianliao-dev/jianliao-web/releases/download/v1.3.1/Jianliao-Desktop-1.3.1-win-x64.zip) · [Release notes and checksum](https://github.com/jianliao-dev/jianliao-web/releases/tag/v1.3.1) · [Build instructions](desktop/windows/README.md) · [Mirror](https://jianliao-dev.github.io/jianliao-web/downloads/Jianliao-Desktop-1.3.1-win-x64.zip)

Extract **the entire ZIP** and run `Jianliao\Jianliao.exe`. The app opens the live site in a WebView2 window and requires internet access, Windows 10 or 11 x64, .NET Framework 4.8 and the [Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). On other platforms, [use the browser version](https://jianliao-dev.github.io/jianliao-web/#/login).

This build is unsigned. In PowerShell, run `Get-FileHash .\Jianliao-Desktop-1.3.1-win-x64.zip` and compare the SHA-256 digest with the value below.

```text
F2A19053A5A89B23E578B5A73C1BA7862E798C90607837D926395BB283B7B03F
```

## Screenshots

| One-click sign-in | Direct messages |
| --- | --- |
| [![Three demo identities](docs/screenshots/login.png)](docs/screenshots/login.png) | [![A bike ride photo and stickers](docs/screenshots/zhou.png)](docs/screenshots/zhou.png) |

<details>
<summary>Window Café group chat and file cards</summary>

![Coffee photo, brewing notes and stickers](docs/screenshots/cafe.png)

</details>

## Local setup

Use Node.js 22.22.3 and npm 10.9.8. The client uses Vue 2.7, Pinia and Element UI.

```sh
git clone https://github.com/jianliao-dev/jianliao-web.git
cd jianliao-web
npm ci
npm run build:pages
npx serve dist
```

The static preview can display the UI. The public API blocks direct cross-origin sign-in from localhost. To try a real demo account, build the Docker `preview` target and open the [local preview](http://127.0.0.1:8080/#/login). Bind only to loopback. This build forwards same-origin `/api/` requests to the public API and connects directly to the live WebSocket service. Other demo users can see your messages.

```sh
docker build --target preview -t jianliao-web:preview .
docker run --rm -p 127.0.0.1:8080:80 jianliao-web:preview
```

### Connecting to a server

Use `npm run serve` for development and `npm run build` for a production build. To connect to a compatible server, edit the [client endpoints](src/api/runtimeEndpoint.js) and the [content security policy](public/index.html), then rebuild.

| Transport | Default endpoint |
| --- | --- |
| HTTPS API | `https://api.jianliao.dev` |
| WebSocket | `wss://wss.jianliao.dev/im` |

The service needs Jianliao accounts, valid TLS certificates, CORS rules for the client origin and a gateway that supports WebSocket upgrades. The public Pages origin is `https://jianliao-dev.github.io`. This repository excludes the backend, admin console and deployment secrets.

The demo submits device information to `POST /login?demo=1` using slot 1, 2 or 3. The server maps each slot to a restricted identity and performs authentication. Implement the corresponding endpoints and account restrictions on your server or remove the demo controls. Never embed passwords in the client.

When [reporting an issue](https://github.com/jianliao-dev/jianliao-web/issues), omit credentials and private conversations.

### Browser sign-in

The login page lists Google, Apple, Microsoft and GitHub only when enabled on the server. After your first authorization, choose **Create a new account** to register under the server’s rules or **Link an existing account** to verify your Jianliao username and password. The same identity signs you in directly next time. If registration is closed, only linking is available. Shared demo accounts cannot be linked. The Windows embedded client keeps its existing sign-in options.

Register `https://api.jianliao.dev/oauth/callback/{provider}` with each provider, using `google`, `apple`, `microsoft` or `github`. Keep credentials on the server. For self-hosting, update the callback, return site and client URL validation together.

### Verification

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

The browser audit uses a temporary local server. It checks the login form, desktop theme, nine viewport widths and API destinations. Set `AUDIT_URL` to test a deployed site and `REQUIRE_LIVE=1` to require a successful configuration response. The audit does not sign in or send messages.

## Community and contact

- Join the [Telegram group](https://t.me/jianliaodev) to chat with other users. Use [GitHub Issues](https://github.com/jianliao-dev/jianliao-web/issues) for bugs and feature requests.
- To improve the interface, documentation or tests, see the [contributing guide](CONTRIBUTING.md).
- For general inquiries and partnerships, email [mail@jianliao.dev](mailto:mail@jianliao.dev). Report vulnerabilities privately using the [security guide](SECURITY.md).

## Roadmap

| Project | Status |
| --- | --- |
| Web and Windows x64 | Source available, connected to the live demo |
| [MCP](https://modelcontextprotocol.io/) and AI assistants | Planned for tasks such as identifying action items in a group chat with user permission. This release has no MCP server. |
| iOS and Android | Planned for a future release |

## Credits and license

[Agent WeChat](https://github.com/thisnick/agent-wechat) inspired the interaction design for AI assistants in chat. Thanks to its authors and contributors. Jianliao is independent of Tencent and WeChat and does not accept WeChat logins.

The project's own code is available under the [MIT License](LICENSE). Dependencies and assets retain their respective licenses. See the [third-party notices](public/THIRD_PARTY_NOTICES.txt).
