const providers = [
  ['google', 'Google', 'https://accounts.google.com/o/oauth2/v2/auth'],
  ['apple', 'Apple', 'https://appleid.apple.com/auth/authorize'],
  ['microsoft', 'Microsoft', 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize'],
  ['github', 'GitHub', 'https://github.com/login/oauth/authorize']
]
export const pendingKey = 'jianliao.oauth'
export const validToken = value => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value)

export function loginOptions(enabled) {
  if (!Array.isArray(enabled)) return []
  return providers.filter(([id]) => enabled.includes(id)).map(([id, name]) => ({ id, name }))
}

export function authorizationUrl(id, url) {
  const item = providers.find(([provider]) => provider === id)
  const target = new URL(url)
  if (!item || target.username || target.password || target.hash || target.origin + target.pathname !== item[2]
    || target.searchParams.get('redirect_uri') !== 'https://api.jianliao.dev/oauth/callback/' + id
    || target.searchParams.get('response_type') !== 'code' || !validToken(target.searchParams.get('state'))) {
    throw new Error('登录地址校验失败')
  }
  return target.href
}

export function browserSecret() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function readPending(storage, ticket = null) {
  let data
  try { data = JSON.parse(storage.getItem(pendingKey)) } catch { return null }
  if (!data || !validToken(data.secret) || !loginOptions([data.provider]).length
    || !Number.isFinite(data.until) || Date.now() > data.until) return null
  const selected = ticket === null ? data.ticket : ticket
  if (!validToken(selected)) return null
  return { provider: data.provider, proof: { ticket: selected, secret: data.secret } }
}

export function savePending(storage, provider, secret, ticket) {
  storage.setItem(pendingKey, JSON.stringify({ provider, secret, ticket, until: Date.now() + 300000 }))
}
