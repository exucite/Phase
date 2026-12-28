import {mobileLayout} from './src/mobile-shell.js'
import {mountTools} from './src/StudioTools.jsx'
import {mountMobileControls} from './src/mobile-controls.js'
import {initTheme} from './src/mobile-theme.js'
import {toolbar,layerIcons,inspectorIcons,effectIcons} from './src/icons.js'
import {quantize,tapTempo} from './src/tempo.js'
import {properties,easing} from './src/animation.js'
import {upsertKey,moveKey,deleteKey,setKeyEase,keyRange} from './src/keyframes.js'
import {mountCurveEditor} from './src/curve-editor.js'
import {seamDifference} from './src/loop.js'
import {migrate,history,canMask,uid,bands,targets,effectBlends,modulationParameters,modulationRanges,defaultModulation,maxControlEvents} from './src/project.js'
import {graph} from './src/graph.js'
import {pruneGraph,cloneLayer} from './src/node-graph.js'
import {captureGroup,instantiateGroup} from './src/group-presets.js'
import {registry} from './src/registry.js'
import {toolCollections,toolCatalog} from './src/tool-library.js'
import {threeKinds,isThreeKind,threeNumeric,threeMaterials,threeModifiers,threeCameras} from './src/three-model.js'
import {readModelFiles,readHdrFile} from './src/three-assets.js'
import {mountFrequencyPicker} from './src/audio-visuals.js'
import {release,trimTextures,disposeResources} from './engine.js'
import {templates,layer,generators,effects,renderer,prepare,compile} from './engine.js'
import * as sound from './sound.js'
import {chooseFormat,encode} from './video.js'
const $=s=>document.querySelector(s)
const art=$('#art'),stage=$('#stage'),wave=$('#wave'),dialog=$('dialog')
initTheme()
mountMobileControls()
toolbar()
const draw=renderer(art)
let project=structuredClone(templates[0]),selected=1,dirty=true,job,notice
const edits=history()
let autosave,simpleMode=false,recordingControls=false
const recordedKeys=new Set(),frequencyPickers=[]
const tempoOverride=p=>p.bpmMode==='auto'&&!sound.silent&&sound.rhythm?.bpm?undefined:p.bpm
const spectrumAt=t=>sound.spectrum(t,tempoOverride(project))
const updateTools=mountTools({
 travel,save,projects,exportProject,graph:toggleGraph,simple:toggleSimple,ratio:changeRatio,transform:toggleTransform,
 rename(name){project.name=name;updateTools({name})},
 async fullscreen(){
  const main=$('main')
  if(main.classList.contains('mobile-fullscreen')){main.classList.remove('mobile-fullscreen');return}
  try{
   if(document.fullscreenElement){await document.exitFullscreen();return}
   if(stage.requestFullscreen){await stage.requestFullscreen();return}
  }catch{}
  main.classList.add('mobile-fullscreen')
 },
 panel:selectPanel,volume:sound.setVolume,
 focus(focus){
  $('main').classList.toggle('focused',focus)
  updateTools({focus})
 },
 upload:()=>$('#music').click(),mute:toggleMute,play:togglePlay,
 start:()=>sound.seek(0),
 end(){sound.pause();sound.seek(sound.length)}
})
function selectPanel(panel){
 $('main').dataset.panel=panel
 updateTools({panel})
}
function commit(force=false){
 if(!edits.record(project)&&!force)return
 updateTools({undo:edits.undo,redo:edits.redo})
 clearTimeout(autosave)
 autosave=setTimeout(()=>store('put',project,0).catch(()=>message('Автосохранение недоступно')),350)
}
async function travel(forward){
 commit()
 const state=edits.step(forward)
 if(!state)return
 try{
  await prepare(state)
  const show=!$('#nodes').hidden,wasSimple=simpleMode
  openProject(state)
  commit(true)
  if(wasSimple)toggleSimple();else toggleGraph(show)
 }catch{release(project);edits.step(!forward);message('Не удалось восстановить историю')}
}
document.addEventListener('change',()=>commit())
document.addEventListener('pointerup',()=>commit())
document.addEventListener('keyup',()=>commit())
document.addEventListener('keydown',e=>{
 if(dialog.open||e.target.matches('input,textarea,select'))return
 if(recordingControls&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.repeat){
  if(e.code){recordedKeys.add(e.code);recordControl({type:'keyboard',key:e.code,down:true});e.preventDefault();return}
 }
 if(e.ctrlKey||e.metaKey){
  if(e.code==='KeyZ'||e.code==='KeyY'){e.preventDefault();travel(e.shiftKey||e.code==='KeyY')}
  if(e.code==='KeyK'){e.preventDefault();$('#add').click()}
  if(e.code==='KeyS'){e.preventDefault();save()}
 }else if(e.code==='Space'&&e.target===document.body){e.preventDefault();togglePlay()}
})
document.addEventListener('keyup',e=>{
 if(recordingControls&&recordedKeys.has(e.code)){recordedKeys.delete(e.code);recordControl({type:'keyboard',key:e.code,down:false})}
})
window.addEventListener('blur',()=>{if(recordingControls)for(const key of [...recordedKeys]){recordedKeys.delete(key);recordControl({type:'keyboard',key,down:false})}})
window.addEventListener('pagehide',event=>{
 if(event.persisted)return
 draw.dispose()
 updateGraph?.dispose()
 disposeResources()
})
window.addEventListener('faza-restore',()=>{dirty=true})
const current=()=>project.layers[selected]
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const options=(items,value)=>Object.entries(items).map(([k,label])=>'<option value="'+escape(k)+'" '+(k===String(value)?'selected':'')+'>'+escape(label)+'</option>').join('')
const optionList=(items,value)=>options(Object.fromEntries(items.map(x=>[x,x])),value)
function message(text){
 clearTimeout(notice)
 $('#message').textContent=text
 notice=setTimeout(()=>$('#message').textContent='',3500)
}
document.addEventListener('dragover',e=>{
 e.preventDefault()
 if(!job&&!dialog.open&&e.dataTransfer.types.includes('Files'))$('#dropHint').hidden=false
})
document.addEventListener('dragleave',e=>{
 if(!e.relatedTarget)$('#dropHint').hidden=true
})
document.addEventListener('drop',e=>{
 $('#dropHint').hidden=true
 e.preventDefault()
 if(job||dialog.open)return
 const file=e.dataTransfer.files[0]
 if(file&&(file.type.startsWith('audio/')||/\.(mp3|wav)$/i.test(file.name)))load(file)
 else if(file?.type.startsWith('image/')){
  const reader=new FileReader()
  reader.onload=()=>add(layer('image','#ffffff',{src:reader.result}))
  reader.readAsDataURL(file)
 }else message('Перетащите изображение или аудио')
})
function modal(title,html){
 $('#body').innerHTML='<h2 id="phaseDialogHeading" tabindex="-1">'+title+'</h2>'+html
 dialog.setAttribute('aria-labelledby','phaseDialogHeading')
 $('#close').textContent='Закрыть'
 const heading=$('#phaseDialogHeading')
 const phone=matchMedia('(max-width:950px)').matches
 if(phone)heading.setAttribute('autofocus','')
 if(!dialog.open)dialog.showModal()
 if(phone)heading.focus({preventScroll:true})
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
 const inset=mobileLayout()&&!transforming?16:34
 const k=Math.max(0,Math.min((stage.clientWidth-inset)/project.width,(stage.clientHeight-inset)/project.height))
 art.style.width=project.width*k+'px'
 art.style.height=project.height*k+'px'
 // Size only the editor preview to the phone display. Exports use separate canvases.
 const longest=Math.max(project.width,project.height)
 const pixels=matchMedia('(max-width:950px)').matches
  ? Math.min(1100,Math.max(360,Math.ceil(longest*k*devicePixelRatio)))
  : 1100
 const scale=Math.min(1,pixels/longest)
 const width=Math.round(project.width*scale),height=Math.round(project.height*scale)
 if(art.width!==width)art.width=width
 if(art.height!==height)art.height=height
 dirty=true
}
new ResizeObserver(resize).observe(stage)
const ratios={'9:16':[1080,1920],'16:9':[1920,1080],'1:1':[1080,1080],'4:5':[1080,1350]}
function syncRatio(){
 const ratio=Object.keys(ratios).find(k=>ratios[k][0]===project.width&&ratios[k][1]===project.height)||'Свой размер'
 updateTools({ratio})
}
function changeRatio(value){
 const size=ratios[value]
 if(size){
  ;[project.width,project.height]=size
  syncRatio()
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
  commit()
  syncRatio()
  dialog.close()
 }
}
const tempoToggle=$('#tempoToggle'),tempoPanel=$('#tempoPanel')
function showTempo(open){
 tempoPanel.hidden=!open
 tempoToggle.setAttribute('aria-expanded',String(open))
}
tempoToggle.onclick=()=>showTempo(tempoPanel.hidden)
document.addEventListener('pointerdown',e=>{
 if(!tempoPanel.hidden&&!$('#timeline').contains(e.target))showTempo(false)
})
document.addEventListener('focusin',e=>{
 if(!tempoPanel.hidden&&!$('#timeline').contains(e.target))showTempo(false)
})
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!tempoPanel.hidden){showTempo(false);tempoToggle.focus()}
})
const tap=tapTempo()
const snapped=t=>{const auto=project.bpmMode==='auto'&&!sound.silent&&sound.rhythm?.bpm;const phase=auto?sound.rhythm.phase:0;return Math.max(0,Math.min(sound.length,quantize(t-phase,auto?sound.rhythm.bpm:project.bpm||sound.tempo||120,project.snap)+phase))}
function syncTempo(){
 $('#bpm').value=project.bpmMode==='auto'&&!sound.silent&&sound.tempo?sound.tempo:project.bpm||sound.tempo||120
 $('#snap').value=project.snap||0
 $('#tempoToggle span').textContent=$('#bpm').value+' BPM'
 $('#markers').replaceChildren()
 for(const [i,t] of (project.markers||[]).entries()){
  const go=document.createElement('button'),remove=document.createElement('button')
  go.textContent=t+' с'
  go.onclick=()=>sound.seek(t)
  remove.textContent='×'
  remove.title='Убрать маркер '+t
  remove.onclick=()=>{project.markers.splice(i,1);refresh()}
  $('#markers').append(go,remove)
 }
 const result=sound.silent?null:sound.rhythm
 $('#rhythmSummary').textContent=result?.bpm?`Авто: ${result.bpm} BPM · уверенность ${Math.round(result.confidence*100)}% · атак: ${result.onsets.length}`:result?`Атаки: ${result.onsets.length} · темп не определён`:'Ручной темп / без музыки'
}
$('#mark').onclick=()=>{
 project.markers??=[]
 const t=+snapped(sound.position()).toFixed(3)
 if(!project.markers.includes(t))project.markers.push(t)
 project.markers.sort((a,b)=>a-b)
 refresh()
}
$('#bpm').onchange=e=>{
 if(e.target.reportValidity()&&e.target.value){project.bpm=+e.target.value;project.bpmMode='manual';dirty=true}
 syncTempo()
}
$('#snap').onchange=e=>project.snap=+e.target.value
$('#tap').onclick=()=>{
 const bpm=tap(performance.now())
 if(bpm){project.bpm=bpm;project.bpmMode='manual';dirty=true;syncTempo();commit()}
 else message('Нажмите ещё раз в ритм музыки')
}
$('#beatMarkers').onclick=()=>{
 const bpm=project.bpm||sound.tempo||120,step=60/bpm
 const source=(project.bpm&&project.bpmMode!=='auto')||sound.silent?Array.from({length:Math.min(10000,Math.floor(sound.length/step)+1)},(_,i)=>i*step):sound.rhythm?.beats||[]
 if(!source.length)return message('Нет определённых ударов. Выберите BPM вручную.')
 project.markers=[...new Set([...(project.markers||[]),...source.slice(0,10000).map(t=>+t.toFixed(3))])].sort((a,b)=>a-b);refresh()
}
$('#onsetMarkers').onclick=()=>{
 const onsets=sound.silent?[]:sound.rhythm?.onsets||[]
 if(!onsets.length)return message('Атаки не найдены')
 project.markers=[...new Set([...(project.markers||[]),...onsets.slice(0,10000).map(t=>+t.toFixed(3))])].sort((a,b)=>a-b);refresh()
}
$('#estimate').onclick=()=>{
 if(!sound.tempo||sound.silent)return message('Не удалось определить темп. Нажмите «Настучать»')
 project.bpm=sound.tempo
 project.bpmMode='auto';dirty=true
 syncTempo()
 commit()
}
function syncLoop(){
 const stored=project.loop
 const effective=sound.setLoop(stored||{enabled:false})
 const start=stored?.start??0,end=stored?.end??sound.length,blend=stored?.blend??Math.min(.25,(end-start)/2)
 $('#loopEnabled').checked=!!stored?.enabled
 $('#loopStart').value=start;$('#loopEnd').value=end;$('#loopBlend').value=blend
 $('#loopStart').max=sound.length;$('#loopEnd').max=sound.length;$('#loopBlend').max=Math.max(0,(end-start)/2)
 const region=$('#loopRegion');region.hidden=!effective.enabled
 if(effective.enabled){region.style.left=100*effective.start/sound.length+'%';region.style.width=100*(effective.end-effective.start)/sound.length+'%'}
 $('#loopStatus').textContent=effective.enabled?`Цикл ${effective.start.toFixed(2)}–${effective.end.toFixed(2)} с · переход ${effective.blend.toFixed(2)} с${effective.end!==end?' (длина трека ограничивает диапазон)':''}`:stored?.enabled?'Диапазон вне текущего трека; выберите другой фрагмент.':'Цикл выключен. Переход сглаживает только изображение.'
}
function renderScene(p){
 if(!p.loop?.enabled)return p
 const effective=sound.getLoop()
 return {...p,loop:effective}
}
$('#loopSetStart').onclick=()=>{$('#loopStart').value=+sound.position().toFixed(3)}
$('#loopSetEnd').onclick=()=>{$('#loopEnd').value=+sound.position().toFixed(3)}
$('#loopApply').onclick=()=>{
 const start=+$('#loopStart').value,end=+$('#loopEnd').value,blend=+$('#loopBlend').value
 if(![start,end,blend].every(Number.isFinite)||start<0||end>sound.length+.0001||end<=start||blend<0||blend>(end-start)/2)return message('Проверьте диапазон: переход не длиннее половины цикла')
 project.loop={enabled:$('#loopEnabled').checked,start,end,blend};dirty=true;syncLoop();commit();paintGraph()
}
$('#loopCheck').onclick=()=>{
 const loop=sound.getLoop();if(!loop.enabled)return message('Сначала включите и примените цикл')
 const canvas=document.createElement('canvas');canvas.width=160;canvas.height=90
 const render=renderer(canvas),context=canvas.getContext('2d'),scene=renderScene(project)
 try{
  const sample=time=>{render(scene,time,spectrumAt(time),spectrumAt);return context.getImageData(0,0,canvas.width,canvas.height)}
  const first=sample(loop.start),last=sample(Math.max(loop.start,loop.end-1/60)),wrap=sample(loop.end)
  const seam=seamDifference(last,first),boundary=seamDifference(wrap,first)
  $('#loopStatus').textContent=`Стык 60 FPS: средняя разница ${(seam.mean*100).toFixed(2)}%. Кадр на границе: ${(boundary.mean*100).toFixed(2)}%. Визуальный переход; аудиошов зависит от фрагмента.`
 }catch(error){message(error.message)}finally{render.dispose();trimTextures()}
}
function refresh(){
 pruneGraph(project)
 renderLane()
 syncTempo()
 syncLoop()
 for(const el of document.querySelectorAll('#templates button'))el.classList.toggle('selected',el.textContent===project.name)
 dirty=true
 updateTools({name:project.name})
 $('#layers').replaceChildren()
 release(project)
 project.layers.forEach((l,i)=>{
  const row=document.createElement('div')
  row.className='layer'+(i===selected?' selected':'')
  row.innerHTML='<i></i><span>'+escape(l.kind==='type'?l.text:generators[l.kind])+'</span><button title="Показать или скрыть">'+(l.hidden?'○':'◉')+'</button><button title="Выше">↑</button><button title="Ниже">↓</button>'
  row.querySelector('i').style.color=l.color
  layerIcons(row,l.hidden,l.kind)
  row.classList.toggle('muted',!!l.hidden)
  const [,up,down]=row.querySelectorAll('button')
  up.disabled=i===project.layers.length-1
  down.disabled=i===0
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
   if(action<0)selectPanel('settings')
  }
  $('#layers').prepend(row)
  row.tabIndex=0
  row.onkeydown=e=>{if(e.target===row&&e.key==='Enter')row.click()}
 })
 controls()
 if(simpleMode)paintSimple()
 paintGraph()
 commit()
}
let updateGraph
function paintGraph(){
 updateGraph?.dispose()
 if($('#nodes').hidden){
  updateGraph=null
  $('#nodes').onscroll=null
  $('#nodes').replaceChildren()
  return
 }
 updateGraph=graph($('#nodes'),project,selected,refresh,i=>{selected=i;refresh()},message,sound.position(),spectrumAt(sound.position()),spectrumAt,{addLayer:addGraphLayer,addEffect:addGraphEffect,duplicateGroup,saveGroup,insertGroup,renderProject:renderScene})
}
let expanded=false
let parameter='scale',curve='Linear',modParameter='power',animationTarget='layer',selectedAnimationKey=null,curveEditor
const effectTracks={value:'Интенсивность',mix:'Смешивание',response:'Реакция на звук'}
const openEffectOptions=new Set()
const sourceNames={band:'Частотная полоса',range:'Произвольная полоса',beat:'Удар / доля',kick:'Бочка (эвристика)',snare:'Малый барабан (эвристика)',hihat:'Хай-хэт (эвристика)',sine:'Синус',triangle:'Треугольник',saw:'Пила',random:'Случайные шаги',noise:'Плавный шум',timer:'Таймер',pointer:'Курсор (запись)',keyboard:'Клавиатура (запись)'}
function disposeFrequencyPickers(){for(const picker of frequencyPickers.splice(0))picker.dispose()}
function recordControl(event){
 const events=project.controlEvents??=[]
 if(events.length>=maxControlEvents){recordingControls=false;recordedKeys.clear();commit();controls();return message('Лимит записанных событий достигнут')}
 const time=+sound.position().toFixed(3),last=events.at(-1)
 if(event.type==='pointer'&&last?.type==='pointer'&&last.time===time){Object.assign(last,event);dirty=true;return}
 const item={time,...event}
 if(!last||last.time<=time)events.push(item);else{let at=events.findIndex(x=>x.time>time);events.splice(at,0,item)}
 dirty=true
}
function stopRecording(){if(recordingControls){for(const key of recordedKeys)recordControl({type:'keyboard',key,down:false});recordedKeys.clear();recordingControls=false;commit()}}
function editModulation(container,config,prefix,param,onRemove){
 const card=document.createElement('div');card.className='modulation-card';container.append(card)
 const title=document.createElement('div');title.className='row';const name=document.createElement('strong');name.textContent=modulationParameters[param]||'Интенсивность';title.append(name);const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.setAttribute('aria-label','Удалить модуляцию '+name.textContent);remove.onclick=onRemove;title.append(remove);card.append(title)
 function field(label,control){const wrap=document.createElement('label');wrap.textContent=label;wrap.append(control);card.append(wrap);return control}
 const change=()=>{dirty=true;commit()}
 function select(key,label,values,rebuild=false){const input=document.createElement('select');input.id=prefix+'-'+key;input.setAttribute('aria-label',label+' '+name.textContent);for(const [v,n] of Object.entries(values))input.add(new Option(n,v,false,String(config[key])===v));input.onchange=()=>{config[key]=typeof config[key]==='number'?+input.value:input.value;change();if(rebuild)controls()};return field(label,input)}
 function number(key,label,min,max,step=1){const input=document.createElement('input');input.type='number';input.id=prefix+'-'+key;input.setAttribute('aria-label',label+' '+name.textContent);input.min=min;input.max=max;input.step=step;input.value=config[key];input.onchange=()=>{let value=Number(input.value);if(!Number.isFinite(value))value=config[key];value=Math.max(min,Math.min(max,value));if(key==='min')value=Math.min(value,config.max);if(key==='max')value=Math.max(value,config.min);if(key==='low')value=Math.min(value,config.high-1);if(key==='high')value=Math.max(value,config.low+1);config[key]=value;input.value=value;change()};return field(label,input)}
 select('source','Источник',sourceNames,true)
 if(config.source==='band')select('band','Полоса',Object.fromEntries(bands.slice(1).map((text,i)=>[i+1,text])))
 if(config.source==='range'){
  const nyquist=Math.min(24000,(sound.audioInfo().sampleRate||48000)/2)
  const low=number('low','От, Гц',0,nyquist-1),high=number('high','До, Гц',1,nyquist)
  const picker=document.createElement('div');picker.id=prefix+'-picker';card.append(picker)
  const visual=mountFrequencyPicker(picker,{featuresAt:t=>spectrumAt(t).features,position:sound.position,low:config.low,high:config.high,onChange:(a,b)=>{config.low=Math.max(0,Math.min(nyquist-1,a));config.high=Math.max(config.low+1,Math.min(nyquist,b));low.value=config.low;high.value=config.high;change()}})
  frequencyPickers.push(visual);visual.update()
  for(const input of [low,high])input.addEventListener('change',()=>{visual.update({low:config.low,high:config.high})})
 }
 if(config.source==='beat')select('division','Деление',{'2':'1/2','4':'1/4','8':'1/8','16':'1/16'})
 if(['sine','triangle','saw','random','noise','timer'].includes(config.source))number('rate','Скорость, Гц',.001,100,.001)
 if(config.source==='pointer')select('axis','Ось',{x:'X',y:'Y'})
 if(config.source==='keyboard'){const input=document.createElement('input');input.id=prefix+'-key';input.value=config.key;input.maxLength=64;input.onchange=()=>{config.key=input.value.trim()||'Space';input.value=config.key;change()};field('Код клавиши (Space, KeyA...)',input)}
 number('sensitivity','Чувствительность, %',0,100);number('attack','Атака, мс',0,60000);number('release','Затухание, мс',0,60000);number('smoothing','Сглаживание, %',0,100)
 const [min,max]=modulationRanges[param];number('min','Минимум',min,max,.01);number('max','Максимум',min,max,.01)
 const invert=document.createElement('input');invert.id=prefix+'-invert';invert.type='checkbox';invert.checked=config.invert;invert.onchange=()=>{config.invert=invert.checked;change()};field('Инверсия',invert)
}
function audioModulations(panel,l){
 const params=Object.fromEntries(Object.entries(modulationParameters).filter(([id])=>!Object.hasOwn(threeNumeric,id)||isThreeKind(l.kind)));if(!Object.hasOwn(params,modParameter))modParameter='power'
 const section=document.createElement('section');section.id='audioModulations';section.innerHTML='<h2>Модуляция</h2><p>Привяжите параметр к звуку или источнику без музыки.</p><label>Параметр<select id="modParameter">'+options(params,modParameter)+'</select></label><button id="addModulation" type="button">+ Модуляция</button>'
 panel.append(section);section.querySelector('#modParameter').onchange=e=>{modParameter=e.target.value}
 section.querySelector('#addModulation').onclick=()=>{l.modulations??={};l.modulations[modParameter]??=defaultModulation(modParameter);refresh()}
 for(const [key,config] of Object.entries(l.modulations||{}))editModulation(section,config,'mod-'+key,key,()=>{delete l.modulations[key];refresh()})
 const record=document.createElement('button');record.id='recordControls';record.type='button';record.textContent=recordingControls?'Остановить запись управления':'Записать управление';record.setAttribute('aria-pressed',String(recordingControls));record.onclick=()=>{if(recordingControls)stopRecording();else{commit();recordingControls=true;recordedKeys.clear()}controls()};section.append(record)
 const clear=document.createElement('button');clear.id='clearControlEvents';clear.type='button';clear.textContent='Очистить события ('+(project.controlEvents?.length||0)+')';clear.onclick=()=>{stopRecording();commit();delete project.controlEvents;refresh()};section.append(clear)
}
const layerParameters=l=>Object.fromEntries(Object.entries(properties).filter(([id])=>!Object.hasOwn(threeNumeric,id)||isThreeKind(l.kind)))
function getAnimationTrack(l=current()){
 if(!l)return null
 let owner=animationTarget==='layer'?l:l.fx.find(f=>f.id===animationTarget)
 if(!owner){animationTarget='layer';owner=l}
 const params=owner===l?layerParameters(l):effectTracks
 if(!Object.hasOwn(params,parameter))parameter=owner===l?'scale':'value'
 const id=l.id+':'+animationTarget+':'+parameter
 const list=()=>owner===l?owner.keys?.[parameter]||[]:parameter==='value'?owner.keys||[]:owner.parameterKeys?.[parameter]||[]
 const make=()=>{if(owner===l){owner.keys??={};return owner.keys[parameter]??=[]}if(parameter==='value')return owner.keys??=[];owner.parameterKeys??={};return owner.parameterKeys[parameter]??=[]}
 return {id,owner,parameter,params,list,make,value:()=>owner[parameter]??(parameter==='mix'?100:0)}
}
function selectedKeyIndex(track){
 const keys=track.list()
 if(!keys.length)return -1
 if(selectedAnimationKey?.id===track.id){const i=keys.findIndex(k=>k.time===selectedAnimationKey.time);if(i>=0)return i}
 let best=0;for(let i=1;i<keys.length;i++)if(Math.abs(keys[i].time-sound.position())<Math.abs(keys[best].time-sound.position()))best=i
 return best
}
function selectAnimationKey(track,k,seek=true){
 selectedAnimationKey={id:track.id,time:k.time};curve=k.ease
 if(seek){sound.pause();sound.seek(k.time);track.owner[track.parameter]=k.value}
 refresh()
}
function addAnimationKey(){
 const track=getAnimationTrack();if(!track)return
 const time=+snapped(sound.position()).toFixed(3),value=track.value()
 if(!upsertKey(track.make(),{time,value,ease:curve},track.parameter))return message('Некорректное значение ключа')
 selectedAnimationKey={id:track.id,time};refresh()
}
function paintAnimation(section,l){
 const track=getAnimationTrack(l),choices={'layer':'Слой',...Object.fromEntries(l.fx.map((f,i)=>[f.id,(i+1)+' · '+f.name]))}
 section.innerHTML='<h2>Анимация</h2><label>Дорожка<select id="animationTarget">'+options(choices,animationTarget)+'</select></label><label>Параметр<select id="parameter">'+options(track.params,parameter)+'</select></label><label>Кривая нового ключа<select id="ease">'+optionList(Object.keys(easing),curve)+'</select></label><button id="key">Добавить ключ</button><div id="animationKeyList"></div><div id="keyEditor"></div>'
 $('#animationTarget').onchange=e=>{animationTarget=e.target.value;selectedAnimationKey=null;controls();renderLane()}
 $('#parameter').onchange=e=>{parameter=e.target.value;selectedAnimationKey=null;controls();renderLane()}
 $('#ease').onchange=e=>{curve=e.target.value}
 $('#key').onclick=addAnimationKey
 const keys=track.list(),index=selectedKeyIndex(track),list=$('#animationKeyList')
 for(const [i,k] of keys.entries()){
  const row=document.createElement('div');row.className='row animation-key-row'+(i===index?' key-row-selected':'');row.dataset.keyTime=k.time
  const go=document.createElement('button');go.type='button';go.dataset.keyAction='select';go.textContent=k.time+' с · '+k.value+' · '+k.ease;go.setAttribute('aria-pressed',String(i===index));go.onclick=()=>selectAnimationKey(track,k)
  const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.title='Удалить ключ';remove.dataset.keyAction='remove';remove.onclick=()=>{deleteKey(keys,i);selectedAnimationKey=null;refresh()};row.append(go,remove);list.append(row)
 }
 if(index<0){$('#keyEditor').textContent='Добавьте первый ключ, затем измените время и параметр.';return}
 const k=keys[index],editor=$('#keyEditor'),[min,max]=keyRange(track.parameter)
 selectedAnimationKey={id:track.id,time:k.time}
 editor.innerHTML='<div class="row"><label>Время, с<input id="keyTime" type="number" min="0" step="0.001" value="'+k.time+'"></label><label>Значение<input id="keyValue" type="number" min="'+min+'" max="'+max+'" step="any" value="'+k.value+'"></label></div><div class="row key-actions"><button id="keyApply" type="button">Применить ключ</button><button id="keyDelete" type="button">Удалить</button></div><div id="keyCurve"></div>'
 $('#keyApply').onclick=()=>{
  const time=+Number($('#keyTime').value).toFixed(3),value=Number($('#keyValue').value)
  if(!$('#keyTime').value||!$('#keyValue').value||!moveKey(keys,index,time,value,track.parameter)){message('Ключ не изменён: проверьте диапазон и занятое время');return}
  selectedAnimationKey={id:track.id,time};sound.pause();sound.seek(time);track.owner[track.parameter]=value;refresh()
 }
 $('#keyDelete').onclick=()=>{deleteKey(keys,index);selectedAnimationKey=null;refresh()}
 curveEditor=mountCurveEditor($('#keyCurve'),{key:k,next:keys[index+1],onChange:change=>{
  if(setKeyEase(keys,index,change.ease,change.bezier)){curve=change.ease;$('#ease').value=curve;dirty=true;commit();const row=list.children[index]?.querySelector('[data-key-action=select]');if(row)row.textContent=k.time+' с · '+k.value+' · '+change.ease;renderLane()}
 }})
}
const materialLabels={original:'Оригинальный материал',chrome:'Chrome',glass:'Glass',liquid:'Liquid Metal',holographic:'Holographic',wireframe:'Wireframe',neon:'Neon',matte:'Matte',iridescent:'Iridescent'}
const modifierLabels={none:'Нет',noise:'Noise Displacement',twist:'Twist',bend:'Bend',explode:'Explode',audio:'Audio Displacement',morph:'Morphing',subdivide:'Subdivision',vertex:'Vertex Animation'}
const threeRows=[['Объект',['detail','rotationX','rotationY','rotationZ']],['Материал',['roughness','metalness']],['Модификатор',['modifierAmount','modifierSpeed']],['Камера',['cameraDistance','cameraOrbit','cameraElevation','cameraFov','orbitSpeed','depthOfField','focusDistance']],['Освещение',['lightIntensity','pointIntensity','lightAngle']]]
const threeExpanded=new Set(['Объект','Материал','Модификатор','Камера','Освещение'])
function paintThreeControls(anchor,l){
 const section=document.createElement('section');section.id='threeControls';section.innerHTML='<h2>3D Studio</h2><p>Геометрия · материал · камера · свет</p>';anchor.after(section)
 function field(parent,label,input){const row=document.createElement('label');row.textContent=label;row.append(input);parent.append(row)}
 function picker(parent,key,label,items){const input=document.createElement('select');input.id='three-'+key;input.setAttribute('aria-label',label);for(const [v,title] of Object.entries(items))input.add(new Option(title,v,false,l[key]===v));input.onchange=()=>{l[key]=input.value;refresh()};field(parent,label,input)}
 function number(parent,key){const meta=threeNumeric[key];if(!meta)return;const [label,min,max,step]=meta;const input=document.createElement('input');input.type='range';input.min=min;input.max=max;input.step=step;input.value=l[key];input.id='three-'+key;input.setAttribute('aria-label',label);const row=document.createElement('label');row.textContent=label;const output=document.createElement('output');output.value=input.value;row.append(output,input);parent.append(row);input.oninput=()=>{l[key]=+input.value;output.value=input.value;dirty=true};input.onchange=()=>{commit();dirty=true;paintGraph()}}
 for(const [name,keys] of threeRows){
  const detail=document.createElement('details');detail.className='three-control-group';detail.open=threeExpanded.has(name);const summary=document.createElement('summary');summary.textContent=name;detail.append(summary);detail.ontoggle=()=>{if(detail.isConnected){if(detail.open)threeExpanded.add(name);else threeExpanded.delete(name)}};section.append(detail)
  if(name==='Объект'&&l.kind==='three-text'){const input=document.createElement('input');input.id='three-text';input.maxLength=80;input.value=l.text;input.setAttribute('aria-label','Текст 3D');input.oninput=()=>{l.text=input.value;dirty=true};input.onchange=refresh;field(detail,'Текст',input)}
  if(name==='Материал')picker(detail,'material','Материал 3D',Object.fromEntries(threeMaterials.filter(id=>id!=='original'||l.kind==='three-model').map(id=>[id,materialLabels[id]||id])))
  if(name==='Модификатор')picker(detail,'modifier','Модификатор 3D',Object.fromEntries(threeModifiers.map(id=>[id,modifierLabels[id]||id])))
  if(name==='Камера')picker(detail,'camera','Проекция камеры',Object.fromEntries(threeCameras.map(id=>[id,id==='perspective'?'Перспективная':'Ортографическая'])))
  for(const key of keys)number(detail,key)
  if(name==='Освещение'){
   const audio=document.createElement('input');audio.type='checkbox';audio.id='three-lightAudio';audio.checked=!!l.lightAudio;audio.onchange=()=>{l.lightAudio=audio.checked;dirty=true;commit()};field(detail,'Реакция света на аудиополосу',audio)
   const hdr=document.createElement('button');hdr.type='button';hdr.textContent='Импорт HDRI (.hdr)';hdr.id='three-hdri';hdr.onclick=()=>{hdrTarget=l.id;$('#hdriFile').click()};detail.append(hdr)
   if(l.hdri){const clear=document.createElement('button');clear.type='button';clear.textContent='Вернуть студийное окружение';clear.onclick=()=>{delete l.hdri;refresh()};detail.append(clear)}
  }
 }
}
function controls(){
 curveEditor?.dispose();curveEditor=null
 disposeFrequencyPickers()
 const l=current()
 const panel=$('#controls')
 panel.innerHTML='<section><h2>Композиция</h2><label>Фон<input id="bg" type="color" value="'+escape(project.bg||'#070708')+'"></label></section>'
 $('#bg').oninput=e=>{project.bg=e.target.value;dirty=true}
 if(!l)return
 const fill=input=>{
  const min=Number(input.min)
  input.style.setProperty('--fill',100*(Number(input.value)-min)/(Number(input.max||100)-min)+'%')
 }
 panel.oninput=e=>{if(e.target.type==='range')fill(e.target)}
 const knobNames=registry.get(l.kind).parameters
 const block=document.createElement('section')
 const range=(key,title,max,min=0)=>'<label>'+title+' <output>'+l[key]+'</output><input type="range" min="'+min+'" max="'+max+'" data-key="'+key+'" value="'+l[key]+'"></label>'
 const select=(key,title,values)=>'<label>'+title+'<select data-key="'+key+'">'+options(values,l[key])+'</select></label>'
 block.innerHTML='<h2>'+generators[l.kind]+'<button id="copy">Копия</button><button id="remove">Удалить</button></h2>'+
 '<div class="dials"></div>'+
 (l.kind==='type'?'<label>Надпись<input data-key="text" value="'+escape(l.text)+'"></label>':'')+
 (l.kind==='shader'?'<textarea id="code" aria-label="GLSL">'+escape(l.code)+'</textarea><button id="compile">Применить GLSL</button><p id="errors"></p>':'')+
 '<div class="row"><label>Цвет<input data-key="color" type="color" value="'+l.color+'"></label>'+select('blend','Смешивание',{'source-over':'Обычное',screen:'Экран',multiply:'Умножение',lighter:'Сложение',difference:'Разница'})+'</div>'+
 '<div class="reaction"><strong>Реакция на музыку</strong><div class="row">'+select('band','Сигнал',bands)+select('target','Управляет',targets)+'</div><div class="signal" aria-hidden="true"><i></i></div></div>'+
 '<div class="row">'+range('scale','Размер',300,1)+range('angle','Угол',180,-180)+'</div><div class="row">'+range('x','X',100)+range('y','Y',100)+'</div>'+range('opacity','Непрозрачность',100)
 const mask=document.createElement('label')
 mask.textContent='Альфа-маска'
 const pick=document.createElement('select')
 pick.add(new Option('Нет',''))
 project.layers.forEach((source,i)=>{
  if(canMask(project,l,source.id))pick.add(new Option((i+1)+' · '+generators[source.kind],source.id))
 })
 pick.value=l.mask||''
 pick.onchange=()=>{l.mask=pick.value;refresh()}
 mask.append(pick)
 const more=document.createElement('details')
 more.innerHTML='<summary>Положение и маска</summary>'
 more.open=expanded
 more.ontoggle=()=>{if(more.isConnected)expanded=more.open}
 more.append(...Array.from(block.children).slice(-3),mask)
 block.append(more)
 panel.prepend(block)
 if($('#compile'))$('#compile').onclick=()=>{
  try{compile($('#code').value);l.code=$('#code').value;release(project);commit();dirty=true;$('#errors').textContent='Готово'}
  catch(e){$('#errors').textContent=e.message}
 }
 $('#copy').onclick=()=>{project.layers.splice(++selected,0,cloneLayer(project,l.id));refresh()}
 $('#remove').onclick=()=>{project.layers.splice(selected,1);for(const other of project.layers)for(const fx of other.fx)if(fx.mapFrom===l.id)delete fx.mapFrom;for(const other of project.layers)for(const key of ['mask','numberFrom','audioFrom'])if(other[key]===l.id)delete other[key];selected=Math.max(0,selected-1);refresh()}
 block.querySelectorAll('[data-key]').forEach(input=>{
  const key=input.dataset.key
  input.oninput=()=>{
   if(key==='band')delete l.audioFrom
   l[key]=typeof l[key]==='number'?Number(input.value):input.value
   if(input.tagName==="SELECT")paintGraph()
   if(input.type==='range')input.previousElementSibling.value=input.value
   dirty=true
  }
  if(key==='text'||key==='color')input.onchange=()=>{
   const row=$('#layers').children[project.layers.length-1-selected]
   if(key==='text')row.querySelector('span').textContent=l.text
   else row.querySelector('i').style.color=l.color
  }
 })
 for(const [key,title] of Object.entries(knobNames)){
  const box=document.createElement('label')
  box.innerHTML=title+'<output></output><input type="range" class="dial" min="0" max="100">'
  $('.dials').append(box)
  const dial=box.querySelector('input')
  dial.value=l[key]
  dial.setAttribute('aria-label',title)
  const sync=()=>{
   dial.setAttribute('aria-valuenow',dial.value)
   box.querySelector('output').value=dial.value
  }
  sync()
  dial.oninput=()=>{
   if(key==='response')delete l.numberFrom
   l[key]=Number(dial.value)
   sync()
   dirty=true
  }
  dial.onchange=paintGraph
 }
 const fx=document.createElement('section')
 fx.id='effects'
 fx.innerHTML='<h2>Эффекты<button id="addFx">+ Эффект</button></h2>'
 block.after(fx)
 if(isThreeKind(l.kind))paintThreeControls(block,l)
 const keys=document.createElement('section')
 keys.id='animationInspector';fx.after(keys);paintAnimation(keys,l)
 inspectorIcons(panel)
 $('#addFx').onclick=()=>choose('Эффект',Object.fromEntries(effects.map(x=>[x,x])),addGraphEffect)
 l.fx.forEach((f,i)=>{
  const item=document.createElement('div')
  item.innerHTML='<div class="row"><span>'+f.name+'</span><button title="Включить или выключить">'+(f.off?'○':'◉')+'</button><button title="Раньше">↑</button><button title="Убрать">×</button></div><label><input aria-label="'+f.name+'" type="range" value="'+f.value+'"></label>'
  item.querySelector('input').oninput=e=>{f.value=+e.target.value;dirty=true}
  const [toggle,up,remove]=item.querySelectorAll('button')
  effectIcons(item,f.off)
  toggle.onclick=()=>{f.off=!f.off;refresh()}
  up.disabled=!i
  up.onclick=()=>{l.fx.splice(i,1);l.fx.splice(i-1,0,f);refresh()}
  remove.onclick=()=>{l.fx.splice(i,1);refresh()}
  const detail=document.createElement('details');detail.className='effect-options';detail.open=openEffectOptions.has(f.id);detail.ontoggle=()=>{if(detail.isConnected){if(detail.open)openEffectOptions.add(f.id);else openEffectOptions.delete(f.id)}}
  const summary=document.createElement('summary');summary.textContent='Смешивание, модуляция и ключи';detail.append(summary)
  const field=(title,control)=>{const label=document.createElement('label');label.textContent=title;label.append(control);detail.append(label)}
  const range=(key,title,fallback)=>{const input=document.createElement('input');input.type='range';input.min=0;input.max=100;input.value=f[key]??fallback;input.setAttribute('aria-label',title+' '+f.name);input.oninput=()=>{f[key]=+input.value;dirty=true};input.onchange=()=>commit();field(title,input)}
  range('mix','Смешивание',100)
  const blend=document.createElement('select');blend.setAttribute('aria-label','Режим смешивания '+f.name);effectBlends.forEach(mode=>blend.add(new Option(mode,mode,false,(f.blend??'source-over')===mode)));blend.onchange=()=>{f.blend=blend.value;dirty=true;commit()};field('Режим',blend)
  const mask=document.createElement('select');mask.setAttribute('aria-label','Маска эффекта '+f.name);mask.add(new Option('Нет',''));project.layers.forEach((source,j)=>mask.add(new Option((j+1)+' · '+generators[source.kind],source.id,false,source.id===f.maskFrom)));mask.value=f.maskFrom||'';mask.onchange=()=>{if(mask.value)f.maskFrom=mask.value;else delete f.maskFrom;dirty=true;commit()};field('Маска (исходный генератор)',mask)
  const band=document.createElement('select');band.setAttribute('aria-label','Сигнал эффекта '+f.name);bands.forEach((name,j)=>band.add(new Option(name,j,false,(f.band??0)===j)));band.onchange=()=>{f.band=+band.value;dirty=true;commit()};field('Сигнал',band)
  range('response','Реакция на звук',0)
  const key=document.createElement('button');key.type='button';key.textContent='+ Ключ интенсивности';key.onclick=()=>{animationTarget=f.id;parameter='value';selectedAnimationKey=null;addAnimationKey()};detail.append(key)
  const random=document.createElement('button');random.type='button';random.textContent='Случайная интенсивность';random.onclick=()=>{project.seed=(Math.imul(Number(project.seed)>>>0,1664525)+1013904223)>>>0;f.value=project.seed%101;refresh()};detail.append(random)
  const preset=document.createElement('button');preset.type='button';preset.textContent='Сохранить настройки';preset.onclick=()=>saveEffectPreset(f);detail.append(preset)
  if(f.modulation)editModulation(detail,f.modulation,'mod-fx-'+f.id,'strength',()=>{delete f.modulation;refresh()})
  else{const add=document.createElement('button');add.type='button';add.textContent='+ Расширенная модуляция';add.onclick=()=>{openEffectOptions.add(f.id);f.modulation=defaultModulation('strength');refresh()};detail.append(add)}
  item.append(detail);fx.append(item)
 })
 audioModulations(panel,l)
 panel.querySelectorAll('input[type=range]').forEach(fill)
}
function choose(title,items,action){
 modal(title,'<input type="search" aria-label="Поиск" placeholder="Поиск">')
 const search=$('#body input')
 search.oninput=()=>$('#body').querySelectorAll('button').forEach(b=>b.hidden=!b.textContent.toLowerCase().includes(search.value.toLowerCase()))
 if(!matchMedia('(max-width:950px)').matches)search.focus()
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
  l.id=uid()
  await prepare({layers:[l]})
  selected=project.layers.push(l)-1
  selectPanel('settings')
  refresh()
 }catch(e){message(e.message)}
}
function addGraphLayer(kind){
 if(kind==='three-model')$('#threeFiles').click()
 else if(kind==='image')$('#photo').click()
 else add(layer(kind))
}
function addGraphEffect(name){
 const l=current()
 if(!l)return message('Сначала добавьте слой')
 if(!effects.includes(name))return message('Неизвестный эффект')
 l.fx.push({id:uid(),name,value:45});refresh()
}
$('#add').onclick=()=>choose('Добавить слой',generators,addGraphLayer)
$('#threeLibrary').onclick=()=>choose('3D-объекты',threeKinds,addGraphLayer)
$('#threeFiles').onchange=async e=>{
 try{if(e.target.files.length){const model=await readModelFiles(Array.from(e.target.files));await add(layer('three-model','#d0d5e0',{model}))}}
 catch(error){message(error.message||'Не удалось импортировать 3D-модель')}
 finally{e.target.value=''}
}
let hdrTarget=null
$('#hdriFile').onchange=async e=>{
 const id=hdrTarget,original=project
 try{
  if(!e.target.files[0]||!id)return
  const l=project.layers.find(x=>x.id===id);if(!l||!isThreeKind(l.kind))return
  const hdri=await readHdrFile(e.target.files[0]),candidate={...l,hdri}
  await prepare({layers:[candidate]})
  if(project!==original||!project.layers.includes(l)){release(project);return}
  l.hdri=hdri;refresh();message('HDRI загружено')
 }catch(error){release(project);message(error.message||'Не удалось импортировать HDRI')}
 finally{e.target.value='';hdrTarget=null}
}

$('#photo').onchange=e=>{
 const reader=new FileReader()
 reader.onload=()=>add(layer('image','#ffffff',{src:reader.result}))
 reader.readAsDataURL(e.target.files[0])
 e.target.value=''
}
function paintSimple(){
 const panel=$('#simpleControls')
 panel.replaceChildren()
 const block=document.createElement('section')
 block.innerHTML='<h2>Основные параметры</h2><p class="simple-hint">Тот же проект, только самые нужные регуляторы.</p>'
 panel.append(block)
 if(!project.layers.length){
  const b=document.createElement('button');b.textContent='Добавить генератор';b.onclick=()=>$('#add').click();block.append(b);return
 }
 const chooseLayer=document.createElement('label')
 chooseLayer.textContent='Слой'
 const picker=document.createElement('select');picker.id='simpleLayer';picker.setAttribute('aria-label','Слой Simple')
 project.layers.forEach((l,i)=>picker.add(new Option((i+1)+' · '+(l.kind==='type'?l.text:generators[l.kind]),i,false,i===selected)))
 picker.onchange=()=>{selected=Number(picker.value);refresh()};chooseLayer.append(picker);block.append(chooseLayer)
 const l=current();if(!l)return
 function slider(label,id,obj,key,min=0,max=100){
  const item=document.createElement('label');item.textContent=label
  const value=document.createElement('output');value.value=obj[key];item.append(value)
  const input=document.createElement('input');input.type='range';input.min=min;input.max=max;input.value=obj[key];input.id=id;input.setAttribute('aria-label',label)
  input.oninput=()=>{if(key==='response')delete obj.numberFrom;obj[key]=Number(input.value);value.value=input.value;dirty=true}
  input.onchange=()=>{commit();refresh()};item.append(input);block.append(item)
 }
 slider('Сила','simplePower',l,'power');slider('Скорость','simpleSpeed',l,'speed');slider('Реакция','simpleResponse',l,'response');slider('Яркость','simpleOpacity',l,'opacity')
 const color=document.createElement('label');color.textContent='Цвет';const input=document.createElement('input');input.type='color';input.value=l.color;input.id='simpleColor';input.oninput=()=>{delete l.colorFrom;l.color=input.value;dirty=true};input.onchange=refresh;color.append(input);block.append(color)
 for(const [i,fx] of l.fx.entries())slider(fx.name,'simpleEffect'+i,fx,'value')
 const full=document.createElement('button');full.textContent='Открыть Studio';full.onclick=()=>toggleGraph(false);block.append(full)
}
function toggleSimple(){
 toggleGraph(false)
 simpleMode=true
 $('main').classList.add('simple-mode')
 $('#controls').hidden=true;$('#simpleControls').hidden=false
 paintSimple();selectPanel('settings');updateTools({graph:false,simple:true})
}
function openToolLibrary(){
 modal('Библиотека · '+toolCatalog.length+' инструментов','<button type="button" id="toolPresets">Мои настройки и группы</button><input id="toolSearch" type="search" aria-label="Поиск инструмента" placeholder="Поиск по названию"><div id="toolCategories"></div><div id="toolResults"></div>')
 $('#toolPresets').onclick=insertGroup
 const search=$('#toolSearch'),categories=$('#toolCategories'),results=$('#toolResults')
 let active='all'
 function render(){
  results.replaceChildren()
  const query=search.value.toLocaleLowerCase().trim()
  for(const item of toolCatalog){
   if(active!=='all'&&active!==item.collection)continue
   if(![item.title,item.id,item.category,generators[item.id]||''].join(' ').toLocaleLowerCase().includes(query))continue
   const b=document.createElement('button');b.type='button';b.textContent=item.title+' · '+item.category;b.dataset.toolId=item.id
   b.onclick=()=>{dialog.close();if(item.type==='generator')addGraphLayer(item.id);else addGraphEffect(item.id)}
   results.append(b)
  }
  if(!results.children.length)results.textContent='Ничего не найдено'
 }
 for(const [id,title] of [['all','Все'],...toolCollections.map(c=>[c.id,c.name])]){
  const b=document.createElement('button');b.type='button';b.textContent=title;b.setAttribute('aria-pressed',String(id===active));b.onclick=()=>{active=id;for(const other of categories.children)other.setAttribute('aria-pressed',String(other===b));render()};categories.append(b)
 }
 search.oninput=render;render();if(!matchMedia('(max-width:950px)').matches)search.focus()
}
$('#toolLibrary').onclick=openToolLibrary
function toggleGraph(show){
 simpleMode=false
 $('main').classList.remove('simple-mode')
 $('#controls').hidden=false;$('#simpleControls').hidden=true
 $('#tips').hidden=!show
 dirty=true
 $('#nodes').hidden=!show
 showTempo(false)
 $('#timeline').hidden=show
 $('#mark').hidden=show
 paintGraph()
 updateTools({graph:show,simple:false})
}
function pointerEvent(e){const bounds=art.getBoundingClientRect();return {type:'pointer',x:Math.max(0,Math.min(1,(e.clientX-bounds.left)/bounds.width)),y:Math.max(0,Math.min(1,(e.clientY-bounds.top)/bounds.height))}}
art.onpointerdown=e=>{
 if(recordingControls){art.setPointerCapture(e.pointerId);recordControl(pointerEvent(e));art.onpointermove=p=>{if(art.hasPointerCapture(p.pointerId))recordControl(pointerEvent(p))};art.onlostpointercapture=null;return}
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
function handles(){
 const l=current()
 const box=$('#transform')
 box.hidden=!l||l.hidden||!$('#nodes').hidden||!transforming
 if(box.hidden)return
 const size=Math.min(art.clientWidth,art.clientHeight)*.56*l.scale/100
 Object.assign(box.style,{width:size+'px',height:size+'px',left:art.offsetLeft+art.clientWidth*l.x/100+'px',top:art.offsetTop+art.clientHeight*l.y/100+'px',transform:'translate(-50%,-50%) rotate('+l.angle+'deg)'})
}
let transforming=false
function toggleTransform(value){
 transforming=value
 updateTools({transforming})
 toggleGraph(false)
 resize()
 handles()
}
for(const btn of document.querySelectorAll('#transform button')){
 btn.onpointerdown=e=>{
  const l=current(),r=art.getBoundingClientRect()
  const x=r.left+r.width*l.x/100,y=r.top+r.height*l.y/100
  const angle=p=>Math.atan2(p.clientY-y,p.clientX-x)*180/Math.PI
  const dist=p=>Math.hypot(p.clientX-x,p.clientY-y)
  const start=l.angle,scale=l.scale
  btn.setPointerCapture(e.pointerId)
  btn.onpointermove=p=>{
   if(!btn.hasPointerCapture(e.pointerId))return
   if(btn.id==='rotate')l.angle=Math.round((start+angle(p)-angle(e)+540)%360-180)
   else l.scale=Math.max(1,Math.min(300,Math.round(scale*dist(p)/Math.max(1,dist(e)))))
   dirty=true
  }
  btn.onlostpointercapture=controls
 }
}
function openProject(p,index=-1){
 const wasSimple=simpleMode
 stopRecording();selectPanel('layers')
 project=migrate(p)
 selected=project.layers.length>1?1:0
 document.querySelectorAll('#templates button').forEach((b,i)=>b.classList.toggle('selected',i===index))
 syncRatio()
 resize()
 refresh()
 if(wasSimple)toggleSimple();else toggleGraph(false)
}
$('#new').onclick=()=>openProject({name:'Новый макет',width:project.width,height:project.height,layers:[]})
const thumbnails=new IntersectionObserver(entries=>{
 for(const entry of entries){
  if(!entry.isIntersecting)continue
  const b=entry.target
  const p=templates[b.dataset.index]
  const thumbnail=renderer(b.querySelector('canvas'))
  try{thumbnail({...p,layers:p.layers.slice(0,2)},0)}
  catch{b.title='Требуется WebGL'}
  finally{thumbnail.dispose()}
  thumbnails.unobserve(b)
 }
 release(project)
},{root:$('.left')})
templates.forEach((p,i)=>{
 const b=document.createElement('button')
 const preview=document.createElement('canvas')
 preview.width=300
 preview.height=194
 b.dataset.index=i
 const caption=document.createElement('span')
 caption.textContent=p.name
 b.append(preview,caption)
 b.onclick=()=>openProject(p,i)
 $('#templates').append(b)
 thumbnails.observe(b)
})

const db=new Promise((resolve,reject)=>{
 const request=indexedDB.open('faza-studio',2)
 request.onupgradeneeded=()=>{
  for(const name of ['projects','groups'])if(!request.result.objectStoreNames.contains(name))request.result.createObjectStore(name)
 }
 request.onsuccess=()=>resolve(request.result)
 request.onerror=()=>reject(request.error)
})
openProject(project,0)
if(mobileLayout())selectPanel('canvas')
clearTimeout(autosave)
const store=(method,...args)=>storeIn('projects',method,...args)
const groupStore=(method,...args)=>storeIn('groups',method,...args)
async function storeIn(name,method,...args){
 const database=await db
 return new Promise((resolve,reject)=>{
  const transaction=database.transaction(name,'readwrite')
  const result=transaction.objectStore(name)[method](...args)
  transaction.oncomplete=()=>resolve(result.result)
  transaction.onabort=()=>reject(transaction.error)
 })
}
async function applyGroup(preset){
 try{
  const original=project,state=JSON.stringify(project)
  const result=instantiateGroup(project,preset,current()?.id)
  await prepare(result.project)
  if(project!==original||JSON.stringify(project)!==state){release(project);return message('Проект изменился. Вставьте группу ещё раз.')}
  project=result.project
  selected=project.layers.findIndex(l=>l.id===result.layerId)
  $('#nodes').dataset.graphMode='dag'
  refresh()
  message('Группа вставлена')
 }catch(e){release(project);message(e.message||'Не удалось вставить группу')}
}
async function duplicateGroup(id){
 try{await applyGroup(captureGroup(project,id))}catch(e){message(e.message)}
}
async function persistPreset(preset,label='Сохранено'){
 let name=preset.name,index=2
 while(await groupStore('count',name)){name=preset.name+' ('+index+')';index++}
 await groupStore('put',preset,name)
 message(label+': '+name)
}
async function saveGroup(id){
 try{await persistPreset(captureGroup(project,id),'Группа сохранена')}catch(e){message(e.message||'Группы недоступны')}
}
async function saveEffectPreset(effect){
 try{
  const f=structuredClone(effect);for(const key of ['inputFrom','mapFrom','maskFrom','pos'])delete f[key]
  await persistPreset({version:1,kind:'effects',name:effect.name+' · настройки',fx:[f]})
 }catch(e){message(e.message||'Настройки недоступны')}
}
async function insertGroup(){
 modal('Сохранённые группы','<p>Цепочки применяются к выбранному слою. Сложные группы добавляются как слои с сохранёнными связями.</p>')
 try{
  const keys=await groupStore('getAllKeys')
  if(!keys.length){$('#body').append('Нет сохранённых групп. Выделите узлы, создайте группу и сохраните её.');return}
  for(const key of keys){
   const preset=await groupStore('get',key)
   const button=document.createElement('button')
   button.type='button';button.textContent=key+' · '+(preset.kind==='effects'?'Цепочка эффектов':'Группа слоёв')
   button.onclick=()=>{dialog.close();applyGroup(preset)}
   $('#body').append(button)
  }
 }catch{message('Сохранённые группы недоступны')}
}
function save(){
 modal('Сохранить макет','<label>Название<input id="title" maxlength="60" value="'+escape(project.name)+'"></label><p>Слои, изображения и эффекты сохраняются без аудиофайла.</p><button type="button" class="hot" id="local">Сохранить на устройстве</button><button type="button" id="file">Скачать JSON</button>')
 $('#local').onclick=async()=>{
  try{
   const name=$('#title').value.trim()||'Макет'
   if(await store('count',name)&&!confirm('Заменить сохранённый макет?'))return
   await store('put',{...project,name},name)
   project.name=name;updateTools({name});commit()
   dialog.close()
   message('Макет сохранён')
  }catch{alert('Не удалось сохранить. Скачайте JSON.')}
 }
 $('#file').onclick=()=>{
  project.name=$('#title').value||'Макет'
  updateTools({name:project.name})
  download(new Blob([JSON.stringify(project)],{type:'application/json'}),'json')
  dialog.close()
 }
}
async function projects(){
 modal('Мои макеты','<a class="analog-link" href="analog.html">Открыть Analog ↗</a><button type="button" id="import">Импорт JSON</button>')
 $('#import').onclick=()=>$('#json').click()
 try{
  const keys=await store('getAllKeys')
  for(const name of keys){
   const b=document.createElement('button')
   b.textContent=name===0?'Последнее автосохранение':name
   b.type='button'
   b.onclick=async()=>restore(await store('get',name))
   $('#body').append(b)
  }
 }catch{alert('Локальные макеты недоступны')}
}
async function restore(p){
 try{
  if(p.bg!=null&&!/^#[a-f0-9]{6}$/i.test(p.bg))throw Error()
  if(!Array.isArray(p.layers)||typeof p.name!=='string'||![p.width,p.height].every(n=>Number.isInteger(n)&&n>=2&&n<=16384)||p.width*p.height>33554432)throw Error()
  for(const l of p.layers){
   if(typeof l.kind!=='string'||typeof l.color!=='string'||!Object.hasOwn(generators,l.kind)||!/^#[a-f0-9]{6}$/i.test(l.color)||!Array.isArray(l.fx)||l.fx.some(f=>!effects.includes(f.name)||!Number.isFinite(f.value)))throw Error()
   if(l.kind==='shader'&&typeof l.code!=='string')throw Error()
   if(l.kind==='image'&&!/^data:image\//.test(l.src))throw Error()
   for(const k of ['power','speed','response','band','x','y','opacity','scale','angle'])if(!Number.isFinite(l[k]))throw Error()
  }
  p=migrate(p)
  await prepare(p)
  openProject(p)
  dialog.close()
 }catch{release(project);alert('Не удалось открыть макет. Проверьте формат и поддержку шейдеров.')}
}
$('#json').onchange=async e=>{
 try{await restore(JSON.parse(await e.target.files[0].text()))}
 catch{alert('Ошибка чтения JSON')}
 e.target.value=''
}
const clock=t=>[Math.floor(t/60),Math.floor(t%60)].map(n=>String(n).padStart(2,'0')).join(':')
let loading=0,trackName=''
async function load(file){
 const request=++loading
 updateTools({loading:true})
 $('#track').textContent='Загрузка…'
 try{
  if(!await sound.load(file))return
  syncTempo()
  syncLoop()
  $('#format').hidden=false
  trackName=file?.name||'После света.wav'
  $('#track').textContent=$('#track').title=trackName
  const ext=trackName.split('.').pop().toUpperCase()
  $('#format').textContent=(/^[A-Z0-9]{2,5}$/.test(ext)?ext:'Аудио')+' · '+clock(Math.round(sound.length))
  updateTools({silent:false})
 }catch{
  if(request!==loading)return
  $('#track').textContent=sound.silent?'Без музыки':trackName||'Нет трека'
  if(!sound.hasAudio())sound.setSilent(true)
  syncLoop()
  message('Не удалось прочитать аудио. Выберите исправный MP3 или WAV.')
 }finally{
  dirty=true
  if(request===loading){updateTools({loading:false,silent:sound.silent});if(current())controls()}
 }
}
load()
$('.trackTitle').onclick=()=>$('#music').click()
$('#music').onchange=e=>{if(e.target.files[0])load(e.target.files[0]);e.target.value=''}
function toggleMute(){
 if(sound.silent){
  if(!sound.hasAudio()){ $('#music').click(); return }
  sound.setSilent(false)
  syncLoop()
  $('#track').textContent=trackName
  $('#format').hidden=false
  updateTools({silent:false})
 }else{
  modal('Без музыки','<label>Длительность, с<input type="number" min=".1" step="any" id="duration" value="15" required></label><button type="button" class="hot" id="silent">Применить</button>')
  $('#silent').onclick=()=>{
   if(!$('form').reportValidity())return
   sound.setSilent(true,+$('#duration').value)
   syncLoop()
   $('#track').textContent='Без музыки'
   $('#format').hidden=true
   updateTools({silent:true})
   dialog.close()
   dirty=true
  }
 }
 dirty=true
}
function togglePlay(){
 if($('#play')?.disabled||(!sound.silent&&!sound.hasAudio()))return
 sound.playing()?sound.pause():sound.play()
}
wave.onpointerdown=e=>{
 wave.setPointerCapture(e.pointerId)
 sound.seek(snapped(e.offsetX/wave.clientWidth*sound.length))
}
wave.onpointermove=e=>{if(wave.hasPointerCapture(e.pointerId))sound.seek(snapped(e.offsetX/wave.clientWidth*sound.length))}
wave.onkeydown=e=>{
 if(e.key==='ArrowRight'||e.key==='ArrowLeft')sound.seek(sound.position()+(e.key==='ArrowRight'?1:-1))
}
$('#insert').onclick=addAnimationKey
$('#lane').onchange=e=>{
 const value=e.target.value
 if(value.startsWith('fx:')){const [,id,prop]=value.split(':');animationTarget=id;parameter=prop}else{animationTarget='layer';parameter=value}
 selectedAnimationKey=null;controls();renderLane()
}
function renderLane(){
 const l=current(),track=getAnimationTrack(l),select=$('#lane')
 select.replaceChildren()
 for(const [id,title] of Object.entries(l?layerParameters(l):properties))select.add(new Option(title,id))
 if(l)for(const fx of l.fx){const group=document.createElement('optgroup');group.label=fx.name;for(const [id,title] of Object.entries(effectTracks))group.append(new Option(title,'fx:'+fx.id+':'+id));select.append(group)}
 select.value=animationTarget==='layer'?parameter:'fx:'+animationTarget+':'+parameter
 $('#insert').disabled=select.disabled=!l
 const lane=$('#laneKeys');lane.replaceChildren();if(!track)return
 const keys=track.list(),selectedIndex=selectedKeyIndex(track)
 for(const [i,k] of keys.entries()){
  if(k.time>sound.length)continue
  const key=document.createElement('button');key.type='button';key.style.left=100*k.time/sound.length+'%';key.classList.toggle('key-selected',i===selectedIndex)
  key.title=track.params[track.parameter]+' '+k.value+' · '+k.time+' с';key.setAttribute('aria-label',key.title)
  let moved=false
  key.onpointerdown=e=>{moved=false;key.setPointerCapture(e.pointerId);const origin=e.clientX,rect=lane.getBoundingClientRect();let time=k.time
   key.onpointermove=p=>{if(!key.hasPointerCapture(p.pointerId))return;if(Math.abs(p.clientX-origin)>3)moved=true;if(moved){time=+snapped(Math.max(0,Math.min(sound.length,(p.clientX-rect.left)/rect.width*sound.length))).toFixed(3);key.style.left=100*time/sound.length+'%'}}
   key.onpointerup=()=>{if(!moved)return;if(moveKey(keys,i,time,k.value,track.parameter)){selectedAnimationKey={id:track.id,time};refresh()}else{key.style.left=100*k.time/sound.length+'%';message('В это время уже есть ключ')}}
  }
  key.onclick=()=>{if(!moved)selectAnimationKey(track,k)}
  key.onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();const step=project.snap?60/(project.bpm||sound.tempo||120)*4/project.snap:.05;const time=+Math.max(0,Math.min(sound.length,k.time+(e.key==='ArrowLeft'?-step:step))).toFixed(3);if(moveKey(keys,i,time,k.value,track.parameter)){selectedAnimationKey={id:track.id,time};refresh()}else message('В это время уже есть ключ')}}
  lane.append(key)
 }
}
function ruler(){
 const count=Math.max(2,Math.floor(wave.clientWidth/90))
 $('#ruler').replaceChildren()
 for(let i=0;i<count;i++){
  const tick=document.createElement('span')
  const t=sound.length*i/count
  tick.textContent=sound.length<count*2?t.toFixed(2):clock(t)
  $('#ruler').append(tick)
 }
 renderLane()
}
// Cache the compact display style outside the playback loop.
let waveStyle
function syncWaveStyle(){
 const style=getComputedStyle(wave)
 waveStyle=mobileLayout()?{
  played:style.getPropertyValue('--phase-accent'),
  remaining:style.getPropertyValue('--phase-text-muted'),
  stride:Math.max(1,Math.round(4*wave.width/Math.max(1,wave.clientWidth)))
 }:undefined
 dirty=true
}
new ResizeObserver(()=>{
 ruler()
 syncWaveStyle()
}).observe(wave)
window.addEventListener('phase-theme-change',syncWaveStyle)
for(const area of [$('#ruler'),$('#laneKeys')]){
 area.onpointerdown=e=>{
  if(e.target.closest('button'))return
  sound.seek(snapped((e.clientX-area.getBoundingClientRect().left)/area.clientWidth*sound.length))
 }
}
let previous=-1,previousLength,wasPlaying

function frame(){
 const t=sound.position()
 if(!job&&(dirty||previous!==t||wasPlaying!==sound.playing())){
  dirty=false
  previous=t
  const signal=spectrumAt(t)
  try{draw(renderScene(project),t,signal,spectrumAt)}
  catch(e){sound.pause();message(e.message)}
  handles()
  const meter=$('.signal i')
  if(meter){
   const layer=current()
   const band=layer.audioFrom?project.layers.find(l=>l.id===layer.audioFrom)?.band:layer.band
   meter.style.transform='scaleX('+(band?signal[band-1]||0:0)+')'
  }
  updateGraph?.(t,signal,!sound.playing())
  for(const picker of frequencyPickers)picker.update()
  if(previousLength!==sound.length){previousLength=sound.length;syncLoop();ruler()}
  $('#cursor').style.left=100*t/sound.length+'%'
  sound.waveform(wave,project.markers,waveStyle)
  const elapsed=clock(t),total=clock(Math.round(sound.length))
  const stamp=elapsed+' / '+total
  if($('time').textContent!==stamp){
   $('#elapsed').textContent=elapsed
   $('#total').textContent=total
   $('time').textContent=stamp
  }
  if(wasPlaying!==sound.playing()){
   wasPlaying=sound.playing()
   updateTools({playing:wasPlaying})
  }
 }
 requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
dialog.onclose=()=>job?.abort()
function exportProject(){
 if(job)return
 sound.pause()
 const previewLoop=sound.getLoop()
 const sizes={original:'Холст · '+project.width+' × '+project.height}
 const dimensions={original:[project.width,project.height]}
 for(const side of [480,720,1080,1440,2160]){
  const scale=side/Math.min(project.width,project.height)
  const size=[project.width,project.height].map(n=>2*Math.round(n*scale/2))
  dimensions[side]=size
  sizes[side]=(side===2160?'4K · ':'')+size.join(' × ')
 }
 modal('Экспорт',(previewLoop.enabled?'<label><input id="exportLoop" type="checkbox" checked> Экспортировать один цикл (конец не включён)</label>':'')+'<label>Размер<select id="resolution">'+options(sizes,2160)+'</select></label><label>Кадров в секунду<select id="fps">'+optionList([24,25,30,50,60],60)+'</select></label><div class="row"><label>Начало, с<input id="start" type="number" min="0" step="any" value="'+(previewLoop.enabled?previewLoop.start:0)+'"></label><label>Конец, с<input id="end" type="number" min="0" step="any" value="'+(previewLoop.enabled?previewLoop.end:sound.length.toFixed(3))+'"></label></div><div class="row"><label>Кодек<select id="codec"><option value="auto">Авто</option><option value="avc">MP4 · H.264</option><option value="vp8">WebM · VP8</option><option value="vp9">WebM · VP9</option><option value="av1">WebM · AV1</option></select></label><label>Качество<select id="quality"><option value="0.5">Draft</option><option value="1" selected>Standard</option><option value="1.5">High</option><option value="2">Ultra</option><option value="custom">Свой битрейт</option></select></label></div><label id="customRate" hidden>Мбит/с<input id="rate" type="number" min="0.1" max="500" step="0.1" value="10"></label><p id="info" role="status"></p><button type="button" class="hot" id="video" disabled>Скачать видео</button><button type="button" hidden id="pauseJob">Пауза</button><label>Формат кадра<select id="still"><option>PNG</option><option>JPEG</option><option>WebP</option></select></label><button type="button" id="png">Скачать кадр</button>')
 const video=$('#video'),info=$('#info')
 let format,duration,from,id=0
 async function update(){
  const token=++id
  video.disabled=true
  const [w,h]=dimensions[$('#resolution').value]
  const fps=+$('#fps').value
  const onlyLoop=!!$('#exportLoop')?.checked
  $('#start').readOnly=$('#end').readOnly=onlyLoop
  if(onlyLoop){$('#start').value=previewLoop.start;$('#end').value=previewLoop.end}
  from=+$('#start').value
  const end=+$('#end').value
  duration=Math.min(end,sound.length)-from
  if(duration<.001||from<0||end>sound.length+.001){
   info.textContent='Выберите фрагмент внутри '+sound.length.toFixed(2)+' с'
   return
  }
  if(w<2||h<2||w*h>33554432||Math.max(w,h)>16384){
   info.textContent='Слишком большой кадр. Выберите меньший размер.'
   return
  }
  const quality=$('#quality').value
  const custom=quality==='custom'
  $('#customRate').hidden=!custom
  const rate=+$('#rate').value
  if(custom&&(!Number.isFinite(rate)||rate<.1||rate>500)){
   info.textContent='Укажите битрейт от 0,1 до 500 Мбит/с'
   return
  }
  const result=await chooseFormat(w,fps,h,!sound.silent,{codec:$('#codec').value,quality:+quality,bitrate:custom?Math.round(rate*1e6):0})
  if(token!==id)return
  format=result
  video.disabled=!format
  info.textContent=format?format.ext.toUpperCase()+' · '+format.video.codec.split('.')[0]+' · '+Math.ceil(duration*fps)+' кадров · '+duration.toFixed(2)+' с · ≈ '+((format.video.bitrate+(sound.silent?0:format.audio.bitrate))*duration/8e6).toFixed(1)+' МБ':'Видео недоступно при этих параметрах в браузере'
 }
 $('#body').querySelectorAll("input,select").forEach(c=>c.oninput=update)
 update()
 $('#png').onclick=()=>{
  const canvas=document.createElement('canvas')
  const [w,h]=dimensions[$('#resolution').value]
  if(w*h>33554432||Math.max(w,h)>16384)return alert('Уменьшите размер кадра')
  canvas.width=w
  canvas.height=h
  const still=renderer(canvas)
  const time=sound.position()
  try{still(renderScene(project),time,spectrumAt(time),spectrumAt)}
  catch(e){alert(e.message);return}
  finally{still.dispose();trimTextures()}
  const type=$('#still').value.toLowerCase()
  canvas.toBlob(b=>b?download(b,b.type.split('/')[1]):alert('Ошибка кадра'),'image/'+type,.95)
 }
 video.onclick=async()=>{
  const canvas=document.createElement('canvas')
  canvas.width=format.video.width
  canvas.height=format.video.height
  const render=renderer(canvas)
  const snapshot=structuredClone(project)
  if($('#exportLoop')?.checked)snapshot.loop={...previewLoop};else if(snapshot.loop)snapshot.loop.enabled=false
  job=new AbortController()
  const controls=$('#body').querySelectorAll('input,select,button')
  controls.forEach(c=>c.disabled=true)
  const pause=$('#pauseJob')
  pause.disabled=pause.hidden=false
  pause.onclick=()=>{
   job.signal.paused=!job.signal.paused
   pause.textContent=job.signal.paused?'Продолжить':'Пауза'
  }
  $('#close').textContent='Отменить'
  let file
  try{
   if(duration>60&&window.showSaveFilePicker){
    const handle=await showSaveFilePicker({suggestedName:project.name+'.'+format.ext})
    file=await handle.createWritable()
   }
   const blob=await encode(format,sound.track(),from,canvas,(t,progress)=>{
    render(snapshot,t+from,sound.spectrum(t+from,tempoOverride(snapshot)),at=>sound.spectrum(at,tempoOverride(snapshot)))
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
   render.dispose()
   trimTextures()
   job=null
   controls.forEach(c=>c.disabled=false)
   pause.hidden=true
   pause.textContent='Пауза'
   video.textContent='Скачать видео'
   $('#close').textContent='Закрыть'
   canvas.width=0
  }
 }
}

