import vm from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { retireLocalSession } from '../src/utils/retireLocalSession.mjs'

test('正式版使用公开 API、WebSocket 和统计站点，登录表单不包含模拟身份', async () => {
  const source = readFileSync('src/api/runtimeEndpoint.js', 'utf8')
  const endpoints = await import('data:text/javascript,' + encodeURIComponent(source))
  assert.deepEqual(endpoints.getOrderedApiBaseUrls(), ['https://api.jianliao.dev'])
  assert.deepEqual(endpoints.getOrderedWsUrls('wss://example.test'), ['wss://wss.jianliao.dev/im'])
  const html = readFileSync('public/index.html', 'utf8')
  assert.match(html, /connect-src 'self' https:\/\/api\.jianliao\.dev wss:\/\/wss\.jianliao\.dev https:\/\/data\.atlasmesh\.io;/)
  const login = readFileSync('src/view/Login.vue', 'utf8')
  assert.match(login, /name="password"/)
  assert.match(login, /configStore.configLoadFailed/)
  for (const f of ['src/api/httpRequest.js','src/api/wssocket.js','src/view/Login.vue','vue.config.js']) {
    assert.doesNotMatch(readFileSync(f,'utf8'), /demoAdapter|DemoSocket|VUE_APP_DEMO|demo-accounts|VUE_APP_TEST_PASSWORD/)
  }
})

test('只有显式本机预览使用同源 API，WebSocket 始终直连', () => {
  const source = readFileSync('src/api/runtimeEndpoint.js', 'utf8').replaceAll('export ', '')
  const endpoints = (flag, origin) => vm.runInNewContext(
    source + '\n;({ api: getRuntimeApiPrimaryUrl(), ws: getRuntimeWsPrimaryUrl() })',
    { process: { env: { VUE_APP_LOCAL_PREVIEW: flag } }, window: { location: new URL(origin) } }
  )
  const local = 'http://127.0.0.1:8080'
  assert.equal(endpoints('1', local).api, local + '/api')
  assert.equal(endpoints('1', local).ws, 'wss://wss.jianliao.dev/im')
  assert.equal(endpoints(undefined, local).api, 'https://api.jianliao.dev')
  assert.equal(endpoints('1', 'https://example.org').api, 'https://api.jianliao.dev')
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
  assert.ok(login.includes('demo || oauth ? null : await this.persistLoginPreference()'))
  assert.ok(login.includes('if (!demo && !oauth) localStorage.setItem'))
  assert.ok(login.includes("demo && data.companyCode !== 'demo'"))
  assert.ok(login.includes('账号共享'))
})

test('只有公开体验站加载统计，聊天链接、附件和会话信息不进入统计', () => {
  const run = (origin, pathname) => {
    const window = {}
    const document = { createElement: () => ({}), head: { appendChild: el => { window.src = el.src } } }
    vm.runInNewContext(readFileSync('public/demo-stats.js', 'utf8'), { location: { origin, pathname }, window, document, URLSearchParams })
    return window
  }
  const origin = 'https://jianliao-dev.github.io'
  const path = '/jianliao-web/'
  assert.equal(run('http://localhost', path).src, undefined)
  assert.equal(run(origin, '/fork/').src, undefined)
  const { src, _paq } = run(origin, path)
  assert.equal(src, 'https://data.atlasmesh.io/s.js')
  const config = Object.fromEntries(_paq)
  assert.equal(config.setSiteId, '21')
  assert.equal(config.setTrackerUrl, 'https://data.atlasmesh.io/collect')
  const filter = config.setCustomRequestProcessing
  assert.equal(filter('download=https://example.org/private.pdf'), '')
  assert.equal(filter('link=https://example.org/private'), '')
  const params = new URLSearchParams(filter('url=secret&urlref=secret&action_name=secret'))
  assert.equal(params.get('url'), origin + path)
  assert.equal(params.toString().includes('secret'), false)
})
