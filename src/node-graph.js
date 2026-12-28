import {pruneTyped} from './typed-ports.js'
// The layer stack remains the composition; explicit image links override the
// implicit generator -> effect chain without changing node ownership or IDs.
const idPattern=/^[\w-]{1,80}$/
const validId=id=>typeof id==='string'&&idPattern.test(id)
const newId=()=>crypto.randomUUID?.()??crypto.getRandomValues(new Uint32Array(4)).join('-')

export function nodeIndex(p){
 const nodes=new Map()
 for(const layer of p.layers){
  nodes.set(layer.id,{layer,fx:null,index:-1,input:null})
  for(const [index,fx] of layer.fx.entries()){
   const input=fx.inputFrom??(index?layer.fx[index-1].id:layer.id)
   nodes.set(fx.id,{layer,fx,index,input})
  }
 }
 return nodes
}
export function imageInput(p,fxId){return nodeIndex(p).get(fxId)?.input??null}
export function imageOutput(p,layerId){
 const layer=p.layers.find(l=>l.id===layerId)
 return layer?(layer.outputFrom??layer.fx.at(-1)?.id??layer.id):null
}

// Each image operation has at most one principal input. Iterative walks avoid
// recursion limits on imported long chains, including indirect cross-layer cycles.
function findCycle(nodes){
 const done=new Set()
 for(const id of nodes.keys()){
  const path=new Map()
  let at=id
  while(at!=null&&!done.has(at)){
   if(path.has(at))return [...path.keys()].slice(path.get(at))
   path.set(at,path.size)
   at=nodes.get(at)?.input??null
  }
  for(const key of path.keys())done.add(key)
 }
 return null
}
const directionKey=direction=>direction==='input'||direction==='inputs'?'inputs':direction==='output'||direction==='outputs'?'outputs':null
const validName=name=>typeof name==='string'&&!!name.trim()&&name.length<=100
const plainRecord=obj=>obj!==null&&typeof obj==='object'&&!Array.isArray(obj)&&[null,Object.prototype].includes(Object.getPrototypeOf(obj))
const portName=(stored,id,fallback)=>Object.hasOwn(stored??{},id)?stored[id]:fallback
const memberName=n=>String(n.fx?.name??n.layer.kind??'Узел')
// Defaults are the flat-image DAG boundary. Terminal member outputs are
// exposed too, so isolated branches can be connected after collapsing.
// A custom name doubles as a persistent opt-in to expose an internal port.
export function groupPorts(p,groupId){
 const group=p.groups?.find(g=>g.id===groupId)
 const inputs=[],outputs=[]
 if(!group)return {inputs,outputs}
 const nodes=nodeIndex(p),memberIds=new Set(group.nodes),consumed=new Set(),outside=new Set()
 for(const [id,n] of nodes){
  if(n.input==null)continue
  consumed.add(n.input)
  if(!memberIds.has(id))outside.add(n.input)
 }
 for(const layer of p.layers){
  const output=imageOutput(p,layer.id)
  if(output)outside.add(output)
  for(const f of layer.fx){if(f.mapFrom&&!memberIds.has(f.id))outside.add(f.mapFrom);if(f.maskFrom&&!memberIds.has(f.id))outside.add(f.maskFrom)}
 }
 for(const id of group.nodes){
  const n=nodes.get(id)
  if(!n)continue
  if(n.fx&&(!memberIds.has(n.input)||Object.hasOwn(group.ports?.inputs??{},id)))inputs.push({id,nodeId:id,name:portName(group.ports?.inputs,id,'Вход · '+memberName(n)),sourceId:n.input})
  if(outside.has(id)||!consumed.has(id)||Object.hasOwn(group.ports?.outputs??{},id))outputs.push({id,nodeId:id,name:portName(group.ports?.outputs,id,'Выход · '+memberName(n))})
 }
 return {inputs,outputs}
}
function validGroupPorts(g,nodes){
 if(g.collapsed!==undefined&&typeof g.collapsed!=='boolean')return false
 if(g.ports===undefined)return true
 if(!plainRecord(g.ports)||Object.keys(g.ports).some(key=>!['inputs','outputs'].includes(key)))return false
 for(const direction of ['inputs','outputs']){
  const port=g.ports[direction]
  if(port===undefined)continue
  if(!plainRecord(port))return false
  for(const [id,name] of Object.entries(port))if(!g.nodes.includes(id)||!validName(name)||(direction==='inputs'&&!nodes.get(id)?.fx))return false
 }
 return true
}
export function validateGraph(p){
 const nodes=nodeIndex(p)
 if(nodes.size!==p.layers.reduce((n,l)=>n+1+l.fx.length,0))throw Error('Повторяющийся ID узла')
 for(const [id,n] of nodes){
  if(!validId(id))throw Error('Некорректный ID узла')
  if(!n.fx&&n.layer.inputFrom!=null)throw Error('У генератора нет входа изображения')
  if(n.fx&&n.fx.outputFrom!=null)throw Error('Выход композиции задаётся на слое')
  if(n.fx&&(!validId(n.input)||!nodes.has(n.input)))throw Error('Источник изображения отсутствует')
 }
 if(findCycle(nodes))throw Error('Циклическая связь изображения')
 for(const l of p.layers)if(l.outputFrom!=null&&(!validId(l.outputFrom)||!nodes.has(l.outputFrom)))throw Error('Выход изображения отсутствует')
 if(p.groups==null)return
 if(!Array.isArray(p.groups))throw Error('Некорректные группы')
 const groups=new Set(),members=new Set()
 for(const g of p.groups){
  if(!g||!validId(g.id)||nodes.has(g.id)||groups.has(g.id)||typeof g.name!=='string'||!g.name.trim()||g.name.length>100||!Array.isArray(g.nodes)||!g.nodes.length)throw Error('Некорректная группа')
  if(!validGroupPorts(g,nodes))throw Error('Некорректные порты группы')
  groups.add(g.id)
  for(const id of g.nodes){
   if(!nodes.has(id)||members.has(id))throw Error('Некорректный узел группы')
   members.add(id)
  }
 }
}
function change(p,obj,key,value){
 const own=Object.hasOwn(obj,key),prev=obj[key]
 if(value===undefined)delete obj[key];else obj[key]=value
 try{validateGraph(p);return true}catch{
  if(own)obj[key]=prev;else delete obj[key]
  return false
 }
}
export function connectImage(p,from,to){
 const nodes=nodeIndex(p),dest=nodes.get(to)
 if(!nodes.has(from)||!dest?.fx||from===to)return false
 return change(p,dest.fx,'inputFrom',from)
}
export function disconnectImage(p,to){
 const dest=nodeIndex(p).get(to)
 return !!dest?.fx&&change(p,dest.fx,'inputFrom',undefined)
}
// Composition outputs refer to raw image nodes; masks are evaluated separately.
export function connectOutput(p,from,layerId){
 const layer=p.layers.find(l=>l.id===layerId)
 return !!layer&&nodeIndex(p).has(from)&&change(p,layer,'outputFrom',from)
}
export function disconnectOutput(p,layerId){
 const layer=p.layers.find(l=>l.id===layerId)
 return !!layer&&change(p,layer,'outputFrom',undefined)
}
export function pruneGraph(p){
 let nodes=nodeIndex(p)
 const layerIds=new Set(p.layers.map(l=>l.id))
 for(const l of p.layers){
  delete l.inputFrom
  if(l.outputFrom!=null&&!nodes.has(l.outputFrom))delete l.outputFrom
  for(const key of ['mask','audioFrom','numberFrom'])if(l[key]&&!layerIds.has(l[key]))delete l[key]
  for(const f of l.fx){
   delete f.outputFrom
   if(f.inputFrom!=null&&!nodes.has(f.inputFrom))delete f.inputFrom
   if(f.mapFrom&&(f.name!=='Displacement Map'||!layerIds.has(f.mapFrom)))delete f.mapFrom
   if(f.maskFrom&&!layerIds.has(f.maskFrom))delete f.maskFrom
  }
 }
 // Structural edits may change implicit predecessors. Clear one explicit edge
 // per cycle in deterministic node order; the remaining implicit graph is acyclic.
 while(true){
  nodes=nodeIndex(p)
  const cycle=findCycle(nodes)
  if(!cycle)break
  const member=[...nodes].find(([id,n])=>cycle.includes(id)&&n.fx?.inputFrom!=null)
  if(!member)throw Error('Не удалось восстановить связи изображения')
  delete member[1].fx.inputFrom
 }
 if(p.groups!=null){
  const members=new Set(),groups=new Set(),clean=[]
  for(const g of Array.isArray(p.groups)?p.groups:[]){
   if(!g||!validId(g.id)||nodes.has(g.id)||groups.has(g.id)||typeof g.name!=='string'||!g.name.trim()||g.name.length>100||!Array.isArray(g.nodes))continue
   const list=[]
   for(const id of g.nodes)if(nodes.has(id)&&!members.has(id)){list.push(id);members.add(id)}
   if(list.length){
    const next={...g,nodes:list}
    if(typeof next.collapsed!=='boolean')delete next.collapsed
    if(next.ports!==undefined){
     const ports={}
     for(const direction of ['inputs','outputs'])if(plainRecord(next.ports?.[direction]))ports[direction]=Object.fromEntries(Object.entries(next.ports[direction]).filter(([id,name])=>list.includes(id)&&validName(name)&&(direction==='outputs'||!!nodes.get(id)?.fx)))
     next.ports=ports
    }
    clean.push(next);groups.add(g.id)
   }
  }
  p.groups=clean
 }
 pruneTyped(p)
 return p
}
export function createGroup(p,name,nodeIds){
 if(typeof name!=='string'||!name.trim()||name.trim().length>100||!Array.isArray(nodeIds))return null
 const nodes=nodeIndex(p),members=new Set((p.groups??[]).flatMap(g=>g.nodes))
 const ids=[...new Set(nodeIds)]
 if(!ids.length||ids.some(id=>!nodes.has(id)||members.has(id)))return null
 const group={id:newId(),name:name.trim(),nodes:ids,collapsed:false}
 const existed=Object.hasOwn(p,'groups'),prev=p.groups
 p.groups=[...(p.groups??[]),group]
 try{validateGraph(p);return group}catch{
  if(existed)p.groups=prev;else delete p.groups
  return null
 }
}
export function renameGroupPort(p,groupId,direction,portId,name){
 const group=p.groups?.find(g=>g.id===groupId),key=directionKey(direction)
 if(!group||!key||!validName(name)||!group.nodes.includes(portId)||(key==='inputs'&&!nodeIndex(p).get(portId)?.fx))return false
 return change(p,group,'ports',{...(group.ports??{}),[key]:{...(group.ports?.[key]??{}),[portId]:name.trim()}})
}
export function setGroupCollapsed(p,id,value){
 const group=p.groups?.find(g=>g.id===id)
 return !!group&&typeof value==='boolean'&&change(p,group,'collapsed',value)
}
export function connectGroupInput(p,groupId,portId,from){
 const port=groupPorts(p,groupId).inputs.find(port=>port.id===portId)
 if(!port)return false
 const group=p.groups.find(g=>g.id===groupId)
 if(group.nodes.includes(from)){
  // Preserve the compound's boundary input if a caller redirects it internally.
  const own=Object.hasOwn(group,'ports'),previous=group.ports
  if(!renameGroupPort(p,groupId,'inputs',portId,port.name))return false
  if(connectImage(p,from,port.nodeId))return true
  if(own)group.ports=previous;else delete group.ports
  return false
 }
 return connectImage(p,from,port.nodeId)
}
export function removeGroup(p,id){
 const next=p.groups?.filter(g=>g.id!==id)
 if(!next||next.length===p.groups.length)return false
 p.groups=next
 return true
}
export function cloneLayer(p,layerId){
 const source=p.layers.find(l=>l.id===layerId)
 if(!source)return null
 const layer=structuredClone(source)
 const ids=new Map([layer,...layer.fx].map(n=>[n.id,newId()]))
 for(const n of [layer,...layer.fx]){
  n.id=ids.get(n.id)
  for(const prop of ['inputFrom','outputFrom','mapFrom','maskFrom','audioFrom','numberFrom','mask','colorFrom','vectorFrom','geometryFrom','triggerFrom'])if(ids.has(n[prop]))n[prop]=ids.get(n[prop])
  for(const prop of ['pos','endPos','numberPos','audioPos'])delete n[prop]
 }
 return layer
}
