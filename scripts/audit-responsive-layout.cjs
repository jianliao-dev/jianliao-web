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
 const mime={js:'application/javascript',css:'text/css',html:'text/html',svg:'image/svg+xml',ttf:'font/ttf'}
 res.setHeader('Content-Type',mime[file.split('.').pop()]||'application/octet-stream')
 fs.createReadStream(file).pipe(res)
})
async function check(){
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const base=process.env.AUDIT_URL || 'http://127.0.0.1:'+server.address().port+root
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE})
 const context=await browser.newContext({viewport:{width:1366,height:860}})
 const errors=[],remote=[],pages=[]
 try {
 for(const name of ['林夏','小周','阿宁']){
 const page=await context.newPage()
 pages.push(page)
 page.setDefaultTimeout(7000)
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',msg=>{if(msg.type()==='error')console.log('console',msg.text().slice(0,150))})
 page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(base))remote.push(new URL(r.url()).origin)})
 page.on('websocket',ws=>remote.push('socket'))
 await page.goto(base)
 await page.locator('.demo-accounts').waitFor()
 assert.equal(await page.locator('input[type=password]').count(),0)
 await page.getByRole('button',{name,exact:true}).click()
 await page.locator('.chat-item').nth(2).waitFor()
 console.log(name,'chats',await page.locator('.chat-item').count())
 }
 const [a,b,c]=pages
 const open=async(p,name)=>p.locator('.chat-item').filter({hasText:name}).first().click()
 const send=async(p,text)=>{await p.locator('.edit-container[contenteditable=true]').fill(text);await p.locator('.send-btn-area button').click()}
 await open(a,'小周'); await open(b,'林夏')
 await send(a,'私聊校验123')
 await b.getByText('私聊校验123',{exact:true}).first().waitFor()
 assert(!(await c.locator('body').innerText()).includes('私聊校验123'))
 for(const p of pages)await open(p,'周末出游计划')
 await send(b,'群聊校验456')
 for(const p of pages)await p.getByText('群聊校验456',{exact:true}).first().waitFor()
 await a.reload();await a.locator('.chat-item').nth(2).waitFor()
 await a.getByText('群聊校验456',{exact:true}).first().waitFor()
 for(const width of [1440,1024,761,760,759,721,720,719,390]){
 await a.setViewportSize({width,height:width<800?640:850})
 await a.waitForTimeout(220)
 const overflow=await a.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
 console.log('width',width,'overflow',overflow)
 assert(overflow<=1)
 }
 assert.deepEqual(remote,[]);assert.deepEqual(errors,[])
 console.log('PASS private, group, reload, isolation, viewport, no external requests',base)
 }catch(e){console.log('issues',errors,remote)
 for(const p of pages)console.log(p.url())
 throw e}finally{await browser.close();server.close()}
}
check().catch(e=>{console.error(e.message);server.close();process.exitCode=1})
