import {renderer,generators,effects} from '../engine.js'
import {bands,targets,canMask,move} from './project.js'
import {nodeIndex,imageInput,imageOutput,connectImage,disconnectImage,connectOutput,disconnectOutput,createGroup,removeGroup,groupPorts,renameGroupPort,setGroupCollapsed,connectGroupInput} from './node-graph.js'
import {connectTyped,disconnectTyped} from './typed-ports.js'

const colors={image:'#77d9ff',audio:'#ff9850',number:'#81dc9d',mask:'#d4a9ff',color:'#f49ccc',vector:'#5adbcf',geometry:'#b59af7',trigger:'#f7d96c'}
const typedNames={color:'Color',vector:'Vector',geometry:'Geometry',trigger:'Trigger'}
export function graph(root,p,selected,change,select,notify,time,levels,spectrum,options={}){
 const previews=[],renderers=[]
 const scroll=[root.scrollLeft,root.scrollTop]
 root.onscroll=null
 root.replaceChildren()
 root.tabIndex=0
 root.setAttribute('role','region');root.setAttribute('aria-label','Редактор графа')
 // Keep stored positions in the desktop coordinate system. The touch layout
 // expands spacing only in the view so larger controls do not overlap rows.
 const touchLayout=typeof matchMedia==='function'&&matchMedia('(max-width: 600px)').matches
 const spacingX=touchLayout?1.26:1,spacingY=touchLayout?1.85:1
 root.classList.toggle('graph-touch-layout',touchLayout)
 const nodes=nodeIndex(p)
 const chosen=new Set((root.graphSelection||[]).filter(id=>nodes.has(id)))
 const groups=p.groups||[]
 const explicit=p.layers.some(l=>l.outputFrom||l.fx.some(f=>f.inputFrom)||Object.keys(typedNames).some(type=>l[type+'From']))||groups.some(g=>g.collapsed)
 const dag=root.dataset.graphMode==='dag'||explicit
 const unitNodes=new Map(),outputPorts=new Map(),groupBoxes=[]
 const toolbar=document.createElement('div')
 toolbar.className='graph-tools'
 root.append(toolbar)
 const mode=button(toolbar,dag?'Свободный граф':'Цепочки',()=>{
  if(dag&&explicit){notify('Свободные связи сохраняются. Сбросьте их перед переходом к цепочкам.');return}
  root.dataset.graphMode=dag?'legacy':'dag'
  change()
 })
 mode.id='graphMode'
 mode.setAttribute('aria-pressed',String(dag))
 mode.title='Переключить свободные связи и линейные цепочки'
 const add=button(toolbar,'+ Узел',()=>setPicker(picker.hidden,true))
 add.id='graphAdd';add.setAttribute('aria-expanded','false');add.setAttribute('aria-controls','graphPicker')
 toolbar.setAttribute('role','group');toolbar.setAttribute('aria-label','Инструменты графа')
 const multi=button(toolbar,'Выбор',()=>{
  root.dataset.multiSelect=root.dataset.multiSelect==='1'?'0':'1'
  multi.setAttribute('aria-pressed',String(root.dataset.multiSelect==='1'))
 })
 multi.id='graphSelect'
 multi.setAttribute('aria-pressed',String(root.dataset.multiSelect==='1'))
 const group=button(toolbar,'Группа',()=>{
  if(chosen.size<2)return notify('Выберите два или больше узлов')
  const result=createGroup(p,groupName.value.trim()||'Группа',Array.from(chosen))
  if(!result)return notify('Выберите узлы вне существующих групп')
  chosen.clear();root.graphSelection=[];root.graphGroupChoice=result.id;change()
 })
 group.id='graphGroup'
 const groupName=document.createElement('input')
 groupName.placeholder='Имя группы';groupName.maxLength=80;groupName.setAttribute('aria-label','Имя группы')
 groupName.autocomplete='off';groupName.enterKeyHint='done'
 toolbar.append(groupName)
 const groupList=document.createElement('select')
 groupList.id='graphGroups'
 groupList.setAttribute('aria-label','Группы')
 groupList.add(new Option('Группы',''))
 for(const g of groups)groupList.add(new Option(g.name,g.id))
 toolbar.append(groupList)
 groupList.value=groups.find(g=>g.id===root.graphGroupChoice)?.id||''
 groupList.onchange=()=>{
  root.graphGroupChoice=groupList.value
  chosen.clear()
  const g=groups.find(g=>g.id===groupList.value)
  if(g)for(const id of g.nodes)chosen.add(id)
  selection();minimap()
 }
 const collapse=button(toolbar,'Свернуть / развернуть',()=>{
  const g=groups.find(g=>g.id===groupList.value)
  if(!g)return notify('Выберите группу')
  if(!setGroupCollapsed(p,g.id,!g.collapsed))return notify('Не удалось изменить группу')
  if(!g.collapsed)root.dataset.graphMode='dag'
  change()
 })
 collapse.id='graphCollapse'
 button(toolbar,'Разгруппировать',()=>{
  if(!groupList.value||!removeGroup(p,groupList.value))return notify('Выберите группу')
  chosen.clear();root.graphSelection=[];change()
 }).id='graphUngroup'
 if(options.duplicateGroup)button(toolbar,'Копия группы',()=>{
  if(!groupList.value)return notify('Выберите группу')
  options.duplicateGroup(groupList.value)
 }).id='graphCopyGroup'
 if(options.saveGroup)button(toolbar,'Сохранить группу',()=>{
  if(!groupList.value)return notify('Выберите группу')
  options.saveGroup(groupList.value)
 }).id='graphSaveGroup'
 if(options.insertGroup)button(toolbar,'Вставить группу',()=>options.insertGroup()).id='graphInsertGroup'
 const picker=document.createElement('div')
 picker.className='graph-picker';picker.id='graphPicker';picker.hidden=true
 picker.setAttribute('role','region');picker.setAttribute('aria-label','Добавить узел')
 const search=document.createElement('input')
 search.type='search';search.placeholder='Поиск генераторов и эффектов';search.setAttribute('aria-label','Поиск узла')
 search.inputMode='search';search.enterKeyHint='search';search.autocomplete='off'
 picker.append(search)
 const results=document.createElement('div')
 picker.append(results);root.append(picker)
 function setPicker(show,focus=false){
  picker.hidden=!show;add.setAttribute('aria-expanded',String(show))
  // On touch, do not open the system keyboard merely to browse the list.
  if(show&&focus&&!touchLayout)search.focus()
 }
 function filter(){
  results.replaceChildren()
  const query=search.value.toLocaleLowerCase().trim()
  const list=[...Object.entries(generators).map(([id,name])=>[id,name,'Генератор',options.addLayer]),...effects.map(name=>[name,name,'Эффект',options.addEffect])]
  for(const [id,name,type,callback] of list.filter(x=>x[3]&&x[1].toLocaleLowerCase().includes(query))){
   const b=button(results,type+' · '+name,()=>{setPicker(false);callback(id)})
   b.dataset.kind=id
  }
  if(!results.children.length){const empty=document.createElement('p');empty.setAttribute('role','status');empty.textContent='Ничего не найдено';results.append(empty)}
 }
 search.oninput=filter
 search.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();results.querySelector('button')?.click()}}
 filter()
 const mini=document.createElement('canvas')
 mini.className='graph-minimap';mini.width=140;mini.height=70;mini.title='Навигация по графу';mini.setAttribute('aria-label','Мини-карта графа, стрелки для перемещения');mini.tabIndex=0;mini.setAttribute('role','group')
 toolbar.append(mini)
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
  minimap()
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
   if(!a.getClientRects().length||!b.getClientRects().length)continue
   if(a.closest('.graph-compound')&&a.closest('.graph-compound')===b.closest('.graph-compound'))continue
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
  b.type='button'
  b.onclick=fn
  el.append(b)
  return b
 }
 function selection(){
  root.graphSelection=[...chosen]
  for(const [id,el] of unitNodes)el.classList.toggle('graph-chosen',chosen.has(id))
  for(const card of root.querySelectorAll('.graph-compound'))card.classList.toggle('graph-chosen',groups.find(g=>g.id===card.dataset.groupId)?.nodes.some(id=>chosen.has(id))||false)
 }
 function minimap(){
  const c=mini.getContext('2d')
  if(!c)return
  const w=Math.max(board.offsetWidth,1),h=Math.max(board.offsetHeight,1)
  c.clearRect(0,0,140,70);c.fillStyle='#15161b';c.fillRect(0,0,140,70)
  for(const el of board.querySelectorAll('.unit:not([hidden])')){
   c.fillStyle=el.classList.contains('graph-chosen')?'#ffd18e':'#68718b'
   c.fillRect(el.offsetLeft/w*140,el.offsetTop/h*70,Math.max(3,el.offsetWidth/w*140),Math.max(2,el.offsetHeight/h*70))
  }
  c.strokeStyle='#b9cdfc'
  c.strokeRect(root.scrollLeft/(w*zoom)*140,root.scrollTop/(h*zoom)*70,Math.min(140,root.clientWidth/(w*zoom)*140),Math.min(70,root.clientHeight/(h*zoom)*70))
 }
 mini.onclick=e=>{
  const r=mini.getBoundingClientRect()
  root.scrollTo((e.clientX-r.left)/r.width*board.offsetWidth*zoom-root.clientWidth/2,(e.clientY-r.top)/r.height*board.offsetHeight*zoom-root.clientHeight/2)
 }
 mini.onkeydown=e=>{
  const delta={ArrowLeft:[-100,0],ArrowRight:[100,0],ArrowUp:[0,-100],ArrowDown:[0,100]}[e.key]
  if(delta){e.preventDefault();e.stopPropagation();root.scrollBy(...delta)}
 }
 function updateGroups(){
  for(const [box,g] of groupBoxes){
   const els=g.nodes.map(id=>unitNodes.get(id)).filter(Boolean)
   if(!els.length){box.hidden=true;continue}
   const x=Math.min(...els.map(el=>el.offsetLeft)),y=Math.min(...els.map(el=>el.offsetTop))
   const r=Math.max(...els.map(el=>el.offsetLeft+el.offsetWidth)),b=Math.max(...els.map(el=>el.offsetTop+el.offsetHeight))
   Object.assign(box.style,{left:(x-9)+'px',top:(y-18)+'px',width:(r-x+18)+'px',height:(b-y+27)+'px'})
  }
 }
 function node(o,key,x,y,title,i,id=null){
  const el=document.createElement('div')
  el.className='unit'+(i===selected?' focus':'')
  board.append(el)
  if(id){unitNodes.set(id,el);el.dataset.nodeId=id}
  const head=button(el,title,e=>{
   if(moved)return
   if(id&&(e.shiftKey||e.ctrlKey||e.metaKey||root.dataset.multiSelect==='1')){
    if(chosen.has(id))chosen.delete(id);else chosen.add(id)
    selection();minimap();return
   }
   select(i);root.focus({preventScroll:true})
  })
  head.title='Перетащите для перемещения. Нажмите для выбора слоя'
  let moved=false
  function place([a,b]){
   el.style.left=a*spacingX+'px'
   el.style.top=b*spacingY+'px'
   board.style.minWidth=Math.max(board.offsetWidth,a*spacingX+Math.max(185,el.offsetWidth+20))+'px'
   board.style.minHeight=Math.max(board.offsetHeight,b*spacingY+Math.max(210,el.offsetHeight+20))+'px'
  }
  place(o[key]||[x,y])
  head.onpointerdown=e=>{
   moved=false
   const x0=el.offsetLeft/spacingX,y0=el.offsetTop/spacingY
   head.setPointerCapture(e.pointerId)
   head.onpointermove=t=>{
    if(!head.hasPointerCapture(e.pointerId))return
    const dx=t.clientX-e.clientX,dy=t.clientY-e.clientY
    if(Math.hypot(dx,dy)<4)return
    moved=true
    o[key]=[x0+dx/zoom/spacingX,y0+dy/zoom/spacingY].map(n=>Math.max(0,Math.min(20000,n)))
    place(o[key])
    wires();updateGroups();minimap()
   }
  }
  return el
 }
 function out(el,type,data){
  const b=button(el,type==='mask'?'Маска ●':typedNames[type]?typedNames[type]+' ●':'Выход ●',()=>{
   const same=pending?.b===b
   if(pending){pending.b.classList.remove('armed');pending.b.setAttribute('aria-pressed','false')}
   pending=same?null:{type,b,...data}
   b.classList.toggle('armed',!same);b.setAttribute('aria-pressed',String(!same))
  })
  b.className=typedNames[type]?'typed-out':'out'
  b.dataset.portType=type;b.setAttribute('aria-pressed','false')
  if(type==='mask')b.setAttribute('aria-label','Выход маски слоя')
  b.style.color=colors[type]
  return b
 }
 function input(el,type,label,apply,source,reset){
  const b=button(el,'● '+label,()=>{
   if(!pending||pending.type!==type)return notify('Сначала выберите выход того же цвета')
   if(!apply(pending))return notify('Связь невозможна. Проверьте источник и порядок узлов')
   change()
  })
  b.style.color=colors[type]
  b.dataset.inputType=type
  if(reset){
   const clear=()=>{if(reset())change();else notify('Не удалось сбросить соединение: проверьте циклы')}
   b.oncontextmenu=e=>{e.preventDefault();clear()}
   const r=button(el,'×',clear)
   r.className='graph-reset';r.title='Вернуть связь по умолчанию';r.setAttribute('aria-label','Сбросить '+label);b.graphReset=r
  }
  if(source)links.push([source,b,type])
  return b
 }
 function preview(el,l,fx,nodeId,layerOutput){
  const canvas=document.createElement('canvas')
  canvas.width=128;canvas.height=70
  const draw=renderer(canvas)
  renderers.push(draw)
  el.append(canvas)
  previews.push((t,bands)=>{
   const bounds=el.getBoundingClientRect(),clip=root.getBoundingClientRect()
   if(!bounds.width||!bounds.height||bounds.bottom<clip.top||bounds.top>clip.bottom||bounds.right<clip.left||bounds.left>clip.right)return
   try{
    const renderProject=options.renderProject?.(p)||p
    if(layerOutput&&draw.renderLayer)draw.renderLayer(renderProject,layerOutput,t,bands,spectrum)
    else if(nodeId&&draw.renderNode)draw.renderNode(renderProject,nodeId,t,bands,spectrum)
    else draw({...renderProject,layers:l?p.layers.map(x=>x===l?{...l,hidden:false,fx}:{...x,hidden:true}):p.layers},t,bands,spectrum)
   }
   catch{canvas.title='Нет WebGL'}
  })
 }
 const masks=[],maps=[],raw=new Map(),inputs=[],ends=[],mainInputs=new Map(),typedOutputs=new Map(),typedInputs=[]
 p.layers.forEach((l,i)=>{
  const y=22+i*(dag?410:248)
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
  const gen=node(l,'pos',218,y,generators[l.kind],i,l.id)
  preview(gen,l,[],l.id)
  audioPorts.set(l.id,a)
  numberPorts.set(l.id,n)
  masks.push([gen,l])
  let last=out(gen,'image',{l,id:l.id})
  if(dag){
   const typed=document.createElement('div')
   typed.className='graph-typed';gen.append(typed)
   for(const [type,name] of Object.entries(typedNames)){
    const row=document.createElement('div');row.className='graph-typed-row';typed.append(row)
    const source=out(row,type,{l,id:l.id})
    source.setAttribute('aria-label',name+' выход')
    typedOutputs.set(type+':'+l.id,source)
    typedInputs.push([row,type,name,l])
   }
  }
  raw.set(l.id,last);outputPorts.set(l.id,last)
  l.fx.forEach((f,j)=>{
   const el=node(f,'pos',418+200*j,y,f.name,i,f.id)
   preview(el,l,l.fx.slice(0,j+1),f.id)
   inputs.push([el,f])
   if(f.name==='Displacement Map')maps.push([el,f])
   button(el,f.off?'Включить':'Обход',()=>{f.off=!f.off;change()})
   last=out(el,'image',{l,id:f.id});outputPorts.set(f.id,last)
  })
  sources.set(l.id,last)
  const end=node(l,'endPos',418+200*l.fx.length,y,dag?'Output':'Холст',i)
  end.dataset.outputLayerId=l.id
  preview(end,null,null,null,dag?l.id:null)
  ends.push([end,l,last])
 })
 for(const [el,f] of inputs)mainInputs.set(f.id,input(el,'image','Вход',s=>dag?connectImage(p,s.id,f.id):move(p,f.id,s.id),outputPorts.get(imageInput(p,f.id)),dag&&f.inputFrom?()=>disconnectImage(p,f.id):null))
 for(const [row,type,name,l] of typedInputs){
  const b=input(row,type,name,s=>connectTyped(p,type,s.id,l.id),typedOutputs.get(type+':'+l[type+'From']),l[type+'From']?()=>disconnectTyped(p,type,l.id):null)
  b.setAttribute('aria-label',name+' вход')
 }
 for(const [end,l,last] of ends){
  const source=outputPorts.get(imageOutput(p,l.id))
  sources.set(l.id,source)
  input(end,'image',l.hidden?'Скрыт':'Вход',s=>{
   if(dag){if(!connectOutput(p,s.id,l.id))return false;l.hidden=false;return true}
   if(s.l!==l||s.b!==last)return false
   l.hidden=!l.hidden;return true
  },l.hidden?null:source,dag&&l.outputFrom?()=>disconnectOutput(p,l.id):null)
  if(dag){
   // A mask consumes the composited layer, not the owner of its selected raw output.
   sources.set(l.id,out(end,'mask',{l,id:l.id}))
   button(end,l.hidden?'Показать':'Скрыть',()=>{l.hidden=!l.hidden;change()})
  }
 }
 for(const g of groups.filter(g=>!g.collapsed)){
  const box=document.createElement('div')
  box.className='graph-group';box.textContent=g.name;board.prepend(box);groupBoxes.push([box,g])
 }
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
 for(const [el,l] of masks)input(el,dag?'mask':'image',l.mask?'Снять маску':'Маска',s=>{
  if(!canMask(p,l,s.l.id)||s.b!==sources.get(s.l.id))return false
  l.mask=l.mask===s.l.id?null:s.l.id
  return true
 },sources.get(l.mask))
 for(const [el,f] of maps)input(el,'image',f.mapFrom?'Снять карту':'Карта',s=>{
  if(raw.get(s.l.id)!==s.b)return false
  f.mapFrom=f.mapFrom===s.l.id?null:s.l.id
  return true
 },raw.get(f.mapFrom))
 // The collapsed card moves actual port controls rather than creating duplicate
 // data sources. This keeps click handlers, raw IDs and reset semantics intact.
 for(const g of groups.filter(g=>g.collapsed)){
  const members=g.nodes.map(id=>[id,unitNodes.get(id)]).filter(([,el])=>el)
  if(!members.length)continue
  const card=document.createElement('div')
  card.className='unit graph-compound'
  card.dataset.groupId=g.id
  card.style.left=Math.max(0,Math.min(...members.map(([,el])=>el.offsetLeft)))+'px'
  card.style.top=Math.max(0,Math.min(...members.map(([,el])=>el.offsetTop)))+'px'
  board.append(card)
  let dragged=false
  const positions=members.map(([id,el])=>[nodes.get(id).fx??nodes.get(id).layer,el.offsetLeft,el.offsetTop])
  const title=button(card,g.name+' · '+g.nodes.length+' узл.',()=>{
   if(dragged)return
   root.graphGroupChoice=g.id;groupList.value=g.id;chosen.clear()
   for(const id of g.nodes)chosen.add(id)
   selection();minimap()
  })
  title.setAttribute('aria-label','Выбрать группу '+g.name)
  title.title='Выбрать или переместить группу'
  title.onpointerdown=e=>{
   dragged=false
   const x0=card.offsetLeft,y0=card.offsetTop
   const initial=positions.map(([obj,x,y])=>[obj,obj.pos?.[0]??x/spacingX,obj.pos?.[1]??y/spacingY])
   title.setPointerCapture(e.pointerId)
   title.onpointermove=t=>{
    if(!title.hasPointerCapture(e.pointerId))return
    const dx=(t.clientX-e.clientX)/zoom,dy=(t.clientY-e.clientY)/zoom
    if(Math.hypot(dx,dy)<4)return
    dragged=true
    const tx=Math.max(-x0/spacingX,Math.min(20000-Math.max(...initial.map(([,x])=>x)),dx/spacingX))
    const ty=Math.max(-y0/spacingY,Math.min(20000-Math.max(...initial.map(([,x,y])=>y)),dy/spacingY))
    for(const [obj,x,y] of initial)obj.pos=[x+tx,y+ty]
    card.style.left=x0+tx*spacingX+'px';card.style.top=y0+ty*spacingY+'px'
    board.style.minWidth=Math.max(board.offsetWidth,card.offsetLeft+card.offsetWidth+20)+'px'
    board.style.minHeight=Math.max(board.offsetHeight,card.offsetTop+card.offsetHeight+20)+'px'
    wires();minimap()
   }
  }
  const expand=button(card,'Развернуть',()=>{
   if(!setGroupCollapsed(p,g.id,false))return notify('Не удалось развернуть группу')
   root.graphGroupChoice=g.id;change()
  })
  expand.className='graph-expand'
  const ports=groupPorts(p,g.id)
  const exposed=new Set()
  const addPort=(port,direction,element)=>{
   if(!element)return
   exposed.add(element)
   const row=document.createElement('div')
   row.className='graph-group-port'
   row.dataset.groupPortDirection=direction;row.dataset.groupPortId=port.id
   card.append(row)
   element.textContent=direction==='inputs'?'● '+port.name:port.name+' ●'
   element.setAttribute('aria-label',(direction==='inputs'?'Вход группы ':'Выход группы ')+port.name)
   if(direction==='inputs'){
    element.onclick=()=>{
     if(!pending||pending.type!=='image')return notify('Сначала выберите выход изображения')
     if(!connectGroupInput(p,g.id,port.id,pending.id))return notify('Связь невозможна: проверьте циклы')
     change()
    }
   }
   row.append(element)
   if(element.graphReset)row.append(element.graphReset)
   const rename=document.createElement('input')
   rename.value=port.name;rename.maxLength=80;rename.className='graph-port-name'
   rename.setAttribute('aria-label','Имя '+(direction==='inputs'?'входа ':'выхода ')+port.name)
   rename.onchange=()=>{
    if(!renameGroupPort(p,g.id,direction,port.id,rename.value.trim())){rename.value=port.name;return notify('Некорректное имя порта')}
    change()
   }
   row.append(rename)
  }
  for(const port of ports.inputs)addPort(port,'inputs',mainInputs.get(port.nodeId))
  for(const port of ports.outputs)addPort(port,'outputs',outputPorts.get(port.nodeId))
  const hiddenPorts=[]
  for(const [id,el] of members){
   if(mainInputs.has(id)&&!ports.inputs.some(port=>port.nodeId===id))hiddenPorts.push(['inputs',id,'Вход · '+el.querySelector('button').textContent])
   if(!ports.outputs.some(port=>port.nodeId===id))hiddenPorts.push(['outputs',id,'Выход · '+el.querySelector('button').textContent])
  }
  if(hiddenPorts.length){
   const picker=document.createElement('select')
   picker.setAttribute('aria-label','Добавить порт группы')
   picker.add(new Option('Открыть порт',''))
   hiddenPorts.forEach(([direction,id,name],i)=>picker.add(new Option(name,i)))
   card.append(picker)
   button(card,'Открыть',()=>{
    if(picker.value==='')return
    const [direction,id,name]=hiddenPorts[+picker.value]
    if(renameGroupPort(p,g.id,direction,id,name))change()
   }).className='graph-expose-port'
  }
  // Retain secondary ports (audio, number, map, mask, typed controls) so grouping
  // never removes external links or prevents editing a grouped generator.
  for(const [id,el] of members){
   const controls=[...el.querySelectorAll('[data-input-type],[data-port-type]')].filter(b=>b!==mainInputs.get(id)&&b!==outputPorts.get(id)&&!exposed.has(b))
   if(controls.length){
    const row=document.createElement('div');row.className='graph-secondary-ports'
    const label=document.createElement('small');label.textContent=el.querySelector('button').textContent;row.append(label)
    for(const b of controls){row.append(b);if(b.graphReset)row.append(b.graphReset)}
    card.append(row)
   }
   el.hidden=true
  }
  card.classList.toggle('graph-chosen',g.nodes.some(id=>chosen.has(id)))
  board.style.minHeight=Math.max(board.offsetHeight,card.offsetTop+card.offsetHeight+20)+'px'
  board.style.minWidth=Math.max(board.offsetWidth,card.offsetLeft+card.offsetWidth+20)+'px'
 }
 selection();updateGroups()
 if(!p.layers.length){const empty=document.createElement('p');empty.setAttribute('role','status');empty.textContent='Добавьте слой через «+ Узел»';board.append(empty)}
 // Actual extents include taller touch nodes and compound controls.
 for(const el of board.querySelectorAll('.unit:not([hidden])')){
  board.style.minWidth=Math.max(board.offsetWidth,el.offsetLeft+el.offsetWidth+20)+'px'
  board.style.minHeight=Math.max(board.offsetHeight,el.offsetTop+el.offsetHeight+20)+'px'
 }
 scale(zoom)
 root.scrollTo(...scroll)
 let last=-Infinity,current=time,signal=levels
 function update(t,values,force=false){
  current=t;signal=values
  if(!force&&performance.now()-last<160)return
  last=performance.now()
  for(const draw of previews)draw(t,values)
 }
 root.onscroll=()=>{minimap();update(current,signal,true)}
 update(time,levels,true)

 root.onkeydown=e=>{
  if(e.target.matches('input,textarea')||(e.target.matches('select')&&e.target!==groupList))return
  if(e.ctrlKey||e.metaKey){
   if(e.key.toLowerCase()==='c'&&options.saveGroup&&groupList.value){e.preventDefault();e.stopPropagation();options.saveGroup(groupList.value)}
   if(e.key.toLowerCase()==='v'&&options.insertGroup){e.preventDefault();e.stopPropagation();options.insertGroup()}
  }
  if(e.key==='Escape'){if(pending){pending.b.classList.remove('armed');pending.b.setAttribute('aria-pressed','false')}pending=null;setPicker(false);chosen.clear();selection();minimap()}
  if(e.key==='f'&&!e.ctrlKey&&!e.metaKey&&!e.target.matches('input,textarea,select'))document.querySelector('#fit').click()
 }
 board.oncontextmenu=e=>{if(e.target===board){e.preventDefault();setPicker(true,true)}}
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
  root.onkeydown=null
  for(const id of ['smaller','larger','fit','align'])document.getElementById(id).onclick=null
  for(const draw of renderers)draw.dispose()
  previews.length=renderers.length=0
 }
 return update
}
