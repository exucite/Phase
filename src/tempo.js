// Estimate tempo from positive changes in the 60 Hz energy envelope.
export function estimate(levels){
 if(levels.length<180)return null
 const energy=levels.slice(0,60*120).map(([bass,volume])=>bass+volume)
 const onset=energy.map((x,i)=>Math.max(0,x-(energy[i-1]??x)))
 let best=0,result=null
 for(let lag=18;lag<=60;lag++){
  let a=0,b=0,c=0
  for(let i=lag;i<onset.length;i++){
   a+=onset[i]*onset[i-lag]
   b+=onset[i]**2
   c+=onset[i-lag]**2
  }
  const score=a/Math.sqrt(b*c||1)
  if(score>.1&&score>best){best=score;result=Math.round(3600/lag)}
 }
 return result
}
export function quantize(t,bpm,division){
 if(!division)return t
 const step=60/bpm*4/division
 return Math.round(t/step)*step
}
export function tapTempo(){
 let times=[]
 return now=>{
  if(now-times.at(-1)>2000)times=[]
  times.push(now)
  if(times.length>8)times.shift()
  if(times.length<2)return null
  return Math.max(30,Math.min(300,Math.round(60000*(times.length-1)/(now-times[0]))))
 }
}
