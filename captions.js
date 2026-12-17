// Captions are overlays, independent of the scene's layer order and hit targets.
const captionNames={show:'Запоминай',answer:'Твой ход',retry:'Попробуй ещё',reward:'Отлично!',done:'Молодец! ✦'}
const captionFonts={'Segoe UI':'Segoe UI',Arial:'Arial',Verdana:'Verdana',Georgia:'Georgia','Times New Roman':'Times New Roman','Courier New':'Courier New','Comic Sans MS':'Comic Sans MS'}
const fontCache=new Map()
let captionKey='show',captionTimer
const captionSize=n=>n/9.6+'cqw'
function captionData(key){
 const legacy=!g.captionVersion
 return {
  enabled:true,text:captionNames[key],counter:true,ms:0,x:480,y:legacy?486:492,
  w:legacy?216:270,h:legacy?36:46,font:'Segoe UI',size:legacy?17:24,weight:legacy?'600':'700',
  color:legacy?'#403552':'#ffffff',spacing:0,stroke:0,outline:'#24253d',
  shadow:legacy?0:4,shade:'#18283e',back:legacy?'color':'none',fill:'#ffffff',transparency:0,
  ...g.captions?.[key]
 }
}
function setCaption(key,patch){
 g.captions??={}
 g.captions[key]={...g.captions[key],...patch}
}
function loadTypeface(token,src){
 if(!/^font-[a-f0-9-]+$/.test(token)||typeof src!=='string'||!/^data:[^,]*;base64,/.test(src))return Promise.reject(Error('Некорректный файл шрифта'))
 const cached=fontCache.get(token)
 if(cached?.src===src)return cached.promise
 const bytes=Uint8Array.from(atob(src.slice(src.indexOf(',')+1)),c=>c.charCodeAt(0))
 const face=new FontFace(token,bytes.buffer)
 const promise=face.load().then(loaded=>{document.fonts.add(loaded);return loaded})
 fontCache.set(token,{src,promise})
 return promise
}
function prepareFonts(){
 const used=new Set(Object.keys(captionNames).map(key=>captionData(key).font))
 return Promise.all([...used].map(token=>{
  const font=g.captionFonts?.[token]
  if(font?.src)return loadTypeface(token,font.src).catch(()=>console.warn('Шрифт не загружен',token))
 }))
}
function captionUpload(font){
 const key=captionKey,game=g
 files(font?'.ttf,.otf,.woff,.woff2':'.png',false,async ([file])=>{
  const src=await read(file)
  if(font){
   if(!/\.(ttf|otf|woff2?)$/i.test(file.name))throw Error('Выберите TTF, OTF, WOFF или WOFF2.')
   const token=Object.keys(g.captionFonts||{}).find(k=>g.captionFonts[k].src===src)||'font-'+id()
   await loadTypeface(token,src)
   if(g!==game)return
   change(()=>{
    g.captionFonts??={}
    g.captionFonts[token]={name:file.name,src}
    setCaption(key,{font:token})
   })
  }else{
   if(!src.startsWith('data:image/png;base64,iVBORw0KGgo'))throw Error('Нужна подложка PNG.')
   const im=new Image();im.src=src;await im.decode()
   if(g!==game)return
   const token=id()
   change(()=>{
    g.captionImages??={}
    g.captionImages[token]=src
    setCaption(key,{image:token,back:'image'})
    const used=new Set(Object.values(g.captions).map(v=>v.image))
    for(const k of Object.keys(g.captionImages))if(!used.has(k))delete g.captionImages[k]
   })
  }
 })
}
function drawCaption(el,c,count){
 const back=document.createElement('span'),text=document.createElement('span')
 el.replaceChildren(back,text)
 Object.assign(el.style,{left:c.x/9.6+'%',top:c.y/5.4+'%',width:c.w/9.6+'%',height:c.h/5.4+'%'})
 back.style.opacity=1-c.transparency/100
 if(c.back==='color')back.style.backgroundColor=c.fill
 if(c.back==='image'){
  const src=g.captionImages?.[c.image]
  if(typeof src==='string'&&src.startsWith('data:image/png;base64,')){
   const img=new Image();img.src=src;back.append(img)
  }
 }
 const family=Object.hasOwn(captionFonts,c.font)||/^font-[a-f0-9-]+$/.test(c.font)?c.font:'Arial'
 text.textContent=[c.text,c.counter&&count].filter(Boolean).join(' • ')
 Object.assign(text.style,{
  fontFamily:'"'+family+'", sans-serif',color:c.color,fontWeight:c.weight,fontSize:captionSize(c.size),
  letterSpacing:captionSize(c.spacing),webkitTextStroke:captionSize(c.stroke)+' '+c.outline,
  textShadow:c.shadow?'0 '+captionSize(c.shadow/2)+' '+captionSize(c.shadow)+' '+c.shade:'none'
 })
}
function showCaption(key){
 clearTimeout(captionTimer)
 const c=captionData(key)
 const count=key==='show'?(index+1)+' / '+g.rounds.length:
  ['answer','retry'].includes(key)?pos+' / '+g.rounds[index].seq.length:''
 badge.removeAttribute('style')
 badge.style.pointerEvents='none'
 badge.onclick=null
 badge.hidden=!c.enabled
 if(!c.enabled)return
 if(!g.captionVersion&&!g.captions?.[key]){
  badge.className='badge'
  badge.style.top='87%'
  badge.textContent=[c.text,count].filter(Boolean).join(' • ')
  return
 }
 badge.className='caption'
 drawCaption(badge,c,count)
 if(c.ms>0)captionTimer=setTimeout(()=>{
  if(key==='retry'&&phase==='answer')showCaption('answer')
  else badge.hidden=true
 },c.ms)
}
function previewCaption(){
 scene.querySelector('.captionSample')?.remove()
 if(playing||!opened.has('Надписи'))return
 const key=captionKey,c=captionData(key)
 if(!c.enabled)return
 const sample=document.createElement('div')
 sample.className='caption captionSample'
 sample.title='Перетащите надпись'
 const count=key==='show'?'1 / '+g.rounds.length:['answer','retry'].includes(key)?'0 / '+g.rounds[0].seq.length:''
 drawCaption(sample,c,count)
 scene.append(sample)
 sample.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0)return
  e.preventDefault();e.stopPropagation()
  const scale=960/scene.getBoundingClientRect().width
  let x=c.x,y=c.y
  sample.setPointerCapture(e.pointerId)
  sample.onpointermove=v=>{
   x=fit(Math.round(c.x+(v.clientX-e.clientX)*scale),0,960)
   y=fit(Math.round(c.y+(v.clientY-e.clientY)*scale),0,540)
   sample.style.left=x/9.6+'%';sample.style.top=y/5.4+'%'
  }
  sample.onlostpointercapture=()=>{
   sample.onpointermove=null
   if(x!==c.x||y!==c.y)change(()=>setCaption(key,{x,y}))
  }
 }
}
function applyCaptionStyle(){
 const {text,enabled,counter,ms,x,y,...style}=captionData(captionKey)
 change(()=>{for(const key of Object.keys(captionNames))setCaption(key,style)})
}
function captionPanel(){
 const c=captionData(captionKey)
 const fonts={...captionFonts}
 for(const [key,font] of Object.entries(g.captionFonts||{}))fonts[key]=font.name
 const options=entries=>Object.entries(entries).map(([v,n])=>'<option value="'+esc(v)+'"'+(captionKey===v?' selected':'')+'>'+esc(n)+'</option>').join('')
 const setting=(name,key,opts,min,max)=>field(name,c,key,opts,min,max,()=>setCaption(captionKey,{[key]:c[key]}))
 const numeric=(name,key,min,max)=>setting(name,key,null,min,max)
 const input=(name,key,type='color')=>'<label>'+name+'<input aria-label="'+name+'" type="'+type+'" data-caption="'+key+'" value="'+esc(c[key])+'"></label>'
 const backgrounds={none:'Без подложки',color:'Цвет'}
 if(c.image)backgrounds.image='Свой PNG'
 return '<div class="captionPanel"><select aria-label="Выбрать надпись" data-caption="key">'+options(captionNames)+'</select>'+
 setting('Показывать надпись','enabled')+input('Текст','text','text')+
 (['show','answer','retry'].includes(captionKey)?setting('Счётчик','counter'):'')+
 numeric('Показ, мс','ms',0,600000)+'<small>0 — до смены сообщения. Перетащите надпись на сцене.</small>'+
 row(numeric('X','x',0,960),numeric('Y','y',0,540))+
 row(numeric('Ширина','w',12,960),numeric('Высота','h',10,540))+
 '<h3>Оформление текста</h3>'+setting('Шрифт','font',fonts)+row(btn('＋ Загрузить шрифт',()=>captionUpload(true)))+
 numeric('Размер шрифта','size',6,240)+setting('Жирность','weight',{300:'Тонкий',400:'Обычный',500:'Средний',600:'Полужирный',700:'Жирный',900:'Сверхжирный'})+
 input('Цвет текста','color')+numeric('Межбуквенный интервал','spacing',-10,50)+
 numeric('Обводка, px','stroke',0,20)+input('Цвет обводки','outline')+
 numeric('Тень, px','shadow',0,40)+input('Цвет тени','shade')+
 '<h3>Подложка</h3>'+setting('Тип подложки','back',backgrounds)+
 (c.back==='color'?input('Цвет подложки','fill'):'')+
 (c.back!=='none'?numeric('Прозрачность, %','transparency',0,100):'')+
 row(btn('＋ Загрузить PNG',()=>captionUpload(false)))+
 row(btn('Применить стиль ко всем',applyCaptionStyle,'active'))+
 '<small>Сохранятся тексты, позиции, таймеры и настройки видимости.</small></div>'
}

function editCaptionInput(el){
 if(el.dataset.caption==='key'){captionKey=el.value;render();return}
 const key=el.dataset.caption
 if(el.value===captionData(captionKey)[key])return
 if(!el.hasAttribute('data-edited')){
  past.push(structuredClone(g))
  if(past.length>45)past.shift()
  el.setAttribute('data-edited','')
 }
 future=[];$('#undo').disabled=false;$('#redo').disabled=true
 setCaption(captionKey,{[key]:el.value})
 previewCaption()
 save()
}
panel.addEventListener('input',e=>{
 const el=e.target
 if(el.dataset.caption&&el.dataset.caption!=='key')editCaptionInput(el)
})
panel.addEventListener('focusout',e=>e.target.removeAttribute('data-edited'))
icons.push('M4 7V4H20V7M12 4V20M8 20H16')
