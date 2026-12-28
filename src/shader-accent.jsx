import React,{useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'

// This is decorative. Never allocate its GPU or load a shader bundle on a
// constrained device, mobile viewport, reduced-motion mode or hidden page.
export function canRenderAccent({width=0,coarse=false,reducedMotion=false,saveData=false,memory,cores,webgpu=false,hidden=false}={}){
 return width>950&&!coarse&&!reducedMotion&&!saveData&&!(Number.isFinite(memory)&&memory<4)&&!(Number.isFinite(cores)&&cores<4)&&webgpu&&!hidden
}
function conditions(){
 return canRenderAccent({
  width:window.innerWidth,coarse:matchMedia('(pointer:coarse)').matches,
  reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,
  saveData:navigator.connection?.saveData,memory:navigator.deviceMemory,cores:navigator.hardwareConcurrency,
  webgpu:!!navigator.gpu,hidden:document.hidden
 })
}
function theme(){
 const values=getComputedStyle(document.documentElement)
 return [values.getPropertyValue('--phase-shader-start').trim()||'#151b2f',values.getPropertyValue('--phase-shader-end').trim()||'#394374']
}
function snapshot(node){
 const canvas=node?.querySelector('canvas')
 if(!canvas||!canvas.width||!canvas.height||canvas.width*canvas.height>256*64)return null
 try{
  // Copy into ordinary Canvas2D before the WebGPU surface is retired. A blank
  // or inaccessible snapshot falls back to CSS; do not keep a GPU loop alive.
  const copy=document.createElement('canvas')
  copy.width=canvas.width;copy.height=canvas.height
  const c=copy.getContext('2d');c.drawImage(canvas,0,0)
  const center=c.getImageData(copy.width>>1,copy.height>>1,1,1).data
  if(!center[3])return null
  return copy.toDataURL('image/png')
 }catch{return null}
}
// Retain the two tiny snapshots across tab switches, never the WebGPU surfaces.
const snapshots=new Map()
export function ShaderAccent(){
 const host=useRef(null)
 const [eligible,setEligible]=useState(false)
 const [palette,setPalette]=useState(['#151b2f','#394374'])
 const [renderer,setRenderer]=useState(null)
 const [image,setImage]=useState(null)
 const [loading,setLoading]=useState(false)
 const timer=useRef(null)
 const paletteRef=useRef('')
 useEffect(()=>{
  let alive=true
  const media=[matchMedia('(prefers-reduced-motion: reduce)'),matchMedia('(pointer:coarse)'),matchMedia('(max-width:950px)')]
  const check=()=>{
   if(!alive)return
   const enabled=conditions()
   setEligible(enabled)
   if(!enabled){setImage(null);setLoading(false);setRenderer(null)}
   const colors=theme(),signature=colors.join(':')
   if(signature!==paletteRef.current){paletteRef.current=signature;setPalette(colors);setImage(null)}
  }
  check()
  const observer=new MutationObserver(check)
  observer.observe(document.documentElement,{attributes:true,attributeFilter:['class','data-theme']})
  for(const item of media)item.addEventListener('change',check)
  document.addEventListener('visibilitychange',check)
  navigator.connection?.addEventListener?.('change',check)
  return ()=>{alive=false;observer.disconnect();for(const item of media)item.removeEventListener('change',check);document.removeEventListener('visibilitychange',check);navigator.connection?.removeEventListener?.('change',check)}
 },[])
 useEffect(()=>{
  let active=true
  if(!eligible)return
  const cached=snapshots.get(palette.join(':'))
  if(cached){setLoading(false);setImage(cached);return}
  setLoading(true)
  setRenderer(null)
  const start=async()=>{
   try{
    // Reject known software adapters. A hardware adapter still is not a
    // benchmark; the real shader stays bounded and is immediately snapshotted.
    const adapter=await navigator.gpu.requestAdapter({powerPreference:'low-power'})
    if(!active)return
    const info=adapter?.info
    const software=/swiftshader|llvmpipe|lavapipe|softpipe|software|basic render driver/i
    if(!adapter||info?.isFallbackAdapter||adapter.isFallbackAdapter||
     software.test([info?.architecture,info?.description,info?.device].join(' '))){
     setLoading(false)
     return
    }
    const {AccentRenderer}=await import('./shader-renderer.jsx')
    if(!active)return
    setRenderer(()=>AccentRenderer)
    timer.current=setTimeout(()=>{if(active){setRenderer(null);setLoading(false)}},2500)
   }catch{if(active)setLoading(false)}
  }
  start()
  return ()=>{active=false;clearTimeout(timer.current)}
 },[eligible,palette])
 function stop(value){
  clearTimeout(timer.current)
  if(value){
   if(snapshots.size>=2)snapshots.clear()
   snapshots.set(palette.join(':'),value)
   setImage(value)
  }
  setRenderer(null);setLoading(false)
 }
 const Renderer=renderer
 return <div ref={host} className="phase-shader-accent" aria-hidden="true" data-renderer={image?'shader-snapshot':loading?'loading':'css'}>
  {image&&<img className="phase-shader-accent__snapshot" alt="" src={image}/>}
  {eligible&&Renderer&&<Renderer start={palette[0]} end={palette[1]} onReady={()=>stop(snapshot(host.current))} onUnavailable={()=>stop(null)}/>}
 </div>
}
// Optional vanilla entry point. The caller must pass a dedicated empty host.
export function mountShaderAccent(host){
 const root=createRoot(host)
 root.render(<ShaderAccent/>)
 return ()=>root.unmount()
}
