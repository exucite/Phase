// Modulators are pure functions of frame time and recorded controls. A bounded
// history reconstructs attack/release/smoothing identically during seek/export.
const clamp=x=>Math.max(0,Math.min(1,Number.isFinite(+x)?+x:0))
const audioSources=new Set(['band','range','beat','kick','snare','hihat'])
const subdivisions={2:'half',4:'quarter',8:'eighth',16:'sixteenth'}
function hash(cell,seed){
 let x=(cell|0)^((seed??42)|0)
 x=Math.imul(x^(x>>>16),0x45d9f3b)
 x=Math.imul(x^(x>>>16),0x45d9f3b)
 return ((x^(x>>>16))>>>0)/4294967295
}
function recorded(events,time,source,config){
 // The event list is sorted with stable order for simultaneous events.
 let lo=0,hi=events.length
 while(lo<hi){const mid=(lo+hi)>>>1;if(events[mid].time<=time)lo=mid+1;else hi=mid}
 for(let i=lo-1;i>=0;i--){
  const event=events[i]
  if(source==='pointer'&&event.type==='pointer')return event[config.axis==='y'?'y':'x']
  if(source==='keyboard'&&event.type==='keyboard'&&event.key===(config.key??'Space'))return event.down?1:0
 }
 return 0
}
function raw(config,time,levels,events,seed){
 const rate=config.rate??1,phase=time*rate,position=phase-Math.floor(phase)
 const features=levels?.features
 switch(config.source){
  case 'band':return levels?.[(config.band??1)-1]??0
  case 'range':return typeof features?.bandAt==='function'?features.bandAt(config.low??60,config.high??250):0
  case 'beat':return features?.[subdivisions[config.division??4]]??features?.beat??0
  case 'kick':case 'snare':case 'hihat':return features?.[config.source]??0
  case 'sine':return (1+Math.sin(phase*Math.PI*2))/2
  case 'triangle':return 1-Math.abs(2*position-1)
  case 'saw':return position
  case 'random':return hash(Math.floor(phase),config.seed??seed)
  case 'noise':{const k=Math.floor(phase),a=hash(k,config.seed??seed),b=hash(k+1,config.seed??seed),t=position*position*(3-2*position);return a+(b-a)*t}
  case 'timer':return clamp(phase)
  case 'pointer':case 'keyboard':return recorded(events,time,config.source,config)
  default:return 0
 }
}
export function hasModulations(project){
 return project.layers.some(l=>Object.keys(l.modulations||{}).length||l.fx.some(f=>f.modulation))
}
export function cachedSpectrum(time,levels,spectrum){
 const samples=new Map([[time,levels]])
 return at=>{if(!samples.has(at))samples.set(at,spectrum(at)||[]);return samples.get(at)}
}
export function evaluateModulation(config,{time=0,levels=[],spectrum=()=>levels,events=[],seed=42}={}){
 const t=Math.max(0,time),sensitivity=clamp((config.sensitivity??100)/100)
 const sample=at=>clamp(raw(config,at,at===time?levels:(audioSources.has(config.source)?spectrum(at):[]),events,seed))*sensitivity
 const attack=Math.max(0,(config.attack??0)/1000),release=Math.max(0,(config.release??0)/1000),smooth=clamp((config.smoothing??0)/100)*.3
 const tau=Math.max(attack,release,smooth)
 let value
 if(!tau)value=sample(t)
 else{
  // At most 120 integration steps; choose a denser grid for short constants.
  const horizon=Math.min(360,6*tau),start=Math.max(0,t-horizon)
  const steps=Math.min(120,Math.max(1,Math.ceil((t-start)*60)))
  const dt=(t-start)/steps
  let envelope=start>0||attack===0?sample(start):0
  let filtered=start>0||smooth===0?envelope:0
  const coefficient=constant=>constant>0?1-Math.exp(-dt/constant):1
  for(let i=1;i<=steps;i++){
   const target=sample(i===steps?t:start+i*dt)
   envelope+=(target-envelope)*coefficient(target>envelope?attack:release)
   filtered+=(envelope-filtered)*coefficient(smooth)
  }
  value=filtered
 }
 value=clamp(value)
 if(config.invert)value=1-value
 const min=Number.isFinite(config.min)?config.min:0,max=Number.isFinite(config.max)?config.max:100
 return min+(max-min)*value
}
