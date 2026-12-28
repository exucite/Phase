import {uid} from './project.js'
import {nodeIndex,imageOutput,createGroup,validateGraph} from './node-graph.js'

// Standalone groups carry complete owner layers and their dependency closure.
// A contiguous unbranched group of effects can also be reused as a chain.
export function captureGroup(p,groupId){
 const group=p.groups?.find(g=>g.id===groupId)
 if(!group)throw Error('Группа не найдена')
 const nodes=nodeIndex(p),selected=new Set(group.nodes)
 const items=group.nodes.map(id=>nodes.get(id))
 if(items.some(item=>!item))throw Error('Группа содержит отсутствующий узел')
 const owner=items[0]?.layer
 const chain=items.length>0&&items.every(item=>item.fx&&item.layer===owner)&&owner.fx.filter(f=>selected.has(f.id)).length===items.length
 if(chain){
  const ordered=owner.fx.filter(f=>selected.has(f.id))
  const start=owner.fx.indexOf(ordered[0])
  if(ordered.every((f,i)=>owner.fx[start+i]===f&&!f.mapFrom&&(!f.inputFrom||f.inputFrom===(i?ordered[i-1].id:(start?owner.fx[start-1].id:owner.id))))){
   const fx=structuredClone(ordered)
   for(const f of fx){delete f.inputFrom;delete f.pos}
   return {version:1,kind:'effects',name:group.name,fx}
  }
 }
 const owners=new Set(items.map(item=>item.layer.id))
 for(const id of owners){
  const l=nodes.get(id).layer
  for(const reference of [l.mask,l.audioFrom,l.numberFrom,l.outputFrom,...l.fx.flatMap(f=>[f.mapFrom,f.inputFrom])]){
   if(reference&&nodes.has(reference))owners.add(nodes.get(reference).layer.id)
  }
 }
 return {version:1,kind:'layers',name:group.name,layers:structuredClone(p.layers.filter(l=>owners.has(l.id))),nodes:[...group.nodes]}
}
function cloneBundle(preset){
 const layers=structuredClone(preset.layers),ids=new Map()
 for(const l of layers){ids.set(l.id,uid());for(const f of l.fx)ids.set(f.id,uid())}
 for(const l of layers){
  l.id=ids.get(l.id)
  for(const key of ['mask','audioFrom','numberFrom','outputFrom'])if(l[key]){const next=ids.get(l[key]);if(next)l[key]=next;else delete l[key]}
  for(const key of ['pos','audioPos','numberPos','endPos'])delete l[key]
  for(const f of l.fx){
   f.id=ids.get(f.id);delete f.pos
   for(const key of ['mapFrom','inputFrom'])if(f[key]){const next=ids.get(f[key]);if(next)f[key]=next;else delete f[key]}
  }
 }
 return {layers,nodes:preset.nodes.map(id=>ids.get(id)).filter(Boolean)}
}
export function instantiateGroup(p,preset,targetId){
 if(preset?.version!==1||!['effects','layers'].includes(preset.kind)||typeof preset.name!=='string')throw Error('Неверный формат группы')
 // Build on a clone and publish only after validation, including group IDs.
 const candidate=structuredClone(p)
 let nodes,layerId
 if(preset.kind==='effects'){
  const target=candidate.layers.find(l=>l.id===targetId)
  if(!target)throw Error('Сначала выберите слой для цепочки эффектов')
  if(!Array.isArray(preset.fx)||!preset.fx.length)throw Error('Пустая цепочка эффектов')
  const previous=imageOutput(candidate,target.id)
  const fx=structuredClone(preset.fx).map(f=>({...f,id:uid()}))
  if(target.outputFrom){fx[0].inputFrom=previous;target.outputFrom=fx.at(-1).id}
  target.fx.push(...fx);nodes=fx.map(f=>f.id);layerId=target.id
 }else{
  if(!Array.isArray(preset.layers)||!preset.layers.length||!Array.isArray(preset.nodes))throw Error('Пустая группа')
  const copy=cloneBundle(preset)
  candidate.layers.push(...copy.layers);nodes=copy.nodes;layerId=copy.layers[0].id
 }
 const group=createGroup(candidate,preset.name,nodes)
 if(!group)throw Error('Не удалось создать группу')
 validateGraph(candidate)
 return {project:candidate,groupId:group.id,layerId}
}
