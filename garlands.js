// Geometry is expressed in the editor's 960 × 540 coordinates.
kinds.garland='Гирлянда'
const garlandPalettes={
 holiday:['Новогодняя',[354,43,198,272,145]],
 warm:['Красный и золото',[354,43]],
 frost:['Лёд и сирень',[196,215,275,185]],
 gold:['Золотистая',[42,49,35]],
 pine:['Изумруд и золото',[147,45,165]],
 candy:['Пастельная',[331,191,265,38,151]]
}
const garlandModes={steady:'Постоянное свечение',soft:'Плавное мерцание',run:'Бегущие огоньки',alternate:'Поочерёдно по цветам'}
const pausedGarlands=new Set()
let strandSerial=0
function fitGarland(o){
 o.designWidth=o.w
 o.r=(Math.abs(o.bend)+o.bulb*1.95+4)/o.w
}
function addGarland(){
 change(()=>{
  const o=Object.assign(object('garland','',480,100+list('garland').length%5*60,520),{
   bend:72,bulb:19,bulbs:15,interval:0,palette:'holiday',brightness:85,speed:100,mode:'soft',finalOnly:true
  })
  fitGarland(o)
  g.items.push(o)
  selectItems([o])
  opened.add('Свойства')
  panel.scrollTop=0
 })
}
function garlandList(){
 return list('garland').map(o=>row(btn(esc(layerTitle(o)),e=>choose(o,e),selection.includes(o.id)?'active':''))).join('')
}
function garlandProperties(o){
 const scale=o.w/o.designWidth
 const config={w:Math.round(o.w),bend:Math.round(o.bend*scale),bulb:Math.max(1,Math.round(o.bulb*scale)),interval:Math.round(o.interval*scale)}
 function geometry(label,key,min,max){
  return field(label,config,key,null,min,max,()=>{
   Object.assign(o,config)
   fitGarland(o)
  })
 }
 const palettes=Object.fromEntries(Object.entries(garlandPalettes).map(([k,v])=>[k,v[0]]))
 const previewLabel=()=>pausedGarlands.has(o.id)?'▶ Предпросмотр':'Ⅱ Пауза просмотра'
 return group(0,'Свойства','<h3>'+esc(layerTitle(o))+'</h3>'+
 field('Только в финале',o,'finalOnly')+
 row(field('X',o,'x',null,0,960),field('Y',o,'y',null,0,540))+
 geometry('Длина, px','w',40,2400)+geometry('Изгиб, px','bend',-540,540)+
 field('Поворот, °',o,'angle',null,-360,360)+
 geometry('Размер лампочек, px','bulb',3,120)+field('Количество лампочек',o,'bulbs',null,2,80)+
 geometry('Интервал, px','interval',0,2400)+
 '<small>0 — равномерно по всей дуге. Интервал ограничен длиной провода.</small>'+
 field('Палитра',o,'palette',palettes)+field('Яркость, %',o,'brightness',null,0,100)+
 field('Свечение',o,'mode',garlandModes)+field('Скорость, %',o,'speed',null,10,400)+
 field('Непрозрачность, %',o,'a',null,0,100)+
 row(btn(previewLabel(),e=>{
  if(pausedGarlands.has(o.id))pausedGarlands.delete(o.id);else pausedGarlands.add(o.id)
  scene.querySelector('.selected .face')?.classList.toggle('strandPaused',pausedGarlands.has(o.id))
  e.target.textContent=previewLabel()
 }))+
 row(btn(o.locked?'Разблокировать':'Заблокировать',()=>change(()=>o.locked=!o.locked)),btn('Готово',()=>choose(null))))
}
function garlandSvg(o){
 const w=Number(o.designWidth),size=Number(o.bulb),bend=Number(o.bend)
 const h=Math.abs(bend)+size*1.95+4,top=2+Math.max(0,-bend)
 const count=fit(Math.round(o.bulbs),2,80)
 const hues=(Object.hasOwn(garlandPalettes,o.palette)?garlandPalettes[o.palette]:garlandPalettes.holiday)[1]
 const mode=Object.hasOwn(garlandModes,o.mode)?o.mode:'steady'
 const uid='strand'+(++strandSerial)+'-'
 const wire='M0 '+top+' Q'+w/2+' '+(top+2*bend)+' '+w+' '+top
 // Sample arc length once per draw. No layout reads or per-frame JS.
 const points=[{x:0,y:top,d:0}]
 for(let i=1;i<=200;i++){
  const t=i/200,x=w*t,y=top+4*bend*t*(1-t),p=points[i-1]
  points.push({x,y,d:p.d+Math.hypot(x-p.x,y-p.y)})
 }
 const length=points.at(-1).d,available=Math.max(length*.5,length-size*1.4)
 const spacing=Math.min(available/(count-1),Number(o.interval)||Infinity)
 const colors=hues.map((hue,i)=>{
  const key=uid+i
  return '<radialGradient id="'+key+'glass" cx="32%" cy="28%" r="74%">'+
   '<stop stop-color="hsl('+hue+',100%,91%)"/><stop offset=".27" stop-color="hsl('+hue+',100%,69%)"/>'+
   '<stop offset=".62" stop-color="hsl('+hue+',94%,49%)"/><stop offset=".9" stop-color="hsl('+hue+',91%,27%)"/>'+
   '<stop offset="1" stop-color="hsl('+hue+',100%,68%)"/></radialGradient>'+
   '<radialGradient id="'+key+'halo"><stop stop-color="#fffddd"/>'+
   '<stop offset=".25" stop-color="hsl('+hue+',100%,76%)" stop-opacity=".95"/>'+
   '<stop offset=".58" stop-color="hsl('+hue+',100%,60%)" stop-opacity=".4"/>'+
   '<stop offset="1" stop-color="hsl('+hue+',100%,50%)" stop-opacity="0"/></radialGradient>'
 }).join('')
 let bulbs='',cursor=1
 const seconds=(mode==='run'?3.2:2.4)*100/fit(o.speed,10,400)
 for(let i=0;i<count;i++){
  const d=length/2+(i-(count-1)/2)*spacing
  while(cursor<200&&points[cursor].d<d)cursor++
  const a=points[cursor-1],b=points[cursor],u=(d-a.d)/(b.d-a.d)
  const x=a.x+(b.x-a.x)*u,y=a.y+(b.y-a.y)*u
  const color=i%hues.length,key=uid+color
  const phase=mode==='run'?i/count:mode==='alternate'?color/hues.length:(i*.382)%1
  const delay=seconds*(phase-1)
  const tilt=-Math.atan2(b.y-a.y,b.x-a.x)*18
  bulbs+='<g transform="translate('+x+' '+y+') rotate('+tilt+') scale('+size/20+')">'+
   '<path fill="url(#'+uid+'cap)" d="M-5 -2H5L6 10H-6Z"/>'+
   '<path stroke="#bce3bd" stroke-width=".85" opacity=".58" d="M-5 2H5M-5 5H5M-5 8H5"/>'+
   '<path d="M-5 10C-5 15 -10 17 -10 24C-10 41 10 41 10 24C10 17 5 15 5 10Z" fill="url(#'+key+'glass)"/>'+
   '<g opacity="'+fit(o.brightness,0,100)/100+'"><g class="bulbGlow '+mode+'" style="animation-duration:'+seconds+'s;animation-delay:'+delay+'s">'+
   '<circle cy="24" r="36" fill="url(#'+key+'halo)"/>'+
   '<ellipse cy="23" rx="4" ry="7" fill="#ffffdf" opacity=".65"/></g></g>'+
   '<path d="M-6 24Q-6 20 -3 17" fill="none" stroke="white" stroke-width="2.7" stroke-linecap="round" opacity=".9"/>'+
   '<path d="M2 33Q7 31 7 26" fill="none" stroke="white" stroke-width="1.25" opacity=".6"/>'+
   '<circle cx="-4" cy="28" r="1.2" fill="white" opacity=".8"/></g>'
 }
 return '<svg class="strand" aria-hidden="true" viewBox="0 0 '+w+' '+h+'"><defs>'+colors+
  '<linearGradient id="'+uid+'cap"><stop stop-color="#072e1e"/><stop offset=".35" stop-color="#568767"/><stop offset=".7" stop-color="#12412e"/><stop offset="1" stop-color="#071f16"/></linearGradient></defs>'+
  '<path d="'+wire+'" fill="none" stroke="#103f29" stroke-width="2.4" stroke-linecap="round"/>'+
  '<path d="'+wire+'" transform="translate(0 -.65)" fill="none" stroke="#669071" stroke-width=".65"/>'+bulbs+'</svg>'
}
