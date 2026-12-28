import {evaluate,evaluateEffect} from './animation.js'
import {draw} from './generators.js'
import {effect,hasEffectControls,effectNeedsMix,blendEffect,mixEffect} from './effects.js'
import {nodeIndex} from './node-graph.js'
import {compositionOpacity} from './typed-ports.js'
import {hasModulations,cachedSpectrum} from './modulation.js'

export const hasGraphLinks=project=>project.layers.some(l=>l.outputFrom||l.fx.some(f=>f.inputFrom||f.modulation||hasEffectControls(f)))

// Renderer callers can construct an unsaved layer() directly. The saved model
// already has durable IDs; assign temporary IDs only for an unlinked chain.
export function graphRenderProject(project){
 if(!project.layers.some(l=>!l.id||l.fx.some(f=>!f.id)))return project
 if(project.layers.some(l=>l.outputFrom||l.fx.some(f=>f.inputFrom)))return project
 const used=new Set(project.layers.flatMap(l=>[l.id,...l.fx.map(f=>f.id)]))
 let n=0
 function uid(){let id;do{id='__render-'+n++}while(used.has(id));used.add(id);return id}
 return {...project,layers:project.layers.map(l=>({...l,id:l.id??uid(),fx:l.fx.map(f=>({...f,id:f.id??uid()}))}))}
}

// Temporal effects reconstruct a short, deterministic delay line from frame
// time. A historical pull skips all temporal effects in its upstream chain.
export const temporalNames=new Set(['Echo','Trails','Motion Blur','Frame Delay'])
export function temporalEffect(c,fx,at,w,h,sample){
 const value=Math.max(0,Math.min(1,fx.value/100))
 if(!value)return
 c.save()
 try{
  if(fx.name==='Frame Delay'){
   const earlier=Math.max(0,at-(1+Math.round(value*29))/60)
   const previous=sample(earlier)
   try{c.clearRect(0,0,w,h);c.drawImage(previous.canvas,0,0)}finally{previous.release?.()}
   return
  }
  const motion=fx.name==='Motion Blur',echo=fx.name==='Echo'
  c.globalCompositeOperation=motion?'source-over':'destination-over'
  const count=motion?3:4
  const interval=(motion?1:echo?3:2)*(1+value)/60
  for(let i=1;i<=count;i++){
   const earlier=at-i*interval
   if(earlier<0)break
   const previous=sample(earlier)
   c.globalAlpha=motion?value/(count+1):echo?(value*.7)**i:value*(1-i/(count+1))*.55
   const offset=echo?i*value*.015:0
   try{c.drawImage(previous.canvas,w*offset,h*offset)}finally{previous.release?.()}
  }
 }finally{c.restore()}
}

// A fresh evaluation per frame. An image is owned by its caller until that
// caller has copied it. Fan-out can recompute a node, but cannot overwrite
// another branch's pixels; only simultaneously live images occupy surfaces.
export function renderGraph(target,buffers,project,time,levels=[],spectrum=()=>levels,preview=null){
 const {width:w,height:h}=target.canvas,unit=Math.min(w,h)/1000
 const index=nodeIndex(project),outputs=new Map()
 if(index.size!==project.layers.reduce((n,l)=>n+1+l.fx.length,0)||[...index.keys()].some(id=>!id))throw Error('Некорректный ID узла графа')
 for(const layer of project.layers)outputs.set(layer.id,layer.outputFrom??layer.fx.at(-1)?.id??layer.id)
 const evaluated=new Map(),modulated=hasModulations(project),getSpectrum=modulated?cachedSpectrum(time,levels,spectrum):spectrum
 function values(at){
  if(!evaluated.has(at))evaluated.set(at,new Map(evaluate(project,at,at===time?levels:(modulated?getSpectrum(at):[]),getSpectrum).map(l=>[l.id,l])))
  return evaluated.get(at)
 }
 const live=new Set(),active=new Set(),masks=new Set()
 let high=0
 function alloc(){
  let slot=0
  while(live.has(slot))slot++
  const ctx=buffers.get(slot,w,h)
  live.add(slot);high=Math.max(high,slot+1)
  ctx.clearRect(0,0,w,h)
  return {slot,ctx,canvas:ctx.canvas}
 }
 function free(image){if(image)live.delete(image.slot)}
 function generator(l,at){
  const image=alloc(),c=image.ctx
  const signal=at===time?levels:getSpectrum(at)
  const e=(signal[l.band-1]||0)*l.response/100
  const mod=key=>l.target===key&&!l.modulations?.[key]?e:0
  c.save()
  try{
   c.translate(w*l.x/100,h*l.y/100)
   c.rotate(l.angle*Math.PI/180+mod('angle'))
   const scale=unit*(l.scale/100+mod('scale')*.5+(l.kind==='type'?mod('power')*.3:0))
   c.scale(scale,scale)
   draw(c,l,at*l.speed/50,l.power/100+mod('power'),l.kind==='shader'&&l.modulations?.power?l.power/100:l.modulations?.[l.target]?0:e,signal.features)
  }finally{c.restore()}
  return image
 }
 function image(id,at=time,past=false){
  const node=index.get(id)
  if(!node)throw Error('Источник изображения отсутствует')
  // Earlier-frame feedback samples are a separate traversal of the graph.
  const key=JSON.stringify([id,at,past])
  if(active.has(key)||active.size>512)throw Error('Циклическая или слишком глубокая связь графа')
  active.add(key)
  try{
   const l=values(at).get(node.layer.id)
   if(!node.fx)return generator(l,at)
   const f=evaluateEffect(node.fx,at,at===time?levels:(node.fx.modulation||node.fx.band&&node.fx.response?getSpectrum(at):[]),getSpectrum,project)
   const input=image(node.input,at,past)
   if(f.off||f.mix===0)return input
   const needsMix=effectNeedsMix(f)
   function composed(processed){
    if(!needsMix){if(processed!==input)free(input);return processed}
    let candidate=processed
    if(f.blend&&f.blend!=='source-over'){
     candidate=alloc()
     blendEffect(candidate.canvas,input.canvas,processed.canvas,f.blend)
     free(processed)
    }
    if((f.mix??100)===100&&!f.maskFrom){free(input);return candidate}
    let mask
    if(f.maskFrom){
     const source=values(at).get(f.maskFrom)
     if(!source)throw Error('Источник маски эффекта отсутствует')
     mask=generator(source,at)
    }
    try{mixEffect(input.canvas,candidate.canvas,(f.mix??100)/100,mask?.canvas)}finally{free(candidate);free(mask)}
    return input
   }
   function temporalInput(){
    if(!needsMix)return input
    const result=alloc();result.ctx.drawImage(input.canvas,0,0);return result
   }
   if(f.name==='Feedback'){
    if(past||!f.value)return input
    const processed=temporalInput(),c=processed.ctx
    c.save()
    try{
     c.globalCompositeOperation='destination-over'
     for(let step=1;step<=4;step++){
      const earlier=at-step/60
      if(earlier<0)break
      const prev=image(node.input,earlier,true)
      c.globalAlpha=(f.value*.0098)**step
      const pad=(1.016**step-1)/2
      try{c.drawImage(prev.canvas,-w*pad,-h*pad,w*(1+pad*2),h*(1+pad*2))}finally{free(prev)}
     }
    }finally{c.restore()}
    return composed(processed)
   }
   if(temporalNames.has(f.name)){
    if(past||!f.value)return input
    const processed=temporalInput()
    temporalEffect(processed.ctx,f,at,w,h,earlier=>{
     const prev=image(node.input,earlier,true)
     return {canvas:prev.canvas,release:()=>free(prev)}
    })
    return composed(processed)
   }
   let map
   if(f.mapFrom){
    const source=values(at).get(f.mapFrom)
    if(source)map=generator(source,at) // raw generator, no effects or masks
   }
   const next=alloc()
   try{effect(next.ctx,input.canvas,f,at,map?.canvas)}finally{free(map)}
   return composed(next)
  }finally{active.delete(key)}
 }
 function layerImage(l){
  if(masks.has(l.id)||masks.size>512)throw Error('Циклическая или слишком глубокая маска')
  masks.add(l.id)
  try{
   const result=image(outputs.get(l.id))
   const mask=l.mask&&values(time).get(l.mask)
   if(mask){
    const source=layerImage(mask),c=result.ctx
    c.save()
    try{c.globalCompositeOperation='destination-in';c.drawImage(source.canvas,0,0)}finally{c.restore();free(source)}
   }
   return result
  }finally{masks.delete(l.id)}
 }
 target.save()
 try{
  target.globalAlpha=1
  target.globalCompositeOperation='source-over'
  target.fillStyle=project.bg||'#070708'
  target.fillRect(0,0,w,h)
  if(preview){
   const l=preview.layer&&values(time).get(preview.id)
   if(preview.layer&&!l)throw Error('Слой не найден')
   const result=preview.layer?layerImage(l):image(preview.id)
   if(l?.triggerActive===false)target.globalAlpha=0
   try{target.drawImage(result.canvas,0,0)}finally{free(result)}
  }else for(const l of values(time).values()){
   if(l.hidden)continue
   const result=layerImage(l)
   target.globalAlpha=compositionOpacity(l,levels)
   target.globalCompositeOperation=l.blend
   try{target.drawImage(result.canvas,0,0)}finally{free(result)}
  }
 }finally{target.restore()}
 buffers.trim(high)
}
