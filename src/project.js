import {properties,easing} from './animation.js'
import {validateGraph} from './node-graph.js'
import {validateTyped} from './typed-ports.js'
export const version=2
export const bands=['Выкл.','Бас','Громкость','Верхи','Суббас','Низкая середина','Середина','Верхняя середина','Присутствие']
import {effectBlends} from './effects.js'
export {effectBlends}
export const targets={power:'Силой',angle:'Углом',scale:'Масштабом',opacity:'Яркостью'}
export const uid=()=>crypto.randomUUID?.()??crypto.getRandomValues(new Uint32Array(4)).join('-')
export function migrate(input){
 const p=structuredClone(input)
 if(![undefined,1,version].includes(p.version))throw Error('Неизвестный формат')
 p.version=version
 if(p.markers!=null&&(!Array.isArray(p.markers)||p.markers.some(t=>!Number.isFinite(t)||t<0)))throw Error('Маркеры')
 if(p.bpm!=null&&(!Number.isFinite(p.bpm)||p.bpm<30||p.bpm>300))throw Error('BPM')
 if(p.snap!=null&&![0,2,4,8,16].includes(p.snap))throw Error('Сетка')
 p.seed??=42
 const ids=new Set()
 for(const l of p.layers){
  for(const entry of [l,...l.fx]){
   entry.id??=uid()
   if(typeof entry.id!=='string'||!/^[\w-]{1,80}$/.test(entry.id)||ids.has(entry.id))throw Error('Некорректный ID')
   ids.add(entry.id)
   for(const pos of [entry.pos,entry.audioPos,entry.numberPos,entry.endPos]){
    if(pos!=null&&(!Array.isArray(pos)||pos.length!==2||!pos.every(n=>Number.isFinite(n)&&n>=0&&n<=20000)))throw Error('Позиция')
   }
  }
  if(!bands[l.band]||!Number.isInteger(l.band)||!Object.hasOwn(targets,l.target)||typeof l.text!=='string')throw Error('Сигнал')
 }
 for(const l of p.layers){
  for(const f of l.fx){
   if(f.mapFrom&&(f.name!=='Displacement Map'||!p.layers.some(x=>x.id===f.mapFrom)))throw Error('Карта')
   if(f.maskFrom&&!p.layers.some(x=>x.id===f.maskFrom))throw Error('Маска эффекта')
   for(const key of ['mix','response'])if(f[key]!=null&&(!Number.isFinite(f[key])||f[key]<0||f[key]>100))throw Error('Параметр эффекта')
   if(f.blend!=null&&!effectBlends.includes(f.blend))throw Error('Смешивание эффекта')
   if(f.band!=null&&(!Number.isInteger(f.band)||f.band<0||f.band>=bands.length))throw Error('Сигнал эффекта')
   if(f.keys!=null){
    if(!Array.isArray(f.keys))throw Error('Ключи эффекта')
    let last=-1
    for(const k of f.keys){if(!Number.isFinite(k.time)||k.time<0||k.time<=last||!Number.isFinite(k.value)||k.value<0||k.value>100||!Object.hasOwn(easing,k.ease))throw Error('Ключ эффекта');last=k.time}
   }
  }
  for(const key of ['audioFrom','numberFrom'])if(l[key]&&!p.layers.some(x=>x.id===l[key]))throw Error('Источник отсутствует')
  for(const [key,list] of Object.entries(l.keys||{})){
   if(!Object.hasOwn(properties,key)||!Array.isArray(list))throw Error('Параметр')
   let last=-1
   for(const item of list){
    if(!Number.isFinite(item.time)||item.time<0||item.time<=last||!Number.isFinite(item.value)||typeof item.ease!=='string'||!Object.hasOwn(easing,item.ease))throw Error('Ключ')
    last=item.time
   }
  }
 }
 for(const l of p.layers)if(l.mask&&!canMask(p,l,l.mask))throw Error('Ошибка маски')
 validateGraph(p)
 validateTyped(p)
 return p
}
export function canMask(p,l,id){
 const seen=new Set([l.id])
 while(id){
  const source=p.layers.find(x=>x.id===id)
  if(!source||seen.has(id))return false
  seen.add(id)
  id=source.mask
 }
 return true
}
export function move(p,from,to){
 const owner=p.layers.find(l=>l.fx.some(f=>f.id===from))
 const dest=p.layers.find(l=>l.id===to||l.fx.some(f=>f.id===to))
 if(!owner||!dest||from===to)return false
 const oldOwner=owner.fx.slice(),oldDest=dest.fx.slice()
 const [fx]=owner.fx.splice(owner.fx.findIndex(f=>f.id===from),1)
 dest.fx.splice(dest.id===to?0:dest.fx.findIndex(f=>f.id===to)+1,0,fx)
 try{validateGraph(p);return true}catch{
  owner.fx.splice(0,owner.fx.length,...oldOwner)
  if(owner!==dest)dest.fx.splice(0,dest.fx.length,...oldDest)
  return false
 }
}
export function history(limit=50){
 let past=[],future=[],last
 return {
  record(p){
   const next=JSON.stringify(p)
   if(next===last)return false
   if(last){past.push(last);if(past.length>limit)past.shift()}
   last=next
   future=[]
   return true
  },
  get undo(){return !!past.length},
  get redo(){return !!future.length},
  step(forward){
   const [src,dest]=forward?[future,past]:[past,future]
   if(!src.length)return
   dest.push(last)
   last=src.pop()
   return JSON.parse(last)
  }
 }
}
