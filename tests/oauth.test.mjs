import test from 'node:test'
import assert from 'node:assert/strict'
import { loginOptions, authorizationUrl, browserSecret, readPending, savePending } from '../src/utils/oauth.mjs'
import { fetchOAuthOptions } from '../src/utils/oauthOptions.mjs'

test('快捷入口列表只重试一次暂时失败的 GET，保留服务器顺序规则', async () => {
  for (const error of [{ code: 'ECONNABORTED' }, { code: 'ERR_NETWORK' }, { response: { status: 503 } }]) {
    const { signal } = new AbortController()
    let calls = 0
    const result = await fetchOAuthOptions(async config => {
      assert.equal(config.url, '/oauth/providers')
      assert.equal(config.method, 'get')
      assert.equal(config.timeout, 4000)
      assert.equal(config.skipEndpointRefresh, true)
      assert.equal(config.signal.aborted, false)
      if (++calls === 1) throw error
      return ['github', 'unknown', 'apple']
    }, signal)
    assert.equal(calls, 2)
    assert.deepEqual(result.map(x => x.id), ['apple', 'github'])
  }
})

test('限流、权限、业务错误、取消与无效列表不自动重试，空列表有效', async () => {
  for (const error of [{ response: { status: 429 } }, { response: { status: 403 } },
    { code: 'ERR_CANCELED' }, { __businessError: true, code: 'ERR_NETWORK' }, null]) {
    let calls = 0
    await assert.rejects(fetchOAuthOptions(async () => {
      calls++
      if (error) throw error
      return null
    }, new AbortController().signal))
    assert.equal(calls, 1)
  }
  assert.deepEqual(await fetchOAuthOptions(async () => [], new AbortController().signal), [])
})

test('持续失败和离开登录页时停止重试', async () => {
  for (const cancel of [true, false]) {
    const controller = new AbortController()
    let calls = 0
    await assert.rejects(fetchOAuthOptions(async ({ signal }) => {
      calls++
      if (cancel) controller.abort()
      assert.equal(signal.aborted, cancel)
      throw Object.assign(new Error('offline'), { code: 'ERR_NETWORK' })
    }, controller.signal), { code: 'ERR_NETWORK' })
    assert.equal(calls, cancel ? 1 : 2)
  }
})

test('only enabled login services appear in stable order', () => {
  assert.deepEqual(loginOptions(null), [])
  assert.deepEqual(loginOptions(['github', 'unknown', 'github', 'apple']).map(x => x.id), ['apple', 'github'])
})

test('each provider requires its own HTTPS URL, state, code flow and callback', () => {
  for (const [id, path] of Object.entries({
    github: 'github.com/login/oauth/authorize',
    google: 'accounts.google.com/o/oauth2/v2/auth',
    apple: 'appleid.apple.com/auth/authorize',
    microsoft: 'login.microsoftonline.com/common/oauth2/v2.0/authorize'
  })) {
    const url = 'https://' + path + '?response_type=code&state=' + browserSecret()
      + '&redirect_uri=https://api.jianliao.dev/oauth/callback/' + id
    assert.equal(authorizationUrl(id, url), url)
    for (const bad of [url.replace('https:', 'http:'), url.replace('.com/', '.com.example/'),
      url.replace('api.jianliao.dev', 'example.org'), url.replace('=code', '=token'), url.replace('state=', 'bad=')]) {
      assert.throws(() => authorizationUrl(id, bad))
    }
  }
})

test('callback needs a fresh per-tab secret and never treats cancellation as a ticket', () => {
  const storage = { getItem() { return this.item }, setItem(k,v) { this.item = v } }
  const secret = browserSecret(), ticket = browserSecret()
  assert.notEqual(secret, ticket)
  assert.equal(readPending(storage, ticket), null)
  savePending(storage, 'google', secret)
  assert.equal(readPending(storage, 'failed'), null)
  assert.deepEqual(readPending(storage, ticket), { provider: 'google', proof: { secret, ticket } })
  storage.item = JSON.stringify({ provider: 'google', secret, until: 1 })
  assert.equal(readPending(storage, ticket), null)
})
