import { accounts, group, seedMessages, visibleTo } from './data.mjs'

const key = 'jianliao-demo-v1:'
const findUser = id => accounts.find(account => account.id === Number(id))
const identity = token => findUser(String(token).replace(/^demo:/, ''))
const firstRun = Number(localStorage.getItem(key + 'start')) || Date.now()
localStorage.setItem(key + 'start', String(firstRun))

function historyFor(userId, kind) {
  const saved = Object.keys(localStorage).filter(k => k.startsWith(key + 'message:'))
    .map(k => JSON.parse(localStorage.getItem(k))).filter(Boolean)
  return seedMessages(firstRun).concat(saved)
    .filter(m => visibleTo(m, userId) && (kind === 'group' ? m.groupId : m.recvId))
    .sort((a, b) => a.id - b.id)
}

function send(user, kind, body) {
  const target = kind === 'group' ? { groupId: group.id, atUserIds: [] } : { recvId: Number(body.recvId) }
  if (Number(body.type) !== 0 || !body.content || typeof body.content !== 'string' ||
      (kind === 'private' ? !findUser(target.recvId) : Number(body.groupId) !== group.id)) {
    throw Error('演示环境仅支持向示例会话发送文字')
  }
  const sendTime = Date.now()
  const id = sendTime * 1000 + Math.floor(Math.random() * 1000)
  const message = { id, ...target, sendTime, sendId: user.id, sendNickName: user.nickName,
    type: 0, status: 1, content: body.content, tmpId: body.tmpId }
  localStorage.setItem(key + 'message:' + id, JSON.stringify(message))
  return message
}

function route(config) {
  const path = new URL(config.url, location.origin).pathname
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data
  if (path === '/system/config') return {
    registration: { enabled: false, mode: ['username'] }, features: { loginEnabled: true },
    saasMode: false, webrtc: { iceServers: [] }
  }
  if (path === '/login') {
    const account = accounts.find(item => item.userName === body.userName)
    if (!account || body.password !== 'demo') throw Error('请选择体验账号，演示口令为 demo')
    return { accessToken: 'demo:' + account.id, refreshToken: '' }
  }
  const user = identity(sessionStorage.getItem('accessToken'))
  if (!user) throw Error('请先选择体验账号')
  if (path === '/user/self') return user
  if (/^\/(user|friend)\/find\/\d+$/.test(path)) return findUser(path.split('/').pop())
  if (path === '/friend/list') return accounts.filter(a => a.id !== user.id)
  if (path === '/group/list') return [group]
  if (path === '/group/find/' + group.id) return group
  if (path === '/group/members/online/' + group.id) return accounts.map(a => a.id)
  if (path === '/group/members/' + group.id) return accounts.map(a => ({ ...a, userId: a.id, version: 1 }))
  if (path === '/message/governance/capabilities') return {}
  if (path === '/message/private/maxReadedId') return 0
  if (path === '/webrtc/group/info' || path === '/logout' || path.endsWith('/readed')) return null
  if (path === '/friend/request/list' || path.endsWith('-events') || path.startsWith('/sticker/')) return []
  const [, kind, action] = path.match(/^\/message\/(group|private|system)\/(delta|history|send)$/) || []
  if (action === 'send' && kind !== 'system') return send(user, kind, body)
  if (action === 'delta' || action === 'history') {
    const params = config.params || {}
    const messages = kind === 'system' ? [] : historyFor(user.id, kind)
    if (action === 'history') {
      const peer = Number(params.friendId)
      return messages.filter(m => kind === 'group' || m.sendId === peer || m.recvId === peer)
        .filter(m => !Number(params.maxId) || m.id < Number(params.maxId)).reverse()
    }
    const cursor = Number(params.cursor) || 0
    const items = messages.filter(m => m.id > cursor)
    return { items, nextCursor: items.length ? items[items.length - 1].id : cursor, hasMore: false }
  }
  throw Error('此功能需要连接正式服务，演示环境暂未开放')
}

export async function demoAdapter(config) {
  const response = { config, status: 200, statusText: 'OK', headers: {} }
  try {
    // Return detached objects because application stores annotate messages in place.
    const data = JSON.parse(JSON.stringify(route(config)))
    return { ...response, data: { code: 200, message: 'ok', data } }
  } catch (error) {
    return { ...response, data: { code: 400, message: error.message, data: null } }
  }
}

// Browser storage events reach sibling tabs but never leave the browser profile.
export class DemoSocket {
  constructor() {
    this.readyState = 0
    this.receive = event => {
      if (!this.user || !String(event.key).startsWith(key + 'message:') || !event.newValue) return
      const data = JSON.parse(event.newValue)
      if (visibleTo(data, this.user.id)) this.emit(data.groupId ? 4 : 3, data)
    }
    setTimeout(() => {
      if (this.readyState !== 0) return
      this.readyState = 1
      window.addEventListener('storage', this.receive)
      if (this.onopen) this.onopen()
    }, 0)
  }
  emit(cmd, data) {
    if (this.readyState === 1 && this.onmessage) this.onmessage({ data: JSON.stringify({ cmd, data }) })
  }
  send(raw) {
    const { cmd, data } = JSON.parse(raw)
    if (cmd === 0) this.user = identity(data.accessToken)
    if (this.user && (cmd === 0 || cmd === 1)) setTimeout(() => this.emit(cmd, {}), 0)
  }
  close() {
    this.readyState = 3
    window.removeEventListener('storage', this.receive)
  }
}
