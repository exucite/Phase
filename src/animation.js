import {evaluateTyped} from './typed-ports.js'
import {evaluateModulation} from './modulation.js'
import {isThreeKind,threeLabels,threeRanges} from './three-model.js'
export const properties={power:'Сила',speed:'Скорость',response:'Отклик',scale:'Масштаб',angle:'Угол',opacity:'Непрозрачность',x:'X',y:'Y',...threeLabels}
const DEFAULT_BEZIER=Object.freeze([.25,.1,.25,1])
const clamp01=x=>Math.max(0,Math.min(1,x))
// Solve x(u)=time rather than mistakenly evaluating y(time). A safeguarded
// Newton step speeds ordinary curves; bisection handles flat derivatives,
// coincident control points and very steep timing curves deterministically.
export function cubicBezier(x,handles=DEFAULT_BEZIER){
 if(!Number.isFinite(x))return x===Infinity?1:0
 if(x<=0)return 0
 if(x>=1)return 1
 if(!Array.isArray(handles)||handles.length!==4||!handles.every(Number.isFinite))handles=DEFAULT_BEZIER
 const [x1,y1,x2,y2]=[clamp01(handles[0]),handles[1],clamp01(handles[2]),handles[3]]
 const coordinate=(u,a,b)=>{
  const v=1-u
  return 3*v*v*u*a+3*v*u*u*b+u*u*u
 }
 const derivative=(u,a,b)=>3*((1-u)**2*a+2*(1-u)*u*(b-a)+u*u*(1-b))
 let lo=0,hi=1,u=x
 for(let n=0;n<64;n++){
  const error=coordinate(u,x1,x2)-x
  if(error===0)break
  if(error>0)hi=u;else lo=u
  if(hi-lo<1e-12){u=(lo+hi)/2;break}
  const slope=derivative(u,x1,x2)
  const next=slope>1e-12?u-error/slope:NaN
  // Do not let a nearly stationary Newton step starve the bracket reduction.
  const margin=(hi-lo)*.05
  u=Number.isFinite(next)&&next>lo+margin&&next<hi-margin?next:(lo+hi)/2
 }
 return coordinate(u,y1,y2)
}
export const easing={
 Linear:x=>x,'Ease In':x=>x*x,'Ease Out':x=>1-(1-x)**2,
 'Ease In Out':x=>x*x*(3-2*x),Hold:()=>0,
 'Cubic Bézier':x=>cubicBezier(x),
 Bounce:x=>{
  const n=7.5625,d=2.75
  if(x<1/d)return n*x*x
  if(x<2/d)return n*(x-1.5/d)**2+.75
  if(x<2.5/d)return n*(x-2.25/d)**2+.9375
  return n*(x-2.625/d)**2+.984375
 },
 Elastic:x=>x===0||x===1?x:2**(-10*x)*Math.sin((10*x-.75)*2*Math.PI/3)+1
}
export function curveValue(ease,x,bezier){
 if(ease==='Cubic Bézier')return cubicBezier(x,bezier)
 if(!Number.isFinite(x))x=x===Infinity?1:0
 return (Object.hasOwn(easing,ease)?easing[ease]:easing.Linear)(clamp01(x))
}
export function sample(keys,time){
 if(!keys?.length)return undefined
 if(Number.isNaN(time))return keys[0].value
 let lo=0,hi=keys.length
 while(lo<hi){const mid=lo+Math.floor((hi-lo)/2);if(keys[mid].time>time)hi=mid;else lo=mid+1}
 if(lo===keys.length)return keys.at(-1).value
 if(lo===0)return keys[0].value
 const a=keys[lo-1],b=keys[lo],duration=b.time-a.time
 if(time===a.time||duration<=0)return a.value
 return a.value+(b.value-a.value)*curveValue(a.ease,(time-a.time)/duration,a.bezier)
}
export function evaluate(p,time,levels=[],spectrum=()=>levels){
 const sources=new Map(p.layers.map(l=>[l.id,l]))
 const evaluated=p.layers.map(l=>{
  const out={...l}
  if(l.audioFrom)out.band=sources.get(l.audioFrom)?.band??0
  if(l.numberFrom)out.response=sources.get(l.numberFrom)?.response??0
  for(const [key,keys] of Object.entries(l.keys||{})){
   if(keys.length)out[key]=sample(keys,time)
  }
  for(const [key,config] of Object.entries(l.modulations||{})){
   if(config&&Object.hasOwn(properties,key))out[key]=evaluateModulation(config,{time,levels,spectrum,events:p.controlEvents||[],seed:p.seed??42})
  }
  if(isThreeKind(out.kind))for(const [parameter,[min,max]] of Object.entries(threeRanges)){
   if(!Number.isFinite(out[parameter]))continue
   out[parameter]=Math.max(min,Math.min(max,out[parameter]))
   if(parameter==='detail')out[parameter]=Math.round(out[parameter])
  }
  out.opacity=Math.max(0,Math.min(100,out.opacity))
  return out
 })
 // A legacy Number link remains one hop. When source response itself is
 // modulated/keyframed, route its evaluated number, not the saved raw dial.
 const outputs=new Map(evaluated.map(l=>[l.id,l]))
 for(const dest of evaluated){
  const source=outputs.get(dest.numberFrom)
  if(source&&(source.modulations?.response||source.keys?.response?.length)&&!dest.modulations?.response&&!dest.keys?.response?.length)dest.response=source.response
 }
 return evaluateTyped(evaluated,levels)
}

// Effect keyframes animate strength; audio modulation then adds the selected
// band's normalized amplitude times response, clamped to the public 0..100 range.
export function evaluateEffect(fx,time,levels=[],spectrum=()=>levels,project={}){
 const clamp100=x=>Math.max(0,Math.min(100,x))
 let result=fx
 for(const key of ['mix','response']){
  const keys=fx.parameterKeys?.[key]
  if(keys?.length){if(result===fx)result={...fx};result[key]=clamp100(sample(keys,time))}
 }
 if(fx.modulation)return {...result,value:clamp100(evaluateModulation(fx.modulation,{time,levels,spectrum,events:project.controlEvents||[],seed:project.seed??42}))}
 if(!fx.keys?.length&&!(fx.band&&result.response))return result
 const base=fx.keys?.length?sample(fx.keys,time):fx.value
 const signal=fx.band?clamp01(levels[fx.band-1]||0):0
 return {...result,value:clamp100(base+signal*(result.response||0))}
}
