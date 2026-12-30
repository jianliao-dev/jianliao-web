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
 assert.equal(await button.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(150, 64, 32)')
 for(const width of [1440,1024,761,760,759,721,720,719,390]){
   await page.setViewportSize({width,height:width<800?640:850})
   const rect=await form.boundingBox()
   for(const choice of await choices.all()){
     const box=await choice.boundingBox()
     assert(box && box.width>=60 && box.height>=44 && box.x>=0 && box.x+box.width<=width+1)
   }
   assert(rect.x>=0&&rect.x+rect.width<=width+1)
   assert(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth<=1))
 }
 assert.deepEqual(remote,[])
 assert.deepEqual(errors,[])
 const unavailable=await page.locator('.connection-status').isVisible()
 console.log('PASS login layout, 9 widths, pinned API. Config failure visible:',unavailable)
 if(process.env.REQUIRE_LIVE==='1')assert(!unavailable,'无法加载服务端配置')
 }finally{await browser.close();server.close()}
}
check().catch(e=>{console.error(e.message);server.close();process.exitCode=1})
