const $=s=>document.querySelector(s), scene=$('#scene'), panel=$('#panel'), modal=$('#modal'), id=()=>crypto.randomUUID()
const kinds={bg:'Фон',main:'Основной объект',hero:'Персонаж',decor:'Декор',card:'Карточка',reward:'Награда',final:'Финал',start:'Начать',repeat:'Повторить',sound:'Звук',reset:'Заново',home:'Домой'}
const controls={start:'▶  Начать',repeat:'↻',sound:'♫',reset:'⟲',home:'⌂'}
const sounds=['Показ карточки','Верный ответ','Ошибка','Награда','Финал','Фоновая музыка']
const object=(type,src='',x=480,y=220,w=140,r=1)=>({type,src,x,y,w,r,a:100,angle:0,id:id(),effect:'0',base:'0'})
function fresh(){
 let cards=pictures.map((p,i)=>object('card',p,252+i*152,391,122))
 let prizes=[0,1,2].map(i=>({...object('reward',star,393+i*87,i===1?52:80,62),effect:'3'}))
 return {name:'Лесная прогулка',captionVersion:1,gap:30,count:4,ms:750,pause:300,volume:60,mute:false,replay:true,fx:true,twinkle:true,joy:true,festive:true,rain:'2',audio:{},
 items:[object('bg',landscape,480,270,960,9/16),{...object('hero',fox,480,201,213),effect:'2'},...cards,...prizes,object('final',lights,480,117,344,.25),...Object.keys(controls).map((t,i)=>object(t,'',[480,879,914,81,35][i],[489,38,38,38,38][i],i?39:170,i?1:.29))],
 rounds:prizes.map((p,i)=>({reward:p.id,seq:[0,1,2,1,3].slice(0,i+2).map(j=>cards[j].id)}))}
}
let db,doc,g,sel,round=0,past=[],future=[],playing=false,opened=new Set(['Карточки']),actions=[],fields=[]
const list=t=>g.items.filter(o=>o.type===t).sort((a,b)=>(a.order||0)-(b.order||0)), cards=()=>list('card').slice(0,g.count), current=()=>g.items.find(o=>o.id===sel)
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;')
const valid=s=>typeof s==='string'&&/^data:(image|audio)\/[\w.+-]+[;,]/.test(s)
const fit=(v,a,b)=>Math.max(a,Math.min(v,b))
function transaction(method,arg){
 return new Promise((ok,no)=>{
 let tx=db.transaction('games',method.startsWith('get')?'readonly':'readwrite'),st=tx.objectStore('games'),req=arg===undefined?st[method]():st[method](arg)
 tx.oncomplete=()=>ok(req.result);tx.onabort=()=>no(tx.error)
 })
}
function save(){
 doc.game=g;doc.time=Date.now();$('#status').textContent='Сохранение…'
 const d=doc
 return persist(d).then(()=>{if(doc===d)$('#status').textContent=d.cloud?'✓ Сохранено на устройстве':'✓  Сохранено'}).catch(()=>alert('Не удалось сохранить игру. Проверьте свободное место.'))
}
function use(d){
 doc=d;g=d.game;sel=null;round=0;past=[];future=[]
 if(!d.cloud)localStorage.memoryLast=d.id
 $('#status').textContent=d.cloud?(d.dirty?'Сохранено на устройстве':'✓ В облаке'):'✓  Сохранено'
 modal.close();render()
}
function create(game){use({game,id:id(),secret:id(),live:false,cloud:!!owner});save()}
function change(fn,before=structuredClone(g)){past.push(before);if(past.length>45)past.shift();future=[];fn();render();save()}
function historyStep(a,b){if(a.length&&!playing){b.push(g);g=a.pop();render();save()}}
$('#undo').onclick=()=>historyStep(past,future)
$('#redo').onclick=()=>historyStep(future,past)
$('#title').onchange=e=>change(()=>g.name=e.target.value.trim()||'Моя игра')
document.onkeydown=e=>{
 if(playing||modal.open||e.target.matches('input,select'))return
 if(e.ctrlKey&&['KeyZ','KeyY'].includes(e.code)){e.preventDefault();$(e.shiftKey||e.code==='KeyY'?'#redo':'#undo').click()}
 if(e.code==='Escape')choose(null)
 if(e.code==='Delete'&&current()&&selection.length===1)removeItem()
}
function place(el,o){
 Object.assign(el.style,{left:(o.x-o.w/2)/9.6+'%',top:(o.y-o.w*o.r/2)/5.4+'%',width:o.w/9.6+'%',height:o.w*o.r/5.4+'%',transform:'rotate('+o.angle+'deg)'})
 el.firstChild.style.opacity=o.a/100
 // Keep reflection local to the artwork, independent of rotation and face animations.
 const image=el.firstChild.firstElementChild
 if(image?.tagName==='IMG')image.style.transform=reflection(o)
}
function draw(){
 scene.replaceChildren()
 for(let o of g.items){
 if(!playing&&o.editorHidden)continue
 let t=o.type,control=Object.hasOwn(controls,t)
 if(t==='card'&&!cards().includes(o))continue
 let el=document.createElement('div'),face=document.createElement('div')
 el.className='obj';el.dataset.key=o.id;el.title=playing?kinds[t]:objectTitle(o);el.append(face);scene.append(el)
 face.className='face'
 if(t==='garland'){
  face.innerHTML=garlandSvg(o)
  if(!playing&&pausedGarlands.has(o.id))face.classList.add('strandPaused')
 }
 if(t==='card'){
 if(o.base==='0')face.classList.add('tile')
 if(o.base==='2'&&valid(o.back)){face.classList.add('back');face.style.backgroundImage='url("'+o.back.replaceAll('"','%22')+'")'}
 }
 if(valid(o.src)){let img=new Image();img.src=o.src;face.append(img)}
 else if(control){face.classList.add('control');if(t==='start')face.classList.add('start');face.textContent=controls[t]}
 place(el,o)
 if(playing){setup(el,o);continue}
 if(selection.includes(o.id)){
  el.classList.add('selected')
  if(selection.length>1&&o===current())el.classList.add('reference')
  if(!o.locked&&selection.length===1)el.insertAdjacentHTML('beforeend','<b class="handle"></b>')
 }
 if(o.locked)el.style.cursor='default'
 el.onpointerdown=e=>dragObject(e,el,o)
 }
}
// Selection is editor state only. The first object supplies the reference size.
let selection=[]
function selectItems(items){
 selection=items.map(o=>o.id)
 sel=selection[0]||null
}
function selectedItems(){
 const byId=new Map(g.items.map(o=>[o.id,o]))
 return selection.map(k=>byId.get(k)).filter(Boolean)
}
function toggleItem(o){
 const items=selectedItems()
 selectItems(items.includes(o)?items.filter(v=>v!==o):[...items,o])
 render()
}
function selectCards(){
 selectItems(cards().filter(o=>!o.locked&&!o.editorHidden))
 render()
}
function edges(o,axis){
 const a=o.angle*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a))
 const half=o.w*(axis==='x'?c+s*o.r:s+c*o.r)/2
 return [o[axis]-half,o[axis],o[axis]+half]
}
function alignGroup(axis,mode){
 const items=selectedItems(),ref=items[0]
 if(axis==='w'){
  change(()=>{
   for(const o of items.slice(1)){
    const heightWidth=ref.w*ref.r/o.r
    o.w=mode===0?ref.w:mode===1?heightWidth:Math.min(ref.w,heightWidth)
   }
  })
  return
 }
 const layout=items.map(o=>{
  const [start,,end]=edges(o,axis)
  return {o,start,end,size:end-start}
 }).sort((a,b)=>a.start-b.start)
 const low=layout[0].start,high=Math.max(...layout.map(v=>v.end))
 change(()=>{
  if(mode===3){
   const gap=(layout.at(-1).end-low-layout.reduce((sum,v)=>sum+v.size,0))/(items.length-1)
   let cursor=low
   for(const v of layout){
    v.o[axis]=cursor+v.size/2
    cursor+=v.size+gap
   }
  }else for(const v of layout){
   v.o[axis]=mode===0?low+v.size/2:mode===1?(low+high)/2:high-v.size/2
  }
 })
}
function multiTools(){
 const controls=[
 ['x',0,'По левому краю','M3 3V21M6 6H20V10H6ZM6 14H15V18H6Z'],
 ['x',1,'По центру по горизонтали','M12 2V22M3 6H21V10H3ZM6 14H18V18H6Z'],
 ['x',2,'По правому краю','M21 3V21M4 6H18V10H4ZM9 14H18V18H9Z'],
 ['y',0,'По верхнему краю','M3 3H21M6 6V20H10V6ZM14 6V15H18V6Z'],
 ['y',1,'По центру по вертикали','M2 12H22M6 3V21H10V3ZM14 6V18H18V6Z'],
 ['y',2,'По нижнему краю','M3 21H21M6 4V18H10V4ZM14 9V18H18V9Z'],
 ['x',3,'Равные интервалы по горизонтали','M2 3V21M22 3V21M7 6H10V18H7ZM14 6H17V18H14Z'],
 ['y',3,'Равные интервалы по вертикали','M3 2H21M3 22H21M6 7H18V10H6ZM6 14H18V17H6Z'],
 ['w',0,'Одинаковая ширина','M3 4V20M21 4V20M6 12H18M10 8L6 12L10 16M14 8L18 12L14 16'],
 ['w',1,'Одинаковая высота','M4 3H20M4 21H20M12 6V18M8 10L12 6L16 10M8 14L12 18L16 14'],
 ['w',2,'Вписать в размер первого объекта с сохранением пропорций','M3 3H21V21H3ZM7 17L17 7M10 7H17V14M7 10V17H14'],
 ['',0,'Снять выделение','M6 6L18 18M6 18L18 6']
 ]
 return '<div class="multi"><small>× '+selection.length+'</small>'+controls.map(([axis,mode,title,path])=>{
  const action=()=>axis?alignGroup(axis,mode):choose(null)
  return '<button title="'+title+'" aria-label="'+title+'" '+(mode===3&&selection.length<3?'disabled':'')+' data-act="'+(actions.push(action)-1)+'"><svg viewBox="0 0 24 24"><path d="'+path+'"/></svg></button>'
 }).join('')+'</div>'
}
function dragObject(e,el,o){
 if(e.button!==0||!e.isPrimary)return
 e.preventDefault()
 if(e.shiftKey){if(!o.locked)toggleItem(o);return}
 if(o.locked){choose(o);return}
 const grouped=selection.length>1&&selection.includes(o.id)
 const moving=grouped?selectedItems():[o]
 const before=structuredClone(g),bounds=scene.getBoundingClientRect(),scale=960/bounds.width
 const resize=e.target.matches('.handle'),w=o.w
 const distance=v=>Math.hypot((v.clientX-bounds.left)*scale-o.x,(v.clientY-bounds.top)*scale-o.y)
 const initial=distance(e)
 const nodes=new Map(Array.from(scene.querySelectorAll('.obj'),n=>[n.dataset.key,n]))
 const starts=moving.map(item=>({item,x:item.x,y:item.y,node:nodes.get(item.id)}))
 const fixed=g.items.filter(item=>nodes.has(item.id)&&!moving.includes(item))
 const axes=['x','y'].map((key,i)=>{
  const limit=i?540:960,coords=starts.map(v=>v[key])
  const line=document.createElement('span')
  line.className='guide '+key
  line.hidden=true
  scene.append(line)
  return {key,limit,line,min:-Math.min(...coords),max:limit-Math.max(...coords),targets:[limit/2,...fixed.flatMap(item=>edges(item,key))]}
 })
 let moved=false
 el.setPointerCapture(e.pointerId)
 el.onpointermove=v=>{
  if(!moved&&Math.hypot(v.clientX-e.clientX,v.clientY-e.clientY)<2)return
  moved=true
  if(resize)o.w=fit(Math.round(w*distance(v)/Math.max(initial,1)),10,2400)
  else for(const {key,line,limit,min,max,targets} of axes){
   const delta=fit(Math.round((key==='x'?v.clientX-e.clientX:v.clientY-e.clientY)*scale),min,max)
   for(const start of starts)start.item[key]=start[key]+delta
   let best=3*scale,guide
   for(const item of moving)for(const edge of edges(item,key))for(const target of targets){
    if(Math.abs(edge-target)<best){best=Math.abs(edge-target);guide=target}
   }
   line.hidden=guide===undefined
   if(!line.hidden)line.style[key==='x'?'left':'top']=guide*100/limit+'%'
  }
  for(const start of starts)place(start.node,start.item)
 }
 el.onlostpointercapture=()=>{
  el.onpointermove=null
  if(!grouped||!moved){selectItems([o]);focusItem()}
  if(w!==o.w||starts.some(s=>s.item.x!==s.x||s.item.y!==s.y))change(()=>{},before)
  else render()
 }
}
scene.addEventListener('pointerdown',e=>{if(!playing&&e.target===scene)choose(null)})
let revealLayer=false
function focusItem(){opened.add('Свойства');revealLayer=opened.has('Слои');if(!revealLayer)panel.scrollTop=0}
function choose(o,e){
 if(e?.shiftKey&&!o.locked&&!o.editorHidden){toggleItem(o);return}
 selectItems(o?[o]:[]);if(o)focusItem();render()
}
const btn=(label,fn,cls='')=>'<button class="'+cls+'" data-act="'+(actions.push(fn)-1)+'">'+label+'</button>'
const row=(...a)=>'<div class="row">'+a.join('')+'</div>'
function field(name,obj,key,options,min=0,max=9999,after=()=>{}){
 let value=obj[key],idx=fields.push(e=>change(()=>{obj[key]=options?e.value:typeof value==='boolean'?e.checked:fit(Math.round(+e.value),min,max);after()}))-1
 let attr=' data-f="'+idx+'" aria-label="'+esc(name)+'"'
 return '<label>'+esc(name)+(options?'<select'+attr+'>'+Object.entries(options).map(([v,n])=>'<option value="'+esc(v)+'" '+(v==value?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select>':'<input'+attr+(typeof value==='boolean'?' type="checkbox" '+(value?'checked':''):' type="number" min="'+min+'" max="'+max+'" value="'+esc(value)+'"')+'>')+'</label>'
}
const icons=['M5 19L19 5M14 5L19 10M5 19L6 15L9 18Z','M3 4H21V20H3ZM3 17L9 11L13 15L16 12L21 17M15 8h1','M7 6H21V20H7ZM3 15V2H16','M4 10A8 8 0 1 1 6 18M4 4V10H10M12 8V13L15 15','M7 3H17V9Q17 16 12 16Q7 16 7 9ZM7 5H3Q3 12 7 12M17 5H21Q21 12 17 12M12 16V21M8 21H16','M9 17V5L20 3V15M9 17a3 3 0 1 1-3-3H9M20 15a3 3 0 1 1-3-3H20','M3 21L8 7L17 16ZM14 9L20 3M17 11L22 10M12 6L13 2','M4 3L20 12L13 14L10 21Z','M2 7L12 2L22 7L12 12ZM2 12L12 17L22 12M2 17L12 22L22 17']
function group(i,name,body){return '<details '+(opened.has(name)?'open':'')+'><summary><svg viewBox="0 0 24 24"><path d="'+icons[i]+'"/></svg>'+name+'</summary>'+body+'</details>'}
function layerTitle(o){
 return o.layerName||kinds[o.type]+' '+(list(o.type).indexOf(o)+1)
}
function objectTitle(o){
 return o.type==='card'||o.type==='reward'?layerTitle(o):kinds[o.type]
}
function thumbs(arr){
 return '<div class="grid">'+arr.map(o=>{
  const name=esc(objectTitle(o))
  const caption=(o.type==='card'||o.type==='reward')?'<span title="'+name+'">'+name+'</span>':''
  const image=valid(o.src)?'<img style="transform:'+reflection(o)+'" title="'+name+'" alt="'+(caption?'':name)+'" src="'+esc(o.src)+'">':controls[o.type]
  return btn(image+caption,e=>choose(o,e),selection.includes(o.id)?'active':'')
 }).join('')+'</div>'
}
function repair(){
 let a=cards()
 for(let r of g.rounds){r.seq=r.seq.map(k=>a.some(o=>o.id===k)?k:a[0].id);if(!list('reward').some(o=>o.id===r.reward))r.reward=''}
}
function removeItem(){
 let o=current()
 if(o.type==='card'&&list('card').length===1)return alert('Оставьте хотя бы одну карточку')
 change(()=>{g.items.splice(g.items.indexOf(o),1);g.count=Math.min(g.count,list('card').length);repair();sel=null})
}
function duplicate(){change(()=>{let o={...current(),id:id(),x:fit(current().x+25,0,960)};g.items.push(o);if(o.type==='card')g.count=list('card').length;sel=o.id})}
function moveLayer(o,to){
 const from=g.items.indexOf(o)
 to=fit(to,0,g.items.length-1)
 if(from===to)return
 change(()=>{
  sel=o.id
  revealLayer=true
  // Keep the logical card and reward numbers independent of paint order.
  list(o.type).forEach((item,n)=>item.order=n+1)
  g.items.splice(from,1)
  g.items.splice(to,0,o)
 })
}
function layerTools(o){
 const i=g.items.indexOf(o),last=g.items.length-1
 return [[0,'На задний план','⤓'],[i-1,'Опустить на один слой','↓'],[i+1,'Поднять на один слой','↑'],[last,'На передний план','⤒']].map(([to,title,icon])=>
 '<button title="'+title+'" aria-label="'+title+'" '+(to===i||to<0||to>last?'disabled':'')+' data-act="'+(actions.push(()=>moveLayer(o,to))-1)+'">'+icon+'</button>').join('')
}
function layerRow(o){
 const name=layerTitle(o)
 const icon=(title,d,fn)=>'<button title="'+title+'" aria-label="'+title+'" data-act="'+(actions.push(fn)-1)+'"><svg viewBox="0 0 24 24"><path d="'+d+'"/></svg></button>'
 const toggle=key=>()=>change(()=>o[key]=!o[key])
 return '<div class="layerRow'+(selection.includes(o.id)?' chosen':'')+'" data-index="'+g.items.indexOf(o)+'">'+
 '<span class="grip" title="Перетащить слой">⠿</span>'+
 '<button class="layerName" title="'+esc(name)+'" data-act="'+(actions.push(e=>choose(o,e))-1)+'">'+esc(name)+'</button>'+
 icon('Переименовать','M4 16L16 4L20 8L8 20H4ZM13 7L17 11',()=>{
  const value=prompt('Название слоя',name)
  if(value!==null)change(()=>o.layerName=value.trim())
 })+
 icon(o.editorHidden?'Показать в редакторе':'Скрыть в редакторе','M2 12Q12 -3 22 12Q12 27 2 12ZM9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0'+(o.editorHidden?'M3 3L21 21':''),toggle('editorHidden'))+
 icon(o.locked?'Разблокировать':'Заблокировать перемещение','M5 10H19V21H5ZM8 10V7a4 4 0 0 1 8 0'+(o.locked?'V10M12 14V17':''),toggle('locked'))+'</div>'
}
panel.addEventListener('pointerdown',e=>{
 const grip=e.target.closest('.grip,.layerName')
 if(!grip||e.button!==0||!e.isPrimary||(e.pointerType!=='mouse'&&!grip.matches('.grip')))return
 const row=grip.parentElement,o=g.items[+row.dataset.index]
 let over,above,frame,y=e.clientY,x=e.clientX
 grip.setPointerCapture(e.pointerId)
 function paint(){
  const rect=panel.getBoundingClientRect()
  if(y<rect.top+32)panel.scrollTop-=7
  if(y>rect.bottom-32)panel.scrollTop+=7
  mark(x,y)
  frame=requestAnimationFrame(paint)
 }
 function mark(x,y){
  over?.classList.remove('before','after')
  over=document.elementFromPoint(x,y)?.closest('.layerRow')
  if(over){
   above=y<over.getBoundingClientRect().top+over.offsetHeight/2
   over.classList.add(above?'before':'after')
  }
 }
 grip.onpointermove=v=>{
  x=v.clientX;y=v.clientY
  if(!frame&&Math.abs(y-e.clientY)>4){row.classList.add('moving');paint()}
 }
 grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=v=>{
  grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=grip.onpointermove=null
  if(!frame)return
  cancelAnimationFrame(frame)
  mark(v.clientX,v.clientY)
  row.classList.remove('moving')
  over?.classList.remove('before','after')
  if(v.type!=='pointerup'||!over)return
  const slot=+over.dataset.index+Number(above)
  moveLayer(o,slot-Number(+row.dataset.index<slot))
 }
})
function centerBackground(o){
 o.x=480
 o.y=270
}
function fitBackground(o){
 centerBackground(o)
 // Project the scene onto the image axes so rotated backgrounds cover all corners.
 const angle=o.angle*Math.PI/180
 const c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle))
 o.w=Math.ceil(Math.max(960*c+540*s,(960*s+540*c)/o.r)-1e-9)
}
function backgroundTools(o){
 return row(btn('По размеру сцены',()=>change(()=>fitBackground(o))),
            btn('По центру сцены',()=>change(()=>centerBackground(o))))+
        row(btn(o.locked?'Разблокировать фон':'Заблокировать фон',()=>change(()=>o.locked=!o.locked),o.locked?'active':''))
}
function replayAllowed(){return g.replay!==false}
function replaySetting(){
 const state={enabled:replayAllowed()}
 return field('Разрешить повтор',state,'enabled',null,0,1,()=>g.replay=state.enabled)
}
function reflection(o){
 return (o.flipX?'scaleX(-1) ':'')+(o.flipY?'scaleY(-1)':'')
}
function rotationTools(o){
 const angle=field('Поворот, °',o,'angle',null,-360,360)
 if(!valid(o.src))return angle
 function toggle(key,label,rotation){
  const index=actions.push(()=>change(()=>{o[key]=!o[key]}))-1
  return '<button data-act="'+index+'" title="'+label+'" aria-label="'+label+'" aria-pressed="'+!!o[key]+'" class="'+(o[key]?'active':'')+'">'+
   '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" style="display:block;transform:rotate('+rotation+'deg)">'+
   '<path d="M12 1V23" stroke-dasharray="3 2"/><path d="M8 4V20H2Z" fill="currentColor"/><path d="M16 4V20H22Z"/></svg></button>'
 }
 return '<div class="rotationTools">'+angle+toggle('flipX','Отразить по горизонтали',0)+toggle('flipY','Отразить по вертикали',90)+'</div>'
}
function properties(o){
 let t=o.type
 if(t==='garland')return garlandProperties(o)
 return group(0,'Свойства','<h3>'+esc(objectTitle(o))+'</h3>'+(t==='bg'?backgroundTools(o):'')+row(field('X',o,'x',null,0,960),field('Y',o,'y',null,0,540))+field('Ширина',o,'w',null,10,t==='bg'?Math.max(2400,o.w):2400)+rotationTools(o)+field('Непрозрачность, %',o,'a',null,0,100)+
 (t==='hero'?field('Анимация',o,'effect',['Нет','Покачивание','Прыжок при успехе']):t==='reward'?field('Появление',o,'effect',['Сразу','Плавно','Увеличение','Блеск','Перелёт']):t==='card'?field('Подложка',o,'base',['Светлая','Прозрачная','Своя'])+row(btn('Загрузить подложку',()=>upload(t,o,true)),btn('Для всех',()=>change(()=>list(t).forEach(c=>Object.assign(c,{base:o.base,back:o.back}))))):'')+
 (t==='repeat'?replaySetting()+'<small>'+(replayAllowed()?'Кнопка видна во время ответа, в том числе после ошибки.':'Повтор отключён. В игре кнопка скрыта.')+'</small>':'')+
 row(btn('Заменить изображение',()=>upload(t,o)),btn('Готово',()=>{sel=null;render()})))
}
function arrange(){
 let a=cards(),n=Math.ceil(Math.sqrt(a.length*1.6));n=Math.min(n,a.length)
 let m=Math.ceil(a.length/n),gap=Math.min(g.gap,400/n,200/m),w=Math.min(135,(880-gap*(n-1))/n,(396-gap*(m-1))/m)
 a.forEach((o,i)=>Object.assign(o,{x:Math.round(480+(i%n-(n-1)/2)*(w+gap)),y:Math.round((m===1?382:257)+(Math.floor(i/n)-(m-1)/2)*(w+gap)),w:Math.round(w)}))
}
function optionContent(o){
 if(!o)return '<span>Без награды</span>'
 const name=esc(layerTitle(o))
 return (valid(o.src)?'<img style="transform:'+reflection(o)+'" alt="" src="'+esc(o.src)+'">':'')+'<span title="'+name+'">'+name+'</span>'
}
let activePicker
function closePicker(){
 if(!activePicker)return
 activePicker.trigger.setAttribute('aria-expanded','false')
 activePicker.menu.remove()
 activePicker=null
}
function openPicker(trigger,items,target,key){
 const same=activePicker?.trigger===trigger
 closePicker()
 if(same)return
 const menu=document.createElement('div')
 menu.className='roundMenu'
 menu.role='listbox'
 menu.setAttribute('aria-label',trigger.getAttribute('aria-label'))
 activePicker={trigger,menu}
 trigger.setAttribute('aria-expanded','true')
 for(const item of items){
  const option=document.createElement('button'),value=item?.id||''
  option.role='option'
  option.setAttribute('aria-selected',String(value===target[key]))
  option.innerHTML=optionContent(item)
  option.onclick=()=>{
   closePicker()
   if(target[key]!==value)change(()=>target[key]=value)
   document.getElementById(trigger.id)?.focus({preventScroll:true})
  }
  menu.append(option)
 }
 document.body.append(menu)
 const rect=trigger.getBoundingClientRect(),below=innerHeight-rect.bottom
 const above=below<Math.min(menu.scrollHeight,250)&&rect.top>below
 menu.style.left=fit(rect.right-menu.offsetWidth,6,innerWidth-menu.offsetWidth-6)+'px'
 menu.style.maxHeight=Math.min(270,(above?rect.top:below)-10)+'px'
 menu.style[above?'bottom':'top']=(above?innerHeight-rect.top:rect.bottom)+4+'px'
 function focusOption(option){
  option.focus({preventScroll:true})
  option.scrollIntoView({block:'nearest'})
 }
 focusOption(menu.querySelector('[aria-selected=true]')||menu.firstChild)
 menu.onkeydown=e=>{
  e.stopPropagation()
  const next={ArrowDown:e.target.nextElementSibling,ArrowUp:e.target.previousElementSibling,Home:menu.firstChild,End:menu.lastChild}
  if(e.key==='Escape'||e.key==='Tab'){
   closePicker();trigger.focus({preventScroll:true})
  }else if(Object.hasOwn(next,e.key)){
   e.preventDefault()
   if(next[e.key])focusOption(next[e.key])
  }
 }
}
document.addEventListener('pointerdown',e=>{
 if(activePicker&&!activePicker.menu.contains(e.target)&&!activePicker.trigger.contains(e.target))closePicker()
})
panel.addEventListener('scroll',closePicker)
window.addEventListener('resize',closePicker)
function imagePicker(label,items,target,key){
 const selected=items.find(item=>item?.id===target[key])
 const action=actions.push(e=>openPicker(e.target.closest('button'),items,target,key))-1
 return '<div class="roundChoice">'+label+'<button id="pick-'+key+'" data-act="'+action+'" aria-haspopup="listbox" aria-expanded="false" aria-label="'+label+' '+esc(selected?layerTitle(selected):'Без награды')+'">'+optionContent(selected)+'</button></div>'
}
function rounds(){
 round=Math.min(round,g.rounds.length-1)
 let r=g.rounds[round],a=cards(),seq=r.seq
 return row(btn('+ Раунд',()=>change(()=>{round=g.rounds.push({seq:[...seq],reward:''})-1})),g.rounds.length>1?btn('Удалить',()=>change(()=>g.rounds.splice(round,1))):'')+
 '<select style="width:100%" data-round>'+g.rounds.map((_,i)=>'<option '+(round===i?'selected':'')+'>Раунд '+(i+1)+'</option>').join('')+'</select>'+
 row(btn('−',()=>change(()=>{if(seq.length>2)seq.pop()})),'<center>'+seq.length+'</center>',btn('+',()=>change(()=>{if(seq.length<10)seq.push(a[0].id)})),btn('Случайно',()=>change(()=>r.seq=seq.map(()=>a[Math.floor(Math.random()*a.length)].id))))+
 seq.map((k,i)=>imagePicker((i+1)+' →',a,seq,i)).join('')+
 imagePicker('Награда',[null,...list('reward')],r,'reward')+
 field('Показ, мс',g,'ms',null,150,30000)+field('Пауза, мс',g,'pause',null,0,30000)+replaySetting()
}
function render(){
 closePicker()
 actions=[];fields=[];$('#title').value=g.name;$('#undo').disabled=!past.length;$('#redo').disabled=!future.length
 if(selection[0]!==sel)selectItems(current()?[current()]:[])
 if(selection.length>1)selectItems(selectedItems().filter(o=>!o.locked&&!o.editorHidden&&(o.type!=='card'||cards().includes(o))))
 const multi=selection.length>1
 let o=multi?null:current(),scroll=panel.scrollTop
 const add=t=>btn('＋ '+kinds[t],()=>upload(t))
 panel.innerHTML=(o?properties(o):'')+
 group(1,'Сцена',row(add('bg'),add('main'))+row(add('hero'),add('decor'))+thumbs(g.items.filter(i=>['bg','main','hero','decor'].includes(i.type))))+
 group(2,'Карточки',thumbs(list('card'))+row(btn('＋ Добавить карточки',()=>upload('card'),'active'))+row(btn('Выделить все карточки',selectCards))+field('На экране',g,'count',null,1,list('card').length,repair)+field('Интервал, px',g,'gap',null,0,240)+field('Анимация нажатия, мс',{get ms(){return pressDuration()},set ms(value){g.pressMs=value}},'ms',null,200,3000)+row(btn('Расставить автоматически',()=>change(arrange))))+
 group(3,'Раунды',rounds())+
 group(4,'Награды',thumbs(list('reward'))+row(add('reward'))+'<small>Назначьте награду в разделе «Раунды».</small>')+
 group(5,'Звук',field('Без звука',g,'mute')+field('Громкость, %',g,'volume',null,0,100)+sounds.map((s,i)=>row(btn((g.audio[i]?'✓ ':'＋ ')+s,()=>soundUpload(i)),g.audio[i]?btn('Сброс',()=>change(()=>delete g.audio[i])):'')).join(''))+
 group(6,'Финал',thumbs(list('final'))+row(add('final'),btn('＋ Гирлянда',addGarland))+garlandList()+field('Финальный декор',g,'fx')+field('Мерцание',g,'twinkle')+field('Радость персонажей',g,'joy')+field('Праздничный звук',g,'festive')+field('Частицы',g,'rain',['Нет','Снег','Конфетти']))+
 group(7,'Кнопки',Object.keys(controls).map(t=>row(btn(kinds[t],()=>list(t).length?choose(list(t)[0]):change(()=>g.items.push(object(t,'',480,480,t==='start'?165:46,t==='start'?.3:1)))),btn('Загрузить',()=>upload(t,list(t)[0])))).join(''))+
 group(9,'Надписи',captionPanel())+
 group(8,'Слои',g.items.slice().reverse().map(layerRow).join(''))
 panel.querySelectorAll('details').forEach(d=>d.ontoggle=()=>{
  if(!d.isConnected)return
  let key=d.firstChild.textContent
  opened[d.open?'add':'delete'](key)
  if(key==='Надписи')previewCaption()
 })
 panel.scrollTop=scroll
 if(revealLayer&&opened.has('Слои')&&o)panel.querySelector('.chosen')?.scrollIntoView({block:'nearest'})
 revealLayer=false
 $('#tools').innerHTML=multi?multiTools():o?layerTools(o)+btn('Дублировать',duplicate)+btn('Удалить',removeItem,'danger'):'<small>Выберите объект на сцене для редактирования</small>'
 draw()
 prepareFonts()
 previewCaption()
}
for(let root of [panel,$('#tools')])root.onclick=e=>{let b=e.target.closest('[data-act]');if(b)actions[b.dataset.act](e)}
panel.onchange=e=>{let el=e.target;if(el.dataset.caption)editCaptionInput(el);else if(el.hasAttribute('data-round')){round=el.selectedIndex;render()}else fields[el.dataset.f](el)}
function files(accept,multiple,fn){
 let input=document.createElement('input');Object.assign(input,{type:'file',accept,multiple})
 input.onchange=async()=>{try{if(input.files.length)await fn([...input.files])}catch(e){alert('Не удалось загрузить файл. '+e.message)}}
 input.click()
}
function read(file){return new Promise((ok,no)=>{let r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(file)})}
function soundUpload(i){files('audio/*',false,async ([f])=>{let data=await read(f);if(valid(data))change(()=>g.audio[i]=data)})}
function upload(t,target,back=false){
 files('image/*',!target&&t!=='bg',async fs=>{
 let ready=[]
 for(let f of fs){
 let im=new Image();im.src=await read(f);await im.decode()
 let c=document.createElement('canvas'),s=Math.min(1,(t==='bg'?1920:1200)/Math.max(im.width,im.height))
 c.width=Math.max(1,im.width*s);c.height=Math.max(1,im.height*s);c.getContext('2d').drawImage(im,0,0,c.width,c.height)
 ready.push([c.toDataURL('image/webp',.9),c.height/c.width])
 }
 change(()=>{for(let [src,r] of ready){
 let o=target||(t==='bg'&&list(t)[0])
 if(back){o.back=src;o.base='2'}
 else if(o){o.src=src;o.r=t==='card'?1:r}
 else {o=object(t,src,480,270,t==='bg'?960:t==='main'?300:t==='reward'?80:140,t==='card'?1:r);if(t==='bg')g.items.unshift(o);else g.items.push(o)}
 if(t==='bg'){fitBackground(o);o.locked=true;selectItems([o])}
 else if(!target){o.order=Math.max(...list(t).map(item=>item.order||0))+1}
 if(t==='card'&&!target){g.count=list(t).length;arrange()}
 sel=o.id;focusItem()
 }})
 })
}
function show(title){
 modal.innerHTML='<button style="float:right">✕</button><h2>'+esc(title)+'</h2>';modal.firstChild.onclick=()=>modal.close()
 if(!modal.open)modal.showModal()
}
function action(text,fn,parent=modal,cls=''){
 let b=document.createElement('button');b.textContent=text;b.className=cls;parent.append(b)
 b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){alert(e.message)}finally{b.disabled=false}}
}
$('#publish').onclick=()=>{
 show('Публикация')
 let link='https://naasi090574.github.io/memory-builder/?game='+doc.id
 function copy(name,value){
 let div=document.createElement('div');div.innerHTML='<h3>'+name+'</h3><div class="row"><input readonly></div>';modal.append(div)
 let input=div.querySelector('input');input.value=value
 action('Копировать',async()=>{input.select();await navigator.clipboard.writeText(value);div.firstChild.textContent=name+' ✓'},div.lastChild)
 }
 let d=doc
 const report=meter(modal)
 async function sync(live){
  if(!d.cloud&&localStorage.getItem('memory-copy-'+d.id)&&!confirm('Это местный оригинал. Он может отличаться от облачной версии. Изменить общую публикацию по прежней ссылке?'))return
  const buttons=modal.querySelectorAll('button')
  buttons.forEach(b=>b.disabled=true)
  modal.oncancel=e=>e.preventDefault()
  try{
   report(0,'Подготовка')
   const offset=d.cloud&&d.dirty?84:0
   if(d.cloud){
    await flush(d,(n,s)=>report(Math.round(n*offset/100),s))
    await refreshDrafts()
    if(d.conflict||drafts.get(d.id)!==d)throw Error(conflictMessage)
   }
   await write(d,live?d.game:null,(n,s)=>report(offset+Math.round((97-offset)*n/100),s))
   d.live=live
   await persist(d)
   if(d.cloud)await flush(d)
   report(100,'Готово')
   if(modal.open&&doc===d)$('#publish').click()
  }catch(e){
   report(0,'Можно повторить попытку. Уже загруженные файлы сохранены')
   throw e
  }finally{modal.oncancel=null;buttons.forEach(b=>b.disabled=false)}
 }
 if(doc.live){
 copy('Ссылка на игру',link);copy('Код для Genially','<iframe src="'+link+'" width="100%" height="100%" style="border:0;background:transparent" allow="autoplay; fullscreen" allowfullscreen></iframe>')
 action('Снять с публикации',()=>sync(false),modal,'danger')
 }
 action(doc.live?'Обновить публикацию':'Опубликовать',()=>sync(true),modal,'primary')
 modal.insertAdjacentHTML('beforeend','<p>Игра доступна всем по ссылке. Обновление сохраняет прежний адрес. '+(d.cloud?'Ключ управления сохранён в облачной библиотеке.':'Чтобы сохранить черновик и ключ в облаке, откройте «Мои игры».')+'</p>')
}
