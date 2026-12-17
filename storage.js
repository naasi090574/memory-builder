// Binary resources are addressed by their content, independently of names and layers.
const apiBase='https://vbvxtuujbcmplsfnubvb.supabase.co/rest/v1/rpc/memory_'
const encoder=new TextEncoder()
const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')
async function digest(text){return hex(await crypto.subtle.digest('SHA-256',encoder.encode(text)))}
function from64(text){return Uint8Array.from(atob(text),ch=>ch.charCodeAt(0))}
function to64(bytes){
 let result=''
 for(let i=0;i<bytes.length;i+=24576)result+=btoa(String.fromCharCode(...bytes.subarray(i,i+24576)))
 return result
}
async function rpc(method,args,attempts=3){
 const body=JSON.stringify(args)
 for(let n=0;n<attempts;n++){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),method.startsWith('store')?60000:20000)
  try{
   const res=await fetch(apiBase+method,{method:'POST',headers:{apikey:'sb_publishable_WGvRjCvPtYjtKRBks6jRpg_KotiQsBD','Content-Type':'application/json'},body,signal:controller.signal})
   if(res.ok)return await res.json()
   const info=await res.json().catch(()=>({}))
   const message=info.message==='access denied'?'Проверьте ключ владельца и доступ к игре.':
    info.code==='57014'?'Сервер не успел завершить запрос.': 'Ошибка сервера '+res.status+(info.code?' ('+info.code+')':'')
   throw Object.assign(Error(message),{permanent:res.status<500&&res.status!==429})
  }catch(e){
   if(e.permanent||n===attempts-1)throw (e instanceof TypeError||e.name==='AbortError'?Error('Нет ответа сервера. Проверьте подключение и повторите попытку.'):e)
   await new Promise(resolve=>setTimeout(resolve,400*(n+1)))
  }finally{clearTimeout(timer)}
 }
}
async function parallel(values,worker,limit=4){
 let cursor=0,error
 await Promise.all(Array.from({length:Math.min(limit,values.length)},async()=>{
  while(cursor<values.length&&!error){
   const i=cursor++
   try{await worker(values[i],i)}catch(e){error=e}
  }
 }))
 if(error)throw error
}
async function gzipBytes(bytes,unpack=false){
 const stream=unpack?new DecompressionStream('gzip'):new CompressionStream('gzip')
 return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer())
}
async function encodeAsset(src){
 const split=src.indexOf(',')+1,prefix=src.slice(0,split),binary=prefix.endsWith(';base64,')
 let body=src.slice(split),gzip=false
 if(typeof CompressionStream!=='undefined'&&(!binary||/font|woff|ttf|otf|wav|octet-stream/.test(prefix))){
  const bytes=binary?from64(body):encoder.encode(body)
  const zipped=await gzipBytes(bytes)
  if(zipped.length<bytes.length*.95){body=to64(zipped);gzip=true}
 }
 const parts=[]
 // URI encoded SVG is ASCII. Use base64 for any other non-ASCII payload.
 const utf8=!gzip&&!binary&&/[^\x00-\x7f]/.test(body)
 if(utf8)body=to64(encoder.encode(body))
 for(let i=0;i<body.length;i+=524288){
  const piece=body.slice(i,i+524288)
  parts.push({hash:await digest(piece),piece})
 }
 return {prefix,gzip,utf8,parts}
}
async function pack(game,progress=()=>{}){
 const unique=new Map(),assets=[],pieces=new Map()
 const meta=JSON.parse(JSON.stringify(game,(key,value)=>{
  if(typeof value!=='string'||!value.startsWith('data:')||value.indexOf(',')<0)return value
  if(!unique.has(value))unique.set(value,unique.size)
  return {mbAsset:unique.get(value)}
 }))
 let done=0
 progress(1,'Подготовка ресурсов')
 await parallel([...unique.keys()],async(src,i)=>{
  const {prefix,gzip,utf8,parts}=await encodeAsset(src)
  for(const p of parts)pieces.set(p.hash,p.piece)
  assets[i]={prefix,gzip,utf8,parts:parts.map(p=>p.hash)}
  progress(1+Math.floor(12*++done/unique.size),'Подготовка ресурсов')
 })
 const blocks=[...pieces.keys()]
 return {manifest:{format:'mb2',game:meta,assets,blocks,sizes:blocks.map(k=>pieces.get(k).length)},pieces}
}
const uploads=new Map()
async function uploadPack(bundle,progress=()=>{}){
 const {pieces,manifest}=bundle
 progress(15,'Проверка загруженных файлов')
 const missing=manifest.blocks.length?await rpc('missing',{keys_:manifest.blocks}):[]
 const batches=[]
 let keys=[],size=0
 for(const h of missing){
  if(uploads.has(h))continue
  const n=pieces.get(h).length
  if(keys.length&&(size+n>524288||keys.length>=32)){batches.push(keys);keys=[];size=0}
  keys.push(h);size+=n
 }
 if(keys.length)batches.push(keys)
 const waiting=missing.filter(h=>uploads.has(h)).map(h=>uploads.get(h))
 const total=missing.reduce((n,h)=>n+pieces.get(h).length,0)
 let bytes=0
 await Promise.all([...waiting,parallel(batches,async batch=>{
  const todo=batch.filter(h=>!uploads.has(h))
  const already=batch.filter(h=>uploads.has(h)).map(h=>uploads.get(h))
  if(todo.length){
   const operation=todo.length===1?rpc('store',{h:todo[0],body_:pieces.get(todo[0])}):
    rpc('store_batch',{batch:Object.fromEntries(todo.map(h=>[h,pieces.get(h)]))})
   const task=operation.finally(()=>todo.forEach(h=>uploads.delete(h)))
   for(const h of todo)uploads.set(h,task)
   already.push(task)
  }
  await Promise.all(already)
  for(const h of batch)bytes+=pieces.get(h).length
  progress(15+Math.floor(80*bytes/total),'Загрузка ресурсов')
 })])
 progress(96,'Сохранение настроек')
}
async function write(d,payload,progress=()=>{}){
 let manifest=null
 if(payload){
  const bundle=await pack(payload,progress)
  await uploadPack(bundle,progress)
  manifest=bundle.manifest
 }
 if(!await rpc('publish',{k:d.id,secret:d.secret,payload:manifest}))throw Error('Ключ управления не подходит к этой публикации.')
 progress(100,'Готово')
}
function openStore(name){
 return new Promise((ok,no)=>{
  const request=indexedDB.open(name,1)
  request.onupgradeneeded=()=>request.result.createObjectStore('games',{keyPath:'id'})
  request.onsuccess=()=>ok(request.result)
  request.onerror=()=>no(request.error)
 })
}
function localOp(base,method,arg){
 return new Promise((ok,no)=>{
  const tx=base.transaction('games',method.startsWith('get')?'readonly':'readwrite'),st=tx.objectStore('games')
  const req=arg===undefined?st[method]():st[method](arg)
  tx.oncomplete=()=>ok(req.result)
  tx.onabort=()=>no(tx.error)
 })
}
let cacheDb
async function mediaCache(){
 try{return await (cacheDb??=openStore('memory-builder-media'))}catch{return null}
}
async function hydrate(manifest,k,token=null,progress=()=>{}){
 if(!manifest||manifest.format!=='mb2')return manifest
 const {blocks,sizes,assets}=manifest,parts=new Map(),batches=[]
 const cache=token?null:await mediaCache()
 let bytes=0,total=sizes.reduce((a,b)=>a+b,0)||1
 function accept(h,body){
  parts.set(h,body);bytes+=body.length
  progress(Math.min(98,Math.floor(bytes/total*98)))
 }
 if(cache)await parallel(blocks,async h=>{
  const hit=await localOp(cache,'get',h).catch(()=>null)
  if(hit&&(!crypto.subtle||await digest(hit.body)===h))accept(h,hit.body)
 },8)
 let batch=[],len=0
 blocks.forEach((h,i)=>{
  if(parts.has(h))return
  if(len+sizes[i]>1048576||batch.length>=32){batches.push(batch);batch=[];len=0}
  batch.push(h);len+=sizes[i]
 })
 if(batch.length)batches.push(batch)
 await parallel(batches,async keys_=>{
  const rows=await rpc('fetch',{k,keys_,token})
  for(const h of keys_){
   const body=rows?.[h]
   if(!body||(crypto.subtle&&await digest(body)!==h))throw Error('Не удалось проверить файл игры. Повторите загрузку.')
   accept(h,body)
   if(cache)localOp(cache,'put',{id:h,body}).catch(()=>{})
  }
 })
 const urls=await Promise.all(assets.map(async asset=>{
  if(!asset)return null
  let body=asset.parts.map(h=>parts.get(h)).join('')
  if(asset.gzip){
   const bytes=await gzipBytes(from64(body),true)
   body=asset.prefix.endsWith(';base64,')?to64(bytes):new TextDecoder().decode(bytes)
  }else if(asset.utf8)body=new TextDecoder().decode(from64(body))
  return asset.prefix+body
 }))
 return JSON.parse(JSON.stringify(manifest.game),(key,value)=>Number.isInteger(value?.mbAsset)?urls[value.mbAsset]:value)
}
async function loadPublished(k){
 const progress=document.createElement('span')
 scene.replaceChildren(progress)
 progress.textContent='Открываем игру…'
 const manifest=await rpc('read',{k},2)
 const show=n=>progress.textContent='Загрузка игры · '+n+' %'
 if(manifest?.format!=='mb2')return manifest
 const track=manifest.game.audio?.[5]?.mbAsset
 const musicAsset=manifest.assets[track]
 if(!musicAsset||musicAsset.parts.length<2)return hydrate(manifest,k,null,show)
 const sizes=new Map(manifest.blocks.map((h,i)=>[h,manifest.sizes[i]]))
 const assets=manifest.assets.map((a,i)=>i===track?null:a)
 const blocks=[...new Set(assets.flatMap(a=>a?.parts||[]))]
 const game=await hydrate({...manifest,assets,blocks,sizes:blocks.map(h=>sizes.get(h))},k,null,show)
 const musicBlocks=[...new Set(musicAsset.parts)]
 const audio={format:'mb2',assets:[musicAsset],blocks:musicBlocks,sizes:musicBlocks.map(h=>sizes.get(h)),game:{mbAsset:0}}
 hydrate(audio,k).then(src=>{
  for(const [slot,ref] of Object.entries(manifest.game.audio))if(ref?.mbAsset===track)game.audio[slot]=src
  if(playing&&phase!=='idle'&&!music&&!muted)tone(5)
 }).catch(()=>console.warn('Фоновая музыка не загрузилась'))
 return game
}
