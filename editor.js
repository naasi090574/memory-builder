const $=s=>document.querySelector(s), scene=$('#scene'), panel=$('#panel'), modal=$('#modal'), id=()=>crypto.randomUUID()
const kinds={bg:'Фон',main:'Основной объект',hero:'Персонаж',decor:'Декор',card:'Карточка',reward:'Награда',final:'Финал',start:'Начать',repeat:'Повторить',sound:'Звук',reset:'Заново',home:'Домой'}
const controls={start:'▶  Начать',repeat:'↻',sound:'♫',reset:'⟲',home:'⌂'}
const sounds=['Показ карточки','Верный ответ','Ошибка','Награда','Финал','Фоновая музыка']
const object=(type,src='',x=480,y=220,w=140,r=1)=>({type,src,x,y,w,r,a:100,angle:0,id:id(),effect:'0',base:'0'})
function fresh(){
 let cards=pictures.map((p,i)=>object('card',p,252+i*152,391,122))
 let prizes=[0,1,2].map(i=>({...object('reward',star,393+i*87,i===1?52:80,62),effect:'3'}))
 return {name:'Лесная прогулка',gap:30,count:4,ms:750,pause:300,volume:60,mute:false,replay:true,fx:true,twinkle:true,joy:true,festive:true,rain:'2',audio:{},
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
 return transaction('put',doc).then(()=>$('#status').textContent='✓  Сохранено').catch(()=>alert('Не удалось сохранить игру. Проверьте свободное место.'))
}
function use(d){doc=d;g=d.game;sel=null;round=0;past=[];future=[];localStorage.memoryLast=d.id;modal.close();render();save()}
function create(game){use({game,id:id(),secret:id(),live:false})}
function change(fn,before=structuredClone(g)){past.push(before);if(past.length>45)past.shift();future=[];fn();render();save()}
function historyStep(a,b){if(a.length&&!playing){b.push(g);g=a.pop();render();save()}}
$('#undo').onclick=()=>historyStep(past,future)
$('#redo').onclick=()=>historyStep(future,past)
$('#title').onchange=e=>change(()=>g.name=e.target.value.trim()||'Моя игра')
document.onkeydown=e=>{
 if(playing||modal.open||e.target.matches('input,select'))return
 if(e.ctrlKey&&['KeyZ','KeyY'].includes(e.code)){e.preventDefault();$(e.shiftKey||e.code==='KeyY'?'#redo':'#undo').click()}
 if(e.code==='Delete'&&current())removeItem()
}
function place(el,o){
 Object.assign(el.style,{left:(o.x-o.w/2)/9.6+'%',top:(o.y-o.w*o.r/2)/5.4+'%',width:o.w/9.6+'%',height:o.w*o.r/5.4+'%',transform:'rotate('+o.angle+'deg)'})
 el.firstChild.style.opacity=o.a/100
}
function draw(){
 scene.replaceChildren()
 for(let o of g.items){
 if(!playing&&o.editorHidden)continue
 let t=o.type,control=Object.hasOwn(controls,t)
 if(t==='card'&&!cards().includes(o))continue
 let el=document.createElement('div'),face=document.createElement('div')
 el.className='obj';el.dataset.key=o.id;el.title=kinds[t];el.append(face);scene.append(el)
 face.className='face'
 if(t==='card'){
 if(o.base==='0')face.classList.add('tile')
 if(o.base==='2'&&valid(o.back)){face.classList.add('back');face.style.backgroundImage='url("'+o.back.replaceAll('"','%22')+'")'}
 }
 if(valid(o.src)){let img=new Image();img.src=o.src;face.append(img)}
 else if(control){face.classList.add('control');if(t==='start')face.classList.add('start');face.textContent=controls[t]}
 place(el,o)
 if(playing){setup(el,o);continue}
 if(o===current()){el.classList.add('selected');if(!o.locked)el.insertAdjacentHTML('beforeend','<b class="handle"></b>')}
 if(o.locked){el.style.cursor='default';el.onclick=()=>choose(o);continue}
 el.onpointerdown=e=>{
 e.preventDefault();let before=structuredClone(g),x=o.x,y=o.y,w=o.w,scale=960/scene.clientWidth,size=e.target.matches('.handle'),dist=ev=>Math.hypot((ev.clientX-scene.getBoundingClientRect().left)*scale-x,(ev.clientY-scene.getBoundingClientRect().top)*scale-y),initial=dist(e)
 sel=o.id;el.setPointerCapture(e.pointerId)
 el.onpointermove=v=>{
 if(size)o.w=fit(Math.round(w*dist(v)/Math.max(initial,1)),10,2400)
 else {o.x=fit(Math.round(x+(v.clientX-e.clientX)*scale),0,960);o.y=fit(Math.round(y+(v.clientY-e.clientY)*scale),0,540)}
 place(el,o)
 }
 el.onlostpointercapture=()=>{el.onpointermove=null;focusItem();if(x!==o.x||y!==o.y||w!==o.w)change(()=>{},before);else render()}
 }
 }
}
let revealLayer=false
function focusItem(){opened.add('Свойства');revealLayer=opened.has('Слои');if(!revealLayer)panel.scrollTop=0}
function choose(o){sel=o.id;focusItem();render()}
const btn=(label,fn,cls='')=>'<button class="'+cls+'" data-act="'+(actions.push(fn)-1)+'">'+label+'</button>'
const row=(...a)=>'<div class="row">'+a.join('')+'</div>'
function field(name,obj,key,options,min=0,max=9999,after=()=>{}){
 let value=obj[key],idx=fields.push(e=>change(()=>{obj[key]=options?e.value:typeof value==='boolean'?e.checked:fit(Math.round(+e.value),min,max);after()}))-1
 let attr=' data-f="'+idx+'" aria-label="'+esc(name)+'"'
 return '<label>'+esc(name)+(options?'<select'+attr+'>'+Object.entries(options).map(([v,n])=>'<option value="'+esc(v)+'" '+(v==value?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select>':'<input'+attr+(typeof value==='boolean'?' type="checkbox" '+(value?'checked':''):' type="number" min="'+min+'" max="'+max+'" value="'+value+'"')+'>')+'</label>'
}
const icons=['M5 19L19 5M14 5L19 10M5 19L6 15L9 18Z','M3 4H21V20H3ZM3 17L9 11L13 15L16 12L21 17M15 8h1','M7 6H21V20H7ZM3 15V2H16','M4 10A8 8 0 1 1 6 18M4 4V10H10M12 8V13L15 15','M7 3H17V9Q17 16 12 16Q7 16 7 9ZM7 5H3Q3 12 7 12M17 5H21Q21 12 17 12M12 16V21M8 21H16','M9 17V5L20 3V15M9 17a3 3 0 1 1-3-3H9M20 15a3 3 0 1 1-3-3H20','M3 21L8 7L17 16ZM14 9L20 3M17 11L22 10M12 6L13 2','M4 3L20 12L13 14L10 21Z','M2 7L12 2L22 7L12 12ZM2 12L12 17L22 12M2 17L12 22L22 17']
function group(i,name,body){return '<details '+(opened.has(name)?'open':'')+'><summary><svg viewBox="0 0 24 24"><path d="'+icons[i]+'"/></svg>'+name+'</summary>'+body+'</details>'}
function thumbs(arr){return '<div class="grid">'+arr.map(o=>btn(valid(o.src)?'<img alt="'+kinds[o.type]+'" src="'+esc(o.src)+'">':controls[o.type],()=>choose(o),o.id===sel?'active':'')).join('')+'</div>'}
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
 const name=o.layerName||kinds[o.type]+' '+(list(o.type).indexOf(o)+1)
 const icon=(title,d,fn)=>'<button title="'+title+'" aria-label="'+title+'" data-act="'+(actions.push(fn)-1)+'"><svg viewBox="0 0 24 24"><path d="'+d+'"/></svg></button>'
 const toggle=key=>()=>change(()=>o[key]=!o[key])
 return '<div class="layerRow'+(o===current()?' chosen':'')+'" data-index="'+g.items.indexOf(o)+'">'+
 '<span class="grip" title="Перетащить слой">⠿</span>'+
 '<button class="layerName" title="'+esc(name)+'" data-act="'+(actions.push(()=>choose(o))-1)+'">'+esc(name)+'</button>'+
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
function properties(o){
 let t=o.type
 return group(0,'Свойства','<h3>'+kinds[t]+'</h3>'+row(field('X',o,'x',null,0,960),field('Y',o,'y',null,0,540))+field('Ширина',o,'w',null,10,2400)+field('Поворот, °',o,'angle',null,-360,360)+field('Непрозрачность, %',o,'a',null,0,100)+
 (t==='hero'?field('Анимация',o,'effect',['Нет','Покачивание','Прыжок при успехе']):t==='reward'?field('Появление',o,'effect',['Сразу','Плавно','Увеличение','Блеск','Перелёт']):t==='card'?field('Подложка',o,'base',['Светлая','Прозрачная','Своя'])+row(btn('Загрузить подложку',()=>upload(t,o,true)),btn('Для всех',()=>change(()=>list(t).forEach(c=>Object.assign(c,{base:o.base,back:o.back}))))):'')+
 row(btn('Заменить изображение',()=>upload(t,o)),btn('Готово',()=>{sel=null;render()})))
}
function arrange(){
 let a=cards(),n=Math.ceil(Math.sqrt(a.length*1.6));n=Math.min(n,a.length)
 let m=Math.ceil(a.length/n),gap=Math.min(g.gap,400/n,200/m),w=Math.min(135,(880-gap*(n-1))/n,(396-gap*(m-1))/m)
 a.forEach((o,i)=>Object.assign(o,{x:Math.round(480+(i%n-(n-1)/2)*(w+gap)),y:Math.round((m===1?382:257)+(Math.floor(i/n)-(m-1)/2)*(w+gap)),w:Math.round(w)}))
}
function rounds(){
 round=Math.min(round,g.rounds.length-1)
 let r=g.rounds[round],a=cards(),seq=r.seq,opt=Object.fromEntries(a.map((o,i)=>[o.id,'Карта '+(i+1)]))
 return row(btn('+ Раунд',()=>change(()=>{round=g.rounds.push({seq:[...seq],reward:''})-1})),g.rounds.length>1?btn('Удалить',()=>change(()=>g.rounds.splice(round,1))):'')+
 '<select style="width:100%" data-round>'+g.rounds.map((_,i)=>'<option '+(round===i?'selected':'')+'>Раунд '+(i+1)+'</option>').join('')+'</select>'+
 row(btn('−',()=>change(()=>{if(seq.length>2)seq.pop()})),'<center>'+seq.length+'</center>',btn('+',()=>change(()=>{if(seq.length<10)seq.push(a[0].id)})),btn('Случайно',()=>change(()=>r.seq=seq.map(()=>a[Math.floor(Math.random()*a.length)].id))))+
 seq.map((k,i)=>field((i+1)+' →',seq,i,opt)).join('')+
 field('Награда',r,'reward',{'':'Без награды',...Object.fromEntries(list('reward').map((o,i)=>[o.id,'Награда '+(i+1)]))})+
 field('Показ, мс',g,'ms',null,150,30000)+field('Пауза, мс',g,'pause',null,0,30000)+field('Разрешить повтор',g,'replay')
}
function render(){
 actions=[];fields=[];$('#title').value=g.name;$('#undo').disabled=!past.length;$('#redo').disabled=!future.length
 let o=current(),scroll=panel.scrollTop
 const add=t=>btn('＋ '+kinds[t],()=>upload(t))
 panel.innerHTML=(o?properties(o):'')+
 group(1,'Сцена',row(add('bg'),add('main'))+row(add('hero'),add('decor'))+thumbs(g.items.filter(i=>['bg','main','hero','decor'].includes(i.type))))+
 group(2,'Карточки',thumbs(list('card'))+row(btn('＋ Добавить карточки',()=>upload('card'),'active'))+field('На экране',g,'count',null,1,list('card').length,repair)+field('Интервал, px',g,'gap',null,0,240)+field('Анимация нажатия, мс',{get ms(){return pressDuration()},set ms(value){g.pressMs=value}},'ms',null,200,3000)+row(btn('Расставить автоматически',()=>change(arrange))))+
 group(3,'Раунды',rounds())+
 group(4,'Награды',thumbs(list('reward'))+row(add('reward'))+'<small>Назначьте награду в разделе «Раунды».</small>')+
 group(5,'Звук',field('Без звука',g,'mute')+field('Громкость, %',g,'volume',null,0,100)+sounds.map((s,i)=>row(btn((g.audio[i]?'✓ ':'＋ ')+s,()=>soundUpload(i)),g.audio[i]?btn('Сброс',()=>change(()=>delete g.audio[i])):'')).join(''))+
 group(6,'Финал',thumbs(list('final'))+row(add('final'),btn('＋ Гирлянда',()=>change(()=>g.items.push(object('final',lights,480,150,380,.25)))))+field('Финальный декор',g,'fx')+field('Мерцание',g,'twinkle')+field('Радость персонажей',g,'joy')+field('Праздничный звук',g,'festive')+field('Частицы',g,'rain',['Нет','Снег','Конфетти']))+
 group(7,'Кнопки',Object.keys(controls).map(t=>row(btn(kinds[t],()=>list(t).length?choose(list(t)[0]):change(()=>g.items.push(object(t,'',480,480,t==='start'?165:46,t==='start'?.3:1)))),btn('Загрузить',()=>upload(t,list(t)[0])))).join(''))+
 group(8,'Слои',g.items.slice().reverse().map(layerRow).join(''))
 panel.querySelectorAll('details').forEach(d=>d.ontoggle=()=>{let key=d.firstChild.textContent;if(d.isConnected)opened[d.open?'add':'delete'](key)})
 panel.scrollTop=scroll
 if(revealLayer&&opened.has('Слои')&&o)panel.querySelector('.chosen')?.scrollIntoView({block:'nearest'})
 revealLayer=false
 $('#tools').innerHTML=o?layerTools(o)+btn('Дублировать',duplicate)+btn('Удалить',removeItem,'danger'):'<small>Выберите объект на сцене для редактирования</small>'
 draw()
}
for(let root of [panel,$('#tools')])root.onclick=e=>{let b=e.target.closest('[data-act]');if(b)actions[b.dataset.act]()}
panel.onchange=e=>{let el=e.target;if(el.hasAttribute('data-round')){round=el.selectedIndex;render()}else fields[el.dataset.f](el)}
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
 if(!target){o.order=Math.max(...list(t).map(item=>item.order||0))+1}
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
$('#library').onclick=async()=>{
 let docs=await transaction('getAll');show('Мои игры')
 action('＋ Новая игра',()=>{
 let game=fresh()
 game.name='Новая игра'
 game.items=game.items.filter(o=>o.type==='card'||Object.hasOwn(controls,o.type))
 game.rounds=[{seq:game.rounds[0].seq,reward:''}]
 game.rain='0'
 create(game)
 },modal,'primary')
 action('＋ Лесная прогулка',()=>create(fresh()))
 for(let d of docs.sort((a,b)=>b.time-a.time)){
 let div=document.createElement('div');modal.append(div);div.innerHTML='<h3>'+esc(d.game.name)+(d.live?' • опубликована':'')+'</h3><div class="row"></div>'
 let row=div.lastChild
 action('Редактировать',()=>use(d),row)
 action('Дублировать',()=>{d.game.name+=' — копия';create(d.game)},row)
 action('Удалить',async()=>{
 if(!confirm('Удалить игру'+(d.live?' и снять с публикации':'')+'?'))return
 if(d.live)await write(d,null)
 await transaction('delete',d.id)
 if(doc.id===d.id){let other=docs.find(v=>v!==d);if(other)use(other);else create(fresh())}
 $('#library').click()
 },row,'danger')
 }
}
async function rpc(method,args){
 let body=JSON.stringify(args)
 if(new Blob([body]).size>23900000)throw Error('Размер публикации превышает 24 МБ. Уменьшите изображения или аудио.')
 let res=await fetch('https://vbvxtuujbcmplsfnubvb.supabase.co/rest/v1/rpc/memory_'+method,{method:'POST',headers:{apikey:'sb_publishable_WGvRjCvPtYjtKRBks6jRpg_KotiQsBD','Content-Type':'application/json'},body})
 if(!res.ok)throw Error('Ошибка сервера '+res.status)
 return res.json()
}
async function write(d,payload){if(!await rpc('write',{k:d.id,secret:d.secret,payload}))throw Error('Не удалось изменить публикацию')}
$('#publish').onclick=()=>{
 show('Публикация')
 let link='https://naasi090574.github.io/memory-builder/?game='+doc.id
 function copy(name,value){
 let div=document.createElement('div');div.innerHTML='<h3>'+name+'</h3><div class="row"><input readonly></div>';modal.append(div)
 let input=div.querySelector('input');input.value=value
 action('Копировать',async()=>{input.select();await navigator.clipboard.writeText(value);div.firstChild.textContent=name+' ✓'},div.lastChild)
 }
 let d=doc
 async function sync(live){await write(d,live?d.game:null);d.live=live;await transaction('put',d);if(modal.open&&doc===d)$('#publish').click()}
 if(doc.live){
 copy('Ссылка на игру',link);copy('Код для Genially','<iframe src="'+link+'" width="100%" height="100%" style="border:0;background:transparent" allow="autoplay; fullscreen" allowfullscreen></iframe>')
 action('Снять с публикации',()=>sync(false),modal,'danger')
 }
 action(doc.live?'Обновить публикацию':'Опубликовать',()=>sync(true),modal,'primary')
 modal.insertAdjacentHTML('beforeend','<p>Игра доступна всем по ссылке. Черновики и ключ управления хранятся только в этом браузере. Не очищайте данные сайта.</p>')
}
