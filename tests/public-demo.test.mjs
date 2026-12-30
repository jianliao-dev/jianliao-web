import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { accounts, seedMessages, visibleTo } from '../src/demo/data.mjs'

test('each demo identity sees two private chats and the shared group', () => {
  const messages = seedMessages(1000000)
  assert.equal(new Set(messages.map(m => m.id)).size, 9)
  for (const account of accounts) {
    const visible = messages.filter(m => visibleTo(m, account.id))
    assert.equal(visible.filter(m => m.groupId).length, 3)
    assert.equal(visible.filter(m => m.recvId).length, 4)
    assert.ok(visible.every(m => m.groupId || [m.recvId, m.sendId].includes(account.id)))
  }
})

test('demo transport rejects non-demo credentials and never forwards unknown requests', async () => {
  const store = Object.create(null)
  globalThis.localStorage = globalThis.sessionStorage = {
    getItem: key => store[key], setItem: (key, value) => { store[key] = value }
  }
  globalThis.location = { origin: 'https://example.test' }
  const { demoAdapter } = await import('../src/demo/transport.mjs')
  const call = async (url, data) => (await demoAdapter({ url, data })).data
  assert.equal((await call('/login', { userName: 'other', password: 'demo' })).code, 400)
  assert.equal((await call('/user/self')).code, 400)
  const login = await call('/login', { userName: accounts[0].userName, password: 'demo' })
  sessionStorage.setItem('accessToken', login.data.accessToken)
  assert.equal((await call('/user/self')).data.id, accounts[0].id)
  assert.equal((await call('/friend/list')).data.length, 2)
  assert.equal((await call('/message/private/send', { type: 0, recvId: 99, content: 'hello' })).code, 400)
  assert.equal((await call('/register')).code, 400)
  assert.equal((await call('/file/upload')).code, 400)
})

test('live origins are pinned and demo CSP limits network connections', async () => {
  const source = readFileSync('src/api/runtimeEndpoint.js', 'utf8')
  const endpoints = await import('data:text/javascript,' + encodeURIComponent(source))
  assert.deepEqual(endpoints.getOrderedApiBaseUrls(), ['https://api.jianliao.dev'])
  assert.deepEqual(endpoints.getOrderedWsUrls('wss://example.test'), ['wss://wss.jianliao.dev/im'])
  assert.match(readFileSync('public/index.html', 'utf8'), /connect-src 'self';/)
  assert.doesNotMatch(readFileSync('src/store/configStore.js', 'utf8'), /VUE_APP_TEST_PASSWORD/)
})
