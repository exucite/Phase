import {properties} from './animation.js'
import {validateKeyTrack,keyRange,validateLoop} from './keyframes.js'
import {validateGraph} from './node-graph.js'
import {validateTyped} from './typed-ports.js'
import {normalizeThree,threeLabels,threeRanges} from './three-model.js'
export const version=2
export const bands=['Выкл.','Бас','Громкость','Верхи','Суббас','Низкая середина','Середина','Верхняя середина','Присутствие']
import {effectBlends} from './effects.js'
export {effectBlends}
export const targets={power:'Силой',angle:'Углом',scale:'Масштабом',opacity:'Яркостью'}
export const uid=()=>crypto.randomUUID?.()??crypto.getRandomValues(new Uint32Array(4)).join('-')
// Additive modulation/control recording fields; absent fields keep legacy behavior.
export const modulationSources=Object.freeze(['band','range','beat','kick','snare','hihat','sine','triangle','saw','random','noise','timer','pointer','keyboard'])
export const modulationParameters=Object.freeze({power:'Сила',speed:'Скорость',response:'Реакция',x:'X',y:'Y',scale:'Масштаб',angle:'Угол',opacity:'Непрозрачность',...threeLabels})
export const modulationRanges=Object.freeze(Object.fromEntries(Object.entries({power:[0,100],speed:[0,100],response:[0,100],x:[0,100],y:[0,100],scale:[1,300],angle:[-180,180],opacity:[0,100],strength:[0,100],value:[0,100],...threeRanges}).map(([id,bounds])=>[id,Object.freeze(bounds)])))
export const maxControlEvents=100000
const bounded=(value,min,max)=>Number.isFinite(value)&&value>=min&&value<=max
const plainRecord=obj=>obj!==null&&typeof obj==='object'&&!Array.isArray(obj)&&[null,Object.prototype].includes(Object.getPrototypeOf(obj))
const validKey=value=>typeof value==='string'&&value.length>=1&&value.length<=64&&!/[\u0000-\u001f\u007f]/.test(value)
export function defaultModulation(parameter,source='band'){
 if(!Object.hasOwn(modulationRanges,parameter)||!modulationSources.includes(source))throw Error('Параметр модуляции')
 const [min,max]=modulationRanges[parameter]
 return {source,band:1,low:60,high:250,sensitivity:100,attack:15,release:350,smoothing:0,min,max,invert:false,rate:1,division:4,axis:'x',key:'Space'}
}
function normalizeModulation(config,parameter){
 if(!plainRecord(config)||!modulationSources.includes(config.source))throw Error('Источник модуляции')
 const defaults=defaultModulation(parameter,config.source)
 if(Object.keys(config).some(key=>!Object.hasOwn(defaults,key)))throw Error('Неизвестная настройка модуляции')
 const value={...defaults,...config},[min,max]=modulationRanges[parameter]
 if(!Number.isInteger(value.band)||!bounded(value.band,1,8)||!bounded(value.low,0,24000)||!bounded(value.high,0,24000)||value.low>=value.high||
  !bounded(value.sensitivity,0,100)||!bounded(value.attack,0,60000)||!bounded(value.release,0,60000)||!bounded(value.smoothing,0,100)||
  !bounded(value.min,min,max)||!bounded(value.max,min,max)||value.min>value.max||typeof value.invert!=='boolean'||!bounded(value.rate,.001,100)||
  ![2,4,8,16].includes(value.division)||!['x','y'].includes(value.axis)||!validKey(value.key))throw Error('Некорректная настройка модуляции')
 return value
}
function validateControlEvents(p){
 if(p.controlEvents==null)return
 if(!Array.isArray(p.controlEvents)||p.controlEvents.length>maxControlEvents)throw Error('События управления')
 let last=-1
 for(const event of p.controlEvents){
  if(!plainRecord(event)||!Number.isFinite(event.time)||event.time<0||event.time<last)throw Error('Время события управления')
  if(event.type==='pointer'){
   if(!bounded(event.x,0,1)||!bounded(event.y,0,1)||Object.keys(event).some(key=>!['time','type','x','y'].includes(key)))throw Error('Координаты события управления')
  }else if(event.type==='keyboard'){
   if(!validKey(event.key)||typeof event.down!=='boolean'||Object.keys(event).some(key=>!['time','type','key','down'].includes(key)))throw Error('Клавиша события управления')
  }else throw Error('Тип события управления')
  last=event.time
 }
}
export function migrate(input){
 const p=structuredClone(input)
 if(![undefined,1,version].includes(p.version))throw Error('Неизвестный формат')
 p.version=version
 if(p.markers!=null&&(!Array.isArray(p.markers)||p.markers.some(t=>!Number.isFinite(t)||t<0)))throw Error('Маркеры')
 if(p.bpm!=null&&(!Number.isFinite(p.bpm)||p.bpm<30||p.bpm>300))throw Error('BPM')
 if(p.bpmMode!=null&&!['auto','manual'].includes(p.bpmMode))throw Error('Режим темпа')
 if(p.snap!=null&&![0,2,4,8,16].includes(p.snap))throw Error('Сетка')
 p.seed??=42
 validateControlEvents(p)
 if(p.loop!=null)validateLoop(p.loop)
 const ids=new Set()
 for(const l of p.layers){
  normalizeThree(l)
  // Geometry links produce these values only in evaluated frames. Never persist them.
  delete l.geometryKind
  delete l.geometryModel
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
  if(l.modulations!=null){
   if(!plainRecord(l.modulations))throw Error('Модуляции слоя')
   l.modulations=Object.fromEntries(Object.entries(l.modulations).map(([parameter,config])=>{
    if(!Object.hasOwn(modulationParameters,parameter))throw Error('Параметр модуляции слоя')
    return [parameter,normalizeModulation(config,parameter)]
   }))
  }
  for(const f of l.fx){
   if(f.modulation!=null)f.modulation=normalizeModulation(f.modulation,'strength')
   if(f.mapFrom&&(f.name!=='Displacement Map'||!p.layers.some(x=>x.id===f.mapFrom)))throw Error('Карта')
   if(f.maskFrom&&!p.layers.some(x=>x.id===f.maskFrom))throw Error('Маска эффекта')
   for(const key of ['mix','response'])if(f[key]!=null&&(!Number.isFinite(f[key])||f[key]<0||f[key]>100))throw Error('Параметр эффекта')
   if(f.blend!=null&&!effectBlends.includes(f.blend))throw Error('Смешивание эффекта')
   if(f.band!=null&&(!Number.isInteger(f.band)||f.band<0||f.band>=bands.length))throw Error('Сигнал эффекта')
   if(f.keys!=null)f.keys=validateKeyTrack(f.keys,keyRange('strength'))
   if(f.parameterKeys!=null){
    if(!plainRecord(f.parameterKeys))throw Error('Ключи параметров эффекта')
    f.parameterKeys=Object.fromEntries(Object.entries(f.parameterKeys).map(([parameter,keys])=>{
     if(!['mix','response'].includes(parameter))throw Error('Параметр ключей эффекта')
     return [parameter,validateKeyTrack(keys,keyRange(parameter))]
    }))
   }
  }
  for(const key of ['audioFrom','numberFrom'])if(l[key]&&!p.layers.some(x=>x.id===l[key]))throw Error('Источник отсутствует')
  if(l.keys!=null){
   if(!plainRecord(l.keys))throw Error('Ключи слоя')
   l.keys=Object.fromEntries(Object.entries(l.keys).map(([parameter,keys])=>{
    if(!Object.hasOwn(properties,parameter))throw Error('Параметр ключей слоя')
    // Legacy projects permitted finite key values beyond the editor's range.
    // Preserve them on import; timeline edits may enforce keyRange(parameter).
    return [parameter,validateKeyTrack(keys,Object.hasOwn(threeRanges,parameter)?keyRange(parameter):undefined)]
   }))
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
