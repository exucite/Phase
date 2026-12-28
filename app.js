import {chooseFormat,encode} from './video.js'
const $ = selector => document.querySelector(selector)
const art = $('#art'), wave = $('#wave')
const preview = art.getContext('2d'), meter = wave.getContext('2d')
const audio = new AudioContext()
let levels=[]
let buffer, source, job, started, offset = 0, mode = 1, hue = 3
let peaks = [], energy = 0, phase = 0
const values = [68,50,73]
const clamp = (x,max) => Math.min(max,Math.max(0,x))
function time(seconds) {
  return [Math.floor(seconds/60),Math.floor(seconds%60)].map(n=>String(n).padStart(2,'0')).join(':')
}
$('aside').innerHTML = '<div></div>'.repeat(6)
function addDial(label,index) {
  const box = document.createElement('div')
  box.className='control'
  box.innerHTML='<div class="dial" tabindex="0" role="slider" aria-label="'+label+'" aria-valuemin="0" aria-valuemax="100"><em></em></div>'+label
  $('.knobs').append(box)
  const dial=box.firstChild
  const readout=document.createElement('span')
  readout.className='dial-value'
  readout.setAttribute('aria-hidden','true')
  box.append(readout)
  for(let i=-5;i<=5;i++){
    const tick=document.createElement('span')
    tick.style.transform='rotate('+i*24+'deg) translateY(-740%)'
    dial.append(tick)
  }
  function adjust(value){
    values[index]=Math.round(clamp(value,100))
    dial.style.setProperty('--angle',values[index]*2.4-120+'deg')
    dial.setAttribute('aria-valuenow',values[index])
    readout.textContent=values[index]+'%'
    dial.setAttribute('aria-valuetext',readout.textContent)
    dial.title=label+' · '+values[index]+'%'
  }
  adjust(values[index])
  dial.onpointerdown=e=>{
    dial.setPointerCapture(e.pointerId)
    const start=values[index]
    dial.onpointermove=p=>{
      if(dial.hasPointerCapture(p.pointerId)) adjust(start+(e.clientY-p.clientY+p.clientX-e.clientX)*.65)
    }
  }
  dial.onkeydown=e=>{
    if(e.key.startsWith('Arrow')){
      e.preventDefault()
      adjust(values[index]+(['ArrowUp','ArrowRight'].includes(e.key)?2:-2))
    }
  }
}
;['Сила','Скорость','Отклик'].forEach(addDial)
document.querySelectorAll('.modes button').forEach((button,i)=>{
  button.setAttribute('aria-pressed',String(i===mode))
  button.onclick=()=>{
    $('.modes .on').classList.remove('on')
    document.querySelectorAll('.modes button').forEach(item=>item.setAttribute('aria-pressed',String(item===button)))
    button.classList.add('on')
    mode=i
  }
})
for(const color of [3,199,280,142,42,335]){
  const button=document.createElement('button')
  button.setAttribute('aria-label',['Красный','Голубой','Фиолетовый','Зелёный','Янтарный','Розовый'][$('#colors').children.length])
  for(const light of [92,64,43,9]) button.innerHTML+='<u style="background:hsl('+color+' 100% '+light+'%)"></u>'
  $('#colors').append(button)
  button.onclick=()=>{
    for(const choice of $('#colors').children)choice.setAttribute('aria-pressed',String(choice===button))
    $('#palette').setAttribute('aria-label','Сменить палитру · '+button.getAttribute('aria-label'))
    hue=color
    $('#palette').innerHTML=button.innerHTML
    $('#colors').hidePopover()
  }
}
$('#colors button').click()
$('#artist').onkeydown=event=>{
  if(event.key==='Enter'&&!event.isComposing){
    event.preventDefault()
    $('#song').focus()
  }
}
$('#edit').onclick=()=>$('#titles').showModal()
function position(){
  return source ? Math.min(buffer.duration,audio.currentTime-started) : offset
}
function pause(){
  offset=position()
  if(source){
    source.onended=null
    source.stop()
    source.disconnect()
    source=null
  }
  $('#play').classList.remove('pause')
  $('#play').setAttribute('aria-label','Воспроизвести')
}
function play(from=offset,length){
  if(!buffer)return
  pause()
  audio.resume()
  if(from>=buffer.duration)from=0
  source=audio.createBufferSource()
  source.buffer=buffer
  source.connect(audio.destination)
  started=audio.currentTime-from
  source.onended=()=>{
    pause()
    offset=0

  }
  source.start(0,from,length??buffer.duration-from)
  $('#play').classList.add('pause')
  $('#play').setAttribute('aria-label','Пауза')
}
function seek(to){
  if(!buffer)return
  offset=clamp(to,buffer.duration)
  if(source)play(offset)
}
$('#play').onclick=()=>source?pause():play()
$('#prev').onclick=()=>seek(position()-5)
$('#next').onclick=()=>seek(position()+5)
wave.onpointerdown=e=>{
  if(!buffer)return
  wave.setPointerCapture(e.pointerId)
  seek(buffer.duration*e.offsetX/wave.clientWidth)
}
wave.onpointermove=e=>{if(wave.hasPointerCapture(e.pointerId))seek(buffer.duration*e.offsetX/wave.clientWidth)}
wave.onkeydown=e=>{
  if(['ArrowRight','ArrowLeft'].includes(e.key))seek(position()+(e.key==='ArrowRight'?1:-1))
}
let loadId=0
async function load(file){
  const id=++loadId
  $('#audioError').hidden=true
  $('#upload').textContent='Загрузка…'
  $('#upload').setAttribute('aria-busy','true')
  try{
    const data=await (file||await fetch(new URL('./demo.wav',import.meta.url))).arrayBuffer()
    const decoded=await audio.decodeAudioData(data)
    if(id!==loadId)return
    pause()
    buffer=decoded
    offset=phase=energy=0
    if(file)$('#song').value=file.name.replace(/\.[^.]+$/,'').slice(0,36)
    const pcm=decoded.getChannelData(0)
    levels=analyse(pcm,decoded.sampleRate)
    peaks=Array.from({length:148},(_,i)=>{
      let sum=0,count=0
      for(let j=Math.floor(i*pcm.length/148);j<(i+1)*pcm.length/148;j+=4){
        sum+=pcm[j]**2
        count++
      }
      return Math.sqrt(sum/count)
    })
    const max=Math.max(.001,...peaks)
    peaks=peaks.map(x=>x/max)
    wave.setAttribute('aria-valuemax',buffer.duration)
  }catch{
    if(id===loadId){
      $('#audioError').hidden=false
      $('#audioError').textContent='Не удалось открыть аудио. Выберите другой файл.'
    }
  }
  finally{if(id===loadId){$('#upload').textContent='↑ Загрузить трек';$('#upload').removeAttribute('aria-busy')}}
}
$('#upload').onclick=()=>$('#file').click()
$('#file').onchange=e=>{
  if(e.target.files.length)load(e.target.files[0])
  e.target.value=''
}
load()
function drawWave(){
  if(!buffer)return
  const t=position(), x=t/buffer.duration*1200
  $('time').textContent=time(t)+' / '+time(Math.round(buffer.duration))
  wave.setAttribute('aria-valuenow',t.toFixed(2))
  meter.clearRect(0,0,1200,160)
  peaks.forEach((v,i)=>{
    const h=3+v*72
    meter.fillStyle=i*8.1<x?'#ffde91':'#ff9224'
    meter.fillRect(i*8.1,80-h,4,h*2)
  })
  meter.fillStyle='#ffddb0'
  meter.fillRect(x,0,3,160)
}
function poster(ctx=preview){
  ctx.fillStyle='#030303'
  ctx.fillRect(0,0,720,1280)
  const strength=values[0]/100
  const amplitude=205+strength*145+energy*105
  ctx.globalCompositeOperation='lighter'
  for(let i=0;i<51;i++){
    const s=i/50
    ctx.beginPath()
    for(let j=0;j<=100;j++){
      const y=j*13-20
      const a=y/1280*Math.PI*2.03+phase
      let x=360+amplitude*.84*Math.cos(a-(s-.5)*1.58)+85*(s-.5)
      if(mode===0)x=360+240*Math.sin(a*1.35)*strength+(s-.5)*(580+energy*220)
      if(mode===2)x=360+amplitude*Math.asin(Math.sin(a*1.6+s*1.7))*.83+energy*60*Math.sin(a*11+s)
      ctx.lineTo(x,y)
    }
    const gradient=ctx.createLinearGradient(0,0,0,1280)
    for(const [p,alpha] of [[0,.09],[.24,.98],[.52,.88],[.77,.68],[1,.04]]){
      gradient.addColorStop(p,'hsla('+hue+',100%,50%,'+alpha+')')
    }
    ctx.lineWidth=2.1+energy
    ctx.strokeStyle=gradient
    ctx.stroke()
  }
  ctx.globalCompositeOperation='source-over'
  ctx.fillStyle='#fff'
  ctx.textAlign='center'
  ctx.font='34px Arial'
  ctx.letterSpacing='12px'
  ctx.fillText($('#artist').value.toUpperCase(),365,76,595)
  ctx.font='bold 98px Arial'
  ctx.letterSpacing='-4px'
  ctx.fillText($('#song').value,360,1212,640)
}
const analysisRate=60
function analyse(samples,rate){
  const frames=[]
  let low=0,previous=0
  const filter=1-Math.exp(-800/rate)
  for(let i=0;i<samples.length;i++){
    const sample=samples[i]
    low+=filter*(sample-low)
    const index=Math.floor(i*analysisRate/rate)
    const power=frames[index]??=[0,0,0]
    power[0]+=sample*sample
    power[1]+=low*low
    power[2]+=(sample-previous)**2
    previous=sample
  }
  return frames.map(frame=>frame.map((sum,i)=>clamp(Math.sqrt(sum*analysisRate/rate)*(i===2?8:3),1)))
}
function react(t){
  const index=Math.floor(t*analysisRate)
  const response=1-(1-(.04+values[2]*.008))**(25/analysisRate)
  energy=0
  for(let i=Math.max(0,index-3*analysisRate);i<=index;i++){
    energy+=((levels[i]?.[mode]||0)-energy)*response
  }
  phase=t*(.12+values[1]*.019)
}
let previousView=''
function frame(){
  if(!job){
    const t=position()
    const view=[t,mode,hue,...values,$('#artist').value,$('#song').value,loadId,buffer?.duration].join('|')
    if(view!==previousView){
      previousView=view
      react(t)
      drawWave()
      poster()
    }
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
function download(blob,extension){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob)
  a.download=($('#song').value||'Фаза')+'.'+extension
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
const output=$('#output'), start=$('#start'), record=$('#record')
const resolution=$('#resolution'), fps=$('#fps'), statusLine=$('#format')
const durationField=$('#duration')
let format, requestId=0

async function updateFormat(){
  const id=++requestId
  record.disabled=true
  statusLine.textContent='Проверка кодеков…'
  const result=await chooseFormat(Number(resolution.value),Number(fps.value))
  if(id!==requestId)return
  format=result
  record.disabled=!format
  const duration=Math.min(+durationField.value,buffer.duration-start.value)
  if(!(duration>=.01) || +durationField.value>buffer.duration-start.value+.001){
    record.disabled=true
    statusLine.textContent='Выберите длительность в пределах трека'
    return
  }
  statusLine.textContent=format
    ? format.ext.toUpperCase()+' · '+duration.toFixed(1)+' с · '+Math.ceil(duration*format.video.framerate)+' кадров'
    : 'Браузер не поддерживает эти параметры видео. Попробуйте другое разрешение или частоту.'
}
durationField.oninput=resolution.onchange=fps.onchange=updateFormat
$('#save').onclick=()=>{
  if(!buffer || job)return
  start.max=Math.max(0,buffer.duration-.01)
  start.value=Math.min(position(),Number(start.max))
  start.disabled=buffer.duration<=.01
  start.oninput()
  output.showModal()
}
start.oninput=()=>{
  $('#stamp').value=time(+start.value)
  durationField.value=(buffer.duration-start.value).toFixed(3)
  updateFormat()
}
$('#still').onclick=()=>art.toBlob(blob=>download(blob,'png'))
output.onclose=()=>job?.abort()
record.onclick=async()=>{
  if(job || !format)return
  pause()
  const canvas=document.createElement('canvas')
  canvas.width=format.video.width
  canvas.height=format.video.height
  const context=canvas.getContext('2d',{alpha:false})
  context.scale(canvas.width/art.width,canvas.height/art.height)
  job=new AbortController()
  durationField.disabled=record.disabled=start.disabled=resolution.disabled=fps.disabled=$('#still').disabled=true
  $('#close').textContent='Отменить'
  previousView=''
  function render(seconds,progress){
    react(+start.value+seconds)
    poster(context)
    record.textContent='Подготовка · '+Math.floor(progress*100)+'%'
  }
  let file
  try{
    const duration=Math.min(+durationField.value,buffer.duration-start.value)
    if(duration>60&&window.showSaveFilePicker){
      const handle=await showSaveFilePicker({suggestedName:$('#song').value+'.'+format.ext})
      file=await handle.createWritable()
    }
    const blob=await encode(format,buffer,+start.value,canvas,render,job.signal,duration,file)
    job.signal.throwIfAborted()
    if(file)await file.close()
    else download(blob,format.ext)
  }catch(e){
    if(file)await file.abort().catch(()=>{})
    if(e.name!=='AbortError'){
      console.error(e)
      statusLine.textContent='Ошибка экспорта. Попробуйте уменьшить разрешение или частоту кадров.'
    }
  }finally{
    canvas.width=0
    job=null
    durationField.disabled=record.disabled=resolution.disabled=fps.disabled=$('#still').disabled=false
    start.disabled=buffer.duration<=.01
    record.textContent='Скачать видео'
    $('#close').textContent='Закрыть'
  }
}
