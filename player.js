const gameKey=new URLSearchParams(location.search).get('game')
let epoch=0,phase,index,pos,muted,ctx,music,tracks=new Set(),nodes=new Map(),badge
const presses=new Map()
function pressDuration(){return fit(g.pressMs??750,200,3000)}
function clearPresses(){
 for(const state of presses.values())state.animation?.cancel()
 presses.clear()
}
function pulse(face,correct){
 // Queue repeated steps on one card, but let different cards respond immediately.
 let state=presses.get(face)
 if(!state){
  state={done:Promise.resolve()}
  presses.set(face,state)
 }else if(!correct)return
 state.done=state.done.then(async()=>{
  if(presses.get(face)!==state)return
  state.animation=animate(face,{scale:[1,1.19,1.19,1]},pressDuration())
  try{await state.animation.finished}
  catch(error){if(error.name!=='AbortError')throw error}
 })
 const pending=state.done
 pending.then(()=>{
  if(presses.get(face)===state&&state.done===pending)presses.delete(face)
 })
}
function halt(){
 clearTimeout(captionTimer)
 epoch++
 clearPresses()
 for(let a of tracks)a.pause()
 tracks.clear();music=null
 if(ctx)ctx.close()
 ctx=null
 scene.getAnimations({subtree:true}).forEach(a=>a.cancel())
}
function tone(i){
 if(muted||!g.volume)return
 if(valid(g.audio[i])){
 let a=new Audio(g.audio[i]);a.volume=g.volume/100;tracks.add(a);a.onended=()=>tracks.delete(a)
 if(i===5){a.loop=true;music=a}
 a.play().catch(()=>{});return
 }
 if(i===5||!window.AudioContext)return
 ctx??=new AudioContext()
 ;[[493],[659],[330,294],[523,784],[523,659,784,1046]][i].forEach((hz,j)=>{
 let at=ctx.currentTime+j*.13,osc=ctx.createOscillator(),gain=ctx.createGain()
 osc.frequency.value=hz;gain.gain.setValueAtTime(.001,at);gain.gain.exponentialRampToValueAtTime(.18*g.volume/100,at+.025);gain.gain.exponentialRampToValueAtTime(.001,at+.29)
 osc.connect(gain).connect(ctx.destination);osc.start(at);osc.stop(at+.31)
 })
}
function animate(el,frames,duration,iterations=1){return el.animate(frames,{duration,easing:'ease-in-out',iterations})}
function jump(){for(let o of list('hero'))if(o.effect==='2'||(phase==='done'&&g.joy))animate(nodes.get(o.id).firstChild,{translate:['0','0 -18%','0']},510,phase==='done'&&g.joy?3:1)}
function reveal(el,type){
 el.style.visibility='visible'
 let f=el.firstChild
 if(type==='1')animate(f,[{opacity:0},{opacity:f.style.opacity}],650)
 if(type==='2')animate(f,{scale:[0,1.25,1]},650)
 if(type==='3')animate(f,{filter:['brightness(1)','brightness(2) drop-shadow(0 0 1.6cqw gold)','brightness(1)'],scale:[.4,1.2,1]},450,2)
 if(type==='4')animate(f,{translate:['-18cqw 45cqw','-12cqw 10cqw','0'],scale:[.25,1.1,1]},900)
}
function setPhase(next){
 phase=next
 for(const o of list('repeat')){
  const el=nodes.get(o.id)
  el.style.display=next==='answer'&&replayAllowed()?'':'none'
 }
}
function finish(){
 setPhase('done');showCaption('done')
 if(g.fx)for(const o of list('garland')){
  if(!o.finalOnly)continue
  const el=nodes.get(o.id)
  el.firstChild.classList.remove('strandPaused')
  reveal(el,'1')
 }
 if(g.fx)for(let o of list('final')){
 let el=nodes.get(o.id);reveal(el,'1')
 if(g.twinkle)animate(el.firstChild,{filter:['brightness(1)','brightness(1.6) drop-shadow(0 0 1cqw gold)','brightness(1)']},1300,Infinity)
 }
 if(g.joy)jump()
 if(g.festive)tone(4)
 if(g.rain!=='0')for(let i=0;i<75;i++){
 let el=document.createElement('span'),snow=g.rain==='1'
 el.style.cssText='position:absolute;pointer-events:none;top:-5%;left:'+Math.random()*100+'%;width:.85%;height:'+(snow?'1.5%;border-radius:100%;background:white':'3%;background:hsl('+Math.random()*360+' 90% 65%)')
 scene.append(el);el.animate({transform:['translateY(0)','translate(4cqw,65cqw) rotate(620deg)']},{duration:2000+Math.random()*3000,delay:Math.random()*1300,iterations:3})
 }
}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function demo(){
 let run=++epoch
 setPhase('show');pos=0;showCaption('show')
 for(let o of list('start'))nodes.get(o.id).style.display='none'
 await sleep(350)
 for(let key of g.rounds[index].seq){
 if(run!==epoch)return
 let el=nodes.get(key)
 tone(0);animate(el.firstChild,{scale:[1,1.19,1.19,1],filter:['none','drop-shadow(0 0 1cqw #fff985)','drop-shadow(0 0 1cqw #fff985)','none']},g.ms)
 await sleep(g.ms+g.pause)
 }
 if(run!==epoch)return
 setPhase('answer');showCaption('answer')
}
async function answer(o,el){
 if(phase!=='answer')return
 let r=g.rounds[index],ok=r.seq[pos]===o.id
 tone(ok?1:2)
 pulse(el.firstChild,ok)
 if(!ok){showCaption('retry');return}
 pos++;showCaption('answer')
 if(pos<r.seq.length)return
 setPhase('settling')
 const run=epoch
 await Promise.all(Array.from(presses.values(),state=>state.done))
 if(run!==epoch)return
 setPhase('reward');showCaption('reward');jump()
 if(r.reward){tone(3);reveal(nodes.get(r.reward),g.items.find(i=>i.id===r.reward).effect)}
 await sleep(1250)
 if(run!==epoch)return
 if(++index===g.rounds.length)finish();else demo()
}
function soundIcon(){
 for(let o of list('sound')){let f=nodes.get(o.id).firstChild;if(!o.src)f.textContent=muted?'×':'♫';else f.style.filter=muted?'grayscale(1)':'none'}
}
function setup(el,o){
 let t=o.type;nodes.set(o.id,el)
 if(['reward','final'].includes(t))el.style.visibility='hidden'
 if(t==='garland'&&o.finalOnly){
  el.style.visibility='hidden'
  el.firstChild.classList.add('strandPaused')
 }
 if(t==='hero'&&o.effect==='1')animate(el.firstChild,{rotate:['-4deg','4deg','-4deg']},2600,Infinity)
 if(t==='repeat')el.style.zIndex='10001'
 if(t!=='card'&&!Object.hasOwn(controls,t))return
 if(t==='card')el.firstChild.style.pointerEvents='none'
 el.classList.add('click');el.role='button';el.tabIndex=0;el.setAttribute('aria-label',objectTitle(o))
 el.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();el.click()}}
 el.onclick=()=>{
 if(t==='card')return answer(o,el)
 if(t==='home')return play()
 if(t==='reset'){play();begin()}
 if(t==='start'&&phase==='idle')begin()
 if(t==='repeat'&&phase==='answer'&&replayAllowed()){clearPresses();demo()}
 if(t==='sound'){
 muted=!muted;soundIcon()
 if(muted){tracks.forEach(a=>a.pause());ctx?.suspend()}
 else {ctx?.resume();if(music)music.play();else if(phase!=='idle')tone(5)}
 }
 }
}
function begin(){tone(5);demo()}
function play(){
 halt();playing=true;index=0;nodes.clear();document.body.classList.add('play');draw();setPhase('idle');soundIcon()
 badge=document.createElement('div');badge.className='badge';scene.append(badge)
 if(!list('start').length){badge.textContent='▶ Начать';badge.style.pointerEvents='auto';badge.onclick=()=>{if(phase==='idle')begin()}}
 else badge.hidden=true
}
function exitPreview(){
 halt();playing=false;document.body.classList.remove('play');$('#exit').remove();render()
}
$('#preview').onclick=()=>{
 muted=g.mute;play()
 action('Закрыть просмотр',exitPreview,document.body)
 document.body.lastElementChild.id='exit'
}
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&playing&&!gameKey)exitPreview()})
async function init(){
 if(gameKey){
 document.body.className='play';scene.textContent='Загрузка…'
 try{
 g=await loadPublished(gameKey)
 if(!g){scene.textContent='Игра снята с публикации';return}
 await prepareFonts()
 document.title=g.name;muted=g.mute;play()
 }catch{
  scene.textContent='Не удалось открыть игру. '
  action('Повторить загрузку',()=>location.reload(),scene)
 }
 return
 }
 let req=indexedDB.open('memory-builder',1)
 req.onupgradeneeded=()=>req.result.createObjectStore('games',{keyPath:'id'})
 req.onsuccess=async()=>{
 db=req.result
 let d=localStorage.memoryLast&&await transaction('get',localStorage.memoryLast)
 if(d)use(d);else create(fresh())
 }
 req.onerror=()=>alert('Хранилище браузера недоступно')
}
init()
