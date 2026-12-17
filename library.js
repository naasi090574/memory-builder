// Access uses a random owner credential, never an editor-wide password.
// A separate derived key encrypts both cloud metadata and device backups.
let owner=null,deviceDB,localQueue=Promise.resolve()
const drafts=new Map(),jobs=new Map(),pending=new Map(),reporters=new WeakMap()
async function unlock(code,register=false){
 code=code.trim()
 if(!/^MB1-[0-9a-f]{64}$/.test(code))throw Error('Введите полный личный ключ MB1-.')
 const token=await digest('memory/access/'+code)
 const key=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',encoder.encode('memory/encryption/'+code)),'AES-GCM',false,['encrypt','decrypt'])
 const who=(await digest('memory/device/'+code)).slice(0,24)
 const base=await openStore('memory-owner-'+who)
 const copies=await localOp(base,'getAll')
 let list
 try{list=await rpc('library',{token,register_:register})}
 catch(e){
  if(register||e.permanent||!copies.length)throw e
 }
 owner={token,key,who}
 deviceDB=base
 for(const item of copies){
  const saved=await decrypt(item.contents,'device/'+item.id)
  if(!list||saved.dirty||list.some(r=>r.id===item.id))drafts.set(item.id,saved)
 }
 if(list){
  try{await refreshDrafts(list)}catch(e){
   drafts.clear();owner=null;deviceDB=null
   throw e
  }
 }else alert('Сеть недоступна. Открыты зашифрованные копии с этого устройства.')
 for(const d of drafts.values())if(d.dirty)schedule(d)
}
async function encrypt(value,label){
 const iv=crypto.getRandomValues(new Uint8Array(12))
 const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(label)},owner.key,encoder.encode(JSON.stringify(value)))
 return to64(iv)+'.'+to64(new Uint8Array(data))
}
async function decrypt(contents,label){
 const [iv,body]=contents.split('.')
 const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(iv),additionalData:encoder.encode(label)},owner.key,from64(body))
 return JSON.parse(new TextDecoder().decode(data))
}
function backup(d){
 const snapshot=structuredClone(d)
 localQueue=localQueue.catch(()=>{}).then(async()=>{
  const contents=await encrypt(snapshot,'device/'+snapshot.id)
  await localOp(deviceDB,'put',{id:snapshot.id,contents})
 })
 return localQueue
}
async function refreshDrafts(list){
 list??=await rpc('library',{token:owner.token})
 const ids=new Set(list.map(r=>r.id))
 for(const [k,d] of drafts)if(!ids.has(k)&&!d.dirty&&!jobs.has(k)){
  if(d===doc)d.conflict=true
  else drafts.delete(k)
 }
 await parallel(list,async r=>{
  const d=drafts.get(r.id)
  if(d?.version===r.version||jobs.has(r.id))return
  if(d?.dirty){
   if(d.revision===r.version){d.version=r.version;d.dirty=false;await backup(d)}
   else d.conflict=true
   return
  }
  const row=await rpc('draft',{token:owner.token,k:r.id})
  if(!row)return
  const saved=await decrypt(row.contents,'cloud/'+r.id+'/'+row.version)
  drafts.set(r.id,{...saved,id:r.id,version:row.version,cloud:true})
  if(d&&d===doc)d.conflict=true
 })
}
async function materialize(d){
 if(!d.manifest)return d
 d.game=await hydrate(d.manifest,d.id,owner.token)
 delete d.manifest
 await backup(d)
 return d
}
function schedule(d){
 clearTimeout(pending.get(d.id))
 pending.set(d.id,setTimeout(()=>{
  flush(d).catch(e=>{if(doc===d){$('#status').textContent='Локально · облако ⚠';$('#status').title=e.message}})
 },1800))
}
const conflictMessage='Есть другая версия игры. Ваши изменения сохранены на устройстве. Экспортируйте их или создайте копию.'
async function flush(d,report=()=>{}){
 clearTimeout(pending.get(d.id));pending.delete(d.id)
 if(jobs.has(d.id)){
  reporters.set(d,report)
  await jobs.get(d.id)
 }
 if(d.conflict)throw Error(conflictMessage)
 if(!d.dirty)return
 reporters.set(d,report)
 const notify=(n,s)=>reporters.get(d)?.(n,s)
 const task=(async()=>{
  while(d.dirty){
   const revision=d.revision,expected=d.version||null
   const snapshot=structuredClone({game:d.game,time:d.time,live:d.live})
   const bundle=await pack(snapshot.game,notify)
   await uploadPack(bundle,notify)
   const contents_=await encrypt({manifest:bundle.manifest,secret:d.secret,time:snapshot.time,live:snapshot.live},'cloud/'+d.id+'/'+revision)
   const ok=await rpc('sync',{token:owner.token,k:d.id,expected,revision,contents_,parts_:bundle.manifest.blocks})
   if(!ok){d.conflict=true;throw Error(conflictMessage)}
   d.version=revision
   if(d.revision===revision)d.dirty=false
   await backup(d)
  }
  report(100,'В облаке')
  if(d===doc){$('#status').textContent='✓ В облаке';$('#status').title=''}
 })()
 jobs.set(d.id,task)
 try{await task}finally{jobs.delete(d.id);reporters.delete(d)}
}
function persist(d){
 if(!d.cloud)return transaction('put',d)
 d.dirty=true;d.revision=id()
 drafts.set(d.id,d)
 schedule(d)
 return backup(d)
}
async function transfer(d,report){
 if(drafts.has(d.id))throw Error('Игра уже есть в облаке. Оригинал на этом устройстве сохранён.')
 const copy={...structuredClone(d),cloud:true}
 await persist(copy)
 await flush(copy,(n,label)=>report(Math.round(.9*n),label))
 report(92,'Проверка облачной копии')
 const row=await rpc('draft',{token:owner.token,k:d.id})
 if(row.version!==copy.version)throw Error('Не удалось подтвердить версию')
 const check=await decrypt(row.contents,'cloud/'+d.id+'/'+row.version)
 if(check.secret!==d.secret||JSON.stringify(await hydrate(check.manifest,d.id,owner.token))!==JSON.stringify(d.game))throw Error('Проверка копии не пройдена. Локальный оригинал сохранён.')
 localStorage.setItem('memory-copy-'+d.id,owner.who)
 report(100,'Копия проверена')
 use(copy)
}
async function erase(d){
 if(d.cloud){
  await flush(d)
  await refreshDrafts()
  if(d.conflict||drafts.get(d.id)!==d)throw Error('Версия изменилась. Снова откройте библиотеку.')
 }
 const original=!d.cloud&&localStorage.getItem('memory-copy-'+d.id)
 if(d.live&&!original)await write(d,null)
 if(d.cloud){
  const ok=await rpc('sync',{token:owner.token,k:d.id,expected:d.version,revision:id(),contents_:null,parts_:[]},1)
  if(!ok)throw Error('Версия изменилась. Обновите библиотеку.')
  drafts.delete(d.id)
  await localQueue
  await localOp(deviceDB,'delete',d.id)
 }else{
  await transaction('delete',d.id)
  localStorage.removeItem('memory-copy-'+d.id)
 }
}
function download(name,data){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}))
 a.download=name.replace(/[\\/:*?"<>|]/g,'-')+'.json'
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
function exportGame(d){
 download(d.game.name+'.memory',{format:'memory-builder/1',game:d.game})
}
function importGame(){
 files('.json',false,async([file])=>{
  const parsed=JSON.parse(await file.text(),(key,val)=>{
   if(['__proto__','prototype','constructor'].includes(key))throw Error('Недопустимый формат файла.')
   return val
  })
  const game=parsed.game
  if(parsed.format!=='memory-builder/1'||typeof game?.name!=='string'||!Array.isArray(game.items)||!Array.isArray(game.rounds)||!game.rounds.length||
    !game.items.every(o=>Object.hasOwn(kinds,o.type)&&typeof o.id==='string'&&[o.x,o.y,o.w,o.r,o.a,o.angle].every(Number.isFinite))||
    !game.rounds.every(r=>Array.isArray(r.seq)&&r.seq.length>=2&&r.seq.length<=10&&r.seq.every(k=>game.items.some(o=>o.id===k&&o.type==='card'))))
    throw Error('Выберите файл игры «Запоминай-ка».')
  create(game)
 })
}
function meter(parent){
 const wrap=document.createElement('div')
 wrap.innerHTML='<progress max="100" value="0" style="width:100%"></progress><small role="status"></small>'
 wrap.hidden=true;parent.append(wrap)
 return (percent,label)=>{
  wrap.hidden=false;wrap.firstChild.value=percent
  wrap.lastChild.textContent=label+' · '+percent+' %'
 }
}
function loginPanel(){
 show('Облачная библиотека')
 modal.insertAdjacentHTML('beforeend','<p>Для входа на другом устройстве нужен ваш личный ключ. Он даёт полный доступ к играм и публикациям. Храните его отдельно. Восстановить потерянный ключ нельзя.</p><input type="password" placeholder="MB1-…" autocomplete="off" aria-label="Личный ключ">')
 const input=modal.querySelector('input')
 const login=async(code,register)=>{
  const buttons=modal.querySelectorAll('button')
  buttons.forEach(b=>b.disabled=true)
  modal.oncancel=e=>e.preventDefault()
  try{await unlock(code,register);await library(false)}
  finally{modal.oncancel=null;buttons.forEach(b=>b.disabled=false)}
 }
 action('Войти',()=>login(input.value,false),modal,'primary')
 action('Войти из файла',()=>files('.json',false,async([f])=>login(JSON.parse(await f.text()).ownerKey,false)))
 action('Создать личный ключ',()=>{
  const code='MB1-'+hex(crypto.getRandomValues(new Uint8Array(32)))
  show('Сохраните личный ключ')
  modal.insertAdjacentHTML('beforeend','<p>Скачайте ключ и сохраните его в безопасном месте. Не передавайте его вместе с игрой. Вход действует до закрытия или обновления страницы.</p><input readonly aria-label="Новый ключ">')
  modal.querySelector('input').value=code
  action('Скачать ключ',()=>download('memory-owner',{ownerKey:code}))
  action('Ключ сохранён · войти',()=>login(code,true),modal,'primary')
 })
}
async function library(refresh=true){
 const docs=await transaction('getAll')
 show('Мои игры')
 if(owner){
  modal.insertAdjacentHTML('beforeend','<small>Облако · '+owner.who.slice(0,6)+'</small> ')
  action('Выйти',async()=>{
   await Promise.all([...drafts.values()].filter(d=>d.dirty).map(d=>flush(d)))
   await localQueue;location.reload()
  })
  if(refresh)try{await refreshDrafts()}catch{modal.insertAdjacentHTML('beforeend','<p>Облако недоступно. Показаны сохранённые на устройстве копии.</p>')}
 }else action('Войти в облако',loginPanel)
 action('Импорт игры',importGame)
 const tools=document.createElement('div');tools.className='row';modal.append(tools)
 action('＋ Новая игра',()=>{
  const game=fresh()
  game.name='Новая игра'
  game.items=game.items.filter(o=>o.type==='card'||Object.hasOwn(controls,o.type))
  game.rounds=[{seq:game.rounds[0].seq,reward:''}]
  game.rain='0'
  create(game)
 },tools,'primary')
 action('＋ Лесная прогулка',()=>create(fresh()),tools)
 function entry(d){
  const div=document.createElement('div');modal.append(div)
  const name=d.game?.name??d.manifest.game.name
  const linked=!d.cloud&&drafts.has(d.id)
  const original=!d.cloud&&localStorage.getItem('memory-copy-'+d.id)
  div.innerHTML='<h3>'+esc(name)+(original?' • местный оригинал':d.live?' • опубликована':'')+(d.dirty?' • не синхронизирована':'')+'</h3><div class="row"></div>'
  const row=div.lastChild
  action('Редактировать',async()=>use(await materialize(d)),row)
  action('Дублировать',async()=>{
   const game=structuredClone((await materialize(d)).game)
   game.name+=' — копия';create(game)
  },row)
  action('Экспорт',async()=>exportGame(await materialize(d)),row)
  const report=meter(div)
  if(owner&&!d.cloud&&!linked)action('Скопировать в облако',async()=>{
   await transfer(d,report);await library(false)
  },row,'active')
  if(d.conflict&&d.dirty)action('Сохранить изменения отдельной игрой',async()=>{
   const copy={game:structuredClone(d.game),id:id(),secret:id(),live:false,cloud:true,time:Date.now()}
   copy.game.name+=' — изменения'
   await persist(copy);await flush(copy,report)
   drafts.delete(d.id)
   await localOp(deviceDB,'delete',d.id)
   use(copy);await library()
  },row)
  else if(d.cloud&&d.dirty)action('Синхронизировать',async()=>{await flush(d,report);await library(false)},row)
  if(!linked)action('Удалить',async()=>{
   if(!confirm(original?'Удалить только местный оригинал? Облачная копия и ссылка сохранятся.':'Удалить игру'+(d.live?' и снять с публикации':'')+'?'))return
   await erase(d)
   if(doc.id===d.id&&!!doc.cloud===!!d.cloud){
    const other=docs.find(v=>v.id!==d.id)
    if(other)use(other);else create(fresh())
   }
   await library(false)
  },row,'danger')
 }
 if(owner){
  modal.insertAdjacentHTML('beforeend','<h3>Облако</h3><small>Новые игры сохраняются в облаке и на устройстве. Для переноса выберите «Скопировать в облако» ниже. Оригинал останется на устройстве.</small>')
  for(const d of [...drafts.values()].sort((a,b)=>b.time-a.time))entry(d)
 }
 modal.insertAdjacentHTML('beforeend','<h3>На этом устройстве</h3>')
 for(const d of docs.sort((a,b)=>b.time-a.time))entry(d)
}
$('#library').onclick=()=>library().catch(e=>alert(e.message))
window.addEventListener('online',()=>{
 for(const d of drafts.values())if(d.dirty&&!d.conflict)schedule(d)
})
