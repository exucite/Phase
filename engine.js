import {surfaces} from './src/surfaces.js'
import {evaluate} from './src/animation.js'
import {draw} from './src/generators.js'
import {effect} from './src/effects.js'
import {hasGraphLinks,renderGraph,graphRenderProject,temporalNames,temporalEffect} from './src/graph-renderer.js'
import {compositionOpacity} from './src/typed-ports.js'
import {hasModulations,cachedSpectrum} from './src/modulation.js'
import {loopFrame} from './src/loop.js'
export {loopFrame,loopDuration,seamDifference} from './src/loop.js'
export {generators,effects} from './src/registry.js'
export {layer,templates} from './src/templates.js'
export {release,prepare,compile,trimTextures,disposeResources,resourceStats} from './src/resources.js'
const {PI}=Math

export function renderer(canvas){
 const target=canvas.getContext('2d',{alpha:false})
 const buffers=surfaces()
 function frame(project,time,levels=[],spectrum=()=>levels){
  const {width:w,height:h}=canvas
  const unit=Math.min(w,h)/1000
  target.fillStyle=project.bg||'#070708'
  target.fillRect(0,0,w,h)
  const modulated=hasModulations(project),getSpectrum=modulated?cachedSpectrum(time,levels,spectrum):spectrum
  const layers=evaluate(project,time,levels,getSpectrum)
  let used=0
  function renderLayer(l,depth=0,at=time,stop=null){
   const index=depth*2
   used=Math.max(used,index+1)
   let c=buffers.get(index,w,h),next
   function source(at){
    const signal=stop||(modulated&&at!==time)?getSpectrum(at):levels
    const e=(signal[l.band-1]||0)*l.response/100
    const mod=key=>l.target===key&&!l.modulations?.[key]?e:0
    c.clearRect(0,0,w,h)
    c.save()
    try{
     c.translate(w*l.x/100,h*l.y/100)
     c.rotate(l.angle*PI/180+mod('angle'))
     const scale=unit*(l.scale/100+mod('scale')*.5+(l.kind==='type'?mod('power')*.3:0))
     c.scale(scale,scale)
     draw(c,l,at*l.speed/50,l.power/100+mod('power'),l.kind==='shader'&&l.modulations?.power?l.power/100:l.modulations?.[l.target]?0:e,signal.features)
    }finally{c.restore()}
   }
   source(at)
   for(const fx of l.fx){
    if(stop===fx)return c.canvas
    if(fx.off)continue
    if(fx.name==='Feedback'){
     // Reconstruct a bounded delay line so scrubbing, dropping preview
     // frames and starting a fresh export at t all produce the same result.
     if(stop||!fx.value)continue
     const index=layers.indexOf(l)
     c.save()
     c.globalCompositeOperation='destination-over'
     for(let step=1;step<=4;step++){
      const earlier=at-step/60
      if(earlier<0)break
      const past=evaluate(project,earlier,modulated?getSpectrum(earlier):[],getSpectrum)[index]
      const prev=renderLayer(past,depth+1,earlier,fx)
      c.globalAlpha=(fx.value*.0098)**step
      const pad=(1.016**step-1)/2
      c.drawImage(prev,-w*pad,-h*pad,w*(1+pad*2),h*(1+pad*2))
     }
     c.restore()
     continue
    }
    if(temporalNames.has(fx.name)){
     if(!stop)temporalEffect(c,fx,at,w,h,earlier=>{
      const index=layers.indexOf(l)
      const past=evaluate(project,earlier,modulated?getSpectrum(earlier):[],getSpectrum)[index]
      return {canvas:renderLayer(past,depth+1,earlier,fx)}
     })
     continue
    }
    const sourceLayer=fx.mapFrom&&layers.find(x=>x.id===fx.mapFrom)
    // The map port taps the generator before effects or masks.
    const map=sourceLayer&&renderLayer({...sourceLayer,fx:[],mask:null},depth+1,at)
    used=Math.max(used,index+2)
    next??=buffers.get(index+1,w,h)
    effect(next,c.canvas,fx,at,map)
    ;[c,next]=[next,c]
   }
   if(l.mask){
    const mask=layers.find(x=>x.id===l.mask)
    if(mask){
     c.save()
     c.globalCompositeOperation='destination-in'
     c.drawImage(renderLayer(mask,depth+1),0,0)
     c.restore()
    }
   }
   return c.canvas
  }
  for(const l of layers){
   if(l.hidden)continue
   const image=renderLayer(l)
   target.globalAlpha=compositionOpacity(l,levels)
   target.globalCompositeOperation=l.blend
   target.drawImage(image,0,0)
   target.globalAlpha=1
   target.globalCompositeOperation='source-over'
  }
  buffers.trim(used)
 }
 let headCanvas,headRender
 function releaseHead(){
  if(headRender)headRender.dispose()
  if(headCanvas)headCanvas.width=0
  headRender=headCanvas=null
 }
 function raw(project,time,levels,spectrum,preview){
  if(preview)renderGraph(target,buffers,project,time,levels,spectrum,preview)
  else if(hasGraphLinks(project))renderGraph(target,buffers,graphRenderProject(project),time,levels,spectrum)
  else frame(project,time,levels,spectrum)
 }
 function renderLoop(project,time,levels=[],spectrum=()=>levels,preview=null){
  try{
   const plan=loopFrame(project.loop,time)
   // Preserve the caller's exact array (including non-enumerable features)
   // for the original frame; re-query the same spectrum only when remapped.
   const signal=plan.time===time?levels:spectrum(plan.time)??levels
   raw(project,plan.time,signal,spectrum,preview)
   if(!plan.weight||!canvas.width||!canvas.height){releaseHead();return}
   if(!headCanvas){
    headCanvas=document.createElement('canvas')
    headRender=renderer(headCanvas)
   }
   if(headCanvas.width!==canvas.width)headCanvas.width=canvas.width
   if(headCanvas.height!==canvas.height)headCanvas.height=canvas.height
   const headProject={...project,loop:null}
   const headLevels=plan.headTime===plan.time?signal:spectrum(plan.headTime)??levels
   if(preview?.layer)headRender.renderLayer(headProject,preview.id,plan.headTime,headLevels,spectrum)
   else if(preview)headRender.renderNode(headProject,preview.id,plan.headTime,headLevels,spectrum)
   else headRender(headProject,plan.headTime,headLevels,spectrum)
   target.save()
   try{
    target.globalCompositeOperation='source-over'
    target.globalAlpha=plan.weight
    target.drawImage(headCanvas,0,0)
   }finally{target.restore()}
  }catch(error){
   // A nested draw may have thrown between save() and restore().
   buffers.trim();releaseHead();throw error
  }
 }
 function render(project,time,levels,spectrum){renderLoop(project,time,levels,spectrum)}
 render.renderNode=(p,id,t,levels,spectrum)=>renderLoop(p,t,levels,spectrum,{id,layer:false})
 render.renderLayer=(p,id,t,levels,spectrum)=>renderLoop(p,t,levels,spectrum,{id,layer:true})
 render.dispose=()=>{buffers.trim();releaseHead()}
 return render
}
