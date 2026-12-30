import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { retireLocalSession } from '../src/utils/retireLocalSession.mjs'

test('正式版只连接公开 API 和 WebSocket，登录表单不包含模拟身份', async () => {
  const source = readFileSync('src/api/runtimeEndpoint.js', 'utf8')
  const endpoints = await import('data:text/javascript,' + encodeURIComponent(source))
  assert.deepEqual(endpoints.getOrderedApiBaseUrls(), ['https://api.jianliao.dev'])
  assert.deepEqual(endpoints.getOrderedWsUrls('wss://example.test'), ['wss://wss.jianliao.dev/im'])
  const html = readFileSync('public/index.html', 'utf8')
  assert.match(html, /connect-src 'self' https:\/\/api\.jianliao\.dev wss:\/\/wss\.jianliao\.dev;/)
  const login = readFileSync('src/view/Login.vue', 'utf8')
  assert.match(login, /name="password"/)
  assert.match(login, /configStore.configLoadFailed/)
  for (const f of ['src/api/httpRequest.js','src/api/wssocket.js','src/view/Login.vue','vue.config.js']) {
    assert.doesNotMatch(readFileSync(f,'utf8'), /demoAdapter|DemoSocket|VUE_APP_DEMO|demo-accounts|VUE_APP_TEST_PASSWORD/)
  }
})

function storage(values) {
  return { getItem: k => values[k] ?? null, removeItem: k => delete values[k] }
}
test('旧模拟登录失效，个人消息留在原浏览器', () => {
  const local = { 'jianliao-demo-v1:start': '1', username: 'demo01', 'jianliao-demo-v1:message:1': '保留' }
  const session = { accessToken: 'demo:71001', refreshToken: '' }
  retireLocalSession(storage(session), storage(local))
  assert.deepEqual(session, {})
  assert.equal(local.username, undefined)
  assert.equal(local['jianliao-demo-v1:message:1'], '保留')
})

test('正式会话和其他身份保持不变', () => {
  const local = { 'jianliao-demo-v1:start': '1', username: 'demo01' }
  const session = { accessToken: 'real' }
  retireLocalSession(storage(session), storage(local))
  assert.equal(session.accessToken, 'real')
  assert.equal(local.username, 'demo01')
})

test('一键体验只发送角色序号和设备信息，不读取或保存表单密码', () => {
  const login = readFileSync('src/view/Login.vue', 'utf8')
  assert.match(login, /experienceNames: \['林夏', '小周', '阿宁'\]/)
  assert.ok(login.includes('demo ? { deviceInfo } :'))
  assert.ok(login.includes('params: demo ? { demo } : undefined'))
  assert.ok(login.includes('demo ? null : await this.persistLoginPreference()'))
  assert.ok(login.includes("demo && data.companyCode !== 'demo'"))
  assert.ok(login.includes('账号共享'))
})
