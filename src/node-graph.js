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
   if(list.length){clean.push({...g,nodes:list});groups.add(g.id)}
  }
  p.groups=clean
 }
 return p
}
export function createGroup(p,name,nodeIds){
 if(typeof name!=='string'||!name.trim()||name.trim().length>100||!Array.isArray(nodeIds))return null
 const nodes=nodeIndex(p),members=new Set((p.groups??[]).flatMap(g=>g.nodes))
 const ids=[...new Set(nodeIds)]
 if(!ids.length||ids.some(id=>!nodes.has(id)||members.has(id)))return null
 const group={id:newId(),name:name.trim(),nodes:ids}
 const existed=Object.hasOwn(p,'groups'),prev=p.groups
 p.groups=[...(p.groups??[]),group]
 try{validateGraph(p);return group}catch{
  if(existed)p.groups=prev;else delete p.groups
  return null
 }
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
  for(const prop of ['inputFrom','outputFrom','mapFrom','audioFrom','numberFrom','mask'])if(ids.has(n[prop]))n[prop]=ids.get(n[prop])
  for(const prop of ['pos','endPos','numberPos','audioPos'])delete n[prop]
 }
 return layer
}
