import {uid} from './project.js'
import {nodeIndex,imageOutput,createGroup,validateGraph,groupPorts} from './node-graph.js'
import {typedFields,validateTyped} from './typed-ports.js'
const layerRefs=['mask','audioFrom','numberFrom','outputFrom',...Object.values(typedFields)]

// Standalone groups carry complete owner layers and their dependency closure.
// A contiguous unbranched group of effects can also be reused as a chain.
export function captureGroup(p,groupId){
 const group=p.groups?.find(g=>g.id===groupId)
 if(!group)throw Error('Группа не найдена')
 const nodes=nodeIndex(p),selected=new Set(group.nodes)
 const boundary=groupPorts(p,group.id)
 const compound={collapsed:group.collapsed??false,ports:Object.fromEntries(['inputs','outputs'].map(direction=>[direction,Object.fromEntries(boundary[direction].map(port=>[port.nodeId,port.name]))]))}
 const items=group.nodes.map(id=>nodes.get(id))
 if(items.some(item=>!item))throw Error('Группа содержит отсутствующий узел')
 const owner=items[0]?.layer
 const chain=items.length>0&&items.every(item=>item.fx&&item.layer===owner)&&owner.fx.filter(f=>selected.has(f.id)).length===items.length
 if(chain){
  const ordered=owner.fx.filter(f=>selected.has(f.id))
  const start=owner.fx.indexOf(ordered[0])
  if(ordered.every((f,i)=>owner.fx[start+i]===f&&!f.mapFrom&&!f.maskFrom&&(!f.inputFrom||f.inputFrom===(i?ordered[i-1].id:(start?owner.fx[start-1].id:owner.id))))){
   const fx=structuredClone(ordered)
   for(const f of fx){delete f.inputFrom;delete f.pos}
   return {version:1,kind:'effects',name:group.name,fx,...compound}
  }
 }
 const owners=new Set(items.map(item=>item.layer.id))
 for(const id of owners){
  const l=nodes.get(id).layer
  for(const reference of [...layerRefs.map(key=>l[key]),...l.fx.flatMap(f=>[f.mapFrom,f.maskFrom,f.inputFrom])]){
   if(reference&&nodes.has(reference))owners.add(nodes.get(reference).layer.id)
  }
 }
 return {version:1,kind:'layers',name:group.name,layers:structuredClone(p.layers.filter(l=>owners.has(l.id))),nodes:[...group.nodes],...compound}
}
function cloneBundle(preset){
 const layers=structuredClone(preset.layers),ids=new Map()
 for(const l of layers){ids.set(l.id,uid());for(const f of l.fx)ids.set(f.id,uid())}
 for(const l of layers){
  l.id=ids.get(l.id)
  for(const key of layerRefs)if(l[key]){const next=ids.get(l[key]);if(next)l[key]=next;else delete l[key]}
  for(const key of ['pos','audioPos','numberPos','endPos'])delete l[key]
  for(const f of l.fx){
   f.id=ids.get(f.id);delete f.pos
   for(const key of ['mapFrom','maskFrom','inputFrom'])if(f[key]){const next=ids.get(f[key]);if(next)f[key]=next;else delete f[key]}
  }
 }
 return {layers,ids,nodes:preset.nodes.map(id=>ids.get(id)).filter(Boolean)}
}
export function instantiateGroup(p,preset,targetId){
 if(preset?.version!==1||!['effects','layers'].includes(preset.kind)||typeof preset.name!=='string')throw Error('Неверный формат группы')
 // Build on a clone and publish only after validation, including group IDs.
 const candidate=structuredClone(p)
 let nodes,layerId,ids
 if(preset.kind==='effects'){
  const target=candidate.layers.find(l=>l.id===targetId)
  if(!target)throw Error('Сначала выберите слой для цепочки эффектов')
  if(!Array.isArray(preset.fx)||!preset.fx.length)throw Error('Пустая цепочка эффектов')
  const previous=imageOutput(candidate,target.id)
  const fx=structuredClone(preset.fx).map(f=>({...f,id:uid()}))
  ids=new Map(preset.fx.map((f,i)=>[f.id,fx[i].id]))
  for(const f of fx)if(f.inputFrom){const next=ids.get(f.inputFrom);if(next)f.inputFrom=next;else delete f.inputFrom}
  if(target.outputFrom){fx[0].inputFrom=previous;target.outputFrom=fx.at(-1).id}
  target.fx.push(...fx);nodes=fx.map(f=>f.id);layerId=target.id
 }else{
  if(!Array.isArray(preset.layers)||!preset.layers.length||!Array.isArray(preset.nodes))throw Error('Пустая группа')
  const copy=cloneBundle(preset)
  candidate.layers.push(...copy.layers);nodes=copy.nodes;layerId=copy.layers[0].id;ids=copy.ids
 }
 const group=createGroup(candidate,preset.name,nodes)
 if(!group)throw Error('Не удалось создать группу')
 if(preset.collapsed!==undefined)group.collapsed=preset.collapsed
 if(preset.ports!==undefined){
  if(!preset.ports||typeof preset.ports!=='object'||Array.isArray(preset.ports)||Object.keys(preset.ports).some(key=>!['inputs','outputs'].includes(key)))throw Error('Неверные порты группы')
  group.ports={}
  for(const direction of ['inputs','outputs'])if(preset.ports[direction]!==undefined){
   const names=preset.ports[direction]
   if(!names||typeof names!=='object'||Array.isArray(names))throw Error('Неверные порты группы')
   group.ports[direction]=Object.fromEntries(Object.entries(names).map(([id,name])=>{
    const next=ids.get(id)
    if(!next||!nodes.includes(next))throw Error('Неизвестный порт группы')
    return [next,name]
   }))
  }
 }
 validateGraph(candidate)
 validateTyped(candidate)
 return {project:candidate,groupId:group.id,layerId}
}
