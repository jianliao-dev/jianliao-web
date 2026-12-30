import test from 'node:test'
import assert from 'node:assert/strict'
import { loginOptions, authorizationUrl, browserSecret, readPending, savePending } from '../src/utils/oauth.mjs'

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
