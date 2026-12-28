import {isThreeKind} from './three-model.js'
// Legacy Geometry links route 2D scale/angle. Between 3D layers, route the
// evaluated source geometry/model bundle while preserving destination transforms.
export const typedFields=Object.freeze({color:'colorFrom',vector:'vectorFrom',geometry:'geometryFrom',trigger:'triggerFrom'})
const fields=Object.values(typedFields)
export const TRIGGER_THRESHOLD=.5
const properties={color:['color'],vector:['x','y'],geometry:['scale','angle']}
const layerMap=p=>new Map(p.layers.map(l=>[l.id,l]))

// A combined directed graph for control ports; reject cross-type cycles too.
// Iterative DFS avoids a recursive validator on large imported projects.
function assertAcyclic(layers){
 const active=new Set(),done=new Set()
 for(const id of layers.keys()){
  if(done.has(id))continue
  const stack=[[id,0]];active.add(id)
  while(stack.length){
   const entry=stack.at(-1),node=layers.get(entry[0])
   if(entry[1]>=fields.length){active.delete(entry[0]);done.add(entry[0]);stack.pop();continue}
   const source=node[fields[entry[1]++]]
   if(source==null||done.has(source))continue
   if(active.has(source))throw Error('Циклическая связь управляющих портов')
   active.add(source);stack.push([source,0])
  }
 }
}
export function validateTyped(p){
 const layers=layerMap(p)
 for(const l of p.layers)for(const field of fields){
  const id=l[field]
  if(id==null)continue
  if(typeof id!=='string'||!id||id===l.id||!layers.has(id))throw Error('Недопустимый источник управляющего порта')
 }
 assertAcyclic(layers)
 return true
}
export function connectTyped(p,type,from,to){
 if(!Object.hasOwn(typedFields,type)||from===to)return false
 const layers=layerMap(p),source=layers.get(from),dest=layers.get(to)
 if(!source||!dest)return false
 const field=typedFields[type],had=Object.hasOwn(dest,field),old=dest[field]
 dest[field]=from
 try{validateTyped(p);return true}catch{
  if(had)dest[field]=old;else delete dest[field]
  return false
 }
}
export function disconnectTyped(p,type,to){
 if(!Object.hasOwn(typedFields,type))return false
 const dest=layerMap(p).get(to)
 if(!dest)return false
 delete dest[typedFields[type]]
 return true
}
// Keep valid links in project order; drop invalid or cyclic ones deterministically.
export function pruneTyped(p){
 const links=[]
 for(const l of p.layers)for(const [type,field] of Object.entries(typedFields)){
  if(l[field]!=null)links.push([type,l[field],l.id])
  delete l[field]
 }
 for(const [type,source,dest] of links)connectTyped(p,type,source,dest)
}

// Apply keyframe-evaluated values. Input and output arrays are distinct from
// saved project layers; source chains are resolved before their consumers.
export function evaluateTyped(layers,levels=[]){
 if(!layers.some(l=>fields.some(f=>l[f]!=null)))return layers
 const map=new Map(layers.map(l=>[l.id,l]))
 for(const [type,keys] of Object.entries(properties)){
  const field=typedFields[type],done=new Set()
  for(const l of layers){
   const chain=[],active=new Set()
   let node=l
   while(node&&!done.has(node.id)){
    if(active.has(node.id))throw Error('Циклическая связь управляющих портов')
    active.add(node.id);chain.push(node)
    node=map.get(node[field])
   }
   while(chain.length){
    const dest=chain.pop(),source=map.get(dest[field])
    if(source){
     if(type==='geometry'&&isThreeKind(source.kind)&&isThreeKind(dest.kind)){
      dest.geometryKind=source.geometryKind??source.kind
      dest.geometryModel=source.geometryKind?source.geometryModel:source.model
     }else for(const key of keys)dest[key]=source[key]
    }
    done.add(dest.id)
   }
  }
 }
 for(const dest of layers){
  if(dest.triggerFrom!=null){
   const source=map.get(dest.triggerFrom)
   dest.triggerActive=!!source&&(levels[source.band-1]||0)>TRIGGER_THRESHOLD
  }
 }
 return layers
}
export function compositionOpacity(l,levels){
 if(l.triggerActive===false)return 0
 const extra=l.target==='opacity'&&!l.modulations?.opacity?(levels[l.band-1]||0)*l.response/100:0
 return Math.min(1,l.opacity/100+extra)
}
