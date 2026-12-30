const assert = require('node:assert/strict')
const { devices } = require('playwright-core')

// 浏览器只接触本地构建与内存中的 demo 数据，不能向线上发送测试消息。
async function checkMobile(browser, base, device) {
  assert.equal(new URL(base).hostname, '127.0.0.1')
  const context = await browser.newContext({ ...devices[device], serviceWorkers: 'block' })
  const page = await context.newPage()
  const errors = []
  const friend = { id: 2, nickName: '小周', showNickName: '小周', userName: 'test2', type: 0 }
  const group = { id: 3, name: '设计小组', showGroupName: '设计小组', ownerId: 2 }
  const message = { id: 1, sendId: 2, recvId: 1, status: 2, type: 0, content: '下午一起看设计稿吗？', sendTime: Date.now() }
  const data = {
    '/system/config': { features: {}, registration: { enabled: true, mode: ['username'] }, saasDefaultCompanyCode: 'demo' },
    '/oauth/providers': ['google', 'apple', 'github'],
    '/login': { accessToken: 'local-only', refreshToken: 'local-only', companyCode: 'demo' },
    '/user/self': { id: 1, nickName: '林夏', userName: 'test1', companyCode: 'demo' },
    '/friend/list': [friend],
    '/group/list': [group],
    '/group/find/3': group,
    '/user/find/2': friend,
    '/message/private/delta': { items: [message], nextCursor: 1, hasMore: false }
  }
  let sent
  let logout = false, configReads = 0, providerReads = 0
  const changeScope = device === 'iPhone SE'
  page.setDefaultTimeout(7000)
  page.on('pageerror', e => errors.push(e.message))
  await page.routeWebSocket(/.*/, socket => socket.onMessage(raw => {
    const { cmd } = JSON.parse(raw)
    if (cmd === 0 || cmd === 1) socket.send(JSON.stringify({ cmd, data: {} }))
  }))
  await page.route('**/*', route => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.href.startsWith(base)) return route.continue()
    if (url.origin === 'https://jianliao-dev.github.io' && /^\/jianliao-web\/demo\/cat-(ok|go|nice|love)\.svg$/.test(url.pathname)) {
      return route.fulfill({ path: 'dist/demo/' + url.pathname.split('/').pop(), contentType: 'image/svg+xml' })
    }
    if (url.origin !== 'https://api.jianliao.dev') return route.abort()
    if (logout && req.method() === 'GET') {
      if (url.pathname === '/system/config') {
        configReads++
        if (changeScope && configReads === 2) assert.equal(req.headers().companycode, 'demo')
      }
      if (url.pathname === '/oauth/providers') {
        providerReads++
        // WebKit 首次请求不返回，另外两种设备分别模拟单次及持续断网。
        if (device === 'iPhone 15' && providerReads === 1) return
        if (providerReads <= (device === 'Pixel 7' ? 2 : 1)) return route.abort('failed')
      }
    }
    let value = data[url.pathname] ?? (url.pathname.endsWith('/delta') ?
      { items: [], nextCursor: 0, hasMore: false, highWatermark: 0 } : [])
    if (req.method() === 'POST' && url.pathname === '/message/private/send') {
      sent = req.postDataJSON()
      value = { ...sent, id: 2, sendId: 1, sendTime: Date.now(), status: 1 }
    }
    return route.fulfill({ json: { code: 200, message: '成功', data: value }, headers: {
      'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE' } })
  })
  const el = selector => page.locator(selector).first()
  const tap = selector => el(selector).tap()
  const fits = async selector => {
    const target = el(selector)
    await target.waitFor()
    const box = await target.boundingBox()
    assert(box.x >= -1 && box.x + box.width <= page.viewportSize().width + 1, device + ' ' + selector)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  }
  const nav = name => tap('.menu a[href$="/home/' + name + '"]')
  const checkToolbar = async (name, mobile = true) => {
    const root = '.' + name + '-page .resizable-aside '
    const input = el(root + '.search-text input')
    await input.waitFor()
    // 切换屏宽时输入框会从 40px 过渡到 35px，等样式稳定后再测量。
    await input.evaluate(node => Promise.all(node.getAnimations().map(animation => animation.finished)))
    const panel = await el(root.trim()).boundingBox()
    const field = await input.boundingBox()
    assert.equal(await page.locator(root + ':is(h1,.desktop-heading,.desktop-brand)').count(), 0)
    assert(await el(root + '[role=search]').getAttribute('aria-label'))
    assert(field.x - panel.x <= 16 && field.y - panel.y <= 16)
    const size = mobile ? 40 : 35
    assert(field.width >= panel.width - (name === 'chat' ? 32 : 80) && field.height >= size,
      JSON.stringify({ device, name, mobile, panel, field }))
    if (name !== 'chat') {
      const add = await el(root + '.add-btn').boundingBox()
      assert(add.width >= size && add.height >= size && add.x >= field.x + field.width)
      assert(add.x + add.width <= panel.x + panel.width && Math.abs(add.y - field.y) < 2)
    }
  }
  try {
    await page.goto(base + '#/login')
    await fits('.login-view.white-backgroup .quick-buttons')
    assert.equal(await el('.submit-btn').evaluate(n => getComputedStyle(n).backgroundColor), 'rgb(150, 64, 32)')
    await el('.quick-buttons button:last-child').scrollIntoViewIfNeeded()
    const quick = await el('.quick-buttons button:last-child').boundingBox()
    assert(quick.y + quick.height <= page.viewportSize().height + 1)
    await page.goto(base + '#/register')
    await fits('.register.white-backgroup .form')
    await page.goto(base + '#/password/reset')
    await fits('.reset-pwd.white-backgroup')
    await page.goto(base + '#/login')
    await tap('.experience-choices button')
    await fits('.chat-page.is-single-column .chat-item')
    await checkToolbar('chat')
    const list = await el('.chat-page .resizable-aside').boundingBox()
    assert((await el('.chat-item').boundingBox()).y - list.y <= 100)
    const search = el('.chat-page .search-text input')
    await search.fill('无匹配项')
    await fits('.conversation-empty')
    await search.fill('')
    await fits('.chat-item')
    assert.equal(await page.locator('.menu .link').count(), 4)
    const menu = await el('.navi-bar').boundingBox()
    assert(menu.width === page.viewportSize().width && Math.abs(menu.y + menu.height - page.viewportSize().height) < 2)
    await tap('.chat-item')
    await fits('.chat-conversation-box .conversation-avatar')
    assert.equal(await el('.navi-bar').isVisible(), false)
    await fits('.message-text')
    await tap('.icon-emoji')
    await fits('.emotion-box')
    const stickers = page.locator('.demo-stickers img')
    assert.equal(await stickers.count(), 4)
    await stickers.evaluateAll(images => Promise.all(images.map(img => img.decode())))
    await tap('.chat-title-wrap')
    await el('.edit-container').fill('好，三点见')
    await tap('.send-btn-area button')
    await page.locator('.message-text').filter({ hasText: '好，三点见' }).first().waitFor()
    assert.equal(Number(sent?.recvId), 2)
    assert.equal(sent?.content, '好，三点见')
    await tap('.chat-back-button')
    await nav('friend')
    await fits('.friend-page.is-single-column .friend-item')
    await checkToolbar('friend')
    await tap('.friend-item')
    await tap('.contact-back')
    await tap('.friend-item')
    await page.locator('.friend-page button').filter({ hasText: '发消息' }).tap()
    await tap('.chat-back-button')
    await nav('group')
    await fits('.group-page.is-single-column .group-item')
    await checkToolbar('group')
    await tap('.group-item')
    await tap('.group-back')
    await nav('setting')
    await fits('.setting-page.is-single-column .mobile-account')
    assert.equal(await page.locator('.setting-aside :is(h1,.desktop-heading,.desktop-brand)').count(), 0)
    assert.equal(await el('.mobile-profile > span').innerText(), data['/user/self'].nickName)
    assert((await el('.mobile-profile').boundingBox()).height >= 44)
    await tap('.mobile-profile')
    await fits('.user-profile-dialog')
    await tap('.user-profile-dialog .el-dialog__headerbtn')
    await tap('.setting-aside .nav-item')
    await tap('.settings-back')
    await nav('chat')
    await fits('.chat-page .chat-item')
    await page.setViewportSize({width: 1280, height: 820})
    await fits('.chat-page[data-layout-mode=split] .chat-item')
    await checkToolbar('chat', false)
    for (const name of ['friend', 'group']) {
      await nav(name)
      await checkToolbar(name, false)
    }
    await nav('setting')
    await fits('.setting-main .profile-card')
    assert.equal(await el('.mobile-profile').isVisible(), false)
    await nav('chat')
    await fits('.chat-page[data-layout-mode=split] .chat-item')
    assert((await el('.navi-bar').boundingBox()).width < 100)
    await page.setViewportSize(devices[device].viewport)
    await fits('.chat-page.is-single-column .chat-back-button')
    await tap('.chat-back-button')
    await nav('setting')
    await el('.setting-page.is-single-column').waitFor()
    if (await el('.settings-back').isVisible()) await tap('.settings-back')
    logout = true
    // 守卫选择企业后必须重新获取该企业配置，不能沿用选择前的响应。
    if (changeScope) Object.assign(data['/system/config'], { saasMode: true, saasCompanyCodeRequired: false })
    data['/oauth/providers'] = ['apple', 'github']
    await tap('.mobile-account')
    await fits('.login-view.white-backgroup .submit-btn')
    if (device === 'Pixel 7') {
      await fits('.oauth-unavailable button')
      assert.equal(providerReads, 2)
      assert(await el('.submit-btn').isEnabled())
      await tap('.oauth-unavailable button')
    }
    await fits('.quick-buttons button')
    assert.equal(configReads, changeScope ? 2 : 1)
    assert.equal(providerReads, device === 'Pixel 7' ? 3 : 2)
    assert.deepEqual((await page.locator('.quick-buttons button').allTextContents()).map(x => x.trim()), ['Apple', 'GitHub'])
    assert.deepEqual(errors, [])
    console.log('PASS', device, '登录、聊天、底栏、通讯录、群组、设置、宽屏切换、退出后快捷登录恢复')
  } catch (e) {
    console.error(device, errors, e.message)
    throw e
  } finally {
    await context.close()
  }
}
module.exports = checkMobile
