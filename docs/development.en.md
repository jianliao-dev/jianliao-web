# Jianliao Web developer guide

[Project home](../README.en.md) · [简体中文](development.md)

This repository contains the web client and the Windows launcher. The backend and admin console are maintained separately. Replace the sample hosts under `example.com` with your own when connecting a compatible service.

## Local setup

Use Node.js 22.22.3 and npm 10.9.8. The client uses Vue 2.7, Pinia and Element UI.

```sh
git clone https://github.com/jianliao-dev/jianliao-web.git
cd jianliao-web
npm ci
npm run build:pages
npx serve dist
```

Open the URL printed by the terminal to preview the interface. For development, run `npm run serve`. The public service blocks direct cross-origin sign-in from localhost. To chat with a demo account locally, use the Docker preview below.

## Docker preview

```sh
docker build --target preview -t jianliao-web:preview .
docker run --rm -p 127.0.0.1:8080:80 jianliao-web:preview
```

Open the [local sign-in page](http://127.0.0.1:8080/#/login) and choose a demo identity. Keep the port bound to loopback. Only this preview build proxies requests through the local `/api/` path. WebSocket connections still go directly to the public service. **Messages reach the live demo and are visible to other visitors.**

## Connect your own service

| Purpose | Example |
| --- | --- |
| Web origin | `https://chat.example.com` |
| HTTPS API | `https://api.example.com` |
| WebSocket | `wss://ws.example.com/im` |

1. Replace the API and WebSocket addresses in the [client endpoint configuration](../src/api/runtimeEndpoint.js). Keep the local preview branch intact.
2. Update both origins in the `connect-src` directive in the [content security policy](../public/index.html). To point Docker previews at your service too, update `proxy_pass` and `Host` in the [preview proxy](../scripts/preview.nginx.conf).
3. Configure valid TLS certificates, allow your web origin in the API’s CORS rules and enable WebSocket upgrades on the gateway. Test sign-in with an account on your service.
4. Run `npm run build`, deploy `dist/` and check the request and WebSocket destinations in your browser’s Network panel.

### Shared demo accounts

The [sign-in page](../src/view/Login.vue) sends the selected slot via `POST /login?demo=1`. The body contains only `deviceInfo`. Slots 1, 2 and 3 correspond to Lin Xia, Xiao Zhou and A Ning. The client checks that the returned `companyCode` is `demo`.

If you keep this feature, map the slots to restricted accounts on your server. Enforce sign-in checks and limits on uploads, messages and account changes. Remove the demo controls if the service does not support them. Never embed account passwords in the client.

### Browser sign-in

The page shows only providers enabled on the server. First-time visitors can register under the server’s rules or verify and link an existing account. When registration is closed, only linking is available. Returning users sign in directly with the same identity. Shared demo accounts cannot be linked. The embedded Windows client keeps its existing sign-in options.

For Google, register a callback such as `https://api.example.com/oauth/callback/google`. For the other providers, replace the last segment with `apple`, `microsoft` or `github`. Update the server callback, the browser return URL and the [client callback check](../src/utils/oauth.mjs) together. Store application secrets only on the server.

## Verification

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

The browser audit starts a temporary static server and checks the sign-in form, desktop theme, nine viewport widths and request destinations. Use `AUDIT_URL` for a deployed site and set `REQUIRE_LIVE=1` to require a successful configuration response. It does not submit credentials or send messages. After changing domains, update the expected addresses in the [layout audit](../scripts/audit-responsive-layout.cjs), [demo tests](../tests/public-demo.test.mjs) and [sign-in tests](../tests/oauth.test.mjs).
