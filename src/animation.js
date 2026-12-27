export const properties={power:'Сила',scale:'Масштаб',angle:'Угол',opacity:'Непрозрачность',x:'X',y:'Y'}
export const easing={
 Linear:x=>x,'Ease In':x=>x*x,'Ease Out':x=>1-(1-x)**2,
 'Ease In Out':x=>x*x*(3-2*x),Hold:()=>0,
 Bounce:x=>{
  const n=7.5625,d=2.75
  if(x<1/d)return n*x*x
  if(x<2/d)return n*(x-1.5/d)**2+.75
  if(x<2.5/d)return n*(x-2.25/d)**2+.9375
  return n*(x-2.625/d)**2+.984375
 },
 Elastic:x=>x===0||x===1?x:2**(-10*x)*Math.sin((10*x-.75)*2*Math.PI/3)+1
}
export function sample(keys,time){
 const end=keys.findIndex(k=>k.time>time)
 if(end===-1)return keys.at(-1).value
 if(end===0)return keys[0].value
 const a=keys[end-1],b=keys[end]
 return a.value+(b.value-a.value)*easing[a.ease]((time-a.time)/(b.time-a.time))
}
export function evaluate(p,time){
 const sources=new Map(p.layers.map(l=>[l.id,l]))
 return p.layers.map(l=>{
  const out={...l}
  if(l.audioFrom)out.band=sources.get(l.audioFrom)?.band??0
  if(l.numberFrom)out.response=sources.get(l.numberFrom)?.response??0
  for(const [key,keys] of Object.entries(l.keys||{})){
   if(keys.length)out[key]=sample(keys,time)
  }
  out.opacity=Math.max(0,Math.min(100,out.opacity))
  return out
 })
}
