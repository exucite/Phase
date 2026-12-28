import {threeRanges} from './three-model.js'
// Animation model helpers are independent of the renderer and mutate a track
// only after validating the proposed change. Keys are sorted by exact time.
export const defaultBezier=Object.freeze([.25,.1,.25,1])
export const keyEases=Object.freeze(['Linear','Ease In','Ease Out','Ease In Out','Hold','Bounce','Elastic','Cubic Bézier'])
const ranges=Object.freeze({power:[0,100],speed:[0,100],response:[0,100],x:[0,100],y:[0,100],scale:[1,300],angle:[-180,180],opacity:[0,100],strength:[0,100],value:[0,100],mix:[0,100],...threeRanges})
export function keyRange(parameter){return Object.hasOwn(ranges,parameter)?[...ranges[parameter]]:null}
function bounds(range){
 if(range==null)return null
 const pair=typeof range==='string'?keyRange(range):range
 if(!Array.isArray(pair)||pair.length!==2||!Array.from(pair).every(Number.isFinite)||pair[0]>pair[1])throw Error('Диапазон ключа')
 return pair
}
const plainRecord=obj=>obj!==null&&typeof obj==='object'&&!Array.isArray(obj)&&[null,Object.prototype].includes(Object.getPrototypeOf(obj))
export function normalizeKey(key,range){
 if(!plainRecord(key)||!Number.isFinite(key.time)||key.time<0||!Number.isFinite(key.value)||!keyEases.includes(key.ease))throw Error('Некорректный ключ анимации')
 const r=bounds(range)
 if(r&&(key.value<r[0]||key.value>r[1]))throw Error('Значение ключа вне диапазона')
 const result={...key}
 if(key.bezier!==undefined||key.ease==='Cubic Bézier'){
  const b=key.bezier===undefined?defaultBezier:key.bezier
  if(!Array.isArray(b)||b.length!==4||!Array.from(b).every(Number.isFinite)||b[0]<0||b[0]>1||b[2]<0||b[2]>1||b[1]<-2||b[1]>3||b[3]<-2||b[3]>3)throw Error('Некорректная кривая Безье')
  result.bezier=[...b]
 }
 return result
}
export function validateKeyTrack(keys,range){
 if(!Array.isArray(keys))throw Error('Некорректная дорожка ключей')
 let last=-1
 return Array.from(keys,key=>{
  const result=normalizeKey(key,range)
  if(result.time<=last)throw Error('Времена ключей должны строго возрастать')
  last=result.time
  return result
 })
}
export function upsertKey(keys,key,range){
 try{
  validateKeyTrack(keys)
  const next=normalizeKey(key,range)
  const at=keys.findIndex(k=>k.time>=next.time)
  if(at<0)keys.push(next)
  else keys.splice(at,keys[at].time===next.time?1:0,next)
  return true
 }catch{return false}
}
export function moveKey(keys,index,newTime,newValue,range){
 try{
  validateKeyTrack(keys)
  if(!Number.isInteger(index)||!keys[index]||keys.some((key,i)=>i!==index&&key.time===newTime))return false
  const original=keys[index]
  const next=normalizeKey({...original,time:newTime,value:newValue===undefined?original.value:newValue},range)
  const proposed=keys.filter((_,i)=>i!==index)
  proposed.push(next)
  proposed.sort((a,b)=>a.time-b.time)
  validateKeyTrack(proposed)
  keys.splice(index,1)
  const at=keys.findIndex(key=>key.time>newTime)
  keys.splice(at<0?keys.length:at,0,next)
  return true
 }catch{return false}
}
export function deleteKey(keys,index){
 if(!Array.isArray(keys)||!Number.isInteger(index)||index<0||index>=keys.length)return false
 keys.splice(index,1)
 return true
}
export function setKeyEase(keys,index,ease,bezier){
 try{
  validateKeyTrack(keys)
  if(!Number.isInteger(index)||!keys[index])return false
  const next={...keys[index],ease}
  if(ease==='Cubic Bézier')next.bezier=bezier===undefined?(next.bezier??defaultBezier):bezier
  else if(bezier!==undefined)next.bezier=bezier
  else delete next.bezier
  keys[index]=normalizeKey(next)
  return true
 }catch{return false}
}
export function validateLoop(loop){
 if(!plainRecord(loop)||typeof loop.enabled!=='boolean'||![loop.start,loop.end,loop.blend].every(Number.isFinite)||loop.start<0||loop.end<=loop.start||loop.blend<0||loop.blend>(loop.end-loop.start)/2)throw Error('Некорректный диапазон цикла')
 return loop
}
