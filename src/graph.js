import {renderer,generators} from '../engine.js'
import {bands,targets,canMask,move} from './project.js'

const colors={image:'#77d9ff',audio:'#ff9850',number:'#81dc9d'}
export function graph(root,p,selected,change,select,notify,time,levels,spectrum){
 const previews=[],renderers=[]
 const scroll=[root.scrollLeft,root.scrollTop]
 root.onscroll=null
 root.replaceChildren()
 const board=document.createElement('div')
 board.className='board'
 root.append(board)
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
 board.append(svg)
 const links=[],sources=new Map(),audioPorts=new Map(),numberPorts=new Map()
 let zoom=Number(root.dataset.zoom)||1
 function scale(n){
  zoom=Math.min(2,Math.max(.15,n))
  root.dataset.zoom=zoom
  board.style.zoom=zoom
  document.querySelector('#zoomValue').textContent=Math.round(zoom*100)+'%'
  wires()
  if(root.onscroll)root.onscroll()
 }
 document.querySelector('#smaller').onclick=()=>scale(zoom/1.2)
 document.querySelector('#larger').onclick=()=>scale(zoom*1.2)
 document.querySelector('#fit').onclick=()=>{
  scale(Math.min(root.clientWidth/board.offsetWidth,root.clientHeight/board.offsetHeight))
  root.scrollTo(0,0)
 }
 document.querySelector('#align').onclick=()=>{
  for(const l of p.layers)for(const obj of [l,...l.fx])for(const key of ['pos','audioPos','numberPos','endPos'])delete obj[key]
  change()
  document.querySelector('#fit').click()
 }
 let pending
 function wires(){
  svg.replaceChildren()
  for(const [a,b,type] of links){
   const center=el=>{
    const r=el.getBoundingClientRect(),base=board.getBoundingClientRect()
    return [(r.left-base.left+r.width/2)/zoom,(r.top-base.top+r.height/2)/zoom]
   }
   const [x,y]=center(a),[u,v]=center(b)
   const path=document.createElementNS(svg.namespaceURI,'path')
   path.setAttribute('d',`M${x} ${y} C${x+60} ${y} ${u-60} ${v} ${u} ${v}`)
   path.setAttribute('stroke',colors[type])
   svg.append(path)
  }
 }
 function button(el,text,fn){
  const b=document.createElement('button')
  b.textContent=text
  b.onclick=fn
  el.append(b)
  return b
 }
 function node(o,key,x,y,title,i){
  const el=document.createElement('div')
  el.className='unit'+(i===selected?' focus':'')
  board.append(el)
  const head=button(el,title,()=>{if(!moved)select(i)})
  head.title='Перетащите для перемещения. Нажмите для выбора слоя'
  let moved=false
  function place([a,b]){
   el.style.left=a+'px'
   el.style.top=b+'px'
   board.style.minWidth=Math.max(board.offsetWidth,a+185)+'px'
   board.style.minHeight=Math.max(board.offsetHeight,b+210)+'px'
  }
  place(o[key]||[x,y])
  head.onpointerdown=e=>{
   moved=false
   const x0=el.offsetLeft,y0=el.offsetTop
   head.setPointerCapture(e.pointerId)
   head.onpointermove=t=>{
    if(!head.hasPointerCapture(e.pointerId))return
    const dx=t.clientX-e.clientX,dy=t.clientY-e.clientY
    if(Math.hypot(dx,dy)<4)return
    moved=true
    o[key]=[x0+dx/zoom,y0+dy/zoom].map(n=>Math.max(0,Math.min(20000,n)))
    place(o[key])
    wires()
   }
  }
  return el
 }
 function out(el,type,data){
  const b=button(el,'Выход ●',()=>{
   const same=pending?.b===b
   pending?.b.classList.remove('armed')
   pending=same?null:{type,b,...data}
   b.classList.toggle('armed',!same)
  })
  b.className='out'
  b.style.color=colors[type]
  return b
 }
 function input(el,type,label,apply,source){
  const b=button(el,'● '+label,()=>{
   if(!pending||pending.type!==type)return notify('Сначала выберите выход того же цвета')
   if(!apply(pending))return notify('Связь невозможна. Проверьте источник и порядок узлов')
   change()
  })
  b.style.color=colors[type]
  if(source)links.push([source,b,type])
  return b
 }
 function preview(el,l,fx){
  const canvas=document.createElement('canvas')
  canvas.width=128;canvas.height=70
  const draw=renderer(canvas)
  renderers.push(draw)
  el.append(canvas)
  previews.push((t,bands)=>{
   const bounds=el.getBoundingClientRect(),clip=root.getBoundingClientRect()
   if(bounds.bottom<clip.top||bounds.top>clip.bottom||bounds.right<clip.left||bounds.left>clip.right)return
   try{draw({...p,layers:l?p.layers.map(x=>x===l?{...l,hidden:false,fx}:{...x,hidden:true}):p.layers},t,bands,spectrum)}
   catch{canvas.title='Нет WebGL'}
  })
 }
 const masks=[],maps=[],raw=new Map()
 p.layers.forEach((l,i)=>{
  const y=22+i*248
  const audio=node(l,'audioPos',18,y,'Аудио',i)
  const chooser=document.createElement('select')
  chooser.setAttribute('aria-label','Частота')
  bands.forEach((name,j)=>chooser.add(new Option(name,j,false,l.band===j)))
  chooser.onchange=()=>{l.band=+chooser.value;change()}
  const meter=document.createElement('meter')
  meter.max=1
  meter.setAttribute('aria-label','Уровень сигнала')
  previews.push((t,levels)=>meter.value=levels[l.band-1]||0)
  audio.append(chooser,meter)
  const a=out(audio,'audio',{l})
  const number=node(l,'numberPos',18,y+116,'Отклик · '+l.response,i)
  const range=document.createElement('input')
  range.type='range';range.value=l.response;range.setAttribute('aria-label','Отклик')
  range.onchange=()=>{l.response=+range.value;change()}
  number.append(range)
  const n=out(number,'number',{l})
  const gen=node(l,'pos',218,y,generators[l.kind],i)
  preview(gen,l,[])
  audioPorts.set(l.id,a)
  numberPorts.set(l.id,n)
  masks.push([gen,l])
  let last=out(gen,'image',{l,id:l.id})
  raw.set(l.id,last)
  l.fx.forEach((f,j)=>{
   const el=node(f,'pos',418+200*j,y,f.name,i)
   preview(el,l,l.fx.slice(0,j+1))
   input(el,'image','Вход',s=>move(p,f.id,s.id),last)
   if(f.name==='Displacement Map')maps.push([el,f])
   button(el,f.off?'Включить':'Обход',()=>{f.off=!f.off;change()})
   last=out(el,'image',{l,id:f.id})
  })
  sources.set(l.id,last)
  const end=node(l,'endPos',418+200*l.fx.length,y,'Холст',i)
  preview(end)
  input(end,'image',l.hidden?'Скрыт':'Вход',s=>{if(s.l!==l||s.b!==last)return false;l.hidden=!l.hidden;return true},l.hidden?null:last)
 })
 for(const [el,l] of masks){
  const source=p.layers.find(x=>x.id===l.audioFrom)||l
  input(el,'audio',bands[source.band],s=>{
   l.audioFrom=s.l===l?null:s.l.id
   if(!s.l.band)s.l.band=1
   return true
  },source.band?audioPorts.get(source.id):null)
  input(el,'number',targets[l.target],s=>{
   l.numberFrom=s.l===l?null:s.l.id
   return true
  },numberPorts.get(l.numberFrom||l.id))
 }
 for(const [el,l] of masks)input(el,'image',l.mask?'Снять маску':'Маска',s=>{
  if(!canMask(p,l,s.l.id)||s.b!==sources.get(s.l.id))return false
  l.mask=l.mask===s.l.id?null:s.l.id
  return true
 },sources.get(l.mask))
 for(const [el,f] of maps)input(el,'image',f.mapFrom?'Снять карту':'Карта',s=>{
  if(raw.get(s.l.id)!==s.b)return false
  f.mapFrom=f.mapFrom===s.l.id?null:s.l.id
  return true
 },raw.get(f.mapFrom))
 if(!p.layers.length)board.textContent='Добавьте слой через «+ Слой»'
 scale(zoom)
 root.scrollTo(...scroll)
 let last=-Infinity,current=time,signal=levels
 function update(t,values,force=false){
  current=t;signal=values
  if(!force&&performance.now()-last<160)return
  last=performance.now()
  for(const draw of previews)draw(t,values)
 }
 root.onscroll=()=>update(current,signal,true)
 update(time,levels,true)

 board.onpointerdown=e=>{
  if(e.target!==board)return
  const x=root.scrollLeft,y=root.scrollTop
  board.setPointerCapture(e.pointerId)
  board.onpointermove=t=>{
   if(board.hasPointerCapture(e.pointerId))root.scrollTo(x+e.clientX-t.clientX,y+e.clientY-t.clientY)
  }
 }
 update.dispose=()=>{
  root.onscroll=null
  for(const id of ['smaller','larger','fit','align'])document.getElementById(id).onclick=null
  for(const draw of renderers)draw.dispose()
  previews.length=renderers.length=0
 }
 return update
}
