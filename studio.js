import {templates,layer,generators,effects,renderer,prepare,compile} from './engine.js'
import * as sound from './sound.js'
import {chooseFormat,encode} from './video.js'
const $=s=>document.querySelector(s)
const art=$('#art'),stage=$('#stage'),wave=$('#wave'),dialog=$('dialog')
const draw=renderer(art)
let project=structuredClone(templates[0]),selected=1,dirty=true,job,notice,dragged
const current=()=>project.layers[selected]
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const options=(items,value)=>Object.entries(items).map(([k,label])=>'<option value="'+escape(k)+'" '+(k===String(value)?'selected':'')+'>'+escape(label)+'</option>').join('')
const optionList=(items,value)=>options(Object.fromEntries(items.map(x=>[x,x])),value)
function message(text){
 clearTimeout(notice)
 $('#message').textContent=text
 notice=setTimeout(()=>$('#message').textContent='',3500)
}
function modal(title,html){
 $('#body').innerHTML='<h2>'+title+'</h2>'+html
 $('#close').textContent='Закрыть'
 if(!dialog.open)dialog.showModal()
 dialog.scrollTop=0
}
function download(blob,ext){
 const link=document.createElement('a')
 link.href=URL.createObjectURL(blob)
 link.download=project.name+'.'+ext
 link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),60000)
}
function resize(){
 const k=Math.min((stage.clientWidth-34)/project.width,(stage.clientHeight-34)/project.height)
 art.style.width=project.width*k+'px'
 art.style.height=project.height*k+'px'
 const scale=Math.min(1,1100/Math.max(project.width,project.height))
 art.width=Math.round(project.width*scale)
 art.height=Math.round(project.height*scale)
 dirty=true
}
new ResizeObserver(resize).observe(stage)
$('#full').onclick=()=>document.fullscreenElement?document.exitFullscreen():stage.requestFullscreen()
const ratios={'9:16':[1080,1920],'16:9':[1920,1080],'1:1':[1080,1080],'4:5':[1080,1350]}
function syncRatio(){
 $('#ratio').value=Object.keys(ratios).find(k=>ratios[k][0]===project.width&&ratios[k][1]===project.height)||'Свой размер'
}
$('#ratio').onchange=e=>{
 const size=ratios[e.target.value]
 if(size){
  ;[project.width,project.height]=size
  resize()
  return
 }
 syncRatio()
 modal('Размер холста','<label>Ширина, px<input id="w" type="number" step="2" min="2" value="'+project.width+'"></label><label>Высота, px<input id="h" type="number" step="2" min="2" value="'+project.height+'"></label><button type="button" class="hot" id="apply">Применить</button>')
 $('#apply').onclick=()=>{
  if(!$('form').reportValidity())return
  const w=+$('#w').value,h=+$('#h').value
  if(!w||!h||w*h>33554432||Math.max(w,h)>16384)return alert('Укажите чётные размеры до 16 384 px и до 32 Мп.')
  project.width=w
  project.height=h
  resize()
  syncRatio()
  dialog.close()
 }
}
function refresh(){
 dirty=true
 $('#name').value=project.name
 $('#layers').replaceChildren()
 $('#nodes').innerHTML='<p>Перетащите эффект на другой слой или перед другим эффектом.</p>'
 project.layers.forEach((l,i)=>{
  const row=document.createElement('div')
  row.className='layer'+(i===selected?' selected':'')
  row.innerHTML='<i></i><span>'+escape(l.kind==='type'?l.text:generators[l.kind])+'</span><button title="Показать или скрыть">'+(l.hidden?'○':'◉')+'</button><button title="Выше">↑</button><button title="Ниже">↓</button>'
  row.querySelector('i').style.background=l.color
  row.onclick=e=>{
   const action=[...row.querySelectorAll('button')].indexOf(e.target)
   selected=i
   if(action===0)l.hidden=!l.hidden
   if(action>0){
    const to=i+(action===1?1:-1)
    if(project.layers[to]){
     project.layers.splice(i,1)
     project.layers.splice(to,0,l)
     selected=to
    }
   }
   refresh()
  }
  $('#layers').prepend(row)
  const chain=document.createElement('div')
  chain.className='nodeRow'
  function node(label,fx){
   const b=document.createElement('button')
   b.textContent=label
   if(i===selected)b.className='selected'
   if(fx){
    b.draggable=true
    b.ondragstart=()=>dragged={l,fx}
    b.ondragend=()=>dragged=null
   }
   b.onclick=()=>{selected=i;refresh();if(fx)$('#effects').scrollIntoView({block:'nearest'})}
   b.ondragover=e=>e.preventDefault()
   b.ondrop=e=>{
    e.preventDefault()
    if(!dragged||dragged.fx===fx)return
    dragged.l.fx.splice(dragged.l.fx.indexOf(dragged.fx),1)
    l.fx.splice(fx?l.fx.indexOf(fx):l.fx.length,0,dragged.fx)
    dragged=null
    selected=i
    refresh()
   }
   chain.append(b,' → ')
  }
  const input=document.createElement('button')
  input.textContent=['Без сигнала','Бас','Громкость','Верхи'][l.band]
  input.onclick=()=>choose('Входной сигнал',['Выкл.','Бас','Громкость','Верхи'],key=>{
   selected=i
   l.band=Number(key)
   refresh()
  })
  chain.append(input,' → ')
  node(generators[l.kind])
  l.fx.forEach(f=>node(f.name,f))
  const plus=document.createElement('button')
  plus.textContent='+ Эффект'
  plus.onclick=()=>{selected=i;refresh();$('#addFx').click()}
  chain.append(plus,' → Холст')
  $('#nodes').prepend(chain)
 })
 controls()
}
function controls(){
 const l=current()
 const panel=$('#controls')
 panel.innerHTML='<section><h2>Композиция</h2><label>Фон<input id="bg" type="color" value="'+escape(project.bg||'#070708')+'"></label></section>'
 $('#bg').oninput=e=>{project.bg=e.target.value;dirty=true}
 if(!l)return
 const knobNames={power:'Сила',speed:'Скорость',response:'Отклик'}
 const block=document.createElement('section')
 const range=(key,title,max,min=0)=>'<label>'+title+' <output>'+l[key]+'</output><input type="range" min="'+min+'" max="'+max+'" data-key="'+key+'" value="'+l[key]+'"></label>'
 const select=(key,title,values)=>'<label>'+title+'<select data-key="'+key+'">'+options(values,l[key])+'</select></label>'
 block.innerHTML='<h2>'+generators[l.kind]+'<button id="copy">Копия</button><button id="remove">Удалить</button></h2>'+
 '<div class="metal"><h2>ФАЗА <span class="grill"></span></h2><div class="dials"></div></div>'+
 (l.kind==='type'?'<label>Надпись<input data-key="text" value="'+escape(l.text)+'"></label>':'')+
 (l.kind==='shader'?'<textarea id="code" aria-label="GLSL">'+escape(l.code)+'</textarea><button id="compile">Применить GLSL</button><p id="errors"></p>':'')+
 '<div class="row"><label>Цвет<input data-key="color" type="color" value="'+l.color+'"></label>'+select('blend','Смешивание',{'source-over':'Обычное',screen:'Экран',multiply:'Умножение',lighter:'Сложение',difference:'Разница'})+'</div>'+
 '<div class="row">'+select('band','Сигнал',['Выкл.','Бас','Громкость','Верхи'])+select('target','Управляет',{power:'Силой',angle:'Углом',scale:'Масштабом',opacity:'Яркостью'})+'</div>'+
 '<div class="row">'+range('scale','Размер',300,1)+range('angle','Угол',180,-180)+'</div><div class="row">'+range('x','X',100)+range('y','Y',100)+'</div>'+range('opacity','Непрозрачность',100)
 panel.prepend(block)
 if($('#compile'))$('#compile').onclick=()=>{
  try{compile($('#code').value);l.code=$('#code').value;dirty=true;$('#errors').textContent='Готово'}
  catch(e){$('#errors').textContent=e.message}
 }
 $('#copy').onclick=()=>{project.layers.splice(++selected,0,structuredClone(l));refresh()}
 $('#remove').onclick=()=>{project.layers.splice(selected,1);selected=Math.max(0,selected-1);refresh()}
 block.querySelectorAll('[data-key]').forEach(input=>{
  const key=input.dataset.key
  input.oninput=()=>{
   l[key]=typeof l[key]==='number'?Number(input.value):input.value
   if(input.type==='range')input.previousElementSibling.value=input.value
   dirty=true
  }
  if(key==='text'||key==='color')input.onchange=()=>{
   const row=$('#layers').children[project.layers.length-1-selected]
   if(key==='text')row.querySelector('span').textContent=l.text
   else row.querySelector('i').style.background=l.color
  }
 })
 for(const [key,title] of Object.entries(knobNames)){
  const box=document.createElement('div')
  box.innerHTML='<div class="dial" tabindex="0" role="slider" aria-label="'+title+'" aria-valuemin="0" aria-valuemax="100"><i></i></div>'+title+'<output></output>'
  $('.dials').append(box)
  const dial=box.firstChild
  function set(v){
   l[key]=Math.max(0,Math.min(100,Math.round(v)))
   dial.style.setProperty('--angle',l[key]*2.4-120+'deg')
   dial.setAttribute('aria-valuenow',l[key])
   box.lastChild.value=l[key]
   dirty=true
  }
  set(l[key])
  dial.onpointerdown=e=>{
   dial.setPointerCapture(e.pointerId)
   const start=l[key]
   dial.onpointermove=p=>{if(dial.hasPointerCapture(p.pointerId))set(start+e.clientY-p.clientY+p.clientX-e.clientX)}
  }
  dial.onkeydown=e=>{
   if(e.key.startsWith('Arrow')){
    e.preventDefault()
    set(l[key]+(['ArrowUp','ArrowRight'].includes(e.key)?1:-1))
   }
  }
 }
 const fx=document.createElement('section')
 fx.id='effects'
 fx.innerHTML='<h2>Эффекты<button id="addFx">+ Эффект</button></h2>'
 block.after(fx)
 $('#addFx').onclick=()=>choose('Эффект',Object.fromEntries(effects.map(x=>[x,x])),name=>{l.fx.push({name,value:45});refresh()})
 l.fx.forEach((f,i)=>{
  const item=document.createElement('div')
  item.innerHTML='<div class="row"><span>'+f.name+'</span><button title="Включить или выключить">'+(f.off?'○':'◉')+'</button><button title="Раньше">↑</button><button title="Убрать">×</button></div><label><input aria-label="'+f.name+'" type="range" value="'+f.value+'"></label>'
  item.querySelector('input').oninput=e=>{f.value=+e.target.value;dirty=true}
  const [toggle,up,remove]=item.querySelectorAll('button')
  toggle.onclick=()=>{f.off=!f.off;refresh()}
  up.disabled=!i
  up.onclick=()=>{l.fx.splice(i,1);l.fx.splice(i-1,0,f);refresh()}
  remove.onclick=()=>{l.fx.splice(i,1);refresh()}
  fx.append(item)
 })
}
function choose(title,items,action){
 modal(title,'')
 for(const [key,label] of Object.entries(items)){
  const button=document.createElement('button')
  button.type='button'
  button.textContent=label
  button.onclick=()=>{dialog.close();action(key)}
  $('#body').append(button)
 }
}
async function add(l){
 try{
  await prepare({layers:[l]})
  selected=project.layers.push(l)-1
  refresh()
 }catch(e){message(e.message)}
}
$('#add').onclick=()=>choose('Добавить слой',generators,kind=>{
 if(kind==='image')$('#photo').click()
 else add(layer(kind))
})
$('#photo').onchange=e=>{
 const reader=new FileReader()
 reader.onload=()=>add(layer('image','#ffffff',{src:reader.result}))
 reader.readAsDataURL(e.target.files[0])
 e.target.value=''
}
$('#name').oninput=e=>project.name=e.target.value
$('#graph').onclick=()=>toggleGraph(true)
$('#view').onclick=()=>toggleGraph(false)
function toggleGraph(show){
 $('#nodes').hidden=!show
 $('#view').classList.toggle('active',!show)
 $('#graph').classList.toggle('active',show)
}
art.onpointerdown=e=>{
 const l=current()
 if(!l)return
 const {x,y}=l
 art.setPointerCapture(e.pointerId)
 art.onpointermove=p=>{
  if(!art.hasPointerCapture(p.pointerId))return
  l.x=Math.max(0,Math.min(100,Math.round(x+100*(p.clientX-e.clientX)/art.clientWidth)))
  l.y=Math.max(0,Math.min(100,Math.round(y+100*(p.clientY-e.clientY)/art.clientHeight)))
  dirty=true
 }
 art.onlostpointercapture=controls
}
function openProject(p,index=-1){
 project=structuredClone(p)
 selected=project.layers.length>1?1:0
 document.querySelectorAll('#templates button').forEach((b,i)=>b.classList.toggle('selected',i===index))
 syncRatio()
 resize()
 refresh()
 toggleGraph(false)
}
$('#new').onclick=()=>openProject({name:'Новый макет',width:project.width,height:project.height,layers:[]})
templates.forEach((p,i)=>{
 const b=document.createElement('button')
 const preview=document.createElement('canvas')
 preview.width=300
 preview.height=194
 renderer(preview)({...p,layers:p.layers.slice(0,2)},0)
 b.append(preview,p.name)
 b.onclick=()=>openProject(p,i)
 $('#templates').append(b)
})
openProject(project,0)
const db=new Promise((resolve,reject)=>{
 const request=indexedDB.open('faza-studio',1)
 request.onupgradeneeded=()=>request.result.createObjectStore('projects')
 request.onsuccess=()=>resolve(request.result)
 request.onerror=()=>reject(request.error)
})
async function store(method,...args){
 const database=await db
 return new Promise((resolve,reject)=>{
  const transaction=database.transaction('projects','readwrite')
  const result=transaction.objectStore('projects')[method](...args)
  transaction.oncomplete=()=>resolve(result.result)
  transaction.onabort=()=>reject(transaction.error)
 })
}
$('#save').onclick=()=>{
 modal('Сохранить макет','<label>Название<input id="title" maxlength="60" value="'+escape(project.name)+'"></label><p>Слои, изображения и эффекты сохраняются без аудиофайла.</p><button type="button" class="hot" id="local">Сохранить на устройстве</button><button type="button" id="file">Скачать JSON</button>')
 $('#local').onclick=async()=>{
  try{
   const name=$('#title').value.trim()||'Макет'
   if(await store('count',name)&&!confirm('Заменить сохранённый макет?'))return
   await store('put',{...project,name},name)
   $('#name').value=project.name=name
   dialog.close()
   message('Макет сохранён')
  }catch{alert('Не удалось сохранить. Скачайте JSON.')}
 }
 $('#file').onclick=()=>{
  project.name=$('#name').value=$('#title').value||'Макет'
  download(new Blob([JSON.stringify(project)],{type:'application/json'}),'json')
  dialog.close()
 }
}
$('#projects').onclick=async()=>{
 modal('Мои макеты','<button type="button" id="import">Импорт JSON</button>')
 $('#import').onclick=()=>$('#json').click()
 try{
  const keys=await store('getAllKeys')
  for(const name of keys){
   const b=document.createElement('button')
   b.textContent=name
   b.type='button'
   b.onclick=async()=>restore(await store('get',name))
   $('#body').append(b)
  }
 }catch{alert('Локальные макеты недоступны')}
}
async function restore(p){
 try{
  if(!Array.isArray(p.layers)||typeof p.name!=='string'||![p.width,p.height].every(n=>Number.isInteger(n)&&n>=2&&n<=16384)||p.width*p.height>33554432)throw Error()
  for(const l of p.layers){
   if(!Object.hasOwn(generators,l.kind)||!/^#[a-f0-9]{6}$/i.test(l.color)||!Array.isArray(l.fx)||l.fx.some(f=>!effects.includes(f.name)||!Number.isFinite(f.value)))throw Error()
   if(l.kind==='image'&&!/^data:image\//.test(l.src))throw Error()
   for(const k of ['power','speed','response','band','x','y','opacity','scale','angle'])if(!Number.isFinite(l[k]))throw Error()
  }
  await prepare(p)
  openProject(p)
  dialog.close()
 }catch{alert('Не удалось открыть макет. Проверьте формат и поддержку шейдеров.')}
}
$('#json').onchange=async e=>{
 try{await restore(JSON.parse(await e.target.files[0].text()))}
 catch{alert('Ошибка чтения JSON')}
 e.target.value=''
}
const clock=t=>[Math.floor(t/60),Math.floor(t%60)].map(n=>String(n).padStart(2,'0')).join(':')
let loading=0
async function load(file){
 const request=++loading
 $('#mute').disabled=$('#play').disabled=true
 $('#export').disabled=true
 $('#track').textContent='Загрузка…'
 try{
  if(!await sound.load(file))return
  $('#track').textContent=file?.name||'После света.wav'
  $('#mute').textContent='Без музыки'
 }catch{
  if(request!==loading)return
  $('#track').textContent='Ошибка загрузки'
  if(!sound.track())sound.setSilent(true)
 }finally{
  dirty=true
  if(request===loading)$('#export').disabled=$('#mute').disabled=$('#play').disabled=false
 }
}
load()
$('#upload').onclick=()=>$('#music').click()
$('#music').onchange=e=>{if(e.target.files[0])load(e.target.files[0]);e.target.value=''}
$('#mute').onclick=()=>{
 if(sound.silent){
  if(!sound.hasAudio()){ $('#music').click(); return }
  sound.setSilent(false)
  $('#mute').textContent='Без музыки'
 }else{
  modal('Без музыки','<label>Длительность, с<input type="number" min=".1" step="any" id="duration" value="15" required></label><button type="button" class="hot" id="silent">Применить</button>')
  $('#silent').onclick=()=>{
   if(!$('form').reportValidity())return
   sound.setSilent(true,+$('#duration').value)
   $('#mute').textContent='Вернуть звук'
   dialog.close()
   dirty=true
  }
 }
 dirty=true
}
$('#play').onclick=()=>sound.playing()?sound.pause():sound.play()
wave.onpointerdown=e=>{
 wave.setPointerCapture(e.pointerId)
 sound.seek(e.offsetX/wave.clientWidth*sound.length)
}
wave.onpointermove=e=>{if(wave.hasPointerCapture(e.pointerId))sound.seek(e.offsetX/wave.clientWidth*sound.length)}
wave.onkeydown=e=>{
 if(e.key==='ArrowRight'||e.key==='ArrowLeft')sound.seek(sound.position()+(e.key==='ArrowRight'?1:-1))
}
let previous=-1
function frame(){
 const t=sound.position()
 if(!job&&(dirty||previous!==t||$('#play').textContent!==(sound.playing()?'Ⅱ':'▶'))){
  dirty=false
  previous=t
  draw(project,t,sound.spectrum(t))
  sound.waveform(wave)
  $('time').textContent=clock(t)+' / '+clock(Math.round(sound.length))
  $('#play').textContent=sound.playing()?'Ⅱ':'▶'
  $('#play').setAttribute('aria-label',sound.playing()?'Пауза':'Воспроизвести')
 }
 requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
dialog.onclose=()=>job?.abort()
$('#export').onclick=()=>{
 if(job)return
 sound.pause()
 const sizes={original:'Холст · '+project.width+' × '+project.height}
 const dimensions={original:[project.width,project.height]}
 for(const side of [720,1080,1440,2160]){
  const scale=side/Math.min(project.width,project.height)
  const size=[project.width,project.height].map(n=>2*Math.round(n*scale/2))
  dimensions[side]=size
  sizes[side]=(side===2160?'4K · ':'')+size.join(' × ')
 }
 modal('Экспорт','<label>Размер<select id="resolution">'+options(sizes,2160)+'</select></label><label>Кадров в секунду<select id="fps">'+optionList([24,25,30,60],60)+'</select></label><div class="row"><label>Начало, с<input id="start" type="number" min="0" step="any" value="0"></label><label>Конец, с<input id="end" type="number" min="0" step="any" value="'+sound.length.toFixed(3)+'"></label></div><p id="info"></p><button type="button" class="hot" id="video" disabled>Скачать видео</button><button type="button" id="png">Скачать PNG</button>')
 const video=$('#video'),info=$('#info')
 let format,duration,from,id=0
 async function update(){
  const token=++id
  video.disabled=true
  const [w,h]=dimensions[$('#resolution').value]
  const fps=+$('#fps').value
  from=+$('#start').value
  const end=+$('#end').value
  duration=Math.min(end,sound.length)-from
  if(duration<.001||from<0||end>sound.length+.001){
   info.textContent='Выберите фрагмент внутри '+sound.length.toFixed(2)+' с'
   return
  }
  if(w*h>33554432||Math.max(w,h)>16384){
   info.textContent='Слишком большой кадр. Выберите меньший размер.'
   return
  }
  const result=await chooseFormat(w,fps,h,!sound.silent)
  if(token!==id)return
  format=result
  video.disabled=!format
  info.textContent=format?format.ext.toUpperCase()+' · '+Math.ceil(duration*fps)+' кадров · '+duration.toFixed(2)+' с':'Видео недоступно при этих параметрах в браузере'
 }
 $('#body').querySelectorAll("input,select").forEach(c=>c.oninput=update)
 update()
 $('#png').onclick=()=>{
  const canvas=document.createElement('canvas')
  const [w,h]=dimensions[$('#resolution').value]
  if(w*h>33554432||Math.max(w,h)>16384)return alert('Уменьшите размер кадра')
  canvas.width=w
  canvas.height=h
  renderer(canvas)(project,sound.position(),sound.spectrum(sound.position()))
  canvas.toBlob(b=>b?download(b,'png'):alert('Ошибка PNG'))
 }
 video.onclick=async()=>{
  const canvas=document.createElement('canvas')
  canvas.width=format.video.width
  canvas.height=format.video.height
  const render=renderer(canvas)
  job=new AbortController()
  const controls=$('#body').querySelectorAll('input,select,button')
  controls.forEach(c=>c.disabled=true)
  $('#close').textContent='Отменить'
  let file
  try{
   if(duration>60&&window.showSaveFilePicker){
    const handle=await showSaveFilePicker({suggestedName:project.name+'.'+format.ext})
    file=await handle.createWritable()
   }
   const blob=await encode(format,sound.track(),from,canvas,(t,progress)=>{
    render(project,t+from,sound.spectrum(t+from))
    video.textContent='Подготовка · '+Math.floor(progress*100)+'%'
   },job.signal,duration,file)
   job.signal.throwIfAborted()
   if(file)await file.close()
   else download(blob,format.ext)
   info.textContent='Видео готово'
  }catch(e){
   if(file)await file.abort().catch(()=>{})
   if(e.name!=='AbortError')info.textContent='Ошибка экспорта. Попробуйте меньший размер кадра.'
  }finally{
   job=null
   controls.forEach(c=>c.disabled=false)
   video.textContent='Скачать видео'
   $('#close').textContent='Закрыть'
   canvas.width=0
  }
 }
}
