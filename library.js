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
   let metadata,parts_=[]
   if(d.id===catalogId)metadata={folders:d.folders,locations:d.locations}
   else{
   const snapshot=structuredClone({game:d.game,time:d.time,live:d.live,cover:d.cover})
   const bundle=await pack(snapshot.game,notify)
   await uploadPack(bundle,notify)
   parts_=bundle.manifest.blocks
   metadata={manifest:bundle.manifest,secret:d.secret,time:snapshot.time,live:snapshot.live,cover:snapshot.cover}
   }
   const contents_=await encrypt(metadata,'cloud/'+d.id+'/'+revision)
   const ok=await rpc('sync',{token:owner.token,k:d.id,expected,revision,contents_,parts_})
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
function importGame(add=create){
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
  add(game)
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
  try{await unlock(code,register);folderView=null;cloudView=true;await library(false)}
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
﻿// Reserved per-owner draft for the encrypted folder index. No public release.
const catalogId='00000000-0000-4000-8000-000000000001'
let cloudView=true,folderView=null
function shelfDialog(title){
 const box=document.createElement('dialog')
 box.className='shelfDialog'
 box.innerHTML='<button style="float:right">✕</button><h3>'+esc(title)+'</h3>'
 box.firstChild.onclick=()=>box.close()
 box.onclose=()=>box.remove()
 modal.append(box);box.showModal()
 return box
}
async function coverImage(file){
 const img=new Image()
 img.src=await read(file);await img.decode()
 const canvas=document.createElement('canvas')
 canvas.width=640;canvas.height=360
 const scale=Math.max(640/img.width,360/img.height)
 const w=img.width*scale,h=img.height*scale
 canvas.getContext('2d').drawImage(img,(640-w)/2,(360-h)/2,w,h)
 return canvas.toDataURL('image/webp',.86)
}
function miniature(node,game){
 const visible=game.items.filter(o=>o.type==='card').sort((a,b)=>(a.order||0)-(b.order||0)).slice(0,game.count)
 node.replaceChildren()
 for(const o of game.items){
  if(o.editorHidden||o.type==='card'&&!visible.includes(o))continue
  const layer=document.createElement('span'),face=document.createElement('span')
  layer.style.position='absolute';face.className='face'
  if(o.type==='card'&&o.base==='0')face.classList.add('tile')
  if(valid(o.src)){
   const img=new Image();img.src=o.src;face.append(img)
  }else if(Object.hasOwn(controls,o.type)){
   face.classList.add('miniControl');face.textContent=controls[o.type]
  }else if(o.type==='garland')face.innerHTML=garlandSvg(o)
  else continue
  layer.append(face);place(layer,o);node.append(layer)
 }
}
async function library(refresh=true){
 const docs=await transaction('getAll')
 show('Мои игры')
 const bar=document.createElement('div')
 bar.className='shelfBar';modal.append(bar)
 const cloud=!!owner&&cloudView
 if(owner){
  for(const [label,value] of [['Облако · '+owner.who.slice(0,6),true],['На этом устройстве',false]])
   action(label,()=>{cloudView=value;folderView=null;return library(false)},bar,cloud===value?'active':'')
  action('Выйти',async()=>{
   await Promise.all([...drafts.values()].filter(d=>d.dirty).map(d=>flush(d)))
   await localQueue;location.reload()
  },bar)
  if(refresh)try{await refreshDrafts()}catch{bar.append('Облако недоступно')}
 }else action('Войти в облако',loginPanel,bar)
 if(!bar.isConnected)return
 action('Импорт игры',()=>importGame(newGame),bar)
 function newGame(game){
  const next={game,id:id(),secret:id(),live:false,cloud}
  use(next);save()
  if(folderView)return assign([next],folderView,false)
 }
 action('＋ Новая игра',()=>{
  const game=fresh()
  game.name='Новая игра'
  game.items=game.items.filter(o=>o.type==='card'||Object.hasOwn(controls,o.type))
  game.rounds=[{seq:game.rounds[0].seq,reward:''}]
  game.rain='0'
  return newGame(game)
 },bar,'primary')
 action('＋ Лесная прогулка',()=>newGame(fresh()),bar)
 const empty={folders:[],locations:{}}
 const catalog=cloud?drafts.get(catalogId)||{...empty,id:catalogId,cloud:true}:JSON.parse(localStorage.memoryFolders||'null')||empty
 const {folders,locations}=catalog
 const games=(cloud?[...drafts.values()].filter(d=>d.id!==catalogId):docs.map(d=>!doc.cloud&&doc.id===d.id?doc:d)).sort((a,b)=>b.time-a.time)
 const active=folders.find(f=>f.id===folderView)
 if(folderView&&!active)folderView=null
 async function commit(redraw=true){
  if(cloud){
   await persist(catalog)
   try{await flush(catalog)}catch(e){alert(catalog.conflict?'Папки изменены на другом устройстве. Проверьте версии перед синхронизацией.':'Папки сохранены на устройстве. Синхронизация ожидает подключения.')}
  }else localStorage.memoryFolders=JSON.stringify(catalog)
  if(redraw)await library(false)
 }
 function assign(items,target,redraw=true){
  for(const d of items)if(target)locations[d.id]=target;else delete locations[d.id]
  return commit(redraw)
 }
 function move(items){
  const box=shelfDialog('Переместить в папку · '+items.length)
  for(const f of [{id:'',name:'Без папки'},...folders])
   action(f.name,()=>{box.close();return assign(items,f.id)},box)
 }
 function nameFolder(f){
  const name=prompt('Название папки',f?.name||'')?.trim()
  if(!name)return
  if(folders.some(other=>other!==f&&other.name===name))throw Error('Такая папка уже есть.')
  if(f)f.name=name
  else folders.push({id:id(),name})
  return commit()
 }
 const body=document.createElement('div')
 body.className='shelfBody'
 body.innerHTML='<div class="folders"></div><div class="shelfGrid"></div>'
 modal.append(body)
 const side=body.firstChild,grid=body.lastChild,selected=new Set()
 const bulk=document.createElement('button')
 bulk.hidden=true;bulk.onclick=()=>move([...selected]);bar.append(bulk)
 for(const f of [{id:null,name:'Все игры'},{id:'',name:'Без папки'},...folders]){
  const count=games.filter(d=>f.id===null||(locations[d.id]||'')===f.id).length
  action(f.name+'  ·  '+count,()=>{folderView=f.id;return library(false)},side,folderView===f.id?'active':'')
 }
 action('＋ Создать папку',()=>nameFolder(),side)
 if(active){
  action('Переименовать папку',()=>nameFolder(active),side)
  action('Удалить папку',()=>{
   if(!confirm('Удалить папку «'+active.name+'»? Игры перейдут в «Без папки».'))return
   folders.splice(folders.indexOf(active),1)
   for(const key in locations)if(locations[key]===active.id)delete locations[key]
   folderView='';return commit()
  },side,'danger')
 }
 if(catalog.conflict)action('Загрузить папки из облака',async()=>{
  if(!confirm('Заменить местные изменения папок облачной версией? Игры сохранятся.'))return
  const row=await rpc('draft',{token:owner.token,k:catalogId})
  const data=await decrypt(row.contents,'cloud/'+catalogId+'/'+row.version)
  const restored={...data,id:catalogId,cloud:true,version:row.version}
  await backup(restored);drafts.set(catalogId,restored);folderView=null;await library(false)
 },side)
 else if(catalog.dirty)action('Синхронизировать папки',()=>commit(),side)
 const previews=[]
 for(const d of games){
  if(folderView!==null&&(locations[d.id]||'')!==folderView)continue
  const name=d.game?.name??d.manifest.game.name
  const linked=!d.cloud&&drafts.has(d.id)
  const original=!d.cloud&&localStorage.getItem('memory-copy-'+d.id)
  const div=document.createElement('div');div.className='gameCard'
  div.innerHTML='<button class="mini"></button><input type="checkbox"><button class="dots" aria-label="Меню игры">•••</button><strong></strong><small></small>'
  grid.append(div)
  const [preview,check,menu,title,status]=div.children
  title.textContent=title.title=name
  status.textContent=(original?'Местный оригинал':d.live?'Опубликована':'Черновик')+(d.dirty?' · Не синхронизирована':'')
  if(d.live&&!original)status.style.color='#13765c'
  check.ariaLabel='Выбрать '+name
  check.onchange=()=>{
   if(check.checked)selected.add(d);else selected.delete(d)
   bulk.hidden=!selected.size;bulk.textContent='Переместить ('+selected.size+')'
  }
  preview.ariaLabel='Редактировать '+name
  preview.onclick=async()=>{try{use(await materialize(d))}catch(e){alert(e.message)}}
  if(d.cover){const img=new Image();img.src=d.cover;preview.append(img)}
  else if(d.game)miniature(preview,d.game)
  else previews.push(async()=>{
   if(!preview.isConnected)return
   try{
    const m=d.manifest,needed=new Set(m.game.items.map(o=>o.src?.mbAsset))
    const assets=m.assets.map((a,i)=>needed.has(i)?a:null)
    const keys=new Set(assets.flatMap(a=>a?.parts||[]))
    const blocks=m.blocks.filter(k=>keys.has(k)),sizes=m.sizes.filter((_,i)=>keys.has(m.blocks[i]))
    miniature(preview,await hydrate({...m,assets,blocks,sizes},d.id,owner.token))
   }catch{preview.textContent='Миниатюра недоступна'}
  })
  menu.onclick=()=>{
   const row=shelfDialog(name)
   async function update(edit){
    if(d.cloud&&drafts.get(d.id)!==d||!d.cloud&&doc.id===d.id&&!doc.cloud&&doc!==d)throw Error('Откройте библиотеку заново.')
    await materialize(d);edit()
    await persist(d);row.close();await library(false)
   }
   action('Переименовать',()=>{
    const value=prompt('Название игры',name)?.trim()
    if(value)return update(()=>{d.game.name=value;if(d===doc)$('#title').value=value})
   },row)
   action('Переместить в папку',()=>{row.close();move([d])},row)
   action(d.cover?'Заменить обложку':'Загрузить обложку',()=>files('image/*',false,async([file])=>{
    const cover=await coverImage(file)
    if(row.isConnected)await update(()=>d.cover=cover)
   }),row)
   if(d.cover)action('Удалить обложку',()=>update(()=>delete d.cover),row)
  action('Редактировать',async()=>{const ready=await materialize(d);row.close();use(ready)},row)
  action('Дублировать',async()=>{
   const game=structuredClone((await materialize(d)).game)
   game.name+=' — копия';row.close();return newGame(game)
  },row)
  action('Экспорт',async()=>exportGame(await materialize(d)),row)
  const report=meter(row)
  if(owner&&!d.cloud&&!linked)action('Скопировать в облако',async()=>{
   await transfer(d,report);cloudView=true;folderView=null;await library(false)
  },row,'active')
  if(d.conflict&&d.dirty)action('Сохранить изменения отдельной игрой',async()=>{
   const copy={game:structuredClone(d.game),id:id(),secret:id(),live:false,cloud:true,time:Date.now()}
   copy.game.name+=' — изменения'
   await persist(copy);await flush(copy,report)
   drafts.delete(d.id)
   await localOp(deviceDB,'delete',d.id)
   row.close();use(copy);await library()
  },row)
  else if(d.cloud&&d.dirty)action('Синхронизировать',async()=>{await flush(d,report);row.close();await library(false)},row)
  if(!linked)action('Удалить',async()=>{
   if(!confirm(original?'Удалить только местный оригинал? Облачная копия и ссылка сохранятся.':'Удалить игру'+(d.live?' и снять с публикации':'')+'?'))return
   await erase(d);row.close()
   if(doc.id===d.id&&!!doc.cloud===!!d.cloud){
    const other=docs.find(v=>v.id!==d.id)
    if(other)use(other);else create(fresh())
   }
   await library(false)
  },row,'danger')
  }
 }
 if(!grid.children.length)grid.append('Здесь пока нет игр')
 parallel(previews,run=>run(),2)
}
$('#library').onclick=()=>library().catch(e=>alert(e.message))
window.addEventListener('online',()=>{
 for(const d of drafts.values())if(d.dirty&&!d.conflict)schedule(d)
})
