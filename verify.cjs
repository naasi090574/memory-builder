const {chromium}=require('./.test-deps/node_modules/playwright-core')
;(async()=>{
let b=await chromium.launch({channel:'msedge'});try{
let p=await b.newPage({viewport:{width:1366,height:768}})
p.setDefaultTimeout(9000)
p.on('pageerror',console.error);p.on('dialog',async d=>{console.log(d.message());await d.accept()})
let click=s=>p.locator(s).first().click()
await p.goto(process.argv[2]||require('url').pathToFileURL(require('path').resolve('index.html')).href)
await p.waitForSelector('.obj')
await p.screenshot({path:'test.png'})
await click('.grid button img:visible')
await p.locator('input[aria-label=X]').fill('240');await p.keyboard.press('Tab')
await click('#undo');await click('#redo')
await p.reload();await p.waitForSelector('.obj')
console.log(await p.evaluate(()=>cards()[0].x))
await click('#preview')
await click('.start')
await p.evaluate(()=>document.querySelector('.tile').parentNode.click())
console.log(await p.evaluate(()=>[phase,pos]))
for(let i=0;i<3;i++){
await p.waitForFunction(()=>phase==='answer')
if(!i){await click('[title="Повторить"]');await p.waitForFunction(()=>phase==='answer')}
await p.evaluate(()=>{nodes.get(cards()[3].id).click();for(let key of g.rounds[index].seq)nodes.get(key).click()})
console.log(await p.locator('[title=Награда]:visible').count())
}
await p.waitForFunction(()=>phase==='done');await click('#exit')
if(process.argv[2]){
await click('#publish');await click('dialog .primary');let link=await p.locator('dialog input').first().inputValue();console.log(link)
let f=await b.newPage();await f.setContent('<iframe style="width:675px;height:340px" src="'+link+'"></iframe>')
let q=f.frames()[1];await q.waitForSelector('.start');console.log(await q.locator('#scene').boundingBox());await q.click('.start');await q.waitForFunction(()=>phase==='answer')
await click('dialog .danger');await p.waitForSelector('dialog .danger',{state:'detached'});await f.reload().catch(()=>{});await f.goto(link);await f.getByText('Игра снята с публикации').waitFor();console.log('unpublished')
}
}finally{await b.close()}
})()
