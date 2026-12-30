const {chromium}=require('playwright-core')
const {createServer}=require('node:http')
const path=require('node:path')
const fs=require('node:fs')
const assert=require('node:assert/strict')
const root='/jianliao-web/'
const server=createServer((req,res)=>{
 const p=req.url.split('?')[0]
 if(!p.startsWith(root)||p.includes('..'))return res.writeHead(404).end()
 const file='dist/'+(p.substring(root.length)||'index.html')
 if(!path.resolve(file).startsWith(path.resolve('dist')+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end()
 const mime={js:'application/javascript',css:'text/css',html:'text/html',svg:'image/svg+xml',jpg:'image/jpeg',png:'image/png',ico:'image/x-icon',ttf:'font/ttf'}
 res.setHeader('Content-Type',mime[file.split('.').pop()]||'application/octet-stream')
 fs.createReadStream(file).pipe(res)
})
async function check(){
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const base=process.env.AUDIT_URL || 'http://127.0.0.1:'+server.address().port+root
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE})
 const context=await browser.newContext({viewport:{width:1366,height:860}})
 const errors=[],remote=[],api=[]
 try {
 const page=await context.newPage()
 const oauth=process.env.OAUTH_AUDIT==='1'
 const providers=['google','apple','microsoft','github']
 if(oauth){
   assert(!process.env.AUDIT_URL,'授权测试数据仅允许用于本地构建')
   const fixture=data=>r=>r.fulfill({json:{code:200,message:'成功',data},headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'}})
   await page.route('https://api.jianliao.dev/system/config*',fixture({features:{},registration:{enabled:true,mode:['username']},saasMode:false}))
   await page.route('https://api.jianliao.dev/oauth/providers*',fixture(providers))
 }
 page.setDefaultTimeout(45000)
 page.on('pageerror',e=>errors.push(e.message))
 page.on('request',r=>{
   const url=new URL(r.url())
   if(url.origin==='https://api.jianliao.dev')api.push(url.pathname)
   else if(url.origin==='https://data.atlasmesh.io'&&['/s.js','/collect'].includes(url.pathname))return
   else if(/^https?:/.test(url.protocol)&&url.origin!==new URL(base).origin)remote.push(url.origin)
 })
 await page.goto(base+'#/login')
 const form=page.locator('.login-view.white-backgroup .form')
 await form.locator('input[name=username]').waitFor()
 await form.locator('input[type=password]').waitFor()
 const title=form.locator('.title')
 assert.equal(await title.locator('img').count(),0)
 const logoWidth=await title.evaluate(async el=>{
   const bg=getComputedStyle(el,'::before').backgroundImage
   const img=new Image()
   img.src=bg.slice(5,-2)
   await img.decode()
   return img.naturalWidth
 })
 assert.equal(logoWidth,512)
 assert.match(await page.locator('link[rel="icon"]').getAttribute('href'),/logo\.ico\?v=131$/)
 const choices=form.locator('.experience-choices button')
 assert.equal(await choices.count(),3)
 await choices.locator('img').evaluateAll(images=>Promise.all(images.map(img=>img.decode())))
 assert.equal(await choices.locator('img').count(),3)
 assert(api.includes('/system/config'))
 assert(!api.includes('/login'))
 const button=form.locator('.submit-btn')
 const quick=form.locator('.quick-buttons button')
 if(oauth){
   await quick.first().waitFor({timeout:15000}).catch(error=>{
     console.error('Login requests',api,'Runtime errors',errors)
     throw error
   })
   assert.deepEqual(await quick.allTextContents().then(items=>items.map(s=>s.trim())),['Google','Apple','Microsoft','GitHub'])
 }
 assert.equal(await button.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(150, 64, 32)')
 for(const width of [1440,1024,761,760,759,721,720,719,390]){
   await page.setViewportSize({width,height:width<800?640:850})
   const rect=await form.boundingBox()
   if(oauth)for(const entry of await quick.all()){
     const box=await entry.boundingBox()
     assert(box && box.x>=0 && box.x+box.width<=width+1 && box.height>=44)
   }
   for(const choice of await choices.all()){
     const box=await choice.boundingBox()
     assert(box && box.width>=60 && box.height>=44 && box.x>=0 && box.x+box.width<=width+1)
   }
   assert(rect.x>=0&&rect.x+rect.width<=width+1)
   assert(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth<=1))
 }
 assert.deepEqual(remote,[])
 assert.deepEqual(errors,[])
 if(oauth){
   await page.setViewportSize({width:1100,height:900})
   await page.screenshot({path:path.join(require('os').tmpdir(),'jl072-login.png')})
   let current
   const reply=(r,data)=>r.fulfill({json:{code:200,message:'成功',data},headers:{
     'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'POST'}})
   await page.route('https://api.jianliao.dev/oauth/resolve*',r=>reply(r,{bound:false,provider:current}))
   await page.route('https://api.jianliao.dev/oauth/start*',r=>{
     if(r.request().method()==='POST')current=r.request().postDataJSON().provider
     return reply(r,{url:'https://github.com/login/oauth/authorize?response_type=code&state='+'a'.repeat(43)+'&redirect_uri=https://api.jianliao.dev/oauth/callback/github'})
   })
   await page.route('https://github.com/**',r=>r.fulfill({contentType:'text/html',body:'<title>test</title>'}))
   await quick.nth(3).click()
   await page.waitForURL(url=>url.origin==='https://github.com'&&url.pathname==='/login/oauth/authorize',{timeout:8000})
   assert.equal(current,'github')
   await page.goto(base+'#/login?oauth='+'b'.repeat(43))
   await page.getByText('绑定并登录',{exact:true}).waitFor({timeout:8000})
   assert.equal(await choices.count(),0)
   assert(!page.url().includes('oauth='))
   await page.getByRole('button',{name:'注册新账号'}).click()
   await page.getByText('注册并绑定',{exact:true}).waitFor({timeout:8000})
   assert(!api.includes('/register') && !api.includes('/login'))
   assert.deepEqual(errors,[])
   console.log('PASS four buttons, start, callback, binding and registration screens with local fixtures')
 }
 const unavailable=await page.locator('.connection-status').isVisible()
 console.log('PASS login layout, 9 widths, pinned API. Config failure visible:',unavailable)
 if(process.env.REQUIRE_LIVE==='1')assert(!unavailable,'无法加载服务端配置')
 }finally{await browser.close();server.close()}
}
check().catch(e=>{console.error(e.message);server.close();process.exitCode=1})
