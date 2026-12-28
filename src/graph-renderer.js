import {evaluate} from './animation.js'
import {draw} from './generators.js'
import {effect} from './effects.js'
import {nodeIndex} from './node-graph.js'

export const hasGraphLinks=project=>project.layers.some(l=>l.outputFrom||l.fx.some(f=>f.inputFrom))

// A fresh evaluation per frame. An image is owned by its caller until that
// caller has copied it. Fan-out can recompute a node, but cannot overwrite
// another branch's pixels; only simultaneously live images occupy surfaces.
export function renderGraph(target,buffers,project,time,levels=[],spectrum=()=>levels,preview=null){
 const {width:w,height:h}=target.canvas,unit=Math.min(w,h)/1000
 const index=nodeIndex(project),outputs=new Map()
 if(index.size!==project.layers.reduce((n,l)=>n+1+l.fx.length,0)||[...index.keys()].some(id=>!id))throw Error('Некорректный ID узла графа')
 for(const layer of project.layers)outputs.set(layer.id,layer.outputFrom??layer.fx.at(-1)?.id??layer.id)
 const evaluated=new Map()
 function values(at){
  if(!evaluated.has(at))evaluated.set(at,new Map(evaluate(project,at).map(l=>[l.id,l])))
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
  const signal=at===time?levels:spectrum(at)
  const e=(signal[l.band-1]||0)*l.response/100
  const mod=key=>l.target===key?e:0
  c.save()
  try{
   c.translate(w*l.x/100,h*l.y/100)
   c.rotate(l.angle*Math.PI/180+mod('angle'))
   const scale=unit*(l.scale/100+mod('scale')*.5+(l.kind==='type'?mod('power')*.3:0))
   c.scale(scale,scale)
   draw(c,l,at*l.speed/50,l.power/100+mod('power'),e)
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
   const f=node.fx
   const input=image(node.input,at,past)
   if(f.off)return input
   if(f.name==='Feedback'){
    if(past||!f.value)return input
    const c=input.ctx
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
    return input
   }
   let map
   if(f.mapFrom){
    const source=values(at).get(f.mapFrom)
    if(source)map=generator(source,at) // raw generator, no effects or masks
   }
   const next=alloc()
   try{effect(next.ctx,input.canvas,f,at,map?.canvas)}finally{free(input);free(map)}
   return next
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
   try{target.drawImage(result.canvas,0,0)}finally{free(result)}
  }else for(const l of values(time).values()){
   if(l.hidden)continue
   const result=layerImage(l)
   const extra=l.target==='opacity'?(levels[l.band-1]||0)*l.response/100:0
   target.globalAlpha=Math.min(1,l.opacity/100+extra)
   target.globalCompositeOperation=l.blend
   try{target.drawImage(result.canvas,0,0)}finally{free(result)}
  }
 }finally{target.restore()}
 buffers.trim(high)
}
